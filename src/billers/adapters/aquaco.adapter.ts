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

@Injectable()
export class AquaCoAdapter implements IExtendedBillerAdapter {
  readonly billerCode = 'AQUACO';

  constructor(
    @Inject(BILLER_CONFIG) private readonly config: BillerConfig,
  ) {}

  async sendPayment(input: SendPaymentInput): Promise<BillerResponse> {
    const soapBody = this.wrapSoapEnvelope(
      `<SubmitWaterPaymentRequest>` +
        `<ClientTxRef>${this.escapeXml(input.paymentId)}</ClientTxRef>` +
        `<SubscriberCode>${this.escapeXml(input.accountNumber)}</SubscriberCode>` +
        `<PaidValueEGP>${input.billAmount.toFixed(2)}</PaidValueEGP>` +
        `</SubmitWaterPaymentRequest>`,
    );

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.config.timeoutMs);

    try {
      const response = await fetch(`${this.config.aquaCoBaseUrl}/soap`, {
        method: 'POST',
        headers: { 'Content-Type': 'text/xml; charset=utf-8' },
        body: soapBody,
        signal: controller.signal,
      });

      if (response.status >= 500) {
        return {
          outcome: 'TIMEOUT',
          reason: `AquaCo SOAP gateway unavailable (HTTP ${response.status})`,
        };
      }

      const xml = await response.text();
      return this.parsePaymentOutcome(xml);
    } catch (error) {
      return this.handleTransportError(error);
    } finally {
      clearTimeout(timer);
    }
  }

  async queryPaymentStatus(paymentId: string): Promise<BillerResponse> {
    const soapBody = this.wrapSoapEnvelope(
      `<PaymentStatusRequest>` +
        `<ClientTxRef>${this.escapeXml(paymentId)}</ClientTxRef>` +
        `</PaymentStatusRequest>`,
    );

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.config.timeoutMs);

    try {
      const response = await fetch(`${this.config.aquaCoBaseUrl}/soap`, {
        method: 'POST',
        headers: { 'Content-Type': 'text/xml; charset=utf-8' },
        body: soapBody,
        signal: controller.signal,
      });

      if (response.status >= 500) {
        return {
          outcome: 'TIMEOUT',
          reason: `AquaCo SOAP status check unavailable (HTTP ${response.status})`,
        };
      }

      const xml = await response.text();
      return this.parsePaymentOutcome(xml);
    } catch (error) {
      return this.handleTransportError(error);
    } finally {
      clearTimeout(timer);
    }
  }

  async inquireBill(accountNumber: string): Promise<BillInquiryResult> {
    const soapBody = this.wrapSoapEnvelope(
      `<BillInquiryRequest>` +
        `<SubscriberCode>${this.escapeXml(accountNumber)}</SubscriberCode>` +
        `</BillInquiryRequest>`,
    );

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.config.timeoutMs);

    try {
      const response = await fetch(`${this.config.aquaCoBaseUrl}/soap`, {
        method: 'POST',
        headers: { 'Content-Type': 'text/xml; charset=utf-8' },
        body: soapBody,
        signal: controller.signal,
      });

      const xml = await response.text();
      const outcome = this.extractTag(xml, 'TxOutcome');
      const faultCode = this.extractTag(xml, 'FaultCode');
      const faultDetail = this.extractTag(xml, 'FaultDetail');

      if (response.status === 404 || faultCode === 'ERR_SUBSCRIBER_NOT_FOUND') {
        throw new NotFoundException(
          faultDetail || `AquaCo subscriber ${accountNumber} not found`,
        );
      }

      if (!response.ok || outcome === 'REJECTED') {
        throw new BadGatewayException(
          faultDetail || `AquaCo inquiry failed (HTTP ${response.status})`,
        );
      }

      const dueValueStr = this.extractTag(xml, 'DueValueEGP');
      const dueValue = Number(dueValueStr);
      if (!Number.isFinite(dueValue)) {
        throw new BadGatewayException('AquaCo returned invalid DueValueEGP');
      }

      return {
        billerCode: this.billerCode,
        accountNumber: this.extractTag(xml, 'SubscriberCode') || accountNumber,
        customerName: this.extractTag(xml, 'SubscriberName') || undefined,
        billAmount: Math.round(dueValue * 100) / 100,
        currency: this.extractTag(xml, 'Currency') || 'EGP',
      };
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof BadGatewayException
      ) {
        throw error;
      }
      throw new BadGatewayException(
        `AquaCo bill inquiry failed or timed out: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
    } finally {
      clearTimeout(timer);
    }
  }

  private parsePaymentOutcome(xml: string): BillerResponse {
    const outcome = this.extractTag(xml, 'TxOutcome');
    const receiptNo = this.extractTag(xml, 'WaterReceiptNo');
    const faultCode =
      this.extractTag(xml, 'FaultCode') || this.extractTag(xml, 'faultcode');
    const faultDetail =
      this.extractTag(xml, 'FaultDetail') ||
      this.extractTag(xml, 'faultstring');

    if (outcome === 'ACCEPTED') {
      return {
        outcome: 'CONFIRMED',
        billerReference: receiptNo || undefined,
      };
    }

    if (outcome === 'NOT_FOUND') {
      return {
        outcome: 'TIMEOUT',
        reason: faultDetail || 'AquaCo transaction not yet recorded',
      };
    }

    if (outcome === 'REJECTED' || faultCode) {
      const reason =
        faultCode && faultDetail
          ? `${faultCode}: ${faultDetail}`
          : faultCode || faultDetail || 'AquaCo refused payment';
      return {
        outcome: 'REFUSED',
        reason,
      };
    }

    return {
      outcome: 'TIMEOUT',
      reason: 'Unrecognized AquaCo SOAP response',
    };
  }

  private wrapSoapEnvelope(innerXml: string): string {
    return (
      `<?xml version="1.0" encoding="UTF-8"?>` +
      `<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">` +
      `<soap:Body>${innerXml}</soap:Body>` +
      `</soap:Envelope>`
    );
  }

  private extractTag(xml: string, tagName: string): string | null {
    const regex = new RegExp(
      `<(?:[a-zA-Z0-9_-]+:)?${tagName}[^>]*>([^<]*)<\\/(?:[a-zA-Z0-9_-]+:)?${tagName}>`,
    );
    const match = xml.match(regex);
    return match ? match[1].trim() : null;
  }

  private escapeXml(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  private handleTransportError(error: unknown): BillerResponse {
    if (error instanceof Error && error.name === 'AbortError') {
      return {
        outcome: 'TIMEOUT',
        reason: `AquaCo request timed out after ${this.config.timeoutMs}ms`,
      };
    }
    return {
      outcome: 'TIMEOUT',
      reason: `AquaCo transport error: ${error instanceof Error ? error.message : 'Unknown error'}`,
    };
  }
}