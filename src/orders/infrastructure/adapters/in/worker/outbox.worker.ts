import { setTimeout as sleep } from 'node:timers/promises';
import { Injectable, Logger, type BeforeApplicationShutdown, type OnApplicationBootstrap } from '@nestjs/common';
import { outboxPollMs } from '../../../../../config/env.js';
import { OrderNotification } from '../../../../application/ports/in/order-notification.js';

const ERROR_PAUSE_MS = 5_000;

/** Publica as mudanças de estado pendentes. Pode rodar em várias instâncias ao mesmo tempo. */
@Injectable()
export class OutboxWorker implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly logger = new Logger(OutboxWorker.name);
  private readonly pollMs = outboxPollMs();
  private readonly stopping = new AbortController();
  private running?: Promise<void>;

  constructor(private readonly notification: OrderNotification) {}

  onApplicationBootstrap() {
    this.running = this.run();
  }

  /** Espera o lote atual terminar, antes de fechar o banco e o Kafka. */
  async beforeApplicationShutdown() {
    this.stopping.abort();
    await this.running;
  }

  private async run() {
    while (!this.stopping.signal.aborted) {
      const pause = await this.publishBatch();
      if (pause) await sleep(pause, undefined, { signal: this.stopping.signal }).catch(() => {});
    }
  }

  /** Devolve quanto esperar até o próximo lote. */
  private async publishBatch(): Promise<number> {
    try {
      const { results, full } = await this.notification.notifyPending();
      for (const { order, error } of results) {
        const label = `${order.id}:${order.status} correlationId=${order.correlationId}`;
        if (error) this.logger.warn(`Falha ao publicar ${label}: ${error instanceof Error ? error.message : error}`);
        else this.logger.log(`Publicada ${label}`);
      }
      return full ? 0 : this.pollMs;
    } catch (error) {
      this.logger.error('Falha ao processar as notificações pendentes', error);
      return ERROR_PAUSE_MS;
    }
  }
}
