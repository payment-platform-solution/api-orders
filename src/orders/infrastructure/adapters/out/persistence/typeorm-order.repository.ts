import type { Mapper } from '@automapper/core';
import { InjectMapper } from '@automapper/nestjs';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository, type EntityManager } from 'typeorm';
import { ProcessedMessageOrmEntity } from '../../../../../messaging/processed-message.orm-entity.js';
import {
  OrderRepository,
  type Idempotency,
  type PublishResult,
  type ReceivedMessage,
  type StoredOrder,
} from '../../../../application/ports/out/order.repository.js';
import { OrderNotFoundError } from '../../../../domain/errors.js';
import { Order, type OrderStatus } from '../../../../domain/order.js';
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
        .values({ ...row, ...notificationOf(order), idempotencyKey: key, requestHash })
        .orIgnore()
        .returning('id')
        .execute();
      if (inserted.raw.length === 0) return false;

      await manager.insert(
        OrderItemOrmEntity,
        items.map((item) => ({ ...item, orderId: order.id })),
      );
      await recordStatus(manager, order);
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

  changeStatusOnce(orderId: string, status: OrderStatus, message: ReceivedMessage): Promise<boolean> {
    return this.repository.manager.transaction(async (manager) => {
      const inserted = await manager
        .createQueryBuilder()
        .insert()
        .into(ProcessedMessageOrmEntity)
        .values({ ...message })
        .orIgnore()
        .returning('message_id')
        .execute();
      if (inserted.raw.length === 0) return false;

      // Se o worker estiver publicando este pedido, espera ele terminar.
      const entity = await manager.findOne(OrderOrmEntity, {
        where: { id: orderId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!entity) throw new OrderNotFoundError(orderId);

      const order = this.toOrder(entity, []).changeStatus(status);
      await manager.update(OrderOrmEntity, orderId, {
        status: order.status,
        statusChangedAt: order.statusChangedAt,
        ...notificationOf(order),
      });
      await recordStatus(manager, order);
      return true;
    });
  }

  publishPending(
    limit: number,
    publish: (order: Order) => Promise<void>,
    retryDelayMs: (failures: number) => number,
  ): Promise<PublishResult[]> {
    return this.repository.manager.transaction(async (manager) => {
      const pending = await manager
        .createQueryBuilder(OrderOrmEntity, 'o')
        .where('o.notified = false AND o.nextNotifyAt <= now()')
        .orderBy('o.nextNotifyAt')
        .limit(limit)
        .setLock('pessimistic_write')
        .setOnLocked('skip_locked')
        .getMany();
      if (pending.length === 0) return [];

      const items = await manager.find(OrderItemOrmEntity, {
        where: { orderId: In(pending.map(({ id }) => id)) },
        order: { productId: 'ASC' },
      });

      const results = await Promise.all(
        pending.map(async (entity): Promise<PublishResult> => {
          const order = this.toOrder(
            entity,
            items.filter((item) => item.orderId === entity.id),
          );
          try {
            await publish(order);
            return { order };
          } catch (error) {
            return { order, error: error ?? new Error('Falha sem detalhes') };
          }
        }),
      );

      for (const [index, { order, error }] of results.entries()) {
        const failures = pending[index].notifyAttempts + 1;
        await manager.update(
          OrderOrmEntity,
          order.id,
          error
            ? {
                notifyAttempts: failures,
                nextNotifyAt: () => `clock_timestamp() + ${retryDelayMs(failures)} * interval '1 millisecond'`,
              }
            : { notified: true, notifiedAt: () => 'clock_timestamp()' },
        );
      }
      return results;
    });
  }

  private toOrder(entity: OrderOrmEntity, items: OrderItemOrmEntity[]): Order {
    return this.mapper.map(Object.assign(entity, { items }), OrderOrmEntity, Order);
  }
}

/** Todo estado novo recomeça a notificação do zero, no mesmo INSERT ou UPDATE que grava o estado. */
function notificationOf(order: Order) {
  return { notified: order.notified, notifiedAt: null, notifyAttempts: 0, nextNotifyAt: () => 'now()' };
}

function recordStatus(manager: EntityManager, { id, status, statusChangedAt }: Order) {
  return manager.insert(OrderStatusHistoryOrmEntity, { orderId: id, status, createdAt: statusChangedAt });
}
