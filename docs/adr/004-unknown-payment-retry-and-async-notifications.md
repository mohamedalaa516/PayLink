# ADR-004: Bounded Retries for Unknown Payments and Error-Isolated Notifications

## Status
Accepted — 2026-12-12

## Context
Live billers enforce a strict **10-second timeout** (Section 2.6, Hard Case #2). When a biller times out, the payment moves to `UNKNOWN` with funds held and must be re-queried on a fixed schedule before deferring to nightly reconciliation (FR-13). Separately, PayLink sends SMS/push/email notifications on payment outcomes (FR-22, FR-23), and an outage in a notification provider must never block or roll back a completed payment (Hard Case #5, NFR-3).

## Decision
1. **Bounded `UNKNOWN` Retry Schedule (`src/payments/retry/unknown-retry-scheduler.ts`):**
   - Implement `UnknownRetryScheduler` with a fixed schedule: attempt `0 -> +1 min`, attempt `1 -> +5 min`, attempt `2 -> +15 min`, and attempt `>= 3 -> null` (stop automated retries).
   - `PaymentProcessorService.retryUnknownPayment(paymentId)` checks `shouldRetry(payment.retryCount)` before querying the biller; once 3 attempts are exhausted, the payment remains `UNKNOWN` with funds held until nightly reconciliation resolves it.
2. **Fire-and-Forget, Error-Swallowing Notifications:**
   - Dispatch notifications from `PaymentProcessorService` via `void this.notifySafely(payment)`, wrapping `INotificationService.notifyPaymentStatus(...)` in a `try/catch` that swallows errors.
   - Delivery retries (up to 3 attempts before marking `UNDELIVERED`) are owned asynchronously by the Notifications module.

## Alternatives Considered & Why Rejected
1. **Unbounded retries for `UNKNOWN` payments:** Risks retry storms during prolonged biller outages and duplicates work already covered by nightly settlement files.
2. **Auto-refunding on timeout:** Violates Section 2.5 and risks financial loss if the biller actually processed the payment.
3. **Synchronous notifications inside the payment transaction:** Ties payment availability to third-party SMS/push uptime, violating Hard Case #5 and NFR-3.

## Consequences
- **Positive:** Prevents cascading failures during biller or SMS outages; keeps `PaymentProcessorService` latency unaffected by notification providers; aligns cleanly with Phase 2's event-driven/message-broker evolution for Notifications and Reconciliation.
- **Negative:** Customers whose payments stay `UNKNOWN` after 3 retries wait until nightly reconciliation for final settlement; fire-and-forget dispatch relies on the Notifications module persisting/queuing messages durably so alerts are not lost on process crash.