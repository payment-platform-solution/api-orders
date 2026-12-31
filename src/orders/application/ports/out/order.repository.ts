import type { Order, OrderStatus } from '../../../domain/order.js';

export interface Idempotency {
  key: string;
  requestHash: string;
}

export interface StoredOrder {
  order: Order;
  requestHash: string;
}

/** Mensagem recebida, para o efeito dela acontecer uma só vez por consumidor. */
export interface ReceivedMessage {
  consumer: string;
  messageId: string;
}

export interface PublishResult {
  order: Order;
  /** Presente se o envio falhou. */
  error?: unknown;
}

/** Porta de saída. É uma classe abstrata para servir também de token de injeção. */
export abstract class OrderRepository {
  /**
   * Grava pedido, itens e histórico em uma transação.
   * Devolve false, sem gravar nada, se o cliente já tiver um pedido com a mesma chave.
   */
  abstract add(order: Order, idempotency: Idempotency): Promise<boolean>;
  abstract findByIdempotencyKey(customerId: string, key: string): Promise<StoredOrder | null>;
  /**
   * Muda o estado e registra a mensagem na mesma transação.
   * Devolve false, sem mudar nada, se a mensagem já foi processada.
   * @throws OrderNotFoundError se o pedido não existir.
   * @throws InvalidTransitionError se o estado atual não permitir a mudança.
   */
  abstract changeStatusOnce(orderId: string, status: OrderStatus, message: ReceivedMessage): Promise<boolean>;
  /**
   * Bloqueia até `limit` pedidos com notificação pendente, chama `publish` para cada um e grava o resultado.
   * Os pedidos ficam bloqueados até o fim; os já bloqueados por outro worker são ignorados.
   */
  abstract publishPending(
    limit: number,
    publish: (order: Order) => Promise<void>,
    retryDelayMs: (failures: number) => number,
  ): Promise<PublishResult[]>;
}
