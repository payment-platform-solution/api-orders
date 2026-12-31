import 'reflect-metadata';
import '../src/config/env.js';
import { setupSwagger } from '../src/config/swagger.js';
import { randomUUID } from 'node:crypto';
import { createServer, type RequestListener, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { json } from 'node:stream/consumers';
import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

// Banco separado: os testes apagam os dados e não podem tocar em db_orders.
process.env.DB_NAME = 'db_orders_test';
process.env.JWT_SECRET = 'segredo-somente-para-testes-com-32-caracteres';
process.env.PRODUCTS_TIMEOUT_MS = '500';

const mug = { id: '11111111-1111-4111-8111-11111111111a', name: 'Caneca', priceCents: 2590 };
const shirt = { id: '22222222-2222-4222-8222-22222222222b', name: 'Camiseta', priceCents: 4999 };

describe('Criação de pedidos (e2e)', () => {
  let app: INestApplication;
  let db: DataSource;
  let customer: string;
  let productsApi: Server;
  let respond: RequestListener;
  let lookups: number;

  const body = {
    items: [
      { productId: mug.id, quantity: 2 },
      { productId: shirt.id, quantity: 3 },
    ],
  };
  const http = () => request(app.getHttpServer());
  const create = (payload: unknown = body, key: string = randomUUID(), token = customer) =>
    http()
      .post('/orders')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', key)
      .send(payload as object);
  const count = async (table: string): Promise<number> =>
    (await db.query(`SELECT count(*)::int AS total FROM ${table}`))[0].total;
  const expectNothingStored = async () => {
    for (const table of ['orders', 'order_items', 'order_status_history']) expect(await count(table)).toBe(0);
  };

  /** Mesmo contrato de POST /internal/products/lookup: ids inexistentes são omitidos. */
  const lookup: RequestListener = async (req, res) => {
    const { ids } = (await json(req)) as { ids: string[] };
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify([mug, shirt].filter((product) => ids.includes(product.id))));
  };

  /** Só responde quando as duas consultas chegarem: assim as duas requisições disputam o INSERT. */
  const holdUntilTwoLookups = () => {
    const waiting: Parameters<RequestListener>[] = [];
    respond = (...exchange) => {
      waiting.push(exchange);
      if (waiting.length === 2) waiting.forEach((args) => lookup(...args));
    };
  };

  beforeAll(async () => {
    productsApi = createServer((req, res) => {
      lookups++;
      if (req.method === 'POST' && req.url === '/internal/products/lookup') return respond(req, res);
      res.writeHead(404).end();
    });
    await new Promise<void>((resolve) => productsApi.listen(0, '127.0.0.1', resolve));
    process.env.PRODUCTS_URL = `http://127.0.0.1:${(productsApi.address() as AddressInfo).port}`;

    const { migrate } = await import('../src/database/migrate.js');
    const { AppModule } = await import('../src/app.module.js');
    await migrate();

    // Sem Kafka: a mensageria é testada em messaging.e2e.spec.ts.
    const { OutboxWorker } = await import('../src/orders/infrastructure/adapters/in/worker/outbox.worker.js');
    const { OrderCommandsConsumer } = await import(
      '../src/orders/infrastructure/adapters/in/kafka/order-commands.consumer.js'
    );
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(OutboxWorker)
      .useValue({})
      .overrideProvider(OrderCommandsConsumer)
      .useValue({})
      .compile();
    app = module.createNestApplication();
    setupSwagger(app);
    await app.init();
    db = app.get(DataSource);
    customer = await app.get(JwtService).signAsync({ sub: 'c1', role: 'CUSTOMER' });
  });

  beforeEach(async () => {
    respond = lookup;
    lookups = 0;
    await db.query('TRUNCATE orders, order_items, order_status_history');
  });

  afterAll(async () => {
    await app?.close();
    productsApi?.closeAllConnections();
    productsApi?.close();
  });

  it('publica a documentação OpenAPI', async () => {
    const { body: docs } = await http().get('/docs-json').expect(200);
    const { post } = docs.paths['/orders'];
    expect(post.security).toEqual([{ bearer: [] }]);
    expect(post.parameters).toContainEqual(
      expect.objectContaining({ name: 'Idempotency-Key', in: 'header', required: true }),
    );
  });

  it('exige um token válido, com sub', async () => {
    await http().post('/orders').set('Idempotency-Key', 'k').send(body).expect(401);
    await create(body, 'k', 'token-invalido').expect(401);
    await create(body, 'k', await app.get(JwtService).signAsync({ role: 'CUSTOMER' })).expect(401);
    await expectNothingStored();
  });

  it('exige Idempotency-Key, com até 255 caracteres', async () => {
    await http().post('/orders').set('Authorization', `Bearer ${customer}`).send(body).expect(400);
    await create(body, ' ').expect(400);
    await create(body, 'k'.repeat(256)).expect(400);
    await expectNothingStored();
  });

  it('cria o pedido com total, nomes e preços do catálogo', async () => {
    const { body: order } = await create(body, 'k1').expect(201);

    const totalCents = 2 * 2590 + 3 * 4999;
    expect(order).toEqual({
      id: expect.any(String),
      status: 'PENDING',
      totalCents,
      items: [
        { productId: mug.id, name: 'Caneca', unitPriceCents: 2590, quantity: 2 },
        { productId: shirt.id, name: 'Camiseta', unitPriceCents: 4999, quantity: 3 },
      ],
      createdAt: expect.any(String),
    });

    expect(await db.query('SELECT * FROM orders')).toMatchObject([
      {
        id: order.id,
        customer_id: 'c1',
        status: 'PENDING',
        total_cents: String(totalCents),
        notified: false,
        idempotency_key: 'k1',
      },
    ]);
    expect(await db.query('SELECT * FROM order_items ORDER BY product_id')).toMatchObject([
      { order_id: order.id, product_id: mug.id, name: 'Caneca', unit_price_cents: 2590, quantity: 2 },
      { order_id: order.id, product_id: shirt.id, name: 'Camiseta', unit_price_cents: 4999, quantity: 3 },
    ]);
    expect(await db.query('SELECT * FROM order_status_history')).toMatchObject([
      { order_id: order.id, status: 'PENDING' },
    ]);
  });

  it('propaga o X-Correlation-Id ao api-products, ao banco e à resposta; se for inválido, gera outro', async () => {
    const correlationId = randomUUID();
    let forwarded: unknown;
    respond = (req, res) => {
      forwarded = req.headers['x-correlation-id'];
      return lookup(req, res);
    };

    const sent = await create().set('X-Correlation-Id', correlationId).expect(201);
    expect(forwarded).toBe(correlationId);
    expect(sent.headers['x-correlation-id']).toBe(correlationId);
    const [row] = await db.query('SELECT correlation_id FROM orders');
    expect(row.correlation_id).toBe(correlationId);

    const invalid = await create().set('X-Correlation-Id', 'abc').expect(201);
    expect(invalid.headers['x-correlation-id']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('recusa preço manipulado', async () => {
    await create({ items: [{ ...body.items[0], price: 1 }] }).expect(400);
    await create({ items: [{ ...body.items[0], unitPriceCents: 1 }] }).expect(400);
    await create({ ...body, totalCents: 1 }).expect(400);
    expect(lookups).toBe(0);
    await expectNothingStored();
  });

  it.each([
    { payload: undefined },
    { payload: [] },
    { payload: {} },
    { payload: { items: [] } },
    { payload: { items: 'x' } },
    { payload: { items: [null] } },
    { payload: { items: ['x'] } },
    { payload: { items: [[{ productId: mug.id, quantity: 1 }]] } },
    { payload: { items: [{ productId: 'abc', quantity: 1 }] } },
    { payload: { items: [{ productId: mug.id }] } },
    { payload: { items: [{ productId: mug.id, quantity: 0 }] } },
    { payload: { items: [{ productId: mug.id, quantity: 1.5 }] } },
    { payload: { items: [{ productId: mug.id, quantity: '1' }] } },
    { payload: { items: [{ productId: mug.id, quantity: 10_001 }] } },
    { payload: { items: [mug.id, mug.id.toUpperCase()].map((productId) => ({ productId, quantity: 1 })) } },
  ])('devolve 400 para %j', async ({ payload }) => {
    // Sem o valor padrão de create, para enviar também um corpo ausente.
    await http()
      .post('/orders')
      .set('Authorization', `Bearer ${customer}`)
      .set('Idempotency-Key', 'k1')
      .send(payload)
      .expect(400);
    await expectNothingStored();
  });

  it('mesma chave e mesmo corpo devolvem o pedido original, mesmo com o catálogo fora do ar', async () => {
    const first = await create(body, 'k1').expect(201);
    respond = (_, res) => void res.writeHead(500).end();

    const second = await create({ items: body.items.toReversed() }, 'k1').expect(201);
    expect(second.body).toEqual(first.body);
    expect(await count('orders')).toBe(1);
  });

  it('mesma chave com outro corpo devolve 422', async () => {
    await create(body, 'k1').expect(201);
    await create({ items: [body.items[0]] }, 'k1').expect(422);
    expect(await count('orders')).toBe(1);
  });

  it('clientes diferentes podem usar a mesma chave', async () => {
    const other = await app.get(JwtService).signAsync({ sub: 'c2' });
    const first = await create(body, 'k1').expect(201);
    const second = await create(body, 'k1', other).expect(201);
    expect(second.body.id).not.toBe(first.body.id);
  });

  it('produto inexistente devolve 422 e não grava nada', async () => {
    const unknown = randomUUID();
    const { body: error } = await create({
      items: [...body.items, { productId: unknown, quantity: 1 }],
    }).expect(422);
    expect(error.message).toContain(unknown);
    await expectNothingStored();
  });

  it.each<[string, RequestListener]>([
    ['responde 500', (_, res) => void res.writeHead(500).end()],
    ['derruba a conexão', (req) => void req.socket.destroy()],
    ['não responde a tempo', () => {}],
    ['responde algo que não é JSON', (_, res) => void res.end('<html>')],
    ['responde um preço inválido', (_, res) => void res.end(JSON.stringify([{ ...mug, priceCents: null }, shirt]))],
  ])('devolve 503 e não grava nada se o api-products %s', async (_, failure) => {
    respond = failure;
    await create(body, 'k1').expect(503);
    await expectNothingStored();

    // A chave continua livre para uma nova tentativa.
    respond = lookup;
    await create(body, 'k1').expect(201);
  });

  it('duas requisições simultâneas com o mesmo corpo geram um só pedido', async () => {
    holdUntilTwoLookups();
    const [a, b] = await Promise.all([create(body, 'k1'), create(body, 'k1')]);

    expect(lookups).toBe(2);
    expect([a.status, b.status]).toEqual([201, 201]);
    expect(a.body).toEqual(b.body);
    expect(await count('orders')).toBe(1);
    expect(await count('order_items')).toBe(2);
    expect(await count('order_status_history')).toBe(1);
  });

  it('duas requisições simultâneas com corpos diferentes: uma cria, a outra recebe 422', async () => {
    holdUntilTwoLookups();
    const results = await Promise.all([create(body, 'k1'), create({ items: [body.items[0]] }, 'k1')]);

    expect(lookups).toBe(2);
    expect(results.map((r) => r.status).sort()).toEqual([201, 422]);
    const [saved] = await db.query('SELECT id FROM orders');
    expect(results.find((r) => r.status === 201)?.body.id).toBe(saved.id);
    expect(await count('orders')).toBe(1);
    expect(await count('order_status_history')).toBe(1);
  });

  it('desfaz pedido e itens se o histórico falhar', async () => {
    await db.query('ALTER TABLE order_status_history ADD CONSTRAINT ck_teste CHECK (false)');
    try {
      await create().expect(500);
    } finally {
      await db.query('ALTER TABLE order_status_history DROP CONSTRAINT ck_teste');
    }
    await expectNothingStored();
  });
});
