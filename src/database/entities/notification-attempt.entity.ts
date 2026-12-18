import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  Unique,
} from 'typeorm';

import { Notification } from './notification.entity';

@Entity('notification_attempts')
@Unique('uq_notification_attempt', ['notificationId', 'attemptNo'])
export class NotificationAttempt {
  @PrimaryGeneratedColumn('identity', { type: 'bigint' })
  id: string;

  @Column({
    type: 'bigint',
    name: 'notification_id',
  })
  notificationId: string;

  @Column({
    type: 'integer',
    name: 'attempt_no',
  })
  attemptNo: number;

  @Column({
    type: 'text',
    nullable: true,
  })
  error: string | null;

  @Column({
    type: 'timestamptz',
    name: 'attempted_at',
    default: () => 'CURRENT_TIMESTAMP',
  })
  attemptedAt: Date;

  @ManyToOne(() => Notification, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'notification_id' })
  notification: Notification;
}