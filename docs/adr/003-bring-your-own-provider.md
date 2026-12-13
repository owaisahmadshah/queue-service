# ADR-003: Bring Your Own Provider

- **Status:** Accepted
- **Date:** 2026-12-13

## Context

The current implementation has this problem: users sign up, create API keys, and POST emails to /notify, and the service sends them using my email configuration, on my behalf, instead of the actual sender's. The email sender is also not scalable, because nodemailer is used directly and everything is hardcoded to one account.

## Decision

I will implement a hexagonal architecture to separate the domain and business logic from external dependencies. I will define a notification channel contract (an interface) implemented by different adapters, with one concrete class per provider, so adding a new provider or channel means adding one adapter class and nothing else.

Each account will configure its own provider and credentials, and delivery for that account always goes through those. My own email account is used only for system emails such as signup OTPs, and a job never falls back to it. If an account has no provider configured, creating a job fails with a clear error.

## Alternatives Considered

- **Operator-owned account for everyone (current behavior):** Every job is sent from my email account. I rejected this because any user could spam from my account, exhaust its limits, or get it suspended, which would break the service for everyone, and I would carry the cost and the responsibility for what is sent.
- **Keep using nodemailer directly:** It already supports SMTP and a few transports. I rejected it because it ties the core logic to one library, handles API-based providers and other channels poorly, and makes the core harder to test without network access.

## Consequences

### Positive

- **Sender Is the Real Sender:** Emails go out from the user's own domain and provider account, so limits, bounces, and reputation are theirs and not mine.
- **Low Cost of Extension:** A new provider or channel such as SMS is one new adapter, and the core stays unchanged.
- **Testable Core:** Business logic runs against fake adapters, so tests need no network.
- **Less Abuse Exposure:** My own credentials are never used for tenant mail.

### Negative / Trade-offs

- **I Now Store Other People's Secrets:** This needs encryption at rest, a managed master key, and secret redaction in logs and responses. See ADR-004.
- **Failures to Classify:** Each adapter has to map provider errors into permanent or retryable consistently, and every adapter needs contract tests and upkeep as provider APIs change.
- **More Setup for Users:** An account cannot send until a provider is configured and verified, and jobs fail permanently if the config is later deleted or invalid.
- **Stricter Isolation and Security:** Every query must be scoped by account, and anything that connects to user-supplied hosts (webhooks, SMTP) needs SSRF protection.
- **Breaking API Change:** `/notify` now requires a configured provider, so this should ship as a new major version.
