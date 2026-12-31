import { Injectable, Logger, type BeforeApplicationShutdown, type OnApplicationBootstrap } from '@nestjs/common';
import { KafkaConsumer } from '../../../../../messaging/kafka-consumer.js';
import { KafkaProducer } from '../../../../../messaging/kafka-producer.js';
import type { Message } from '../../../../../messaging/message.js';
import { OrderStatusUpdate } from '../../../../application/ports/in/order-status-update.js';
import { InvalidTransitionError, OrderNotFoundError } from '../../../../domain/errors.js';
import type { OrderStatus } from '../../../../domain/order.js';
import { CONSUMED, DLQ, type OrderCommand } from '../../messaging.contracts.js';

const CONSUMER = 'api-orders';

const STATUS: Record<string, OrderStatus> = {
  'order-confirm': 'CONFIRMED',
  'order-reject': 'REJECTED',
  'order-cancel': 'CANCELLED',
} satisfies Record<keyof typeof CONSUMED, OrderStatus>;

/** Recebe as decisões da saga sobre os pedidos. */
@Injectable()
export class OrderCommandsConsumer implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly logger = new Logger(OrderCommandsConsumer.name);
  private readonly consumer: KafkaConsumer;

  constructor(
    private readonly orders: OrderStatusUpdate,
    producer: KafkaProducer,
  ) {
    this.consumer = new KafkaConsumer(
      {
        name: CONSUMER,
        contracts: CONSUMED,
        dlq: DLQ,
        handle: (message) => this.handle(message),
        isPermanent: (error) => error instanceof OrderNotFoundError || error instanceof InvalidTransitionError,
      },
      producer,
    );
  }

  onApplicationBootstrap() {
    this.consumer.start();
  }

  beforeApplicationShutdown() {
    return this.consumer.stop();
  }

  private async handle({ messageId, type, correlationId, payload }: Message) {
    // O payload já foi validado pelo schema da versão.
    const { orderId } = payload as OrderCommand;
    const applied = await this.orders.apply(orderId, STATUS[type], { consumer: CONSUMER, messageId });
    this.logger.log(`${messageId} ${applied ? STATUS[type] : 'repetida, ignorada'} correlationId=${correlationId}`);
  }
}
