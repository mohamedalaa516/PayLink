# PayLink
## Payments Module APIs (`src/payments/`) (Ali)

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
## Biller Integration, Health & Mock Biller APIs (Basel)

### PayLink App Endpoints (`http://localhost:3000`)

| Method | Endpoint | Purpose | Request / Query Params | Example Response |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/health` | Service liveness check (used by Docker & CI/CD deploy/rollback) | None | `{ "status": "ok", "service": "paylink", "timestamp": "...", "uptimeSeconds": 25 }` |
| `GET` | `/billers/:billerCode/inquiry` | Bill inquiry + exact fee preview (`FR-8`) across `ELECTROCO`, `AQUACO`, `TOPUPNET` | Query: `accountNumber` (required), `amount` (optional, for prepaid TopUpNet), `promoCode` (optional) | `{ "billerCode": "ELECTROCO", "accountNumber": "123456", "billAmount": 350, "feeAmount": 2.5, "totalAmount": 352.5, "currency": "EGP" }` |
| `POST` | `/billers/topupnet/callback` | Async completion/failure webhook for TopUpNet with duplicate deduplication (`FR-14`, Hard Case #6) | JSON Body: `{ "paymentId", "transactionId", "status": "success" \| "failed", "reason"?, "timestamp"? }` | `{ "acknowledged": true, "duplicate": false, "paymentId": "PAY-1", "finalStatus": "Completed" }` |

### Standalone Mock Biller APIs (Docker Compose)

All three mock containers expose `GET /health`, `GET /_fault`, `POST /_fault`, and `POST /_fault/reset` for fault-injection testing (e.g., 12s timeout for Hard Case #2, refusals for Hard Case #3, duplicate callbacks for Hard Case #6).

| Service | Base URL | Protocol | Key Endpoints / Operations | Seeded Test Accounts |
| :--- | :--- | :--- | :--- | :--- |
| **ElectroCo** | `http://localhost:4001` | REST/JSON (v1 & HMAC-SHA256 v2 in piasters) | **v1:** `GET /api/v1/bills/:meterNumber`, `POST /api/v1/payments`, `GET /api/v1/payments/:paymentId`<br>**v2 (active):** `GET /api/v2/invoices/:accountRef`, `POST /api/v2/transactions`, `GET /api/v2/transactions/:externalTxId` (requires `X-ElectroCo-Signature` header) | `123456` (`350.00 EGP`), `654321` (`500.00 EGP`), `111111` (`120.50 EGP`) |
| **AquaCo** | `http://localhost:4002` | SOAP/XML over HTTP (2–4s delay) | `POST /soap` with `<BillInquiryRequest>`, `<SubmitWaterPaymentRequest>` (rejects amounts above due bill with `ERR_AMOUNT_EXCEEDED`), or `<PaymentStatusRequest>` | `WTR-1001` (`200.00 EGP`), `WTR-1002` (`150.00 EGP`), `WTR-1003` (`350.00 EGP`) |
| **TopUpNet** | `http://localhost:4003` | Async REST/JSON + Callback | `GET /api/v1/accounts/:phoneNumber`, `POST /api/v1/topups` (replies `202 accepted`, then POSTs callback), `GET /api/v1/topups/:paymentId`, `POST /_fault/trigger-callback` | Any 10–15 digit phone (e.g., `01012345678`); `00000000000` fails |
