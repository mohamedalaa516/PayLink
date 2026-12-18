import { FraudCheckContext, FraudCheckResult } from './fraud.types';

export interface IFraudCheckHandler {
  setNext(handler: IFraudCheckHandler): IFraudCheckHandler;

  handle(
    context: FraudCheckContext,
  ): Promise<FraudCheckResult>;
}
