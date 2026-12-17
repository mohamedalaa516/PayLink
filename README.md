# PayLink
## Payments Module APIs (`src/payments/`)

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/payments` | Processes a bill payment (idempotency check, fee calculation, fraud check, two-phase wallet hold, biller call, state transitions, async notification). |
| `POST` | `/payments/:id/retry` | Retries a payment in `UNKNOWN` state against the biller (`+1m`, `+5m`, `+15m`, max 3 attempts). |

### Core Services & Contracts
- **`PaymentProcessorService`**: Main orchestrator enforcing all transitions through `PaymentStateMachine`.
- **`PaymentStateMachine`**: Enforces the 8 payment states and 9 valid transitions (State Pattern).
- **`IdempotencyService`**: Prevents duplicate charges via `(userId, idempotencyKey)` locking, canonical SHA-256 payload hashing, and 24h TTL.
- **`UnknownRetryScheduler`**: Bounded retry schedule for `UNKNOWN` payments.
- **Integration Tokens (`src/payments/interfaces/payment-dependencies.interfaces.ts`)**: `FRAUD_CHECK_SERVICE`, `WALLET_LEDGER_SERVICE`, `FEE_CALCULATOR`, `NOTIFICATION_SERVICE`, `BILLER_ADAPTER_FACTORY`, `PAYMENT_REPOSITORY`, `IDEMPOTENCY_STORE`.
- **Architecture Decision Records**: See [`docs/adr/README.md`](./docs/adr/README.md).