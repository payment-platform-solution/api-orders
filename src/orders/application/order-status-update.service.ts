import type { OrderStatus } from '../domain/order.js';
import { OrderStatusUpdate } from './ports/in/order-status-update.js';
import type { OrderRepository, ReceivedMessage } from './ports/out/order.repository.js';

export class OrderStatusUpdateService extends OrderStatusUpdate {
  constructor(private readonly orders: OrderRepository) {
    super();
  }

  apply(orderId: string, status: OrderStatus, message: ReceivedMessage): Promise<boolean> {
    return this.orders.changeStatusOnce(orderId, status, message);
  }
}
