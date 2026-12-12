# Architecture Decision Records (ADRs)

This directory tracks key architectural decisions made for the **PayLink** payment processing backend (`NestJS 12`, `TypeScript 6`, `PostgreSQL`).

| ADR | Title | Status | Date | Summary |
| :--- | :--- | :--- | :--- | :--- |
| [ADR-001](./001-payment-state-machine.md) | Payment State Machine (State Pattern) | Accepted | 2026-12-12 | Enforces the 8 payment states and 9 valid transitions via concrete State Pattern classes. |
| [ADR-002](./002-two-phase-wallet-hold.md) | Two-Phase Wallet Hold | Accepted | 2026-12-12 | Reserves funds via `holdFunds` before calling billers, then settles via `captureHold` or `releaseHold`. |
| [ADR-003](./003-idempotency-key-design.md) | Idempotency Key Design | Accepted | 2026-12-12 | Prevents duplicate charges using `(userId, key)` locks, canonical SHA-256 payload hashes, 24h TTL, and `409 Conflict`. |
| [ADR-004](./004-unknown-payment-retry-and-async-notifications.md) | Unknown Payment Retries & Async Notifications | Accepted | 2026-12-12 | Uses bounded retries (`+1m`, `+5m`, `+15m`, max 3) for `UNKNOWN` payments and error-isolated fire-and-forget notifications. |
| [ADR-005](./005-dependency-inversion-shared-interfaces.md) | Dependency Inversion via Shared Interfaces & Symbol Tokens | Accepted | 2026-12-12 | Decouples `PaymentProcessorService` from concrete modules using TypeScript interfaces and NestJS `Symbol` tokens. |