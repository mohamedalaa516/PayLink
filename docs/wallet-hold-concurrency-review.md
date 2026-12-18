# Wallet Hold and Concurrency Review

Scope reviewed: `src/wallet/hold.service.ts`, `wallet.service.ts`, `ledger.service.ts`, `interfaces/wallet-ledger.interface.ts`, `wallet.controller.ts`, the wallet/hold/ledger entities, and ADR-002. No business logic in these files was rewritten.

## Verified design decisions

- **Ledger-derived balances.** `LedgerService.calculateBalances()` derives settled, held, and available balances from immutable `ledger_entries` rows using exact `decimal.js` arithmetic; no wallet balance column is overwritten.
- **Pessimistic wallet lock.** `WalletService.lockWalletsInOrder()` applies `SELECT ... FOR UPDATE` and sorts ids with `BigInt` comparison before locking. Multi-wallet operations (capture with fee/commission) therefore acquire wallet rows in one deterministic order, avoiding deadlock from opposite lock orders.
- **Documented lock order.** `HoldService` consistently locks wallets, then the payment row, then the hold row (`holdFunds`, `captureHold`, `releaseHold`).
- **Transaction boundaries.** `runInTransaction()` either reuses the caller's `EntityManager` or opens `DataSource.transaction()`. The new PostgreSQL test uses the first form to place two holds inside two explicitly overlapping transactions.
- **Duplicate prevention.** `holdFunds` checks for an existing hold for the payment id while holding locks, `holds.payment_id` is unique, `captureHold`/`releaseHold` reject already-captured/released holds, and the ledger has a unique index on `(wallet_id, type, reference_type, reference_id)` for non-adjustment entries.
- **Rollback behavior.** Validation failures and exceptions propagate out of the transaction callback, so partial holds/ledger rows are rolled back together.
- **Concurrency proof.** `src/wallet/wallet-concurrency.postgres.integration.spec.ts` runs twice against real PostgreSQL with two distinct backend connections and a synchronization barrier. Both runs produced exactly one successful hold, one "Insufficient available balance" failure, one `ACTIVE` hold, one `HOLD` debit entry, and final balances of `20.0000` available / `80.0000` held / `100.0000` settled. No negative balance was observed.

## Assessment

No confirmed defect was found in the Wallet scope, so no wallet business logic was changed. The implementation's correctness under Hard Case #4 depends on the row lock plus ledger recheck inside the same transaction; the integration test exercises exactly that path.

Observed properties worth keeping in mind (not defects):

- Correctness is application-enforced; there is no database check constraint that independently rejects a negative derived balance.
- `FOR UPDATE` has no explicit wait timeout; contention blocks until the row lock is released. Deterministic ordering prevents deadlock but not waiting.
- `captureHold` reads the system/agent wallet before acquiring its row lock, but only the id is used; the actual lock is taken through `lockWalletsInOrder`.

## Integration issue (documentation only — no Payment code changed)

`PaymentProcessorService` (`src/payments/processor/payment-processor.service.ts`) calls the wallet ledger with the `IWalletLedgerService` contract from `src/payments/interfaces/payment-dependencies.interfaces.ts`:

- `holdFunds({ walletId, paymentId, amount: number })`
- `captureHold({ walletId, paymentId, amount: number, feeAmount: number, agentId? })`
- `releaseHold({ walletId, paymentId, amount: number, reason? })`

`HoldService` implements the different wallet-local contract in `src/wallet/interfaces/wallet-ledger.interface.ts`:

- `holdFunds({ walletId, paymentId, totalAmount: string, tx? })`
- `captureHold({ walletId, paymentId, billAmount: string, feeAmount: string, agentId?, tx? })`
- `releaseHold({ walletId, paymentId, totalAmount: string, tx? })`

There is no adapter binding these contracts in the current module wiring, and the processor's token is a `Symbol` while `WalletModule` exports a string token of the same name. As a result, the processor cannot currently drive the real `HoldService` end-to-end; existing processor tests use in-memory stubs instead. This is recorded here as an integration issue for the team that owns the Payment workflow. Per the task constraints, neither `PaymentProcessorService` nor any Payment module/workflow was modified.
