import { Inject, Injectable, Optional } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  NOTIFICATION_QUEUE_PUBLISHER,
  type INotificationDispatcher,
  type INotificationObserver,
  type INotificationQueuePublisher,
} from './notification&reconciliation.interfaces';
import {
  NotificationChannel,
  NotificationDeliveryRecord,
  NotificationEventPayload,
} from './notification&reconciliation.types';

export const MAX_NOTIFICATION_RETRIES = 3;

export interface RetryBackoffConfig {
  readonly baseDelayMs: number;
  readonly sleepFn?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

@Injectable()
export class NotificationDispatcherService implements INotificationDispatcher {
  private readonly observers = new Map<
    NotificationChannel,
    INotificationObserver
  >();
  private readonly deliveries: NotificationDeliveryRecord[] = [];
  private readonly baseDelayMs: number;
  private readonly sleepFn: (ms: number) => Promise<void>;

  constructor(
    @Optional()
    @Inject(NOTIFICATION_QUEUE_PUBLISHER)
    private readonly queuePublisher?: INotificationQueuePublisher,
    observers?: ReadonlyArray<INotificationObserver>,
    backoffConfig?: RetryBackoffConfig,
  ) {
    this.baseDelayMs = backoffConfig?.baseDelayMs ?? 0;
    this.sleepFn = backoffConfig?.sleepFn ?? defaultSleep;

    if (observers) {
      for (const obs of observers) {
        this.registerObserver(obs);
      }
    }
  }

  registerObserver(observer: INotificationObserver): void {
    this.observers.set(observer.channel, observer);
  }

  async notifyPaymentStatus(params: {
    userId: string;
    paymentId: string;
    status: string;
    amount: number;
  }): Promise<void> {
    const event: NotificationEventPayload = {
      userId: params.userId,
      paymentId: params.paymentId,
      status: params.status,
      amount: params.amount,
      occurredAt: new Date(),
    };

    if (this.queuePublisher) {
      await this.queuePublisher.enqueuePaymentNotification(event);
      return;
    }

    await this.dispatchEvent(event);
  }

  async dispatchEvent(
    event: NotificationEventPayload,
  ): Promise<NotificationDeliveryRecord[]> {
    const results: NotificationDeliveryRecord[] = [];

    for (const observer of this.observers.values()) {
      const record = await this.deliverWithRetries(observer, event);
      this.deliveries.push(record);
      results.push(record);
    }

    return results;
  }

  getDeliveriesForPayment(paymentId: string): NotificationDeliveryRecord[] {
    return this.deliveries
      .filter((d) => d.paymentId === paymentId)
      .map((d) => ({ ...d }));
  }

  getUndeliveredByStatus(
    status: 'delivered' | 'undelivered',
  ): NotificationDeliveryRecord[] {
    return this.deliveries
      .filter((d) => d.status === status)
      .map((d) => ({ ...d }));
  }

  private async deliverWithRetries(
    observer: INotificationObserver,
    event: NotificationEventPayload,
  ): Promise<NotificationDeliveryRecord> {
    let lastErrorMessage: string | undefined;

    for (let attempt = 1; attempt <= MAX_NOTIFICATION_RETRIES; attempt++) {
      try {
        await observer.send(event);
        return {
          id: randomUUID(),
          paymentId: event.paymentId,
          userId: event.userId,
          channel: observer.channel,
          status: 'delivered',
          attempts: attempt,
          updatedAt: new Date(),
        };
      } catch (err: unknown) {
        lastErrorMessage =
          err instanceof Error ? err.message : 'Unknown delivery error';

        if (attempt < MAX_NOTIFICATION_RETRIES && this.baseDelayMs > 0) {
          await this.sleepFn(this.baseDelayMs * attempt);
        }
      }
    }

    return {
      id: randomUUID(),
      paymentId: event.paymentId,
      userId: event.userId,
      channel: observer.channel,
      status: 'undelivered',
      attempts: MAX_NOTIFICATION_RETRIES,
      lastError: lastErrorMessage,
      updatedAt: new Date(),
    };
  }
}
