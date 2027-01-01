#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [[ ! -f .env.test ]]; then
  echo "Error: .env.test not found in $ROOT_DIR" >&2
  exit 1
fi

command -v k6 >/dev/null 2>&1 || { echo "Error: k6 is required." >&2; exit 1; }
command -v curl >/dev/null 2>&1 || { echo "Error: curl is required." >&2; exit 1; }

set -a
# shellcheck disable=SC1091
source .env.test
set +a

API_PORT="${PORT:-13031}"
SINK_PORT="${MOCK_SINK_PORT:-17070}"

if [[ ! -f src/tests/load/keys.json ]]; then
  echo "Error: src/tests/load/keys.json not found. Run 'pnpm loadtest:start' in Terminal 1 first." >&2
  exit 1
fi

if ! curl -fsS --max-time 2 "http://127.0.0.1:${SINK_PORT}/ping" >/dev/null 2>&1; then
  echo "Error: mock-sink is not responding at http://127.0.0.1:${SINK_PORT}/ping. Run 'pnpm loadtest:start' first." >&2
  exit 1
fi

if ! curl -fsS --max-time 2 "http://127.0.0.1:${API_PORT}/api/v1/health/ready" >/dev/null 2>&1; then
  echo "Error: API is not ready at http://127.0.0.1:${API_PORT}/api/v1/health/ready. Run 'pnpm loadtest:start' first." >&2
  exit 1
fi

exec env \
  NOTIFY_URL="http://127.0.0.1:${API_PORT}/api/v1/notification-jobs/notify" \
  SINK_URL="http://127.0.0.1:${SINK_PORT}/sink" \
  k6 run "$@" src/tests/load/k6-enqueue.ts
