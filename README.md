# Queue Service

[![CI](https://github.com/owaisahmadshah/queue-service/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/owaisahmadshah/queue-service/actions/workflows/ci.yml)

A background job processing service for reliable notification delivery. Post a job through a REST API and the service takes care of queuing, delivery, retries, logging, and failure handling, so your application doesn't have to.

Built with **Node.js**, **TypeScript**, **BullMQ**, **Redis**, and **PostgreSQL**.

**Bring your own provider.** Email jobs are delivered through the email provider account that each user configures, with credentials stored encrypted, so mail goes out from the user's own account and never from the service operator's (see [ADR-003](docs/adr/003-bring-your-own-provider.md)).

**Delivery guarantee: at-least-once.** A job accepted by the API is never lost between the database and the queue (see [Reliability](#reliability)). A job can, in rare crash windows, be delivered more than once, so receivers should be idempotent.

---

## How It Works

```mermaid
flowchart LR
    Client --> API[REST API]
    API -->|one transaction| DB[(PostgreSQL<br/>notification_jobs + outbox_jobs)]
    DB -->|poll with SKIP LOCKED| Relay[Outbox Relay]
    Relay --> Q[(BullMQ on Redis)]
    Q --> EW[Email Worker]
    Q --> WW[Webhook Worker]
    EW -->|account's default provider| P[Email provider<br/>e.g. Resend]
    EW --> Logs[(PostgreSQL<br/>delivery_logs, dead_letter_logs)]
    WW --> Logs
```

When a job is posted:

1. The API validates the request and checks the idempotency key. For email jobs it also checks that the account has a default email provider, and rejects the job with `400` if it doesn't.
2. In **one database transaction**, it writes the job to `notification_jobs` and a matching row to `outbox_jobs`.
3. The **outbox relay** claims pending outbox rows, enqueues each one in BullMQ using the job's id as the BullMQ `jobId`, and marks the rows processed.
4. The matching worker (email or webhook) picks the job up and delivers it. The email worker loads the account's default provider, decrypts its API key, and sends through the matching adapter.
5. Every attempt, successful or failed, is recorded in `delivery_logs`.
6. If all retries are exhausted, the job moves to the dead letter log, where it can be inspected and replayed.

---

## Reliability

The part of this project I care most about is what happens when something fails halfway. Writing to PostgreSQL and then pushing to Redis are two separate operations, and a crash between them would leave a job stuck as `pending` forever. The service uses the **transactional outbox pattern** to close that gap. The reasoning, and the alternative I rejected, are in [ADR-001](docs/adr/001-use-transactional-outbox.md).

| Failure                                                          | What happens                                                                                                                            |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| API crashes after the database commit                            | The job and its outbox row are already committed. The relay dispatches it.                                                              |
| Redis is down                                                    | The API keeps accepting jobs because it only writes to PostgreSQL. The relay's poll fails, rolls back, and retries until Redis returns. |
| Relay crashes after enqueueing but before marking rows           | The transaction rolls back and the rows are claimed again. The deterministic `jobId` stops BullMQ from holding two copies of the job.   |
| Several relay instances run at once                              | `FOR UPDATE SKIP LOCKED` lets each instance claim different rows, so none process the same row.                                         |
| Worker sends an email, then crashes before acknowledging the job | The job runs again, so the email can be sent twice. This is the at-least-once window that remains.                                      |
| Provider rejects the credentials, or the config was deleted      | The job fails permanently, skips the remaining retries, and goes to the dead letter log with the reason.                                |
| Provider is rate limiting or down (429, 5xx)                     | The job is retried with backoff like any other transient failure.                                                                       |
| Job is deleted while it waits in the queue                       | Workers check that the job still exists and skip it quietly if it doesn't.                                                              |

Processed outbox rows are deleted by the relay after 24 hours so the table does not grow forever.

**Current deployment shape:** the API (`src/entrypoints/api.ts`), workers (`src/entrypoints/worker.ts`), and outbox relay (`src/entrypoints/relay.ts`) run as separate processes from a single codebase (see [ADR-002](docs/adr/002-run-api-worker-relay-as-separate-processes.md)). Each scales and restarts independently.

---

## Features

- **Email and webhook delivery**: two channels, each with its own queue and worker
- **Bring your own email provider**: each account adds its own provider (Resend today), picks a default, and all of its email jobs go through it. Providers sit behind a common adapter interface, so adding one means adding one class
- **Encrypted provider credentials**: API keys are encrypted at rest with AES-256-GCM, and only a short preview is ever returned by the API
- **Transactional outbox**: jobs are never lost between PostgreSQL and Redis
- **Retries with exponential backoff**: failed jobs retry after 1 minute, then 2, then 4, up to `max_attempts`
- **Smart failure handling**: for webhooks and email providers, 4xx responses are treated as permanent and are not retried (except 429, and 408 for webhooks), while 5xx responses, timeouts, and network errors are retried
- **Idempotency keys**: scoped per user and enforced by a unique index. The same key with the same payload returns the existing job, and the same key with a different payload returns `409 Conflict` (payloads are compared by fingerprint)
- **Dead letter log**: permanently failed jobs are preserved with their failure reason and can be replayed with one API call
- **Job cancellation**: cancel any job that is not currently processing. If a worker has already claimed the job, cancellation returns `400` and the in-flight delivery finishes (best-effort cancellation)
- **Scheduled jobs**: delay delivery to a future time
- **Priority queuing**: higher priority jobs are processed first
- **Cursor-based pagination**: stable pagination on every list endpoint, even as data changes
- **Atomic token bucket rate limiting**: implemented as a Redis Lua script, with separate limits for anonymous clients, signed-in users, and API keys
- **Request validation**: every endpoint is validated with Zod
- **Structured logging**: requests and job state changes are logged with Winston
- **Graceful shutdown**: on `SIGTERM` or `SIGINT` the service stops the relay, lets workers finish their current jobs, then closes the queues, the database pool, and Redis, in that order

### Job lifecycle

```mermaid
stateDiagram-v2
    [*] --> pending
    pending --> processing
    pending --> cancelled
    processing --> completed
    processing --> failed
    failed --> processing: retry
    failed --> cancelled
    failed --> dead: attempts exhausted
    dead --> pending: replay
```

---

## Tech Stack

| Technology        | Purpose              | Why                                                             |
| ----------------- | -------------------- | --------------------------------------------------------------- |
| Node.js + Express | HTTP API             | Non-blocking I/O for many concurrent requests                   |
| BullMQ            | Job queue            | Retries, priorities, delayed jobs, and atomic job claiming      |
| Redis             | Queue storage        | In-memory speed for queue operations; required by BullMQ        |
| PostgreSQL        | Persistent storage   | ACID transactions power the outbox, plus a reliable audit trail |
| TypeScript        | Language             | Type safety across the whole codebase                           |
| tsyringe          | Dependency injection | Replaceable components and simple unit testing                  |
| Zod               | Validation           | Runtime schema validation with inferred TypeScript types        |
| Docker            | Infrastructure       | One command to start Redis and PostgreSQL locally               |
| Vitest            | Testing              | Native ESM support and a fast, Jest-compatible API              |

---

## Project Structure

```
src/
├── adapters/       email provider adapters (Resend)
├── config/         environment, Redis, constants
├── containers/     dependency injection wiring
├── controllers/    HTTP handlers
├── db/             connection pool, migrations
├── entrypoints/    process entry points (api, worker, relay)
├── middlewares/    auth, API key, rate limiter, validation, errors
├── ports/          interfaces that adapters implement
├── queues/         BullMQ queues and queue events
├── repositories/   SQL access, including the outbox repository
├── routes/         Express routers
├── services/       business logic
├── workers/        email worker, webhook worker, outbox relay
└── tests/          unit tests and mocks
docs/adr/           architecture decision records
```

---

## Getting Started

### Prerequisites

- Node.js 20.6 or newer
- pnpm
- Docker and Docker Compose

### Installation

```bash
git clone https://github.com/owaisahmadshah/queue-service
cd queue-service

pnpm install

# Copy the environment file and fill in your own values
cp .env.example .env
```

### Running Locally

```bash
# 1. Start PostgreSQL and Redis
docker compose up -d

# 2. Run database migrations
pnpm migrate

# 3. Start API, workers, and relay together for local development
pnpm dev:all
```

The server starts on `http://localhost:3030` by default.

---

## Environment Variables

```env
PORT=3030
METRICS_PORT=9091
NODE_ENV=DEVELOPMENT
CORS_ORIGIN=*

REDIS_PORT=6379
REDIS_HOST=127.0.0.1

POSTGRES_USER=user
POSTGRES_HOST=localhost
POSTGRES_DATABASE=queue_service_db
POSTGRES_PASSWORD=password
POSTGRES_PORT=5432

# Generate your own, for example: openssl rand -base64 64
ACCESS_TOKEN_SECRET=change_me
REFRESH_TOKEN_SECRET=change_me

# Used only for system emails such as signup and password reset OTPs
NODE_MAILER_USER=your_email@example.com
NODE_MAILER_PASSWORD=your_app_password

# Encrypts users' provider API keys. Must be 32 bytes, as 64 hex characters
# or base64. Generate one with: openssl rand -hex 32
ENCRYPTION_KEY=change_me

DELIVERY_LOG_RETENTION_DAYS=30
OUTBOX_RETENTION_DAYS=15
RETENTION_BATCH_SIZE=1000
RETENTION_INTERVAL_MS=86400000
```

The Nodemailer account is never used to deliver a user's jobs. If you lose or change `ENCRYPTION_KEY`, stored provider API keys can no longer be decrypted and users will have to add them again.

---

## API Reference

### Authentication

Most endpoints require a JWT access token in an HttpOnly cookie, set automatically on sign-in.

Job creation uses an **API key** instead, sent in the `x-api-key` header:

```
x-api-key: ntfy_your_api_key_here
```

### Health

| Method | Endpoint               | Auth | Description                                            |
| ------ | ---------------------- | ---- | ------------------------------------------------------ |
| GET    | `/api/v1/health/live`  | None | Liveness check, returns `200 OK`                       |
| GET    | `/api/v1/health/ready` | None | Readiness check for PostgreSQL and Redis (`200`/`503`) |

### User

| Method | Endpoint                               | Auth | Description                                 |
| ------ | -------------------------------------- | ---- | ------------------------------------------- |
| POST   | `/api/v1/user/sign-up`                 | None | Register a new account                      |
| POST   | `/api/v1/user/sign-in`                 | None | Sign in, receives access and refresh tokens |
| DELETE | `/api/v1/user/sign-out`                | JWT  | Sign out                                    |
| GET    | `/api/v1/user`                         | JWT  | Get the current user                        |
| PATCH  | `/api/v1/user/update-password`         | JWT  | Update password                             |
| POST   | `/api/v1/user/verify-otp`              | None | Verify account with OTP                     |
| POST   | `/api/v1/user/resend-verification-otp` | None | Resend verification OTP                     |
| POST   | `/api/v1/user/forgot-password`         | None | Request a password reset OTP                |
| POST   | `/api/v1/user/reset-password`          | None | Reset password with OTP                     |
| DELETE | `/api/v1/user`                         | JWT  | Delete account                              |

### API Keys

| Method | Endpoint                 | Auth | Description                |
| ------ | ------------------------ | ---- | -------------------------- |
| POST   | `/api/v1/api-key/create` | JWT  | Create a new API key       |
| PATCH  | `/api/v1/api-key/revoke` | JWT  | Revoke an existing API key |
| GET    | `/api/v1/api-key/keys`   | JWT  | List your API keys         |

### Email Providers

| Method | Endpoint                             | Auth | Description                                               |
| ------ | ------------------------------------ | ---- | --------------------------------------------------------- |
| POST   | `/api/v1/email-provider`             | JWT  | Add a provider. The first one you add becomes the default |
| GET    | `/api/v1/email-provider`             | JWT  | List your providers (API keys are never returned in full) |
| PATCH  | `/api/v1/email-provider/:id/default` | JWT  | Make a provider the default                               |
| DELETE | `/api/v1/email-provider/:id`         | JWT  | Delete a provider                                         |

An account can hold several providers, but only one is the default, and email jobs always use the default. Creating an email job without one returns `400`.

### Notification Jobs

| Method | Endpoint                           | Auth    | Description                                                    |
| ------ | ---------------------------------- | ------- | -------------------------------------------------------------- |
| POST   | `/api/v1/notification-jobs/notify` | API Key | Create a notification job (email jobs need a default provider) |
| GET    | `/api/v1/notification-jobs`        | JWT     | List jobs with cursor pagination                               |
| GET    | `/api/v1/notification-jobs/stats`  | JWT     | Get delivery statistics                                        |
| GET    | `/api/v1/notification-jobs/:id`    | JWT     | Get a specific job                                             |
| DELETE | `/api/v1/notification-jobs/:id`    | JWT     | Cancel and delete a job                                        |

### Delivery Logs

| Method | Endpoint                                 | Auth | Description                         |
| ------ | ---------------------------------------- | ---- | ----------------------------------- |
| GET    | `/api/v1/delivery-logs/job/:job_id/logs` | JWT  | Get all delivery attempts for a job |
| GET    | `/api/v1/delivery-logs/:id`              | JWT  | Get a specific delivery log         |

### Dead Letter Logs

| Method | Endpoint                              | Auth | Description                       |
| ------ | ------------------------------------- | ---- | --------------------------------- |
| GET    | `/api/v1/dead-letter-logs`            | JWT  | List dead letter jobs             |
| GET    | `/api/v1/dead-letter-logs/:id`        | JWT  | Get a specific dead letter record |
| DELETE | `/api/v1/dead-letter-logs/:id`        | JWT  | Delete a dead letter record       |
| POST   | `/api/v1/dead-letter-logs/:id/replay` | JWT  | Replay a failed job               |

### Example: Add an Email Provider

Do this once per account before sending email jobs.

```bash
curl -X POST http://localhost:3030/api/v1/email-provider \
  -H "Cookie: access_token=your_jwt_here" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Production Resend",
    "provider": "resend",
    "default_from_email": "noreply@yourdomain.com",
    "api_key": "re_your_resend_api_key"
  }'
```

**Response:**

```json
{
  "statusCode": 201,
  "data": {
    "id": "7c9e6679-7425-40de-944b-e07fc1f90ae7",
    "name": "Production Resend",
    "provider": "resend",
    "default_from_email": "noreply@yourdomain.com",
    "key_preview": "re_your...",
    "is_default": true
  },
  "message": "Email provider created successfully"
}
```

The full API key is encrypted before it is stored and is not returned again.

### Example: Create a Notification Job

```bash
curl -X POST http://localhost:3030/api/v1/notification-jobs/notify \
  -H "x-api-key: ntfy_your_api_key_here" \
  -H "Content-Type: application/json" \
  -d '{
    "channel": "email",
    "idempotency_key": "order-456-confirmation",
    "priority": 1,
    "max_attempts": 3,
    "payload": {
      "to": "customer@example.com",
      "subject": "Your order is confirmed",
      "html": "<h1>Order Confirmed</h1><p>Thanks for your order #456</p>"
    }
  }'
```

**Response:**

```json
{
  "statusCode": 201,
  "data": {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "channel": "email",
    "status": "pending",
    "priority": 1,
    "attempts": 0,
    "max_attempts": 3,
    "created_at": "2026-12-12T10:00:00.000Z"
  },
  "message": "success"
}
```

The email is sent from `payload.from` if you provide it, and from the provider's `default_from_email` otherwise. The sending domain has to be verified with your provider.

The job is returned as `pending`. It is dispatched to the queue by the relay, usually within a second.

### Example: Replay a Dead Letter Job

```bash
curl -X POST http://localhost:3030/api/v1/dead-letter-logs/dlq-uuid-here/replay \
  -H "Cookie: access_token=your_jwt_here"
```

---

## Key Concepts

### Idempotency

Every job requires an `idempotency_key`, unique per user. Submitting the same key with the same payload returns the existing job and creates nothing new. Submitting it with a different payload returns `409 Conflict`. This protects against network retries creating duplicate notifications.

### Bring Your Own Provider

The service does not send email on your behalf. Each account configures its own provider and credentials, and every email job for that account is delivered through its default provider. If there is no default provider, creating an email job fails with `400`, and if the provider is deleted or its credentials are rejected later, the job fails permanently. Nothing ever falls back to the operator's mail account. Adding a provider to the service means writing one adapter class that implements `EmailProviderPort` and registering it in the email provider container.

### Retry Strategy

Failed jobs retry with exponential backoff, and each retry waits twice as long as the last. For webhooks, a 4xx response other than 408 or 429 is treated as permanent and skips the remaining retries, while 408, 429, 5xx responses, timeouts, and network errors are retried.

### Dead Letter Log

Failed jobs are never silently discarded. They land in the dead letter log with their original payload and failure reason, and can be replayed with a single API call.

### Delivery Semantics

The service guarantees at-least-once delivery. The outbox ensures that an accepted job always reaches the queue, and retries ensure it is attempted until it succeeds or runs out of attempts. The trade-off is that a crash between a successful delivery and its acknowledgement causes a repeat delivery. Webhook receivers should deduplicate using the job id.

---

## Architecture Decisions

Significant decisions are recorded in `docs/adr/`.

- [ADR-001: Use the transactional outbox for reliable queue dispatch](docs/adr/001-use-transactional-outbox.md)
- [ADR-002: Run the API, worker, and relay as separate processes](docs/adr/002-run-api-worker-relay-as-separate-processes.md)
- [ADR-003: Bring your own provider](docs/adr/003-bring-your-own-provider.md)

---

## Running Tests

```bash
pnpm test        # all tests
pnpm test:unit   # unit tests only
```

Unit tests run with Vitest, covering the service layer, the email provider adapter, the outbox relay, worker behaviour when a job has been deleted, and error handling.

Every dependency is mocked, so these tests run without Docker. Integration tests against real PostgreSQL and Redis, including crash and restart scenarios, are on the roadmap below.

---

## Scripts

```bash
pnpm dev:all          # run API, workers, and relay concurrently with hot reload
pnpm dev              # API server only (hot reload)
pnpm worker:dev       # email and webhook workers only (hot reload)
pnpm relay:dev        # outbox relay only (hot reload)
pnpm build            # compile TypeScript to dist/
pnpm typecheck        # type check without emitting files
pnpm start            # start compiled API server
pnpm start:worker     # start compiled workers
pnpm start:relay      # start compiled outbox relay
pnpm migrate          # run database migrations
pnpm test             # run all unit tests
pnpm test:unit        # run all unit tests
pnpm test:integration # run all integration tests
pnpm format           # format code with Prettier
pnpm format:check     # check formatting
```

---

## Roadmap and Known Limitations

What I know is missing, and what I plan to do about it:

- **Integration tests** with real PostgreSQL and Redis: kill a worker mid-job, restart Redis during load, and send duplicate requests concurrently
- **Webhook hardening**: signed payloads and protection against requests to private network addresses (SSRF), since webhook URLs are supplied by users
- **Key management for provider credentials**: the encryption key is a single environment variable with no rotation, so a managed key and a way to rotate it are still to do
- **More email providers**: Resend is the only adapter today. The adapter interface is in place, so each new provider is one class (see [ADR-003](docs/adr/003-bring-your-own-provider.md))
- **Index review**: run `EXPLAIN ANALYZE` against the list and stats queries
- **Load test results** published here

---

## What I Learned Building This

This project was built to go deep on backend concepts that most tutorials skip.

**The dual-write problem** — saving to a database and then pushing to a queue looks harmless until a crash lands between the two steps. Fixing it with a transactional outbox taught me why atomicity has to live in one system, how `FOR UPDATE SKIP LOCKED` lets several pollers share work safely, and why a deterministic job id turns a retry into a no-op. It also showed me the limit of the pattern: it fixes lost jobs, not duplicate side effects.

**PostgreSQL** — coming from MongoDB, learning relational databases properly was the biggest shift: normalized schemas, joins, how indexes work, reading query plans with `EXPLAIN ANALYZE`, partial indexes, and cursor-based pagination with compound indexes.

**Idempotency** — not just storing a key, but fingerprinting the whole request so a key reused with a different payload is detected.

**BullMQ internals** — job locking, how workers claim jobs atomically in Redis, why exponential backoff matters when a downstream service is struggling, and the difference between a failed job and a dead one.

**Dependency injection with tsyringe** — structuring the code so every component is replaceable made unit testing straightforward, because nothing is hardcoded.

**Token bucket rate limiting** — implemented by hand as an atomic Lua script, which taught me the difference between fixed window, sliding window, and token bucket algorithms, and why the read-modify-write has to be a single step.

**Graceful shutdown** — the order matters: relay first, then workers, then queues, then the database, then Redis. Getting it wrong kills jobs mid-delivery during deploys.

**Unit testing** — when something is hard to test, it is usually a design problem.

---

## License

MIT
