# ADR-006: Fee Calculation Engine Using the Strategy Pattern

## Status

**Accepted** — 2026-12-18

## Context

PayLink's fee and commission system (FR-16, FR-17, FR-28) requires supporting multiple interchangeable pricing rules across biller categories without hardcoding conditional logic inside `PaymentProcessorService`.

Specifically, the platform must calculate:

1. **Fixed fee:** 2.50 EGP.
2. **Percentage fee:** 1.5% with a 1.00 EGP minimum, rounded using `ROUND_HALF_UP`.
3. **Tiered fee:** 2.00 EGP / 4.00 EGP based on a configurable threshold.
4. **Zero-fee promotion:** 0.00 EGP when active for the given timestamp, promo code, or biller.

Additionally, runtime policy switching (FR-28) must allow changing strategies without modifying payment orchestration, while agent commissions (40% of `feeAmount`, `ROUND_HALF_UP`) and reversals remain consistent.

## Decision

Implement fee calculation using the **Strategy Pattern** in `src/fees-commissions/`.

- Define an `IFeeStrategy` interface (`type`, `calculateFee(ctx: FeeStrategyContext): number`).
- Implement four concrete strategy classes, each isolating its pricing rule and rounding logic (`roundHalfUp2`):
  - `FixedFeeStrategy`
  - `PercentageFeeStrategy`
  - `TieredFeeStrategy`
  - `ZeroFeePromoStrategy`
- Expose an `@Injectable()` `FeeCalculatorService` implementing the shared `IFeeCalculator` contract.
- Maintain an `Object.freeze`-protected strategy registry (`Record<FeeStrategyType, IFeeStrategy>`).
- Give `ZeroFeePromoStrategy.isPromoActive(ctx)` explicit precedence when a promotion window is active.
- Keep 40% agent commission accrual and reversal (`COMMISSION_ACCRUED` / `COMMISSION_REVERSED`) isolated in `AgentCommissionService`.

## Alternatives Considered & Why Rejected

### 1. Inline `if/else` or `switch` blocks inside `PaymentProcessorService`

Tightly couples payment orchestration to pricing rules, violates the Open/Closed Principle, and makes runtime switching (FR-28) and isolated unit testing brittle.

### 2. Flat lookup map of pure functions

Lighter for a simple 2.50 EGP fee, but loses structured object encapsulation for stateful or conditional logic like `ZeroFeePromoStrategy.isPromoActive(ctx)` and does not satisfy the project's required Strategy Pattern architecture.

### 3. Database-driven formula expressions (`eval` / SQL expressions)

Introduces security risks, complicates `ROUND_HALF_UP` floating-point guards, and makes fast unit testing harder.

## Consequences

### Positive

- Eliminates branching inside `PaymentProcessorService`.
- Follows the Open/Closed Principle: adding a new fee rule only requires a new `IFeeStrategy` class.
- Makes runtime switching (FR-28) and deterministic unit testing straightforward (`fees-commissions.spec.ts`).

### Negative

- Introduces minor boilerplate (four concrete strategy classes).
- Requires a shared `FeeStrategyContext` where fields such as `tierThresholdAmount` or `activePromotion` may remain unused in simpler strategies like `FixedFeeStrategy`.
- Requires explicit precedence handling when `ZeroFeePromoStrategy` overlaps with another active strategy.
