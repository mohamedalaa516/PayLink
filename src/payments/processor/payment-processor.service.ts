import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { IdempotencyService } from '../idempotency';
import {
  BILLER_ADAPTER_FACTORY,
  FEE_CALCULATOR,
  FRAUD_CHECK_SERVICE,
  NOTIFICATION_SERVICE,
  PAYMENT_REPOSITORY,
  WALLET_LEDGER_SERVICE,
  type IBillerAdapterFactory,
  type IFeeCalculator,
  type IFraudCheckService,
  type INotificationService,
  type IPaymentRepository,
  type IWalletLedgerService,
  type PaymentEntity,
} from '../interfaces/payment-dependencies.interfaces';
import { UnknownRetryScheduler } from '../retry';
import { PaymentStateMachine, PaymentStatus } from '../state-machine';

export interface ProcessPaymentDto {
  readonly userId: string;
  readonly walletId: string;
  readonly idempotencyKey: string;
  readonly billerCode: string;
  readonly billerCategory: string;
  readonly accountNumber: string;
  readonly billAmount: number;
  readonly promoCode?: string;
  readonly agentId?: string;
}

@Injectable()
export class PaymentProcessorService {
  constructor(
    private readonly stateMachine: PaymentStateMachine,
    private readonly idempotencyService: IdempotencyService,
    private readonly retryScheduler: UnknownRetryScheduler,
    @Inject(FRAUD_CHECK_SERVICE)
    private readonly fraudCheckService: IFraudCheckService,
    @Inject(WALLET_LEDGER_SERVICE)
    private readonly walletLedgerService: IWalletLedgerService,
    @Inject(FEE_CALCULATOR)
    private readonly feeCalculator: IFeeCalculator,
    @Inject(NOTIFICATION_SERVICE)
    private readonly notificationService: INotificationService,
    @Inject(BILLER_ADAPTER_FACTORY)
    private readonly billerAdapterFactory: IBillerAdapterFactory,
    @Inject(PAYMENT_REPOSITORY)
    private readonly paymentRepository: IPaymentRepository,
  ) {}

  async processPayment(dto: ProcessPaymentDto): Promise<PaymentEntity> {
    const idempotencyResult =
      await this.idempotencyService.checkOrLock<PaymentEntity>(
        dto.userId,
        dto.idempotencyKey,
        dto,
      );

    if (idempotencyResult.status === 'CACHED') {
      return idempotencyResult.response;
    }

    try {
      const { feeAmount, totalAmount } = this.feeCalculator.calculate({
        billerCategory: dto.billerCategory,
        billAmount: dto.billAmount,
        promoCode: dto.promoCode,
      });

      let payment = await this.paymentRepository.create({
        userId: dto.userId,
        walletId: dto.walletId,
        billerCode: dto.billerCode,
        billerCategory: dto.billerCategory,
        accountNumber: dto.accountNumber,
        billAmount: dto.billAmount,
        feeAmount,
        totalAmount,
        status: PaymentStatus.INITIATED,
        retryCount: 0,
        nextRetryAt: null,
        agentId: dto.agentId,
        idempotencyKey: dto.idempotencyKey,
      });

      const fraudResult = await this.fraudCheckService.validate({
        userId: dto.userId,
        billAmount: dto.billAmount,
        idempotencyKey: dto.idempotencyKey,
        paymentId: payment.id,
      });

      if (!fraudResult.passed) {
        payment = await this.rejectPayment(
          payment,
          fraudResult.reason ?? 'Fraud check failed',
          dto.userId,
          dto.idempotencyKey,
        );
        return payment;
      }

      const holdResult = await this.walletLedgerService.holdFunds({
        walletId: dto.walletId,
        paymentId: payment.id,
        amount: totalAmount,
      });

      if (!holdResult.success) {
        payment = await this.rejectPayment(
          payment,
          holdResult.reason ?? 'Insufficient funds',
          dto.userId,
          dto.idempotencyKey,
        );
        return payment;
      }

      payment.status = this.stateMachine.transition(
        payment.status,
        PaymentStatus.FUNDS_HELD,
      );
      payment = await this.paymentRepository.update(payment);

      payment.status = this.stateMachine.transition(
        payment.status,
        PaymentStatus.SENT_TO_BILLER,
      );
      payment = await this.paymentRepository.update(payment);

      const adapter = this.billerAdapterFactory.getAdapter(dto.billerCode);
      const billerResponse = await adapter.sendPayment({
        paymentId: payment.id,
        accountNumber: dto.accountNumber,
        billAmount: dto.billAmount,
      });

      if (billerResponse.outcome === 'CONFIRMED') {
        payment.status = this.stateMachine.transition(
          payment.status,
          PaymentStatus.COMPLETED,
        );
        payment.billerReference = billerResponse.billerReference;

        await this.walletLedgerService.captureHold({
          walletId: payment.walletId,
          paymentId: payment.id,
          amount: payment.totalAmount,
          feeAmount: payment.feeAmount,
          agentId: payment.agentId,
        });

        payment = await this.paymentRepository.update(payment);
      } else if (billerResponse.outcome === 'REFUSED') {
        payment.status = this.stateMachine.transition(
          payment.status,
          PaymentStatus.FAILED,
        );
        payment.failureReason = billerResponse.reason ?? 'Biller refused';

        await this.walletLedgerService.releaseHold({
          walletId: payment.walletId,
          paymentId: payment.id,
          amount: payment.totalAmount,
          reason: payment.failureReason,
        });

        payment.status = this.stateMachine.transition(
          payment.status,
          PaymentStatus.REFUNDED,
        );
        payment = await this.paymentRepository.update(payment);
      } else {
        payment.status = this.stateMachine.transition(
          payment.status,
          PaymentStatus.UNKNOWN,
        );
        payment.nextRetryAt = this.retryScheduler.getNextRetryAt(0);
        payment = await this.paymentRepository.update(payment);
      }

      await this.idempotencyService.markCompleted(
        dto.userId,
        dto.idempotencyKey,
        payment,
      );

      void this.notifySafely(payment);

      return payment;
    } catch (error) {
      await this.idempotencyService.releaseOnFailure(
        dto.userId,
        dto.idempotencyKey,
      );
      throw error;
    }
  }

  async retryUnknownPayment(paymentId: string): Promise<PaymentEntity> {
    let payment = await this.paymentRepository.findById(paymentId);

    if (!payment) {
      throw new NotFoundException(`Payment ${paymentId} not found`);
    }

    if (payment.status !== PaymentStatus.UNKNOWN) {
      throw new BadRequestException(
        `Payment ${paymentId} is in status ${payment.status}, expected UNKNOWN`,
      );
    }

    if (!this.retryScheduler.shouldRetry(payment.retryCount)) {
      return payment;
    }

    const adapter = this.billerAdapterFactory.getAdapter(payment.billerCode);
    const billerResponse = await adapter.queryPaymentStatus(payment.id);

    if (billerResponse.outcome === 'CONFIRMED') {
      payment.status = this.stateMachine.transition(
        payment.status,
        PaymentStatus.COMPLETED,
      );
      payment.billerReference = billerResponse.billerReference;
      payment.nextRetryAt = null;

      await this.walletLedgerService.captureHold({
        walletId: payment.walletId,
        paymentId: payment.id,
        amount: payment.totalAmount,
        feeAmount: payment.feeAmount,
        agentId: payment.agentId,
      });

      payment = await this.paymentRepository.update(payment);
      void this.notifySafely(payment);
      return payment;
    }

    if (billerResponse.outcome === 'REFUSED') {
      payment.status = this.stateMachine.transition(
        payment.status,
        PaymentStatus.FAILED,
      );
      payment.failureReason = billerResponse.reason ?? 'Biller refused';
      payment.nextRetryAt = null;

      await this.walletLedgerService.releaseHold({
        walletId: payment.walletId,
        paymentId: payment.id,
        amount: payment.totalAmount,
        reason: payment.failureReason,
      });

      payment.status = this.stateMachine.transition(
        payment.status,
        PaymentStatus.REFUNDED,
      );
      payment = await this.paymentRepository.update(payment);
      void this.notifySafely(payment);
      return payment;
    }

    const newRetryCount = payment.retryCount + 1;
    payment.retryCount = newRetryCount;
    payment.nextRetryAt = this.retryScheduler.getNextRetryAt(newRetryCount);
    return this.paymentRepository.update(payment);
  }

  private async rejectPayment(
    payment: PaymentEntity,
    reason: string,
    userId: string,
    idempotencyKey: string,
  ): Promise<PaymentEntity> {
    payment.status = this.stateMachine.transition(
      payment.status,
      PaymentStatus.REJECTED,
    );
    payment.failureReason = reason;

    const updated = await this.paymentRepository.update(payment);
    await this.idempotencyService.markCompleted(userId, idempotencyKey, updated);
    void this.notifySafely(updated);
    return updated;
  }

  private async notifySafely(payment: PaymentEntity): Promise<void> {
    try {
      await this.notificationService.notifyPaymentStatus({
        userId: payment.userId,
        paymentId: payment.id,
        status: payment.status,
        amount: payment.totalAmount,
        reason: payment.failureReason,
      });
    } catch {
      // Notification failures must never fail or roll back a payment (Hard Case #5 / FR-22)
    }
  }
}
