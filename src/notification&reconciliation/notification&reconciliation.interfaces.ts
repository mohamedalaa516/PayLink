import type {
  INotificationService,
  PaymentEntity,
} from '../payments/interfaces/payment-dependencies.interfaces';
import type {
  DeliveryStatus,
  NotificationChannel,
  NotificationDeliveryRecord,
  NotificationEventPayload,
  ReconciliationReport,
  ReconciliationRequestEvent,
} from './notification&reconciliation.types.ts';

export const NOTIFICATION_QUEUE_PUBLISHER = Symbol(
  'NOTIFICATION_QUEUE_PUBLISHER',
);
export const NOTIFICATION_OBSERVER = Symbol('NOTIFICATION_OBSERVER');
export const NOTIFICATION_DISPATCHER = Symbol('NOTIFICATION_DISPATCHER');
export const RECONCILIATION_QUEUE_PUBLISHER = Symbol(
  'RECONCILIATION_QUEUE_PUBLISHER',
);
export const RECONCILIATION_SERVICE = Symbol('RECONCILIATION_SERVICE');

export interface INotificationObserver {
  readonly channel: NotificationChannel;
  send(event: NotificationEventPayload): Promise<void>;
}

export interface INotificationQueuePublisher {
  enqueuePaymentNotification(event: NotificationEventPayload): Promise<void>;
}

export interface INotificationDispatcher extends INotificationService {
  registerObserver(observer: INotificationObserver): void;
  dispatchEvent(event: NotificationEventPayload): Promise<NotificationDeliveryRecord[]>;
  getDeliveriesForPayment(paymentId: string): NotificationDeliveryRecord[];
  getUndeliveredByStatus(status: DeliveryStatus): NotificationDeliveryRecord[];
}

export interface IReconciliationQueuePublisher {
  enqueueNightlyReconciliation(event: ReconciliationRequestEvent): Promise<void>;
}

export interface IReconciliationRepository {
  findById(id: string): Promise<PaymentEntity | null>;
  findAll?(): Promise<ReadonlyArray<PaymentEntity>>;
}

export interface IReconciliationService {
  reconcileSettlement(
    event: ReconciliationRequestEvent,
  ): Promise<ReconciliationReport>;
  getReport(settlementDate: string): ReconciliationReport | undefined;
}
