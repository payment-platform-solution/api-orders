import { describe, expect, it, vi } from 'vitest';
import { IdempotencyKeyReusedError, InvalidOrderError, UnknownProductsError } from '../domain/errors.js';
import { OrderPlacementService } from './order-placement.service.js';
import type { OrderRepository, StoredOrder } from './ports/out/order.repository.js';

const mug = { id: 'a', name: 'Caneca', priceCents: 2590 };
const shirt = { id: 'b', name: 'Camiseta', priceCents: 4999 };

function setup() {
  const stored = new Map<string, StoredOrder>();
  const orders: Pick<OrderRepository, 'add' | 'findByIdempotencyKey'> = {
    add: async (order, { key, requestHash }) => {
      const id = `${order.customerId}/${key}`;
      if (stored.has(id)) return false;
      stored.set(id, { order, requestHash });
      return true;
    },
    findByIdempotencyKey: async (customerId, key) => stored.get(`${customerId}/${key}`) ?? null,
  };
  const findByIds = vi.fn(async (ids: string[]) => [mug, shirt].filter(({ id }) => ids.includes(id)));
  const service = new OrderPlacementService(orders as OrderRepository, { findByIds });
  const place = (items: { productId: string; quantity: number }[], customerId = 'c1') =>
    service.place({ customerId, idempotencyKey: 'k1', correlationId: 'r1', items });
  return { place, stored, findByIds };
}

const items = [
  { productId: 'b', quantity: 3 },
  { productId: 'a', quantity: 2 },
];

describe('OrderPlacementService', () => {
  it('calcula o total e copia nome e preço de cada item', async () => {
    const order = await setup().place(items);

    expect(order).toMatchObject({ customerId: 'c1', correlationId: 'r1', status: 'PENDING', notified: false });
    expect(order.totalCents).toBe(2 * 2590 + 3 * 4999);
    expect(order.items).toMatchObject([
      { productId: 'a', name: 'Caneca', unitPriceCents: 2590, quantity: 2 },
      { productId: 'b', name: 'Camiseta', unitPriceCents: 4999, quantity: 3 },
    ]);
  });

  it('devolve o pedido original na repetição, em qualquer ordem de itens e sem consultar o catálogo', async () => {
    const { place, findByIds } = setup();
    const first = await place(items);

    expect(await place(items.toReversed())).toBe(first);
    expect(findByIds).toHaveBeenCalledOnce();
  });

  it('recusa a mesma chave com outro conteúdo', async () => {
    const { place } = setup();
    await place(items);
    await expect(place([{ productId: 'a', quantity: 1 }])).rejects.toThrow(IdempotencyKeyReusedError);
  });

  it('separa as chaves por cliente', async () => {
    const { place, stored } = setup();
    await place(items);
    await place(items, 'c2');
    expect(stored.size).toBe(2);
  });

  it('não grava nada se algum produto não existir', async () => {
    const { place, stored } = setup();
    await expect(place([...items, { productId: 'x', quantity: 1 }])).rejects.toThrow(UnknownProductsError);
    expect(stored.size).toBe(0);
  });

  it.each([
    { invalid: [] },
    { invalid: [{ productId: 'a', quantity: 0 }] },
    { invalid: [{ productId: 'a', quantity: 1.5 }] },
    { invalid: [{ productId: 'a', quantity: 10_001 }] },
    { invalid: [{ productId: 'a', quantity: 1 }, { productId: 'a', quantity: 2 }] },
  ])('recusa $invalid', async ({ invalid }) => {
    await expect(setup().place(invalid)).rejects.toThrow(InvalidOrderError);
  });
});
