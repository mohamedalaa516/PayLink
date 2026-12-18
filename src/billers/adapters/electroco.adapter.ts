import { createHmac } from 'node:crypto';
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

interface ElectroCoV2TransactionResponse {
  readonly external_tx_id?: string;
  readonly account_ref?: string;
  readonly amount_piasters?: number;
  readonly tx_state?: string;
  readonly provider_ref?: string;
  readonly error_code?: string;
  readonly detail?: string;
}

interface ElectroCoV2InvoiceResponse {
  readonly account_ref: string;
  readonly subscriber_name?: string;
  readonly amount_piasters: number;
  readonly currency?: string;
  readonly due_date?: string;
  readonly error_code?: string;
  readonly detail?: string;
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
    return this.config.electroCoApiVersion === 'v2'
      ? this.sendPaymentV2(input)
      : this.sendPaymentV1(input);
  }

  async queryPaymentStatus(paymentId: string): Promise<BillerResponse> {
    return this.config.electroCoApiVersion === 'v2'
      ? this.queryPaymentStatusV2(paymentId)
      : this.queryPaymentStatusV1(paymentId);
  }

  async inquireBill(accountNumber: string): Promise<BillInquiryResult> {
    return this.config.electroCoApiVersion === 'v2'
      ? this.inquireBillV2(accountNumber)
      : this.inquireBillV1(accountNumber);
  }

  // ==================== API v2 (Renamed fields, integer piasters, HMAC-SHA256) ====================

  private async sendPaymentV2(input: SendPaymentInput): Promise<BillerResponse> {
    const amountPiasters = this.toPiasters(input.billAmount);
    const rawBody = JSON.stringify({
      external_tx_id: input.paymentId,
      account_ref: input.accountNumber,
      amount_piasters: amountPiasters,
    });
    const signature = this.signPayload(rawBody);

    try {
      const response = await this.httpClient.fetchWithTimeout(
        `${this.config.electroCoBaseUrl}/api/v2/transactions`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-ElectroCo-Signature': signature,
          },
          body: rawBody,
        },
        this.config.timeoutMs,
      );

      if (response.status >= 500) {
        return {
          outcome: 'TIMEOUT',
          reason: `ElectroCo v2 service unavailable (HTTP ${response.status})`,
        };
      }

      const data = (await response.json()) as ElectroCoV2TransactionResponse;

      if (response.ok && data.tx_state === 'PAID') {
        return {
          outcome: 'CONFIRMED',
          billerReference: data.provider_ref,
        };
      }

      return {
        outcome: 'REFUSED',
        reason: this.formatReason(
          data.error_code,
          data.detail,
          'ElectroCo v2 rejected payment',
        ),
      };
    } catch (error) {
      return this.handleTransportError(error);
    }
  }

  private async queryPaymentStatusV2(
    paymentId: string,
  ): Promise<BillerResponse> {
    const pathname = `/api/v2/transactions/${encodeURIComponent(paymentId)}`;
    const signature = this.signPayload(pathname);

    try {
      const response = await this.httpClient.fetchWithTimeout(
        `${this.config.electroCoBaseUrl}${pathname}`,
        {
          method: 'GET',
          headers: {
            'X-ElectroCo-Signature': signature,
          },
        },
        this.config.timeoutMs,
      );

      if (response.status === 404 || response.status >= 500) {
        return {
          outcome: 'TIMEOUT',
          reason: `ElectroCo v2 status unresolved (HTTP ${response.status})`,
        };
      }

      const data = (await response.json()) as ElectroCoV2TransactionResponse;

      if (response.ok && data.tx_state === 'PAID') {
        return {
          outcome: 'CONFIRMED',
          billerReference: data.provider_ref,
        };
      }

      if (data.tx_state === 'REJECTED') {
        return {
          outcome: 'REFUSED',
          reason: this.formatReason(
            data.error_code,
            data.detail,
            'ElectroCo v2 rejected payment',
          ),
        };
      }

      return {
        outcome: 'TIMEOUT',
        reason: 'ElectroCo v2 payment status still pending',
      };
    } catch (error) {
      return this.handleTransportError(error);
    }
  }

  private async inquireBillV2(
    accountNumber: string,
  ): Promise<BillInquiryResult> {
    const pathname = `/api/v2/invoices/${encodeURIComponent(accountNumber)}`;
    const signature = this.signPayload(pathname);

    try {
      const response = await this.httpClient.fetchWithTimeout(
        `${this.config.electroCoBaseUrl}${pathname}`,
        {
          method: 'GET',
          headers: {
            'X-ElectroCo-Signature': signature,
          },
        },
        this.config.timeoutMs,
      );

      const data = (await response.json()) as ElectroCoV2InvoiceResponse;

      if (response.status === 404) {
        throw new NotFoundException(
          data.detail || `ElectroCo account ${accountNumber} not found`,
        );
      }

      if (!response.ok) {
        throw new BadGatewayException(
          data.detail || `ElectroCo v2 inquiry failed (HTTP ${response.status})`,
        );
      }

      return {
        billerCode: this.billerCode,
        accountNumber: data.account_ref,
        customerName: data.subscriber_name,
        billAmount: data.amount_piasters / 100,
        currency: data.currency || 'EGP',
        ...(data.due_date ? { dueDate: data.due_date } : {}),
      };
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof BadGatewayException
      ) {
        throw error;
      }
      throw new BadGatewayException(
        `ElectroCo v2 bill inquiry failed or timed out: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
    }
  }

  // ==================== API v1 (Legacy EGP pounds, unsigned) ====================

  private async sendPaymentV1(input: SendPaymentInput): Promise<BillerResponse> {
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

  private async queryPaymentStatusV1(
    paymentId: string,
  ): Promise<BillerResponse> {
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

  private async inquireBillV1(
    accountNumber: string,
  ): Promise<BillInquiryResult> {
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

  private toPiasters(amountEgp: number): number {
    return Math.round(amountEgp * 100);
  }

  private signPayload(payload: string): string {
    return createHmac('sha256', this.config.electroCoHmacSecret)
      .update(payload, 'utf8')
      .digest('hex');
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