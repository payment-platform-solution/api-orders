import './order.metadata.js';
import { constructUsing, createMap, type Mapper } from '@automapper/core';
import { AutomapperProfile, InjectMapper } from '@automapper/nestjs';
import { Injectable } from '@nestjs/common';
import { Order, OrderItem } from '../../../domain/order.js';
import { OrderItemResponse, OrderResponse } from '../in/http/dto/order.response.js';
import { OrderItemOrmEntity } from '../out/persistence/order-item.orm-entity.js';
import { OrderOrmEntity } from '../out/persistence/order.orm-entity.js';

@Injectable()
export class OrderProfile extends AutomapperProfile {
  constructor(@InjectMapper() mapper: Mapper) {
    super(mapper);
  }

  override get profile() {
    return (mapper: Mapper) => {
      // Os itens primeiro: os mapas do pedido dependem deles.
      createMap(mapper, OrderItem, OrderItemOrmEntity);
      createMap(mapper, OrderItemOrmEntity, OrderItem);
      createMap(mapper, OrderItem, OrderItemResponse);

      createMap(mapper, Order, OrderOrmEntity);
      createMap(
        mapper,
        OrderOrmEntity,
        Order,
        constructUsing((entity) => Order.restore(entity)),
      );
      createMap(mapper, Order, OrderResponse);
    };
  }
}
