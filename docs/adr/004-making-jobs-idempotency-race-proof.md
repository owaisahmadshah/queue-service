# ADR-004: Making Jobs Idempotency Race Proof

- **Status:** Accepted
- **Date:** 2026-12-17

## Context

The database already has a unique index on (`user_id`, `idempotency_key`), so it will prevent duplicate rows. However, the current `create` function still has a `check-then-act` problem: it queries the database first to see if a record exists, and only then tries to insert it.

### What can go wrong?

Assume two identical requests arrive at the same millisecond:

- Request A --> DB has no record --> continues
- Request B --> DB has no record --> continues

Request A inserts the record and succeeds.  
Request B tries to insert the record and crashes with an unhandled database unique constraint error instead of returning the existing job or handling the conflict cleanly.

## Decision

I will remove the initial `check` query and rely directly on the existing database unique index (`user_id`, `idempotency_key`).

The `create` function will:

1. Attempt to insert the job directly inside a transaction.
2. Catch the unique constraint violation (`23505`).
3. Fetch the existing job and compare the `request_hash`.
   - If the hash matches, return the existing job.
   - If the hash does not match, throw a `409` error.
4. Rethrow any other unexpected errors.

This is simple, race-proof, and requires zero external dependencies.

## Consequences

### Positive

- **Truly race-proof:** No race condition window between checking and inserting.
- **No duplicates:** The database guarantees only one job can exist per (`user_id`, `idempotency_key`).
- **Zero external dependencies:** Uses the existing Postgres constraint with no extra tooling.
- **Clean conflict handling:** Concurrent identical requests safely return the existing job instead of crashing.

### Negative / Trade-offs

- **Extra query on conflict:** When a duplicate request hits the constraint, the app needs to make a second query to fetch the existing record and verify the `request_hash`.
