import type { PublishResult } from '../out/order.repository.js';

/** Porta de entrada: publica as mudanças de estado ainda não notificadas. */
export abstract class OrderNotification {
  /** Processa um lote. `full` indica que pode haver mais pedidos esperando. */
  abstract notifyPending(): Promise<{ results: PublishResult[]; full: boolean }>;
}
