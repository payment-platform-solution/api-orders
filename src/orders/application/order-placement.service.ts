import { createHash } from 'node:crypto';
import { IdempotencyKeyReusedError, UnknownProductsError } from '../domain/errors.js';
import { Order } from '../domain/order.js';
import { OrderPlacement, type PlaceOrder } from './ports/in/order-placement.js';
import type { OrderRepository, StoredOrder } from './ports/out/order.repository.js';
import type { ProductCatalog } from './ports/out/product-catalog.js';

type Lines = PlaceOrder['items'];

export class OrderPlacementService extends OrderPlacement {
  constructor(
    private readonly orders: OrderRepository,
    private readonly products: ProductCatalog,
  ) {
    super();
  }

  async place({ customerId, idempotencyKey: key, correlationId, items }: PlaceOrder): Promise<Order> {
    // A ordem dos itens não muda o pedido, então também não muda o hash.
    const lines = items.toSorted((a, b) => (a.productId < b.productId ? -1 : 1));
    const requestHash = hashOf(lines);

    // Antes de consultar o catálogo: a repetição funciona mesmo com ele fora do ar.
    const previous = await this.orders.findByIdempotencyKey(customerId, key);
    if (previous) return originalOrder(previous, requestHash);

    const order = Order.create(customerId, correlationId, await this.withCatalogData(lines, correlationId));
    if (await this.orders.add(order, { key, requestHash })) return order;

    // Outra requisição com a mesma chave gravou primeiro.
    const winner = await this.orders.findByIdempotencyKey(customerId, key);
    if (!winner) throw new Error(`O pedido ${order.id} não foi gravado, e não há outro com a mesma chave`);
    return originalOrder(winner, requestHash);
  }

  private async withCatalogData(lines: Lines, correlationId: string) {
    const found = await this.products.findByIds(
      lines.map((line) => line.productId),
      correlationId,
    );
    const products = new Map(found.map((product) => [product.id, product]));

    const unknown = lines.filter((line) => !products.has(line.productId));
    if (unknown.length) throw new UnknownProductsError(unknown.map((line) => line.productId));

    return lines.map(({ productId, quantity }) => {
      const { name, priceCents } = products.get(productId)!;
      return { productId, name, unitPriceCents: priceCents, quantity };
    });
  }
}

function originalOrder(stored: StoredOrder, requestHash: string): Order {
  if (stored.requestHash !== requestHash) throw new IdempotencyKeyReusedError();
  return stored.order;
}

function hashOf(lines: Lines): string {
  const content = JSON.stringify(lines.map(({ productId, quantity }) => [productId, quantity]));
  return createHash('sha256').update(content).digest('hex');
}
