# ADR-003: Idempotency Key Design

## Status
Accepted — 2026-12-12

## Context
Mobile apps and agent terminals operating on unreliable networks frequently retry payment and top-up requests (FR-4, FR-10, Hard Case #1). A retried request must never create a second payment or double-charge the wallet. Additionally, the system must handle concurrent identical requests arriving before the first finishes and reject accidental reuse of a key with modified parameters (Decision D5).

## Decision
Implement `IdempotencyService` (`src/payments/idempotency/`) backed by an `IIdempotencyStore` abstraction:
- **Composite Scope:** Scope keys per `(userId, idempotencyKey)` so keys are isolated across accounts.
- **Canonical Payload Hashing:** Sort nested object keys deterministically and compute a SHA-256 `payloadHash` to detect parameter mismatches regardless of JSON key ordering.
- **Locking & Lifecycle:**
  1. New or expired (`> 24h`) key: atomically acquire an `IN_PROGRESS` lock and return `{ status: 'NEW' }`.
  2. Existing `COMPLETED` key with matching `payloadHash`: return `{ status: 'CACHED', response }` immediately without invoking fraud, wallet, or biller logic.
  3. Existing key with different `payloadHash`: throw `ConflictException` (`HTTP 409`).
  4. Existing `IN_PROGRESS` key with matching `payloadHash`: throw `ConflictException` (`HTTP 409`) to block concurrent duplicate execution.
- **TTL & Failure Cleanup:** Enforce a **24-hour TTL** (`IDEMPOTENCY_TTL_MS`). On unexpected infrastructure errors before completion, call `releaseOnFailure(userId, key)` so the client can safely retry.

## Alternatives Considered & Why Rejected
1. **Global key uniqueness (not scoped by `userId`):** Creates unnecessary cross-user collision risks and potential information leakage.
2. **Returning cached response without checking `payloadHash`:** Silently masks client bugs where a key is reused for a different biller or amount.
3. **Permanent keys (no TTL):** Causes unbounded storage growth with no practical value beyond a 24-hour retry window.

## Consequences
- **Positive:** Eliminates double charges under both sequential and concurrent retries (Hard Case #1); `IIdempotencyStore` lets unit tests run against `InMemoryIdempotencyStore` while production plugs into PostgreSQL's `idempotency_keys` table with a `UNIQUE(user_id, key)` constraint.
- **Negative:** Clients must handle `409 Conflict` for simultaneous in-flight duplicates; production requires periodic cleanup of expired keys.