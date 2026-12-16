# ADR-003: Bring Your Own Provider

- **Status:** Accepted
- **Date:** 2026-12-13

## Context

Before this change, the problem was this: users sign up, create API keys, and POST emails to /notify, and the service sends them using my email configuration, on my behalf, instead of the actual sender's. The email sender is also not scalable, because nodemailer is used directly and everything is hardcoded to one account.

## Decision

I will implement a hexagonal architecture to separate the domain and business logic from external dependencies. I will define a notification channel contract (an interface) implemented by different adapters, with one concrete class per provider, so adding a new provider or channel means adding one adapter class and nothing else.

Each account will configure its own provider and credentials, and delivery for that account always goes through those. My own email account is used only for system emails such as signup OTPs, and a job never falls back to it. If an account has no provider configured, creating a job fails with a clear error.

### Implementation choices

Provider API keys are encrypted with AES-256-GCM before they are stored, using one 32-byte key from the `ENCRYPTION_KEY` environment variable, and the API only ever returns a short preview of a key. This is deliberately simple: there is no key rotation and no key management service, so losing or changing the key makes every stored provider key unreadable and users have to add them again. An account can hold several providers but only one default, enforced by a partial unique index, and every email job uses the default. Resend is the first adapter. It treats 429 and 5xx responses as retryable and every other 4xx as permanent.

## Alternatives Considered

- **Operator-owned account for everyone (the behavior before this change):** Every job is sent from my email account. I rejected this because any user could spam from my account, exhaust its limits, or get it suspended, which would break the service for everyone, and I would carry the cost and the responsibility for what is sent.
- **Clients send their credentials with every request:** The service would not have to store any secrets. I rejected it because every client would have to hold and send provider keys on each call, and jobs are retried and scheduled later, so the credentials would end up stored in the job rows anyway, copied into every job instead of encrypted once in one place.
- **Keep using nodemailer directly:** It already supports SMTP and a few transports. I rejected it because it ties the core logic to one library, handles API-based providers and other channels poorly, and makes the core harder to test without network access.

## Consequences

### Positive

- **Sender Is the Real Sender:** Emails go out from the user's own domain and provider account, so limits, bounces, and reputation are theirs and not mine.
- **Low Cost of Extension:** A new provider or channel such as SMS is one new adapter, and the core stays unchanged.
- **Testable Core:** Business logic runs against fake adapters, so tests need no network.
- **Less Abuse Exposure:** My own credentials are never used for tenant mail.

### Negative / Trade-offs

- **I Now Store Other People's Secrets:** This needs encryption at rest, a protected master key, and secret redaction in logs and responses. Today the master key is a single environment variable with no rotation, and moving to a managed key service is a later improvement.
- **Failures to Classify:** Each adapter has to map provider errors into permanent or retryable consistently, and every adapter needs contract tests and upkeep as provider APIs change.
- **More Setup for Users:** An account cannot send until a provider is configured and verified, and jobs fail permanently if the config is later deleted or invalid.
- **Stricter Isolation and Security:** Every query must be scoped by account, and anything that connects to user-supplied hosts needs SSRF protection. The Resend adapter only calls a fixed host, so it is not exposed. Webhooks call user-supplied URLs and have no private-address protection yet, which is a known gap, and a future SMTP adapter would bring the same risk.
- **Breaking Behavior Change:** The `/notify` request format is unchanged, but email jobs now fail with `400` until the account has a default provider, so this should ship as a new major version.
