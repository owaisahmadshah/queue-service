# ADR-002: Run the API, Worker, and Relay as Separate Processes

- **Status:** Accepted
- **Date:** 2026-12-12

## Context

The Express API, the BullMQ workers, and the outbox relay all start inside one process. This couples three components with different jobs, load profiles, and failure modes. The API scales with request rate, the workers scale with delivery load, and the relay scales with enqueue rate. Adding API instances also adds workers and relay pollers I did not ask for, and restarting the API for a deploy interrupts dispatch and kills in-flight deliveries.

## Decision

I will give the API, the worker, and the relay their own entry points and run each as an independent process with its own startup and graceful shutdown. All three share one codebase and one image, started with different commands. The worker process runs both the email and webhook workers. The relay and the workers are safe to run in multiple instances, because the relay claims rows with `FOR UPDATE SKIP LOCKED` and BullMQ claims jobs atomically in Redis.

## Alternatives Considered

- **Keep relay inside the API process:** Simpler to deploy, with one fewer process. I rejected this because it ties the relay's scaling and restarts to the API's, and because every API would start its own poller.
- **Combine relay with worker:** This gives two deployables instead of three. I rejected it because workers scale with delivery load while the relay scales with enqueue rate, and a slow email provider should not delay dispatch.

## Consequences

### Positive

- **Independent Scaling and Failure:** A crash or restart in one component no longer affects the others, and each scales on its own load.
- **Safer Deploys:** Deploying the API no longer interrupts dispatch or delivery.
- **Simpler Lifecycles:** Each process shuts down in its own order: the API stops accepting requests, the worker finishes its current jobs, and the relay finishes its current batch.
- **Redundancy:** I can run several relay and worker instances without code changes.

### Negative / Trade-offs

- **More to Operate:** Three processes to deploy, configure, and monitor instead of one.
- **Silent Stalls:** If the relay is down, the API still accepts jobs and nothing visibly fails. If the workers are down, jobs pile up in the queue. I need metrics for the age of the oldest pending outbox row and for queue depth, with alerts on both.
- **More Connections:** Each process opens its own PostgreSQL pool and Redis connections, so total connection counts grow with every instance.
- **Build and Dev Changes:** The project needs a start script for each entry point, plus a single command that runs all three for local development. The shared graceful shutdown service has to be split so each process only closes what it opened.
