import {
  FraudCheckContext,
  FraudCheckResult,
} from '../interfaces/fraud.types';

import { IFraudCheckHandler } from '../interfaces/fraud-check.handler';

export abstract class AbstractFraudHandler
  implements IFraudCheckHandler
{
  private nextHandler: IFraudCheckHandler | null = null;

  setNext(handler: IFraudCheckHandler): IFraudCheckHandler {
    this.nextHandler = handler;
    return handler;
  }

  async handle(
    context: FraudCheckContext,
  ): Promise<FraudCheckResult> {
    const result = await this.check(context);

    if (!result.passed) {
      return result;
    }

    if (this.nextHandler) {
      return this.nextHandler.handle(context);
    }

    return { passed: true };
  }

  protected abstract check(
    context: FraudCheckContext,
  ): Promise<FraudCheckResult>;
}