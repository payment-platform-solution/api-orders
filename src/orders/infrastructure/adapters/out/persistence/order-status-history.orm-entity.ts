import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import type { OrderStatus } from '../../../../domain/order.js';

@Entity('order_status_history')
export class OrderStatusHistoryOrmEntity {
  @PrimaryGeneratedColumn('identity', {
    type: 'bigint',
    primaryKeyConstraintName: 'pk_order_status_history',
  })
  id: string;

  @Column({ name: 'order_id', type: 'uuid' })
  orderId: string;

  @Column({ type: 'varchar', length: 32 })
  status: OrderStatus;

  @Column({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
