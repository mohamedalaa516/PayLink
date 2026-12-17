import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  NOTIFICATION_SERVICE,
  PAYMENT_REPOSITORY,
  WALLET_LEDGER_SERVICE,
  type INotificationService,
  type IPaymentRepository,
  type IWalletLedgerService,
  type PaymentEntity,
} from '../../payments/interfaces/payment-dependencies.interfaces';
import { PaymentStateMachine, PaymentStatus } from '../../payments/state-machine';
import type {
  TopUpNetCallbackPayload,
  TopUpNetCallbackResult,
} from '../interfaces/biller-integration.interfaces';

const FINAL_STATUSES = new Set<PaymentStatus>([
  PaymentStatus.COMPLETED,
  PaymentStatus.REFUNDED,
  PaymentStatus.REJECTED,
]);

@Injectable()
export class TopUpNetCallbackService {
  private readonly logger = new Logger(TopUpNetCallbackService.name);
  private readonly inFlightPayments = new Set<string>();

  constructor(
    private readonly stateMachine: PaymentStateMachine,
    @Optional()
    @Inject(PAYMENT_REPOSITORY)
    private readonly paymentRepository?: IPaymentRepository,
    @Optional()
    @Inject(WALLET_LEDGER_SERVICE)
    private readonly walletLedgerService?: IWalletLedgerService,
    @Optional()
    @Inject(NOTIFICATION_SERVICE)
    private readonly notificationService?: INotificationService,
  ) {}

  async handleCallback(
    payload: TopUpNetCallbackPayload,
  ): Promise<TopUpNetCallbackResult> {
    if (!this.paymentRepository || !this.walletLedgerService) {
      throw new ServiceUnavailableException(
        'Payment repository and wallet ledger providers are not yet wired',
      );
    }

    let payment = await this.paymentRepository.findById(payload.paymentId);
    if (!payment) {
      throw new NotFoundException(
        `Payment ${payload.paymentId} not found for TopUpNet callback`,
      );
    }

    if (
      this.inFlightPayments.has(payload.paymentId) ||
      FINAL_STATUSES.has(payment.status)
    ) {
      this.logger.warn(
        `Duplicate TopUpNet callback ignored for payment ${payment.id} (status: ${payment.status}, tx: ${payload.transactionId})`,
      );
      return {
        acknowledged: true,
        duplicate: true,
        paymentId: payment.id,
        finalStatus: payment.status,
      };
    }

    if (
      payment.status !== PaymentStatus.UNKNOWN &&
      payment.status !== PaymentStatus.SENT_TO_BILLER
    ) {
      throw new BadRequestException(
        `Payment ${payment.id} is in status ${payment.status} and cannot accept a TopUpNet callback`,
      );
    }

    this.inFlightPayments.add(payload.paymentId);
    try {
      if (payload.status === 'success') {
        payment.status = this.stateMachine.transition(
          payment.status,
          PaymentStatus.COMPLETED,
        );
        payment.billerReference =
          payload.transactionId || payment.billerReference;
        payment.nextRetryAt = null;

        await this.walletLedgerService.captureHold({
          walletId: payment.walletId,
          paymentId: payment.id,
          amount: payment.totalAmount,
          feeAmount: payment.feeAmount,
          agentId: payment.agentId,
        });

        payment = await this.paymentRepository.update(payment);
        await this.notifySafely(payment);

        return {
          acknowledged: true,
          duplicate: false,
          paymentId: payment.id,
          finalStatus: payment.status,
        };
      }

      payment.status = this.stateMachine.transition(
        payment.status,
        PaymentStatus.FAILED,
      );
      payment.failureReason =
        payload.reason || 'TopUpNet asynchronous top-up failed';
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
      await this.notifySafely(payment);

      return {
        acknowledged: true,
        duplicate: false,
        paymentId: payment.id,
        finalStatus: payment.status,
      };
    } finally {
      this.inFlightPayments.delete(payload.paymentId);
    }
  }

  private async notifySafely(payment: PaymentEntity): Promise<void> {
    if (!this.notificationService) return;
    try {
      await this.notificationService.notifyPaymentStatus({
        userId: payment.userId,
        paymentId: payment.id,
        status: payment.status,
        amount: payment.totalAmount,
        reason: payment.failureReason,
      });
    } catch (error) {
      this.logger.error(
        `Notification dispatch failed for payment ${payment.id} (payment finality preserved): ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
    }
  }
}