/* oxlint-disable typescript/unbound-method */
import { BadRequestException } from '@nestjs/common';
import { PaymentStatus } from '../payments/state-machine';
import { TopUpNetCallbackController } from './callbacks/topupnet-callback.controller';
import type { TopUpNetCallbackService } from './callbacks/topupnet-callback.service';
import { BillInquiryController } from './inquiry/bill-inquiry.controller';
import type { BillInquiryService } from './inquiry/bill-inquiry.service';

describe('Biller HTTP Controllers', () => {
  it('BillInquiryController validates params and delegates to BillInquiryService', async () => {
    const inquiryService = {
      inquire: jest.fn().mockResolvedValue({
        billerCode: 'ELECTROCO',
        accountNumber: '123456',
        billAmount: 350,
        feeAmount: 2.5,
        totalAmount: 352.5,
        currency: 'EGP',
      }),
    } as unknown as BillInquiryService;

    const controller = new BillInquiryController(inquiryService);
    const result = await controller.inquire('electroco', '123456', '350', 'P1');
    expect(result.totalAmount).toBe(352.5);
    expect(inquiryService.inquire).toHaveBeenCalledWith('electroco', '123456', {
      amount: 350,
      promoCode: 'P1',
    });

    await expect(controller.inquire('electroco', '')).rejects.toThrow(
      BadRequestException,
    );
    await expect(
      controller.inquire('electroco', '123456', '-10'),
    ).rejects.toThrow(BadRequestException);
  });

  it('TopUpNetCallbackController validates payload and delegates to TopUpNetCallbackService', async () => {
    const callbackService = {
      handleCallback: jest.fn().mockResolvedValue({
        acknowledged: true,
        duplicate: false,
        paymentId: 'PAY-1',
        finalStatus: PaymentStatus.COMPLETED,
      }),
    } as unknown as TopUpNetCallbackService;

    const controller = new TopUpNetCallbackController(callbackService);
    const res = await controller.receiveCallback({
      paymentId: 'PAY-1',
      transactionId: 'TOP-1',
      status: 'success',
    });
    expect(res.finalStatus).toBe(PaymentStatus.COMPLETED);

    await expect(
      controller.receiveCallback({ paymentId: '', status: 'success' }),
    ).rejects.toThrow(BadRequestException);
  });
});
