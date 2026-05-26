# Queue Service

A scalable background job processing engine for reliable notification delivery. Post a job via REST API and the service handles everything like queuing, delivery, retries, logging, and failure management, so your application doesn't have to.

Built with **Node.js**, **BullMQ**, **Redis**, and **PostgreSQL**.

---

## How It Works

```
Client Request
      │
      ▼
┌─────────────┐     ┌───────────────────┐     ┌──────────────────────┐
│  REST API   │────▶│  PostgreSQL       │     │  Workers             │
│  (Express)  │     │  (job persisted)  │     │                      │
└─────────────┘     └───────────────────┘     │  ┌────────────────┐  │
      │                                       │  │  Email Worker  │  │
      │             ┌───────────────────┐     │  └────────────────┘  │
      └────────────▶│  BullMQ Queue     │────▶│                      │
                    │  (Redis)          │     │  ┌─────────────────┐ │
                    └───────────────────┘     │  │ Webhook Worker  │ │
                                              │  └─────────────────┘ │
                                              └──────────┬───────────┘
                                                          │
                                                          ▼
                                               ┌──────────────────────┐
                                               │  PostgreSQL          │
                                               │  (delivery logs,     │
                                               │   dead letter logs)  │
                                               └──────────────────────┘
```

When a job is posted:

1. API validates the request and persists the job to PostgreSQL
2. Job is enqueued in BullMQ (backed by Redis)
3. The appropriate worker picks it up and delivers it
4. Every attempt success or failure is logged to PostgreSQL
5. If all retries are exhausted, the job moves to the dead letter queue for manual inspection and replay

---

## Features

- **Email & Webhook delivery** — two independent channels, each with its own queue and worker
- **Automatic retries with exponential backoff** — failed jobs retry at increasing intervals (1 min, 2 min, 4 min...)
- **Idempotency keys** — duplicate job submissions return the existing job, never create duplicates. Payload fingerprinting detects key collisions
- **Dead letter queue** — permanently failed jobs are preserved for inspection and one-click replay
- **Job cancellation** — cancel any job that isn't currently processing
- **Scheduled jobs** — delay job execution to a future time
- **Priority queuing** — higher priority jobs are processed first
- **Cursor-based pagination** — consistent pagination across all list endpoints as data changes
- **Token bucket rate limiting** — separate limits for guests, authenticated users, and API keys
- **Request validation** — all endpoints validated with Zod schemas
- **Structured logging** — every request and job state transition logged via Winston
- **Graceful shutdown** — workers finish their current job before the process exits
- **78 unit tests** — full service layer coverage with Vitest

---

## Tech Stack

| Technology        | Purpose              | Why                                                                |
| ----------------- | -------------------- | ------------------------------------------------------------------ |
| Node.js + Express | HTTP API             | Fast, non-blocking I/O for handling concurrent requests            |
| BullMQ            | Job queue            | Reliable queue with built-in retries, priorities, and delayed jobs |
| Redis             | Queue storage        | In-memory speed for queue operations; BullMQ requires it           |
| PostgreSQL        | Persistent storage   | ACID transactions, complex queries, reliable audit trail           |
| TypeScript        | Language             | End-to-end type safety across the entire codebase                  |
| tsyringe          | Dependency injection | Decouples components, makes unit testing straightforward           |
| Zod               | Validation           | Runtime schema validation with full TypeScript inference           |
| Docker            | Infrastructure       | One-command local setup for Redis and PostgreSQL                   |
| Vitest            | Testing              | Native ESM support, fast, Jest-compatible API                      |

---

## Getting Started

### Prerequisites

- Node.js 18+
- pnpm
- Docker and Docker Compose

### Installation

```bash
# Clone the repository
git clone https://github.com/owaisahmadshah/queue-service
cd queue-service

# Install dependencies
pnpm install

# Copy environment file and fill in values
cp .env.example .env
```

### Running Locally

```bash
# 1. Start PostgreSQL and Redis
docker compose up -d

# 2. Run database migrations
pnpm migrate

# 3. Start the development server
pnpm dev
```

The server starts on `http://localhost:3030` by default.

---

## Environment Variables

```env
PORT=3030
NODE_ENV=DEVELOPMENT
CORS_ORIGIN=*

REDIS_PORT=6379
REDIS_HOST=127.0.0.1

POSTGRES_USER=user
POSTGRES_HOST=localhost
POSTGRES_DATABASE=queue_service_db
POSTGRES_PASSWORD=password
POSTGRES_PORT=5432

ACCESS_TOKEN_SECRET=your_access_token_secret
REFRESH_TOKEN_SECRET=your_refresh_token_secret

NODE_MAILER_USER=your_email@gmail.com
NODE_MAILER_PASSWORD=xxxx xxxx xxxx xxxx
```

---

## API Reference

### Authentication

Most endpoints require a JWT access token in an HttpOnly cookie, set automatically on sign-in.

Notification job creation uses an **API key** passed as x-api-key:

```
x-api-key: qs_your_api_key_here
```

---

### User

| Method | Endpoint                               | Auth | Description                               |
| ------ | -------------------------------------- | ---- | ----------------------------------------- |
| POST   | `/api/v1/user/sign-up`                 | None | Register a new account                    |
| POST   | `/api/v1/user/sign-in`                 | None | Sign in, receives access + refresh tokens |
| DELETE | `/api/v1/user/sign-out`                | JWT  | Sign out                                  |
| GET    | `/api/v1/user`                         | JWT  | Get current user                          |
| PATCH  | `/api/v1/user/update-password`         | JWT  | Update password                           |
| POST   | `/api/v1/user/verify-otp`              | None | Verify account with OTP                   |
| POST   | `/api/v1/user/resend-verification-otp` | None | Resend verification OTP                   |
| POST   | `/api/v1/user/forgot-password`         | None | Request password reset OTP                |
| POST   | `/api/v1/user/reset-password`          | None | Reset password with OTP                   |
| DELETE | `/api/v1/user`                         | JWT  | Delete account                            |

### API Keys

| Method | Endpoint                 | Auth | Description                |
| ------ | ------------------------ | ---- | -------------------------- |
| POST   | `/api/v1/api-key/create` | JWT  | Create a new API key       |
| PATCH  | `/api/v1/api-key/revoke` | JWT  | Revoke an existing API key |
| GET    | `/api/v1/api-key/keys`   | JWT  | List all your API keys     |

### Notification Jobs

| Method | Endpoint                           | Auth    | Description                      |
| ------ | ---------------------------------- | ------- | -------------------------------- |
| POST   | `/api/v1/notification-jobs/notify` | API Key | Create a notification job        |
| GET    | `/api/v1/notification-jobs`        | JWT     | List jobs with cursor pagination |
| GET    | `/api/v1/notification-jobs/stats`  | JWT     | Get delivery statistics          |
| GET    | `/api/v1/notification-jobs/:id`    | JWT     | Get a specific job               |
| DELETE | `/api/v1/notification-jobs/:id`    | JWT     | Cancel and delete a job          |

### Delivery Logs

| Method | Endpoint                                 | Auth | Description                         |
| ------ | ---------------------------------------- | ---- | ----------------------------------- |
| GET    | `/api/v1/delivery-logs/job/:job_id/logs` | JWT  | Get all delivery attempts for a job |
| GET    | `/api/v1/delivery-logs/:id`              | JWT  | Get a specific delivery log         |

### Dead Letter Logs

| Method | Endpoint                              | Auth | Description                       |
| ------ | ------------------------------------- | ---- | --------------------------------- |
| GET    | `/api/v1/dead-letter-logs`            | JWT  | List all dead letter jobs         |
| GET    | `/api/v1/dead-letter-logs/:id`        | JWT  | Get a specific dead letter record |
| DELETE | `/api/v1/dead-letter-logs/:id`        | JWT  | Delete a dead letter record       |
| POST   | `/api/v1/dead-letter-logs/:id/replay` | JWT  | Replay a failed job               |

---

### Example: Create a Notification Job

```bash
curl -X POST http://localhost:3030/api/v1/notification-jobs/notify \
  -H "x-api-key: qs_your_api_key_here" \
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
  "success": true,
  "data": {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "channel": "email",
    "status": "pending",
    "priority": 1,
    "attempts": 0,
    "max_attempts": 3,
    "created_at": "2025-05-01T10:00:00.000Z"
  }
}
```

### Example: Replay a Dead Letter Job

```bash
curl -X POST http://localhost:3030/api/v1/dead-letter-logs/dlq-uuid-here/replay \
  -H "Cookie: access_token=your_jwt_here"
```

---

## Key Concepts

### Idempotency

Every job requires an `idempotency_key`. If you submit the same key twice with the same payload, the existing job is returned no duplicate created. If you submit the same key with a different payload, the API returns `409 Conflict`. This protects against network retries creating duplicate notifications.

### Retry Strategy

Failed jobs retry automatically with exponential backoff — each retry waits twice as long as the previous one. After all attempts are exhausted, the job moves to the dead letter queue rather than being lost.

### Dead Letter Queue

Failed jobs are never silently dropped. They land in the dead letter queue where you can inspect the failure reason, see the original payload, and replay the job with a single API call.

### Graceful Shutdown

On `SIGTERM` or `SIGINT`, the server stops accepting new requests, waits for any in-progress worker jobs to complete, then cleanly closes all database and Redis connections before exiting. No jobs are lost during deploys.

---

## Running Tests

```bash
# Run all tests
pnpm test

# Run unit tests only
pnpm test:unit
```

```
Tests: 78 passed
Test Files: 5 passed
Coverage: All service layer business logic
```

---

## Scripts

```bash
pnpm dev          # Start development server with hot reload
pnpm build        # Type check with TypeScript
pnpm migrate      # Run database migrations
pnpm test         # Run all tests
pnpm format       # Format code with Prettier
```

---

## What I Learned Building This

This project was built to go deep on backend concepts that most tutorials skip.

**PostgreSQL** — coming from MongoDB, learning relational databases properly was the biggest shift. Designing normalized schemas, writing joins, understanding how indexes actually work under the hood, using `EXPLAIN ANALYZE` to read query plans, and implementing cursor-based pagination with compound indexes.

**Idempotency** — not just storing a key, but fingerprinting the entire request payload so key collisions are detected even when the payload changes. A subtle but important distinction for production systems.

**BullMQ internals** — understanding job locking, how workers claim jobs atomically in Redis, why exponential backoff matters when downstream services are degraded, and the difference between a failed job and a dead job.

**Dependency Injection with tsyringe** — structuring a codebase so every component is replaceable made unit testing straightforward. Mocking dependencies in tests became trivial because nothing is hardcoded.

**Token bucket rate limiting** — implementing it manually with Redis rather than using a library, understanding the difference between fixed window, sliding window, and token bucket algorithms.

**Graceful shutdown** — the ordering matters: workers first, then queues, then database, then Redis. Getting this wrong means jobs get killed mid-delivery during deploys.

**Unit testing** — writing 78 tests taught more about good API design than anything else. When something is hard to test, it's usually a design problem.

---

## License

MIT
