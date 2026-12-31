import type { OrderStatus } from '../../../domain/order.js';
import type { ReceivedMessage } from '../out/order.repository.js';

/** Porta de entrada: aplica as decisões da saga a um pedido. */
export abstract class OrderStatusUpdate {
  /**
   * Devolve false, sem efeito, se a mensagem já foi processada.
   * @throws OrderNotFoundError se o pedido não existir.
   * @throws InvalidTransitionError se o estado atual não permitir a mudança.
   */
  abstract apply(orderId: string, status: OrderStatus, message: ReceivedMessage): Promise<boolean>;
}
