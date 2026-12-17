# ADR-001: Payment State Machine Using the State Pattern

## Status
Accepted — 2026-12-12

## Context
PayLink's payment lifecycle (Section 2.5, FR-11) defines exactly **8 states** (`INITIATED`, `FUNDS_HELD`, `SENT_TO_BILLER`, `COMPLETED`, `FAILED`, `UNKNOWN`, `REJECTED`, `REFUNDED`) and **9 legal transitions**. Three states (`COMPLETED`, `REJECTED`, `REFUNDED`) are strictly final, and jumping directly from `UNKNOWN` to `REFUNDED` is forbidden because money must never be released until the biller confirms non-receipt or nightly reconciliation runs. Post-completion refunds (FR-27, Decision D6) are modeled as a separate `RefundRequest` entity rather than mutating `COMPLETED`.

## Decision
Implement the lifecycle using the **State Pattern** in `src/payments/state-machine/`:
- Define a `PaymentState` interface (`status`, `canTransitionTo`, `getAllowedTransitions`, `isFinal`).
- Implement 8 concrete state classes extending `BasePaymentState`, each encapsulating its own `ReadonlySet<PaymentStatus>` of legal next states.
- Expose an `@Injectable() PaymentStateMachine` holding an `Object.freeze`-protected state map and throwing a typed `InvalidStateTransitionError(from, to)` on any illegal transition.
- Route every status change in `PaymentProcessorService` through `stateMachine.transition(current, next)`.

## Alternatives Considered & Why Rejected
1. **Scattered `if/else` or `switch` checks across services:** High risk of inconsistent validation, duplicated rules, and accidentally allowing forbidden jumps (e.g., `UNKNOWN -> REFUNDED` or mutating `COMPLETED`).
2. **Flat static transition map without state objects:** Simpler initially, but lacks polymorphic encapsulation (`isFinal()`, `getAllowedTransitions()`, future state hooks) and does not satisfy the project's required State Pattern architecture.
3. **Database triggers / `CHECK` constraints only:** Leaks domain logic into SQL, makes fast isolated unit testing harder, and surfaces opaque DB errors instead of explicit domain exceptions.

## Consequences
- **Positive:** Single source of truth for payment lifecycle rules; 100% unit-testable in isolation (all 9 valid transitions, all final-state exits, step-skipping, and self-transitions verified in `payment-state-machine.spec.ts`); impossible to silently bypass legal transitions.
- **Negative:** Adds minor boilerplate (8 small concrete state classes) compared to a flat map.