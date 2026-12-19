import { Global, Module } from '@nestjs/common';
import { NOTIFICATION_SERVICE } from '../payments/interfaces/payment-dependencies.interfaces';
import { PaymentPersistenceModule } from '../payments/persistence/payment-persistence.module';
import { NotificationDispatcherService } from './notification-dispatcher.service';
import { NotificationReconciliationController } from './notification-reconciliation.controller';
import { ReconciliationService } from './reconciliation.service';

@Global()
@Module({
  imports: [PaymentPersistenceModule],
  controllers: [NotificationReconciliationController],
  providers: [
    {
      provide: NotificationDispatcherService,
      useFactory: () => {
        const dispatcher = new NotificationDispatcherService();
        dispatcher.registerObserver({
          channel: 'SMS',
          send: async () => undefined,
        });
        dispatcher.registerObserver({
          channel: 'PUSH',
          send: async () => undefined,
        });
        dispatcher.registerObserver({
          channel: 'EMAIL',
          send: async () => undefined,
        });
        return dispatcher;
      },
    },
    {
      provide: NOTIFICATION_SERVICE,
      useExisting: NotificationDispatcherService,
    },
    ReconciliationService,
  ],
  exports: [
    NotificationDispatcherService,
    NOTIFICATION_SERVICE,
    ReconciliationService,
  ],
})
export class NotificationReconciliationModule {}
