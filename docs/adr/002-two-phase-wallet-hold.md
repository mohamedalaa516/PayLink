# ADR-002: Two-Phase Wallet Hold for Bill Payments

## Status
Accepted — 2026-12-12

## Context
PayLink holds customer and agent funds in ledger-derived wallets (FR-5: balances are computed from immutable ledger entries, never directly overwritten). External billers exhibit variable latency and failure modes: AquaCo takes 2–4 seconds and may refuse with XML errors (Hard Case #3), ElectroCo can time out after 10 seconds (Hard Case #2), and TopUpNet confirms asynchronously via callback (FR-14). Meanwhile, concurrent payment requests from the same wallet must never produce a negative balance (Hard Case #4, NFR-1).

## Decision
Use a **Two-Phase Wallet Hold** (`holdFunds` -> `captureHold` / `releaseHold`) via `IWalletLedgerService` orchestrated by `PaymentProcessorService`:
1. **Phase 1 (Reserve):** After fraud checks pass, call `holdFunds(walletId, paymentId, totalAmount)` atomically (backed by row-level locking on the wallet) to move funds from `available` to `held` and transition `INITIATED -> FUNDS_HELD` *before* calling the biller. If funds are insufficient, transition `INITIATED -> REJECTED` without calling the biller.
2. **Phase 2 (Settle):**
   - On biller `CONFIRMED`: transition to `COMPLETED` and call `captureHold(...)` to finalize the debit, credit fee income, and record agent commission if applicable.
   - On biller `REFUSED`: transition `FAILED -> REFUNDED` and call `releaseHold(...)` to return reserved funds to `available`.
   - On biller `TIMEOUT`: transition to `UNKNOWN` and **keep funds held** until a retry, callback, or nightly reconciliation resolves the outcome.

## Alternatives Considered & Why Rejected
1. **Immediate debit before calling the biller (refund on failure):** Blurs confirmed charges with unconfirmed in-flight funds, complicates ledger accounting, and risks premature refunds on `TIMEOUT` when the biller may have actually succeeded.
2. **Debit only after biller confirmation:** Vulnerable to race conditions and double-spending under concurrent requests (violates Hard Case #4), leaving PayLink liable for bills paid to utilities without collectible wallet funds.

## Consequences
- **Positive:** Guarantees zero negative balances under concurrency, protects both customers and PayLink during `UNKNOWN` timeouts, and produces a clean, auditable ledger trail (`HOLD`, `CHARGE`, `RELEASE_HOLD`).
- **Negative:** Requires maintaining a `holds` table and coordinating hold resolution across the `UnknownRetryScheduler`, async callbacks, and nightly reconciliation.