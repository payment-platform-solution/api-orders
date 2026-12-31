import type { DataSourceOptions } from 'typeorm';
import { required } from '../config/env.js';
import { ProcessedMessageOrmEntity } from '../messaging/processed-message.orm-entity.js';
import { OrderItemOrmEntity } from '../orders/infrastructure/adapters/out/persistence/order-item.orm-entity.js';
import { OrderStatusHistoryOrmEntity } from '../orders/infrastructure/adapters/out/persistence/order-status-history.orm-entity.js';
import { OrderOrmEntity } from '../orders/infrastructure/adapters/out/persistence/order.orm-entity.js';
import { CreateOrders1798675200000 } from './migrations/1798675200000-create-orders.js';
import { AddOrderNotification1798718400000 } from './migrations/1798718400000-add-order-notification.js';
import { CreateProcessedMessages1798718400001 } from './migrations/1798718400001-create-processed-messages.js';

export function databaseOptions() {
  return {
    type: 'postgres',
    host: process.env.DB_HOST ?? 'localhost',
    port: Number(process.env.DB_PORT ?? 5432),
    username: process.env.DB_USER ?? 'postgres',
    password: required('DB_PASSWORD'),
    database: process.env.DB_NAME ?? 'db_orders',
    entities: [OrderOrmEntity, OrderItemOrmEntity, OrderStatusHistoryOrmEntity, ProcessedMessageOrmEntity],
    migrations: [CreateOrders1798675200000, AddOrderNotification1798718400000, CreateProcessedMessages1798718400001],
    // O esquema só muda por migration.
    synchronize: false,
  } satisfies DataSourceOptions;
}
