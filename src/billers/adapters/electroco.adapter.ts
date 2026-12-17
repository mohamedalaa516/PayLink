import {
  BadGatewayException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import type {
  BillerResponse,
  SendPaymentInput,
} from '../../payments/interfaces/payment-dependencies.interfaces';
import { BILLER_CONFIG, type BillerConfig } from '../config/biller.config';
import { BillerHttpClient } from '../http/biller-http.client';
import type {
  BillInquiryResult,
  IExtendedBillerAdapter,
} from '../interfaces/biller-integration.interfaces';

interface ElectroCoV1PaymentResponse {
  readonly paymentId?: string;
  readonly status?: string;
  readonly billerReference?: string;
  readonly errorCode?: string;
  readonly message?: string;
}

interface ElectroCoV1BillResponse {
  readonly meterNumber: string;
  readonly customerName?: string;
  readonly amount: number;
  readonly currency?: string;
  readonly dueDate?: string;
  readonly errorCode?: string;
  readonly message?: string;
}

@Injectable()
export class ElectroCoAdapter implements IExtendedBillerAdapter {
  readonly billerCode = 'ELECTROCO';
  private readonly httpClient: BillerHttpClient;

  constructor(
    @Inject(BILLER_CONFIG) private readonly config: BillerConfig,
    @Optional() httpClient?: BillerHttpClient,
  ) {
    this.httpClient = httpClient ?? new BillerHttpClient();
  }

  async sendPayment(input: SendPaymentInput): Promise<BillerResponse> {
    try {
      const response = await this.httpClient.fetchWithTimeout(
        `${this.config.electroCoBaseUrl}/api/v1/payments`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            paymentId: input.paymentId,
            meterNumber: input.accountNumber,
            amount: input.billAmount,
          }),
        },
        this.config.timeoutMs,
      );

      if (response.status >= 500) {
        return {
          outcome: 'TIMEOUT',
          reason: `ElectroCo service unavailable (HTTP ${response.status})`,
        };
      }

      const data = (await response.json()) as ElectroCoV1PaymentResponse;

      if (response.ok && data.status === 'CONFIRMED') {
        return {
          outcome: 'CONFIRMED',
          billerReference: data.billerReference,
        };
      }

      return {
        outcome: 'REFUSED',
        reason: this.formatReason(
          data.errorCode,
          data.message,
          'ElectroCo refused payment',
        ),
      };
    } catch (error) {
      return this.handleTransportError(error);
    }
  }

  async queryPaymentStatus(paymentId: string): Promise<BillerResponse> {
    try {
      const response = await this.httpClient.fetchWithTimeout(
        `${this.config.electroCoBaseUrl}/api/v1/payments/${encodeURIComponent(paymentId)}`,
        { method: 'GET' },
        this.config.timeoutMs,
      );

      if (response.status === 404 || response.status >= 500) {
        return {
          outcome: 'TIMEOUT',
          reason: `ElectroCo status unresolved (HTTP ${response.status})`,
        };
      }

      const data = (await response.json()) as ElectroCoV1PaymentResponse;

      if (response.ok && data.status === 'CONFIRMED') {
        return {
          outcome: 'CONFIRMED',
          billerReference: data.billerReference,
        };
      }

      if (data.status === 'REFUSED') {
        return {
          outcome: 'REFUSED',
          reason: this.formatReason(
            data.errorCode,
            data.message,
            'ElectroCo refused payment',
          ),
        };
      }

      return {
        outcome: 'TIMEOUT',
        reason: 'ElectroCo payment status still pending',
      };
    } catch (error) {
      return this.handleTransportError(error);
    }
  }

  async inquireBill(accountNumber: string): Promise<BillInquiryResult> {
    try {
      const response = await this.httpClient.fetchWithTimeout(
        `${this.config.electroCoBaseUrl}/api/v1/bills/${encodeURIComponent(accountNumber)}`,
        { method: 'GET' },
        this.config.timeoutMs,
      );

      const data = (await response.json()) as ElectroCoV1BillResponse;

      if (response.status === 404) {
        throw new NotFoundException(
          data.message || `ElectroCo meter ${accountNumber} not found`,
        );
      }

      if (!response.ok) {
        throw new BadGatewayException(
          data.message || `ElectroCo inquiry failed (HTTP ${response.status})`,
        );
      }

      return {
        billerCode: this.billerCode,
        accountNumber: data.meterNumber,
        customerName: data.customerName,
        billAmount: Math.round(data.amount * 100) / 100,
        currency: data.currency || 'EGP',
        ...(data.dueDate ? { dueDate: data.dueDate } : {}),
      };
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof BadGatewayException
      ) {
        throw error;
      }
      throw new BadGatewayException(
        `ElectroCo bill inquiry failed or timed out: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
    }
  }

  private formatReason(
    errorCode?: string,
    message?: string,
    fallback = 'Biller refused payment',
  ): string {
    if (errorCode && message) return `${errorCode}: ${message}`;
    return errorCode || message || fallback;
  }

  private handleTransportError(error: unknown): BillerResponse {
    if (this.httpClient.isAbortError(error)) {
      return {
        outcome: 'TIMEOUT',
        reason: `ElectroCo request timed out after ${this.config.timeoutMs}ms`,
      };
    }
    return {
      outcome: 'TIMEOUT',
      reason: `ElectroCo transport error: ${error instanceof Error ? error.message : 'Unknown error'}`,
    };
  }
}