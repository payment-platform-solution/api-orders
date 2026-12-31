import { randomUUID } from 'node:crypto';
import { InvalidOrderError } from './errors.js';

/** Limite de ids que o api-products aceita por consulta. */
export const MAX_ITEMS = 100;
/** Com MAX_ITEMS e o maior preço do catálogo, o total ainda é um inteiro seguro. */
export const MAX_QUANTITY = 10_000;

export type OrderStatus = 'PENDING';

export interface OrderItemState {
  productId: string;
  /** Nome e preço são cópias do momento da compra: mudanças no catálogo não alteram o pedido. */
  name: string;
  unitPriceCents: number;
  quantity: number;
}

export interface OrderState {
  id: string;
  customerId: string;
  status: OrderStatus;
  totalCents: number;
  notified: boolean;
  createdAt: Date;
  items: OrderItemState[];
}

export class OrderItem {
  constructor(
    readonly productId: string,
    readonly name: string,
    readonly unitPriceCents: number,
    readonly quantity: number,
  ) {}
}

export class Order {
  private constructor(
    readonly id: string,
    readonly customerId: string,
    readonly status: OrderStatus,
    readonly totalCents: number,
    readonly notified: boolean,
    readonly createdAt: Date,
    readonly items: OrderItem[],
  ) {}

  /** Cria um pedido novo, aplicando as regras de negócio. */
  static create(customerId: string, items: OrderItemState[]): Order {
    if (items.length < 1 || items.length > MAX_ITEMS) {
      throw new InvalidOrderError(`O pedido deve ter de 1 a ${MAX_ITEMS} itens`);
    }
    if (new Set(items.map((item) => item.productId)).size !== items.length) {
      throw new InvalidOrderError('O pedido não pode repetir um produto');
    }
    for (const { quantity, unitPriceCents } of items) {
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
        throw new InvalidOrderError(`A quantidade deve ser um inteiro de 1 a ${MAX_QUANTITY}`);
      }
      if (!Number.isInteger(unitPriceCents) || unitPriceCents < 1) {
        throw new InvalidOrderError('O preço em centavos deve ser um inteiro maior que zero');
      }
    }

    const totalCents = items.reduce((sum, item) => sum + item.unitPriceCents * item.quantity, 0);
    return new Order(randomUUID(), customerId, 'PENDING', totalCents, false, new Date(), toItems(items));
  }

  /** Reconstrói um pedido já persistido. */
  static restore(state: OrderState): Order {
    return new Order(
      state.id,
      state.customerId,
      state.status,
      state.totalCents,
      state.notified,
      state.createdAt,
      toItems(state.items),
    );
  }
}

function toItems(items: OrderItemState[]): OrderItem[] {
  return items.map((item) => new OrderItem(item.productId, item.name, item.unitPriceCents, item.quantity));
}
