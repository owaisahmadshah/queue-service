# ADR-001: Use Transactional Outbox Pattern for Reliable Queue Dispatch

- **Status:** Accepted
- **Date:** 2026-12-11

## Context

The current implementation has a dual-write problem. When a job request arrives, the API writes the job to PostgreSQL and then pushes it to Redis (BullMQ) as two separate operations without a single atomic transaction covering both.

### How it breaks

- **Database succeeds, queue fails:** If the process crashes or Redis is unreachable after the database commit, the job remains stuck in PostgreSQL as `pending` forever and is never processed.
- **Queue succeeds, database fails:** If the job is enqueued before the database transaction commits and the transaction rolls back, a worker receives a job ID that does not exist in the database.

## Decision

I will implement the **Transactional Outbox** pattern using a polling publisher. Instead of writing directly to Redis during the API request, the service will persist the job and an outbox event in PostgreSQL, and a separate relay process will dispatch it to the queue.

- **Atomic Persistence:** When a job arrives, the API writes to both the `notification_jobs` table and the `outbox_jobs` table within a single PostgreSQL transaction.
- **Scheduled Polling:** A background relay polls `outbox_jobs` for `pending` rows (using `FOR UPDATE SKIP LOCKED` so concurrent relay instances never claim the same row), pushes them to BullMQ using the job ID as a deterministic `jobId`, and marks the rows `processed`.

## Alternatives Considered

- **Sweeper / Reaper:** A periodic worker that scans the `jobs` table for `pending` rows older than a set threshold and re-enqueues them. I rejected this because it couples business state with dispatch state and creates a trade-off between slow recovery (high timeout) and duplicate dispatch during traffic spikes (low timeout).

## Consequences

### Positive

- **No Lost Jobs:** Once the transaction commits, the job is guaranteed to reach the queue, even if the API or Redis fails right after.
- **API Independent of Redis:** The API only writes to PostgreSQL when accepting a job, so it keeps accepting jobs while Redis is down. The relay catches up once Redis returns.
- **Dispatch State Is Visible:** Pending and processed outbox rows can be inspected with plain SQL, which makes debugging and monitoring easier.
- **Safe Horizontal Scaling:** `FOR UPDATE SKIP LOCKED` lets multiple relay instances run without claiming the same row.
- **Business and Dispatch State Stay Separate:** `notification_jobs` holds what the job is, and `outbox_jobs` holds whether it has been dispatched, so a slow-dispatch problem never corrupts business state.

### Negative / Trade-offs

- **Increased Complexity:** I have to maintain an additional table, build and monitor the relay loop, and handle relay retries and failures cleanly.
- **Duplicate Execution:** While passing a deterministic `jobId` to BullMQ prevents duplicate entries from sitting in the queue simultaneously, a job can still execute twice if a worker completes the side effect (e.g., sending an email) and crashes before acknowledging the job. Downstream handlers still require idempotency.
- **Outbox Cleanup:** Without a retention strategy, `outbox_jobs` will grow indefinitely and degrade query performance. I will need a scheduled cleanup job to delete or archive published rows after a safe retention window.
- **Open Transaction During Dispatch:** The relay keeps its database transaction (and the row locks from `FOR UPDATE SKIP LOCKED`) open while it enqueues jobs to Redis. If Redis becomes slow or hangs, those locks and that connection stay held until the call times out or fails. I will keep batches small and add a timeout on the enqueue calls to limit this.
