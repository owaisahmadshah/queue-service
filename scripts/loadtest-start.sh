#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [[ ! -f .env.test ]]; then
  echo "Error: .env.test not found in $ROOT_DIR" >&2
  exit 1
fi

set -a
# shellcheck disable=SC1091
source .env.test
set +a

export LOG_LEVEL="${LOADTEST_LOG_LEVEL:-warn}"
API_PORT="${PORT:-13031}"
SINK_PORT="${MOCK_SINK_PORT:-17070}"

if ! [[ "${RESEND_API_URL:-}" =~ ^https?://(127\.0\.0\.1|localhost)(:[0-9]+)?(/.*)?$ ]]; then
  echo "Error: RESEND_API_URL must point to localhost or 127.0.0.1 (got: '${RESEND_API_URL:-<unset>}')." >&2
  echo "Set RESEND_API_URL=http://127.0.0.1:${SINK_PORT} in .env.test so emails hit mock-sink." >&2
  exit 1
fi

command -v curl >/dev/null 2>&1 || { echo "Error: curl is required." >&2; exit 1; }

LOG_DIR="logs/loadtest"
COMPOSE_ARGS=(-p queue-service-test -f docker-compose.test.yaml --env-file .env.test)
DOCKER_STARTED=0
CLEANED_UP=0

PIDS=()
NAMES=()
LOGS=()

cleanup() {
  local exit_code=$?
  trap - EXIT INT TERM

  if [[ "$CLEANED_UP" -eq 1 ]]; then
    exit "$exit_code"
  fi
  CLEANED_UP=1

  local did_start=0
  if [[ "${#PIDS[@]}" -gt 0 || "$DOCKER_STARTED" -eq 1 ]]; then
    did_start=1
    echo ""
    echo "Stopping load-test services..."
  fi

  for pid in "${PIDS[@]+"${PIDS[@]}"}"; do
    if kill -0 "$pid" 2>/dev/null; then
      kill -TERM "$pid" 2>/dev/null || true
    fi
  done

  local deadline=$((SECONDS + 10))
  for pid in "${PIDS[@]+"${PIDS[@]}"}"; do
    while kill -0 "$pid" 2>/dev/null && (( SECONDS < deadline )); do
      sleep 0.2
    done
    if kill -0 "$pid" 2>/dev/null; then
      kill -KILL "$pid" 2>/dev/null || true
    fi
    wait "$pid" 2>/dev/null || true
  done

  rm -f src/tests/load/keys.json

  if [[ "$DOCKER_STARTED" -eq 1 ]]; then
    docker compose "${COMPOSE_ARGS[@]}" down -v --remove-orphans >/dev/null 2>&1 || true
  fi

  if [[ "$did_start" -eq 1 ]]; then
    echo "Cleanup complete."
  fi
  exit "$exit_code"
}

trap cleanup EXIT INT TERM

start_service() {
  local name="$1"
  shift
  local log_file="$LOG_DIR/${name}.log"
  : > "$log_file"
  "$@" > "$log_file" 2>&1 &
  PIDS+=("$!")
  NAMES+=("$name")
  LOGS+=("$log_file")
}

wait_for_url() {
  local name="$1"
  local url="$2"
  local log_file="$3"
  local pid="$4"
  local timeout_sec="${5:-30}"
  local deadline=$((SECONDS + timeout_sec))

  until curl -fsS --max-time 2 "$url" >/dev/null 2>&1; do
    if ! kill -0 "$pid" 2>/dev/null; then
      echo "Error: $name exited before becoming ready. Last 20 lines of $log_file:" >&2
      tail -n 20 "$log_file" >&2 || true
      exit 1
    fi
    if (( SECONDS >= deadline )); then
      echo "Error: Timed out waiting for $name ($url). Last 20 lines of $log_file:" >&2
      tail -n 20 "$log_file" >&2 || true
      exit 1
    fi
    sleep 0.5
  done
}

echo "Building project..."
pnpm build

mkdir -p "$LOG_DIR"

echo "Starting test Postgres and Redis..."
DOCKER_STARTED=1
docker compose "${COMPOSE_ARGS[@]}" up -d --wait

echo "Running database migrations..."
pnpm exec tsx --env-file .env.test src/db/migrate.ts

echo "Starting mock-sink, api, worker, and relay (LOG_LEVEL=$LOG_LEVEL)..."
start_service "mock-sink" env MOCK_SINK_PORT="$SINK_PORT" node src/tests/load/mock-sink.js
wait_for_url "mock-sink" "http://127.0.0.1:${SINK_PORT}/ping" "${LOGS[0]}" "${PIDS[0]}"

start_service "api" env LOG_LEVEL="$LOG_LEVEL" node --env-file=.env.test dist/entrypoints/api.js
wait_for_url "api" "http://127.0.0.1:${API_PORT}/api/v1/health/ready" "${LOGS[1]}" "${PIDS[1]}"

start_service "worker" env LOG_LEVEL="$LOG_LEVEL" node --env-file=.env.test dist/entrypoints/worker.js
start_service "relay" env LOG_LEVEL="$LOG_LEVEL" node --env-file=.env.test dist/entrypoints/relay.js

# Catch immediate worker/relay startup failures before seeding
sleep 1
for i in 2 3; do
  if ! kill -0 "${PIDS[$i]}" 2>/dev/null; then
    echo "Error: ${NAMES[$i]} exited during startup. Last 20 lines of ${LOGS[$i]}:" >&2
    tail -n 20 "${LOGS[$i]}" >&2 || true
    exit 1
  fi
done

echo "Seeding load-test keys..."
pnpm exec tsx --env-file .env.test src/tests/load/seed-loadtest.ts

cat <<EOF

Load-test stack is running.
  API:       http://127.0.0.1:${API_PORT}
  Mock sink: http://127.0.0.1:${SINK_PORT}
  Log level: ${LOG_LEVEL}
  Logs:      ${LOG_DIR}/{mock-sink,api,worker,relay}.log
  Keys file: src/tests/load/keys.json

In Terminal 2, run:
  pnpm loadtest:k6

Press Ctrl+C to stop and clean up.
EOF

set +e
wait -n "${PIDS[@]}"
WAIT_STATUS=$?
set -e

for i in "${!PIDS[@]}"; do
  if ! kill -0 "${PIDS[$i]}" 2>/dev/null; then
    echo "" >&2
    echo "Error: ${NAMES[$i]} stopped unexpectedly (status: $WAIT_STATUS). Last 20 lines of ${LOGS[$i]}:" >&2
    tail -n 20 "${LOGS[$i]}" >&2 || true
    exit 1
  fi
done

exit "$WAIT_STATUS"
