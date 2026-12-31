import type { Mapper } from '@automapper/core';
import { InjectMapper } from '@automapper/nestjs';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  OrderRepository,
  type Idempotency,
  type StoredOrder,
} from '../../../../application/ports/out/order.repository.js';
import { Order } from '../../../../domain/order.js';
import { OrderItemOrmEntity } from './order-item.orm-entity.js';
import { OrderStatusHistoryOrmEntity } from './order-status-history.orm-entity.js';
import { OrderOrmEntity } from './order.orm-entity.js';

@Injectable()
export class TypeOrmOrderRepository extends OrderRepository {
  constructor(
    @InjectRepository(OrderOrmEntity)
    private readonly repository: Repository<OrderOrmEntity>,
    @InjectMapper() private readonly mapper: Mapper,
  ) {
    super();
  }

  add(order: Order, { key, requestHash }: Idempotency): Promise<boolean> {
    const { items, ...row } = this.mapper.map(order, Order, OrderOrmEntity);

    return this.repository.manager.transaction(async (manager) => {
      // ON CONFLICT DO NOTHING: se outra transação já inseriu a mesma chave, espera ela terminar.
      const inserted = await manager
        .createQueryBuilder()
        .insert()
        .into(OrderOrmEntity)
        .values({ ...row, idempotencyKey: key, requestHash })
        .orIgnore()
        .returning('id')
        .execute();
      if (inserted.raw.length === 0) return false;

      await manager.insert(
        OrderItemOrmEntity,
        items.map((item) => ({ ...item, orderId: order.id })),
      );
      await manager.insert(OrderStatusHistoryOrmEntity, {
        orderId: order.id,
        status: order.status,
        createdAt: order.createdAt,
      });
      return true;
    });
  }

  async findByIdempotencyKey(customerId: string, key: string): Promise<StoredOrder | null> {
    const entity = await this.repository.findOne({
      where: { customerId, idempotencyKey: key },
      relations: { items: true },
      order: { items: { productId: 'ASC' } },
    });
    return entity && { order: this.mapper.map(entity, OrderOrmEntity, Order), requestHash: entity.requestHash };
  }
}
