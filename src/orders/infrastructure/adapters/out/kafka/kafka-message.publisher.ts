import { Injectable } from '@nestjs/common';
import { KafkaProducer } from '../../../../../messaging/kafka-producer.js';
import { encode } from '../../../../../messaging/message.js';
import { MessagePublisher, type OutboundMessage } from '../../../../application/ports/out/message-publisher.js';
import { PUBLISHED } from '../../messaging.contracts.js';

@Injectable()
export class KafkaMessagePublisher extends MessagePublisher {
  constructor(private readonly producer: KafkaProducer) {
    super();
  }

  async publish({ id, key, occurredAt, ...message }: OutboundMessage): Promise<void> {
    const { topic, value } = encode(
      { ...message, messageId: id, occurredAt: occurredAt.toISOString() },
      PUBLISHED,
    );
    await this.producer.send({ topic, key: Buffer.from(key), value });
  }
}
