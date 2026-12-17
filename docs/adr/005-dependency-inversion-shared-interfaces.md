# ADR-005: Dependency Inversion via Shared Interfaces and NestJS Symbol Tokens

## Status
Accepted — 2026-12-12

## Context
PayLink is built by a 4-engineer team working in parallel on distinct modules: Accounts/Wallet & Fraud Checks, Core Payment Processing, Biller Integrations & Mock Servers, and Fees/Catalog & Async Notifications. `PaymentProcessorService` orchestrates all of these domains. Under a tight Phase 2 schedule, tight coupling to concrete services or database entities would block parallel development, hinder unit testability (NFR-6: `>= 70%` domain line coverage), and risk violating module isolation (NFR-4, Hard Case #8).

## Decision
Apply **Dependency Inversion** in `src/payments/interfaces/payment-dependencies.interfaces.ts`:
- Define explicit TypeScript contracts (`IFraudCheckService`, `IWalletLedgerService`, `IFeeCalculator`, `INotificationService`, `IBillerAdapter`, `IBillerAdapterFactory`, `IPaymentRepository`) and the `PaymentEntity` domain shape.
- Export unique NestJS `Symbol` injection tokens (`FRAUD_CHECK_SERVICE`, `WALLET_LEDGER_SERVICE`, `FEE_CALCULATOR`, `NOTIFICATION_SERVICE`, `BILLER_ADAPTER_FACTORY`, `PAYMENT_REPOSITORY`).
- Inject only these tokens into `PaymentProcessorService` using `@Inject(TOKEN)` and `import type`, keeping zero compile-time dependency on concrete module implementations or ORM layers.

## Alternatives Considered & Why Rejected
1. **Importing concrete NestJS services directly:** Blocks Core Payments until PostgreSQL migrations, wallet repositories, and biller adapters are merged, and forces heavy integration setups for basic orchestration tests.
2. **String-based NestJS injection tokens:** Prone to silent naming collisions or typos across modules compared to unique `Symbol` tokens.

## Consequences
- **Positive:** Unblocks all 4 team members to develop and merge independently; enables fast, deterministic Jest unit tests using typed mocks (`jest.Mocked<T>`); enforces clean Modular Monolith boundaries and ensures changes like ElectroCo API v2 (Hard Case #8) require zero modifications to Core Payments.
- **Negative:** Requires explicit provider bindings (`{ provide: TOKEN, useClass: ConcreteService }`) in NestJS module wiring during integration.