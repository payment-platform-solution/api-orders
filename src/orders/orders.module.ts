import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';
import { productsApi } from '../config/env.js';
import { DomainErrorFilter } from './infrastructure/adapters/in/http/domain-error.filter.js';
import { OrdersController } from './infrastructure/adapters/in/http/orders.controller.js';
import { OrderProfile } from './infrastructure/adapters/mapping/order.profile.js';
import { HttpProductCatalog } from './infrastructure/adapters/out/http/http-product-catalog.js';
import { OrderOrmEntity } from './infrastructure/adapters/out/persistence/order.orm-entity.js';
import { TypeOrmOrderRepository } from './infrastructure/adapters/out/persistence/typeorm-order.repository.js';
import { OrderPlacement } from './application/ports/in/order-placement.js';
import { OrderRepository } from './application/ports/out/order.repository.js';
import { ProductCatalog } from './application/ports/out/product-catalog.js';
import { OrderPlacementService } from './application/order-placement.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([OrderOrmEntity])],
  controllers: [OrdersController],
  providers: [
    OrderProfile,
    { provide: APP_FILTER, useClass: DomainErrorFilter },
    { provide: OrderRepository, useClass: TypeOrmOrderRepository },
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
  ],
})
export class OrdersModule {}
