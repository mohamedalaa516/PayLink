# Chain of Responsibility — Fraud Validation

## Pattern use in PayLink

PayLink applies the Chain of Responsibility pattern to pre-payment fraud validation. The chain is assembled in `FraudCheckService` (`src/fraud/fraud-check.service.ts`) and consists of three concrete handlers:

1. `BlockedAccountHandler` — rejects permanently or temporarily blocked accounts and clears expired temporary blocks.
2. `PaymentLimitsHandler` — enforces single-payment bounds and a daily payment limit.
3. `VelocityHandler` — counts distinct idempotency keys in a 60-second window and temporarily blocks accounts with excessive attempts.

`FraudCheckService.validate()` first calls `IFraudDataProvider.runInAccountLock(context, ...)`. The provider opens a database transaction, locks the payer account with `SELECT ... FOR UPDATE`, and then invokes the head of the chain with a `FraudCheckContext` that carries the transaction's `EntityManager`.

`AbstractFraudHandler` (`src/fraud/handler/abstract-fraud.handler.ts`) implements the shared traversal logic:

- `check(context)` is the subclass-specific rule.
- If `check` returns `passed: false`, traversal stops immediately and that result is returned.
- If it passes and a successor exists, `handle` delegates to `nextHandler.handle(context)`.
- Reaching the end of the chain returns `{ passed: true }`.

`setNext(handler)` stores the successor and returns it, which allows fluent composition. The service composes the chain in its constructor:

```ts
this.blockedAccountHandler
  .setNext(this.paymentLimitsHandler)
  .setNext(this.velocityHandler);
```

## Strengths

- **Single responsibility per rule.** Each handler owns exactly one policy and its audit side effects, so a rule can be understood and unit-tested in isolation (`src/fraud/fraud-check.spec.ts` tests each handler independently).
- **Short-circuit semantics.** A rejection immediately stops later checks, avoiding unnecessary database work and giving the caller one clear reason for rejection.
- **Open for extension.** A new rule can be added by subclassing `AbstractFraudHandler` and inserting it into the chain; `IFraudCheckHandler` keeps handlers behind a small, uniform interface.
- **Async-aware and transactional.** Handlers return promises and receive the locked account's `EntityManager`, so account status changes and audit writes can participate in the same transaction as the surrounding fraud check.
- **Consistent result contract.** Both the chain and `PaymentProcessorService` consume `FraudValidationResult` (`passed`, optional `reason`), so the orchestrator needs no knowledge of individual rules.

## Weaknesses

- **Hard-wired composition.** Chain order and membership are fixed in `FraudCheckService`'s constructor. Reordering rules or adding one at deployment time requires editing that class, which weakens the "open/closed" benefit the pattern is meant to provide.
- **Mutable shared state on singletons.** NestJS providers are singletons. `nextHandler` is mutable and set during construction; any other component holding a handler reference could rewire the chain. There is no guard against self-links or cycles, and `setNext` accepts `null` at runtime despite its type.
- **Successor knowledge inside every handler.** `AbstractFraudHandler` couples rule execution to chain traversal. A handler cannot be reused as a standalone rule without inheriting the traversal behavior, and there is no separate orchestrator/composite abstraction to inspect or validate the chain.
- **Cross-cutting concerns are duplicated.** Audit logging is implemented ad hoc inside individual handlers (`BlockedAccountHandler`, `VelocityHandler`) rather than centrally. `PaymentLimitsHandler` currently performs no auditing, so rejection reasons are not recorded uniformly. There is no shared logging, timing, or exception-handling layer that records which handler rejected a request.
- **Context contract is too loose.** `FraudCheckContext.manager` is optional. `BlockedAccountHandler` and `VelocityHandler` pass it to the data provider, but `PaymentLimitsHandler` calls `getAccountProfile(userId)` and `getDailyBillTotal(userId, start, end)` without it. Those reads therefore fall back to the default manager instead of the account-locked transaction, undermining the atomicity that `runInAccountLock` is supposed to guarantee. The same call omits the required `idempotencyKey` argument of `IFraudDataProvider.getDailyBillTotal`.
- **Policy duplication.** `PaymentLimitsHandler` derives the daily limit from the verification level alone, while `FraudAccountProfile` also exposes `Customer.dailyLimit`. Its unit test expects the `dailyLimit` override to be honored, so implementation and test expectations are inconsistent.
- **Binary outcome only.** `{ passed, reason }` cannot express intermediate outcomes such as "manual review" or "step-up verification", nor can it aggregate multiple rule failures. Every rule must be a hard allow/deny decision.
- **Complex blocked-account logic.** `BlockedAccountHandler` repeats the `blockedUntil` check for both `BLOCKED` and `ACTIVE` statuses. The behavior is intentional (an active account with a stale future block is still blocked) but the duplicated branches make the rule harder to reason about than the pattern's simple "one check per handler" story suggests.

## Recommended improvements

These are recommendations for the final report only; the audit/fraud implementation is out of scope for this change set.

1. **Compose the chain declaratively.** Register ordered handlers via a NestJS provider array or a dedicated `FraudChainFactory`, and pass an immutable list to a small `FraudChain` orchestrator. Keep `AbstractFraudHandler` responsible only for `check`.
2. **Make the transactional context mandatory.** Replace `manager?: EntityManager` with a required `manager` in `FraudCheckContext`, so TypeScript prevents a handler from silently escaping `runInAccountLock`. Pass the current `idempotencyKey` to every provider call that requires it.
3. **Centralize cross-cutting behavior.** Let the orchestrator handle auditing, timing, and exceptions for each rule, with the handler returning a structured decision (`ALLOW`, `REJECT`, `REVIEW`) plus an auditable reason code. This removes duplicated audit calls and makes rejection reasons consistent.
4. **Validate the configuration.** Reject empty chains, self-links, and cycles at startup, and emit the effective rule order in logs so production behavior is observable.
5. **Reconcile rule data with tests and the domain model.** Source limits from `Customer.dailyLimit` where present, and align `PaymentLimitsHandler` with its unit tests so the chain's documented behavior matches its actual behavior.

## Overall assessment

The Chain of Responsibility is an appropriate fit for fraud validation: rules are independent, ordered, and short-circuiting. The current implementation demonstrates the pattern faithfully and is easy to extend in source code. Its main risks are not the pattern itself but the way the chain is wired (hardcoded and mutable singletons) and the loose, optional transactional context that lets individual handlers bypass the account lock. Making composition explicit and the context mandatory would preserve the pattern's benefits while removing those inconsistencies.
