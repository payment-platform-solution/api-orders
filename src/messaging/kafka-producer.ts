import { Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { Producer, type MessageToProduce } from '@platformatic/kafka';
import { kafkaOptions } from '../config/env.js';

/** Conexão de envio compartilhada. Conecta no primeiro envio, então o serviço sobe mesmo sem o Kafka. */
@Injectable()
export class KafkaProducer implements OnApplicationShutdown {
  private readonly producer: Producer;
  private readonly topicPrefix: string;

  constructor() {
    const { brokers, topicPrefix } = kafkaOptions();
    this.topicPrefix = topicPrefix;
    this.producer = new Producer({
      clientId: 'api-orders',
      bootstrapBrokers: brokers,
      // Falha logo: quem chama já tem a própria política de novas tentativas.
      connectTimeout: 3_000,
      timeout: 5_000,
      retries: 1,
      retryDelay: 200,
    });
  }

  /** Só termina quando todas as réplicas em dia confirmam. */
  async send(message: MessageToProduce): Promise<void> {
    await this.producer.send({ messages: [{ ...message, topic: this.topicPrefix + message.topic }], acks: -1 });
  }

  async onApplicationShutdown() {
    await this.producer.close();
  }
}
