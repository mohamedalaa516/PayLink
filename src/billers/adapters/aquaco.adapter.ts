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
import {
  escapeXml,
  extractXmlTag,
  wrapSoapEnvelope,
} from '../http/soap-xml.helper';
import type {
  BillInquiryResult,
  IExtendedBillerAdapter,
} from '../interfaces/biller-integration.interfaces';

@Injectable()
export class AquaCoAdapter implements IExtendedBillerAdapter {
  readonly billerCode = 'AQUACO';
  private readonly httpClient: BillerHttpClient;

  constructor(
    @Inject(BILLER_CONFIG) private readonly config: BillerConfig,
    @Optional() httpClient?: BillerHttpClient,
  ) {
    this.httpClient = httpClient ?? new BillerHttpClient();
  }

  async sendPayment(input: SendPaymentInput): Promise<BillerResponse> {
    const soapBody = wrapSoapEnvelope(
      `<SubmitWaterPaymentRequest>` +
        `<ClientTxRef>${escapeXml(input.paymentId)}</ClientTxRef>` +
        `<SubscriberCode>${escapeXml(input.accountNumber)}</SubscriberCode>` +
        `<PaidValueEGP>${input.billAmount.toFixed(2)}</PaidValueEGP>` +
        `</SubmitWaterPaymentRequest>`,
    );

    return this.postSoapForPayment(soapBody);
  }

  async queryPaymentStatus(paymentId: string): Promise<BillerResponse> {
    const soapBody = wrapSoapEnvelope(
      `<PaymentStatusRequest>` +
        `<ClientTxRef>${escapeXml(paymentId)}</ClientTxRef>` +
        `</PaymentStatusRequest>`,
    );

    return this.postSoapForPayment(soapBody);
  }

  async inquireBill(accountNumber: string): Promise<BillInquiryResult> {
    const soapBody = wrapSoapEnvelope(
      `<BillInquiryRequest>` +
        `<SubscriberCode>${escapeXml(accountNumber)}</SubscriberCode>` +
        `</BillInquiryRequest>`,
    );

    try {
      const response = await this.httpClient.fetchWithTimeout(
        `${this.config.aquaCoBaseUrl}/soap`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'text/xml; charset=utf-8' },
          body: soapBody,
        },
        this.config.timeoutMs,
      );

      const xml = await response.text();
      const outcome = extractXmlTag(xml, 'TxOutcome');
      const faultCode = extractXmlTag(xml, 'FaultCode');
      const faultDetail = extractXmlTag(xml, 'FaultDetail');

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

      const dueValue = Number(extractXmlTag(xml, 'DueValueEGP'));
      if (!Number.isFinite(dueValue)) {
        throw new BadGatewayException('AquaCo returned invalid DueValueEGP');
      }

      return {
        billerCode: this.billerCode,
        accountNumber: extractXmlTag(xml, 'SubscriberCode') || accountNumber,
        customerName: extractXmlTag(xml, 'SubscriberName') || undefined,
        billAmount: Math.round(dueValue * 100) / 100,
        currency: extractXmlTag(xml, 'Currency') || 'EGP',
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
    }
  }

  private async postSoapForPayment(soapBody: string): Promise<BillerResponse> {
    try {
      const response = await this.httpClient.fetchWithTimeout(
        `${this.config.aquaCoBaseUrl}/soap`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'text/xml; charset=utf-8' },
          body: soapBody,
        },
        this.config.timeoutMs,
      );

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
    }
  }

  private parsePaymentOutcome(xml: string): BillerResponse {
    const outcome = extractXmlTag(xml, 'TxOutcome');
    const receiptNo = extractXmlTag(xml, 'WaterReceiptNo');
    const faultCode =
      extractXmlTag(xml, 'FaultCode') || extractXmlTag(xml, 'faultcode');
    const faultDetail =
      extractXmlTag(xml, 'FaultDetail') || extractXmlTag(xml, 'faultstring');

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

  private handleTransportError(error: unknown): BillerResponse {
    if (this.httpClient.isAbortError(error)) {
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