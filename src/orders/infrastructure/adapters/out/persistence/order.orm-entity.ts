import { AutoMap } from '@automapper/classes';
import { Check, Column, Entity, Index, OneToMany, PrimaryColumn, Unique } from 'typeorm';
import type { OrderStatus } from '../../../../domain/order.js';
import { OrderItemOrmEntity } from './order-item.orm-entity.js';

@Entity('orders')
@Unique('uq_orders_customer_idempotency_key', ['customerId', 'idempotencyKey'])
@Check('ck_orders_total_cents', 'total_cents > 0')
@Index('ix_orders_pending_notification', ['nextNotifyAt'], { where: 'notified = false' })
export class OrderOrmEntity {
  @AutoMap()
  @PrimaryColumn('uuid', { primaryKeyConstraintName: 'pk_orders' })
  id: string;

  @AutoMap()
  @Column({ name: 'customer_id', type: 'varchar', length: 255 })
  customerId: string;

  @AutoMap(() => String)
  @Column({ type: 'varchar', length: 32 })
  status: OrderStatus;

  // O driver devolve bigint como texto; o domínio garante que o total é um inteiro seguro.
  @AutoMap()
  @Column({ name: 'total_cents', type: 'bigint', transformer: { to: (value) => value, from: Number } })
  totalCents: number;

  @AutoMap()
  @Column({ type: 'boolean' })
  notified: boolean;

  @Column({ name: 'notified_at', type: 'timestamptz', nullable: true })
  notifiedAt: Date | null;

  @Column({ name: 'notify_attempts', type: 'integer', default: 0 })
  notifyAttempts: number;

  @Column({ name: 'next_notify_at', type: 'timestamptz', default: () => 'now()' })
  nextNotifyAt: Date;

  @AutoMap()
  @Column({ name: 'correlation_id', type: 'uuid' })
  correlationId: string;

  @Column({ name: 'idempotency_key', type: 'varchar', length: 255 })
  idempotencyKey: string;

  @Column({ name: 'request_hash', type: 'char', length: 64 })
  requestHash: string;

  @AutoMap(() => Date)
  @Column({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @AutoMap(() => Date)
  @Column({ name: 'status_changed_at', type: 'timestamptz' })
  statusChangedAt: Date;

  @AutoMap(() => [OrderItemOrmEntity])
  @OneToMany(() => OrderItemOrmEntity, (item) => item.order)
  items: OrderItemOrmEntity[];
}
