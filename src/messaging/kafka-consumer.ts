import { setTimeout as sleep } from 'node:timers/promises';
import { Logger } from '@nestjs/common';
import { Consumer, type Message as KafkaRecord, type MessagesStream } from '@platformatic/kafka';
import { kafkaOptions } from '../config/env.js';
import type { KafkaProducer } from './kafka-producer.js';
import { decode, InvalidMessageError, type Contracts, type Message } from './message.js';

const MAX_ATTEMPTS = 5;
const RECONNECT_MS = 5_000;

export interface ConsumerSettings {
  /** Nome do grupo no Kafka e em processed_messages. */
  name: string;
  /** Tipos de mensagem consumidos. */
  contracts: Contracts;
  dlq: string;
  handle: (message: Message) => Promise<void>;
  /** Erros que não adianta tentar de novo. */
  isPermanent: (error: unknown) => boolean;
}

/**
 * Consome os tópicos dos contratos. O offset só avança depois que a mensagem foi tratada ou está na DLQ:
 * uma queda no meio causa nova entrega, nunca perda.
 */
export class KafkaConsumer {
  private readonly logger: Logger;
  private readonly options = kafkaOptions();
  private readonly stopping = new AbortController();
  private stream?: MessagesStream<Buffer, Buffer, Buffer, Buffer>;
  private running?: Promise<void>;

  constructor(
    private readonly settings: ConsumerSettings,
    private readonly producer: KafkaProducer,
  ) {
    this.logger = new Logger(`KafkaConsumer ${settings.name}`);
  }

  start(): void {
    this.running ??= this.run();
  }

  async stop(): Promise<void> {
    this.stopping.abort();
    await this.stream?.close().catch(() => {});
    await this.running;
  }

  private async run() {
    while (!this.stopping.signal.aborted) {
      try {
        await this.consume();
      } catch (error) {
        if (this.stopping.signal.aborted) return;
        this.logger.error(`Consumo interrompido, reconectando: ${describe(error)}`);
      }
      await sleep(RECONNECT_MS, undefined, { signal: this.stopping.signal }).catch(() => {});
    }
  }

  private async consume() {
    const { brokers, topicPrefix } = this.options;
    const consumer = new Consumer({
      clientId: this.settings.name,
      groupId: topicPrefix + this.settings.name,
      bootstrapBrokers: brokers,
    });
    try {
      this.stream = await consumer.consume({
        topics: Object.values(this.settings.contracts).map(({ topic }) => topicPrefix + topic),
        mode: 'committed',
        // Grupo novo: lê desde o início, para não perder o que chegou antes dele.
        fallbackMode: 'earliest',
        autocommit: false,
        maxWaitTime: 1_000,
      });
      if (this.stopping.signal.aborted) return;
      // Em ordem dentro de cada partição; uma partição em nova tentativa não para as outras.
      await this.stream.process((record) => this.process(record), { concurrency: 3 });
    } finally {
      await consumer.close(true).catch(() => {});
    }
  }

  private async process(record: KafkaRecord): Promise<void> {
    const topic = record.topic.slice(this.options.topicPrefix.length);
    let message: Message;
    try {
      message = decode(record.value, topic, this.settings.contracts);
    } catch (error) {
      if (!(error instanceof InvalidMessageError)) throw error;
      return this.sendToDlq(record, topic, error);
    }

    const label = `${message.messageId} correlationId=${message.correlationId}`;
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.settings.handle(message);
      } catch (error) {
        if (this.settings.isPermanent(error) || attempt === MAX_ATTEMPTS) {
          return this.sendToDlq(record, topic, error, label);
        }
        this.logger.warn(`Tentativa ${attempt} de ${MAX_ATTEMPTS} falhou: ${label}: ${describe(error)}`);
      }
      // Ao encerrar, interrompe a espera com erro: o offset não avança.
      await sleep(this.options.retryMs * 2 ** (attempt - 1), undefined, { signal: this.stopping.signal });
    }
  }

  /** Copia a mensagem original, sem alterar, e explica o motivo nos cabeçalhos. */
  private async sendToDlq(record: KafkaRecord, topic: string, error: unknown, label = 'mensagem inválida') {
    const position = `${topic}[${record.partition}]@${record.offset}`;
    this.logger.error(`Enviando à DLQ ${position}: ${label}: ${describe(error)}`);
    await this.producer.send({
      topic: this.settings.dlq,
      key: record.key ?? undefined,
      value: record.value ?? undefined,
      headers: new Map([
        ...record.headers,
        [Buffer.from('dlq-error'), Buffer.from(describe(error))],
        [Buffer.from('dlq-source'), Buffer.from(position)],
        [Buffer.from('dlq-consumer'), Buffer.from(this.settings.name)],
      ]),
    });
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
