import type { Order } from '../../../domain/order.js';

export interface PlaceOrder {
  customerId: string;
  idempotencyKey: string;
  /** ID da requisição; acompanha o pedido no banco, nas mensagens e nos logs. */
  correlationId: string;
  items: { productId: string; quantity: number }[];
}

/** Porta de entrada: o que o mundo externo pode pedir aos pedidos. */
export abstract class OrderPlacement {
  /**
   * Cria o pedido ou, se a chave já foi usada com o mesmo conteúdo, devolve o original.
   * @throws IdempotencyKeyReusedError se a chave já foi usada com outro conteúdo.
   * @throws UnknownProductsError se algum produto não existir.
   * @throws ProductCatalogUnavailableError se não for possível consultar os preços.
   */
  abstract place(command: PlaceOrder): Promise<Order>;
}
