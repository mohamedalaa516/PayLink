import {
  BadGatewayException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  BillerResponse,
  SendPaymentInput,
} from '../../payments/interfaces/payment-dependencies.interfaces';
import { BILLER_CONFIG, type BillerConfig } from '../config/biller.config';
import type {
  BillInquiryResult,
  IExtendedBillerAdapter,
} from '../interfaces/biller-integration.interfaces';

interface TopUpNetPaymentResponse {
  readonly paymentId?: string;
  readonly transactionId?: string;
  readonly status?: string;
  readonly errorCode?: string;
  readonly reason?: string;
  readonly message?: string;
}

interface TopUpNetAccountResponse {
  readonly phoneNumber?: string;
  readonly operator?: string;
  readonly status?: string;
  readonly currency?: string;
  readonly errorCode?: string;
  readonly message?: string;
}

@Injectable()
export class TopUpNetAdapter implements IExtendedBillerAdapter {
  readonly billerCode = 'TOPUPNET';

  constructor(
    @Inject(BILLER_CONFIG) private readonly config: BillerConfig,
  ) {}

  async sendPayment(input: SendPaymentInput): Promise<BillerResponse> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.config.timeoutMs);

    try {
      const response = await fetch(
        `${this.config.topUpNetBaseUrl}/api/v1/topups`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            paymentId: input.paymentId,
            phoneNumber: input.accountNumber,
            amount: input.billAmount,
            callbackUrl: `${this.config.callbackBaseUrl}/billers/topupnet/callback`,
          }),
          signal: controller.signal,
        },
      );

      if (response.status >= 500) {
        return {
          outcome: 'TIMEOUT',
          reason: `TopUpNet service unavailable (HTTP ${response.status})`,
        };
      }

      const data = (await response.json()) as TopUpNetPaymentResponse;

      if (data.status === 'accepted') {
        return {
          outcome: 'TIMEOUT',
          billerReference: data.transactionId,
          reason: 'TopUpNet accepted payment; awaiting asynchronous callback',
        };
      }

      if (response.ok && data.status === 'success') {
        return {
          outcome: 'CONFIRMED',
          billerReference: data.transactionId,
        };
      }

      const detail = data.reason || data.message;
      const reason =
        data.errorCode && detail
          ? `${data.errorCode}: ${detail}`
          : data.errorCode || detail || 'TopUpNet refused payment';

      return {
        outcome: 'REFUSED',
        reason,
      };
    } catch (error) {
      return this.handleTransportError(error);
    } finally {
      clearTimeout(timer);
    }
  }

  async queryPaymentStatus(paymentId: string): Promise<BillerResponse> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.config.timeoutMs);

    try {
      const response = await fetch(
        `${this.config.topUpNetBaseUrl}/api/v1/topups/${encodeURIComponent(paymentId)}`,
        {
          method: 'GET',
          signal: controller.signal,
        },
      );

      if (response.status === 404 || response.status >= 500) {
        return {
          outcome: 'TIMEOUT',
          reason: `TopUpNet status unresolved (HTTP ${response.status})`,
        };
      }

      const data = (await response.json()) as TopUpNetPaymentResponse;

      if (data.status === 'success') {
        return {
          outcome: 'CONFIRMED',
          billerReference: data.transactionId,
        };
      }

      if (data.status === 'failed') {
        return {
          outcome: 'REFUSED',
          reason: data.reason || data.message || 'TopUpNet top-up failed',
        };
      }

      return {
        outcome: 'TIMEOUT',
        billerReference: data.transactionId,
        reason: 'TopUpNet payment still pending callback',
      };
    } catch (error) {
      return this.handleTransportError(error);
    } finally {
      clearTimeout(timer);
    }
  }

  async inquireBill(accountNumber: string): Promise<BillInquiryResult> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.config.timeoutMs);

    try {
      const response = await fetch(
        `${this.config.topUpNetBaseUrl}/api/v1/accounts/${encodeURIComponent(accountNumber)}`,
        {
          method: 'GET',
          signal: controller.signal,
        },
      );

      const data = (await response.json()) as TopUpNetAccountResponse;

      if (response.status === 404) {
        throw new NotFoundException(
          data.message || `TopUpNet mobile number ${accountNumber} not found`,
        );
      }

      if (!response.ok) {
        throw new BadGatewayException(
          data.message || `TopUpNet inquiry failed (HTTP ${response.status})`,
        );
      }

      return {
        billerCode: this.billerCode,
        accountNumber: data.phoneNumber || accountNumber,
        customerName: 'TopUpNet Prepaid',
        billAmount: 0,
        currency: data.currency || 'EGP',
      };
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof BadGatewayException
      ) {
        throw error;
      }
      throw new BadGatewayException(
        `TopUpNet inquiry failed or timed out: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
    } finally {
      clearTimeout(timer);
    }
  }

  private handleTransportError(error: unknown): BillerResponse {
    if (error instanceof Error && error.name === 'AbortError') {
      return {
        outcome: 'TIMEOUT',
        reason: `TopUpNet request timed out after ${this.config.timeoutMs}ms`,
      };
    }
    return {
      outcome: 'TIMEOUT',
      reason: `TopUpNet transport error: ${error instanceof Error ? error.message : 'Unknown error'}`,
    };
  }
}