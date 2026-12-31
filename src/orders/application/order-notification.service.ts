import { hasMessage, type NotifiableStatus, type Order } from '../domain/order.js';
import { OrderNotification } from './ports/in/order-notification.js';
import type { MessagePublisher, OutboundMessage } from './ports/out/message-publisher.js';
import type { OrderRepository } from './ports/out/order.repository.js';

const BATCH_SIZE = 20;
const FIRST_RETRY_MS = 1_000;
const MAX_RETRY_MS = 5 * 60_000;

/** O estado atual define a mensagem. O payload sai só do registro. */
const MESSAGES: Record<NotifiableStatus, (order: Order) => Pick<OutboundMessage, 'type' | 'version' | 'payload'>> = {
  PENDING: (order) => ({
    type: 'order-created',
    version: 1,
    payload: {
      orderId: order.id,
      customerId: order.customerId,
      totalCents: order.totalCents,
      items: order.items.map(({ productId, quantity }) => ({ productId, quantity })),
    },
  }),
};

export class OrderNotificationService extends OrderNotification {
  constructor(
    private readonly orders: OrderRepository,
    private readonly publisher: MessagePublisher,
  ) {
    super();
  }

  async notifyPending() {
    const results = await this.orders.publishPending(
      BATCH_SIZE,
      async (order) => this.publisher.publish(toMessage(order)),
      retryDelayMs,
    );
    return { results, full: results.length === BATCH_SIZE };
  }
}

export function toMessage(order: Order): OutboundMessage {
  if (!hasMessage(order.status)) throw new Error(`O estado ${order.status} não tem mensagem`);
  return {
    id: `${order.id}:${order.status}`,
    key: order.id,
    correlationId: order.correlationId,
    occurredAt: order.statusChangedAt,
    ...MESSAGES[order.status](order),
  };
}

/** 1 s, 2 s, 4 s... até 5 min. */
export function retryDelayMs(failures: number): number {
  return Math.min(FIRST_RETRY_MS * 2 ** (failures - 1), MAX_RETRY_MS);
}
