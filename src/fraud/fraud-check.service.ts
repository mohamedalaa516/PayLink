import { Injectable } from '@nestjs/common';

import {
  IFraudCheckService,
  FraudValidationInput,
  FraudValidationResult,
} from '../payments/interfaces/payment-dependencies.interfaces';

import { BlockedAccountHandler } from './handlers/blocked-account.handler';
import { PaymentLimitsHandler } from './handlers/payment-limits.handler';
import { VelocityHandler } from './handlers/velocity.handler';

@Injectable()
export class FraudCheckService implements IFraudCheckService {
  constructor(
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
    return this.blockedAccountHandler.handle({
      userId: input.userId,
      billAmount: input.billAmount,
      idempotencyKey: input.idempotencyKey,
    });
  }
}