import type { Order } from '../../../domain/order.js';

export interface Idempotency {
  key: string;
  requestHash: string;
}

export interface StoredOrder {
  order: Order;
  requestHash: string;
}

/** Porta de saída. É uma classe abstrata para servir também de token de injeção. */
export abstract class OrderRepository {
  /**
   * Grava pedido, itens e histórico em uma transação.
   * Devolve false, sem gravar nada, se o cliente já tiver um pedido com a mesma chave.
   */
  abstract add(order: Order, idempotency: Idempotency): Promise<boolean>;
  abstract findByIdempotencyKey(customerId: string, key: string): Promise<StoredOrder | null>;
}
