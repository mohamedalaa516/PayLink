import { Module } from '@nestjs/common';
import { PaymentPersistenceModule } from '../payments/persistence/payment-persistence.module';
import { BILLER_ADAPTER_FACTORY } from '../payments/interfaces/payment-dependencies.interfaces';
import { PaymentStateMachine } from '../payments/state-machine';
import { WalletModule } from '../wallet/wallet.module';
import { AquaCoAdapter } from './adapters/aquaco.adapter';
import { ElectroCoAdapter } from './adapters/electroco.adapter';
import { TopUpNetAdapter } from './adapters/topupnet.adapter';
import { TopUpNetCallbackController } from './callbacks/topupnet-callback.controller';
import { TopUpNetCallbackService } from './callbacks/topupnet-callback.service';
import { BILLER_CONFIG, loadBillerConfig } from './config/biller.config';
import { BillerAdapterFactory } from './factory/biller-adapter.factory';
import { BillerHttpClient } from './http/biller-http.client';
import { BillInquiryController } from './inquiry/bill-inquiry.controller';
import { BillInquiryService } from './inquiry/bill-inquiry.service';
import { BILLER_ADAPTERS } from './interfaces/biller-integration.interfaces';

@Module({
  imports: [PaymentPersistenceModule, WalletModule],
  controllers: [BillInquiryController, TopUpNetCallbackController],
  providers: [
    {
      provide: BILLER_CONFIG,
      useFactory: () => loadBillerConfig(),
    },
    BillerHttpClient,
    ElectroCoAdapter,
    AquaCoAdapter,
    TopUpNetAdapter,
    {
      provide: BILLER_ADAPTERS,
      useFactory: (
        electroCo: ElectroCoAdapter,
        aquaCo: AquaCoAdapter,
        topUpNet: TopUpNetAdapter,
      ) => [electroCo, aquaCo, topUpNet],
      inject: [ElectroCoAdapter, AquaCoAdapter, TopUpNetAdapter],
    },
    BillerAdapterFactory,
    {
      provide: BILLER_ADAPTER_FACTORY,
      useExisting: BillerAdapterFactory,
    },
    PaymentStateMachine,
    TopUpNetCallbackService,
    BillInquiryService,
  ],
  exports: [
    BILLER_CONFIG,
    BILLER_ADAPTER_FACTORY,
    BillerAdapterFactory,
    BillInquiryService,
    TopUpNetCallbackService,
  ],
})
export class BillerIntegrationModule {}