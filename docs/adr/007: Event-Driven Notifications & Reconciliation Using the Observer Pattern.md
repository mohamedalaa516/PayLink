# ADR-007: Event-Driven Notifications & Reconciliation Using the Observer Pattern

## Status

**Accepted** — 2026-12-18

## Context

PayLink's notification and settlement requirements (FR-22, FR-23, FR-26) demand that external communication failures never compromise core payment correctness.

Specifically:

### Hard Case #5: Notification Gateway Failure

An SMS gateway outage (503) must never roll back, block, or release funds for a `COMPLETED` payment.

Each channel (`SMS`, `PUSH`, `EMAIL`) must:

- Be notified independently.
- Retry up to 3 times on failure.
- Be marked as `undelivered` if all attempts fail.

### Hard Case #7: Nightly Reconciliation

Nightly reconciliation compares external settlement files against local `PaymentEntity` records and reports discrepancies asynchronously without blindly overwriting completed local records.

The following discrepancy types must be identified:

- `STATUS_MISMATCH`
- `AMOUNT_MISMATCH`
- `MISSING_LOCAL`
- `MISSING_IN_SETTLEMENT`

## Decision

Implement asynchronous notifications using the **Observer Pattern**, backed by Redis/BullMQ (`docker-compose.yml`), in `src/event-driven/`.

1. Define an `INotificationObserver` interface:

   `channel`, `send(event: NotificationEventPayload): Promise<void>`.

2. Implement independent observers for:
   - SMS
   - PUSH
   - EMAIL

3. Implement an `@Injectable()` `NotificationDispatcherService` implementing `INotificationService` / `INotificationDispatcher`.
   - Wrap `PaymentProcessorService`'s notification call inside a fire-and-forget `notifySafely()` boundary.
   - Support an optional `INotificationQueuePublisher` (BullMQ/Redis).

4. Isolate retry state per channel using `MAX_NOTIFICATION_RETRIES = 3`.
   - Record each delivery outcome as `delivered` or `undelivered`.
   - Track attempt counts and `lastError`.

5. Implement an `@Injectable()` `ReconciliationService` to:
   - Process `ReconciliationRequestEvent` payloads against `IPaymentRepository`.
   - Identify and report settlement discrepancies.
   - Emit a read-only `ReconciliationReport`.

## Alternatives Considered & Why Rejected

### 1. Synchronous inline calls to SMS/Push/Email providers inside `PaymentProcessorService`

A slow or failing SMS provider (Hard Case #5) would increase latency, cause timeouts, or trigger rollback of a valid `COMPLETED` payment.

### 2. Single monolithic retry loop for all channels together

An outage on one channel (SMS) would stall or duplicate deliveries to healthy channels (PUSH and EMAIL).

### 3. Automatic silent overwriting of local records during reconciliation

Directly mutating `COMPLETED` or `UNKNOWN` payments from a settlement file risks hiding financial discrepancies and violating the payment state machine (ADR-001).

## Consequences

### Positive

- Decouples payment completion from notification channels.
- Adding WhatsApp/Webhook only requires registering a new `INotificationObserver`.
- Ensures SMS outages cannot roll back payments (Hard Case #5).
- Isolates retry state per channel.
- Flags settlement mismatches safely through reports (Hard Case #7).

### Negative

- Asynchronous dispatch removes guaranteed delivery order and transactional atomicity. A process crash before enqueueing can drop an event unless paired with a **Transactional Outbox**.
- Swallowing errors in `notifySafely()` risks silent outages without structured logging and alerting on undelivered records.
- In production, observers should run as separate queue workers rather than in-process loops so a slow provider never stalls other channels.
