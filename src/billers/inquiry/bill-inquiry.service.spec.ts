import type { IFeeCalculator } from '../../payments/interfaces/payment-dependencies.interfaces';
import { BillerAdapterFactory } from '../factory/biller-adapter.factory';
import type { IExtendedBillerAdapter } from '../interfaces/biller-integration.interfaces';
import { BillInquiryService } from './bill-inquiry.service';

describe('BillInquiryService (FR-8)', () => {
  const electroStub: IExtendedBillerAdapter = {
    billerCode: 'ELECTROCO',
    sendPayment: jest.fn(),
    queryPaymentStatus: jest.fn(),
    inquireBill: jest.fn().mockResolvedValue({
      billerCode: 'ELECTROCO',
      accountNumber: '123456',
      customerName: 'Sara Ahmed',
      billAmount: 350,
      currency: 'EGP',
      dueDate: '2026-12-31',
    }),
  };

  const topUpStub: IExtendedBillerAdapter = {
    billerCode: 'TOPUPNET',
    sendPayment: jest.fn(),
    queryPaymentStatus: jest.fn(),
    inquireBill: jest.fn().mockResolvedValue({
      billerCode: 'TOPUPNET',
      accountNumber: '01012345678',
      customerName: 'TopUpNet Prepaid',
      billAmount: 0,
      currency: 'EGP',
    }),
  };

  it('returns bill amount, 2.50 EGP electricity fee, and 352.50 EGP total for ElectroCo', async () => {
    const factory = new BillerAdapterFactory([electroStub]);
    const service = new BillInquiryService(factory);

    const preview = await service.inquire('electroco', '123456');

    expect(preview).toEqual({
      billerCode: 'ELECTROCO',
      accountNumber: '123456',
      customerName: 'Sara Ahmed',
      billAmount: 350,
      feeAmount: 2.5,
      totalAmount: 352.5,
      currency: 'EGP',
      dueDate: '2026-12-31',
    });
  });

  it('uses exact integer ROUND_HALF_UP for TopUpNet 1.5% fee (103 EGP -> 1.55 EGP, 50 EGP -> 1.00 EGP min)', async () => {
    const factory = new BillerAdapterFactory([topUpStub]);
    const service = new BillInquiryService(factory);

    const halfUpPreview = await service.inquire('topupnet', '01012345678', {
      amount: 103,
    });
    expect(halfUpPreview.feeAmount).toBe(1.55);
    expect(halfUpPreview.totalAmount).toBe(104.55);

    const minFeePreview = await service.inquire('topupnet', '01012345678', {
      amount: 50,
    });
    expect(minFeePreview.feeAmount).toBe(1);
    expect(minFeePreview.totalAmount).toBe(51);
  });

  it('delegates fee preview to injected IFeeCalculator when available', async () => {
    const factory = new BillerAdapterFactory([electroStub]);
    const feeCalculator: IFeeCalculator = {
      calculate: jest.fn().mockReturnValue({ feeAmount: 0, totalAmount: 350 }),
    };
    const service = new BillInquiryService(factory, feeCalculator);

    const preview = await service.inquire('ELECTROCO', '123456', {
      promoCode: 'ZERO_FEE',
    });

    expect(feeCalculator.calculate).toHaveBeenCalledWith({
      billerCategory: 'electricity',
      billAmount: 350,
      promoCode: 'ZERO_FEE',
    });
    expect(preview.feeAmount).toBe(0);
    expect(preview.totalAmount).toBe(350);
  });
});