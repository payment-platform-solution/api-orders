import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';
import { productsApi } from '../config/env.js';
import { KafkaProducer } from '../messaging/kafka-producer.js';
import { DomainErrorFilter } from './infrastructure/adapters/in/http/domain-error.filter.js';
import { OrdersController } from './infrastructure/adapters/in/http/orders.controller.js';
import { OrderCommandsConsumer } from './infrastructure/adapters/in/kafka/order-commands.consumer.js';
import { OutboxWorker } from './infrastructure/adapters/in/worker/outbox.worker.js';
import { OrderProfile } from './infrastructure/adapters/mapping/order.profile.js';
import { HttpProductCatalog } from './infrastructure/adapters/out/http/http-product-catalog.js';
import { KafkaMessagePublisher } from './infrastructure/adapters/out/kafka/kafka-message.publisher.js';
import { OrderOrmEntity } from './infrastructure/adapters/out/persistence/order.orm-entity.js';
import { TypeOrmOrderRepository } from './infrastructure/adapters/out/persistence/typeorm-order.repository.js';
import { OrderNotification } from './application/ports/in/order-notification.js';
import { OrderPlacement } from './application/ports/in/order-placement.js';
import { OrderStatusUpdate } from './application/ports/in/order-status-update.js';
import { MessagePublisher } from './application/ports/out/message-publisher.js';
import { OrderRepository } from './application/ports/out/order.repository.js';
import { ProductCatalog } from './application/ports/out/product-catalog.js';
import { OrderNotificationService } from './application/order-notification.service.js';
import { OrderPlacementService } from './application/order-placement.service.js';
import { OrderStatusUpdateService } from './application/order-status-update.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([OrderOrmEntity])],
  controllers: [OrdersController],
  providers: [
    OrderProfile,
    KafkaProducer,
    OutboxWorker,
    OrderCommandsConsumer,
    { provide: APP_FILTER, useClass: DomainErrorFilter },
    { provide: OrderRepository, useClass: TypeOrmOrderRepository },
    { provide: MessagePublisher, useClass: KafkaMessagePublisher },
    {
      provide: ProductCatalog,
      useFactory: () => {
        const { url, timeoutMs } = productsApi();
        return new HttpProductCatalog(url, timeoutMs);
      },
    },
    {
      provide: OrderPlacement,
      useFactory: (orders: OrderRepository, products: ProductCatalog) =>
        new OrderPlacementService(orders, products),
      inject: [OrderRepository, ProductCatalog],
    },
    {
      provide: OrderNotification,
      useFactory: (orders: OrderRepository, publisher: MessagePublisher) =>
        new OrderNotificationService(orders, publisher),
      inject: [OrderRepository, MessagePublisher],
    },
    {
      provide: OrderStatusUpdate,
      useFactory: (orders: OrderRepository) => new OrderStatusUpdateService(orders),
      inject: [OrderRepository],
    },
  ],
})
export class OrdersModule {}
