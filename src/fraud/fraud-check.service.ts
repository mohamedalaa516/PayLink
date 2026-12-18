import { Inject, Injectable } from '@nestjs/common';

import {
  IFraudCheckService,
  FraudValidationInput,
  FraudValidationResult,
} from '../payments/interfaces/payment-dependencies.interfaces';

import { BlockedAccountHandler } from './handler/blocked-account.handler';
import { PaymentLimitsHandler } from './handler/payment-limits.handler';
import { VelocityHandler } from './handler/velocity.handler';
import {
  FRAUD_DATA_PROVIDER,
  type IFraudDataProvider,
} from './interfaces/fraud.types';

@Injectable()
export class FraudCheckService implements IFraudCheckService {
  constructor(
    @Inject(FRAUD_DATA_PROVIDER)
    private readonly fraudDataProvider: IFraudDataProvider,
    private readonly blockedAccountHandler: BlockedAccountHandler,
    private readonly paymentLimitsHandler: PaymentLimitsHandler,
    private readonly velocityHandler: VelocityHandler,
  ) {
    // Build the Chain of Responsibility.
    this.blockedAccountHandler
      .setNext(this.paymentLimitsHandler)
      .setNext(this.velocityHandler);
  }

  async validate(
    input: FraudValidationInput,
  ): Promise<FraudValidationResult> {
    const context = {
      userId: input.userId,
      billAmount: input.billAmount,
      idempotencyKey: input.idempotencyKey,
      paymentId: input.paymentId,
    };

    return this.fraudDataProvider.runInAccountLock(
      context,
      async (manager) =>
        this.blockedAccountHandler.handle({
          ...context,
          manager,
        }),
    );
  }
}
