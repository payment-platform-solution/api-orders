import { AutoMap } from '@automapper/classes';
import { Check, Column, Entity, JoinColumn, ManyToOne, PrimaryColumn, type Relation } from 'typeorm';
import { OrderOrmEntity } from './order.orm-entity.js';

@Entity('order_items')
@Check('ck_order_items_unit_price_cents', 'unit_price_cents > 0')
@Check('ck_order_items_quantity', 'quantity > 0')
export class OrderItemOrmEntity {
  @PrimaryColumn('uuid', { name: 'order_id', primaryKeyConstraintName: 'pk_order_items' })
  orderId: string;

  @AutoMap()
  @PrimaryColumn('uuid', { name: 'product_id', primaryKeyConstraintName: 'pk_order_items' })
  productId: string;

  @AutoMap()
  @Column({ type: 'text' })
  name: string;

  @AutoMap()
  @Column({ name: 'unit_price_cents', type: 'integer' })
  unitPriceCents: number;

  @AutoMap()
  @Column({ type: 'integer' })
  quantity: number;

  // Relation evita o erro de import circular entre as duas entidades.
  @ManyToOne(() => OrderOrmEntity, (order) => order.items)
  @JoinColumn({ name: 'order_id', foreignKeyConstraintName: 'fk_order_items_order' })
  order: Relation<OrderOrmEntity>;
}
