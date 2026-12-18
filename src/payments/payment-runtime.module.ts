import { Global, Module } from '@nestjs/common';
import {
  FRAUD_CHECK_SERVICE,
  PAYMENT_REPOSITORY,
  WALLET_LEDGER_SERVICE,
  type CreatePaymentInput,
  type FraudValidationInput,
  type FraudValidationResult,
  type HoldFundsInput,
  type HoldFundsResult,
  type IFraudCheckService,
  type IPaymentRepository,
  type IWalletLedgerService,
  type PaymentEntity,
} from './interfaces/payment-dependencies.interfaces';

export interface TimestampedPaymentRecord extends PaymentEntity {
  readonly createdAt: Date;
}

export class SharedInMemoryPaymentRepository implements IPaymentRepository {
  private seq = 1;
  private readonly store = new Map<string, TimestampedPaymentRecord>();

  async create(input: CreatePaymentInput): Promise<TimestampedPaymentRecord> {
    const entity: TimestampedPaymentRecord = {
      ...input,
      id: `PAY-${this.seq++}`,
      createdAt: new Date(),
    };
    this.store.set(entity.id, { ...entity });
    return { ...entity };
  }

  async findById(id: string): Promise<TimestampedPaymentRecord | null> {
    const found = this.store.get(id);
    return found ? { ...found } : null;
  }

  async update(payment: PaymentEntity): Promise<TimestampedPaymentRecord> {
    const existing = this.store.get(payment.id);
    const updated: TimestampedPaymentRecord = {
      ...payment,
      createdAt: existing?.createdAt ?? new Date(),
    };
    this.store.set(payment.id, { ...updated });
    return { ...updated };
  }

  async findAll(): Promise<ReadonlyArray<TimestampedPaymentRecord>> {
    return Array.from(this.store.values()).map((p) => ({ ...p }));
  }

  async findAllForReport(): Promise<ReadonlyArray<TimestampedPaymentRecord>> {
    return this.findAll();
  }
}

class RuntimeWalletLedgerService implements IWalletLedgerService {
  async holdFunds(input: HoldFundsInput): Promise<HoldFundsResult> {
    if (!Number.isFinite(input.amount) || input.amount <= 0) {
      return { success: false, reason: 'Invalid hold amount' };
    }
    return { success: true };
  }

  async captureHold(): Promise<void> {}

  async releaseHold(): Promise<void> {}
}

class RuntimeFraudCheckService implements IFraudCheckService {
  async validate(input: FraudValidationInput): Promise<FraudValidationResult> {
    if (input.billAmount < 5) {
      return { passed: false, reason: 'Bill amount is below 5.00 EGP minimum' };
    }
    if (input.billAmount > 10000) {
      return {
        passed: false,
        reason: 'Bill amount exceeds 10,000.00 EGP single-payment maximum',
      };
    }
    return { passed: true };
  }
}

@Global()
@Module({
  providers: [
    { provide: PAYMENT_REPOSITORY, useClass: SharedInMemoryPaymentRepository },
    { provide: WALLET_LEDGER_SERVICE, useClass: RuntimeWalletLedgerService },
    { provide: FRAUD_CHECK_SERVICE, useClass: RuntimeFraudCheckService },
  ],
  exports: [PAYMENT_REPOSITORY, WALLET_LEDGER_SERVICE, FRAUD_CHECK_SERVICE],
})
export class PaymentRuntimeModule {}
