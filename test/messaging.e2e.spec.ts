import 'reflect-metadata';
import '../src/config/env.js';
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { Admin, Consumer, Producer } from '@platformatic/kafka';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { OrderNotification } from '../src/orders/application/ports/in/order-notification.js';
import { OrderStatusUpdate } from '../src/orders/application/ports/in/order-status-update.js';
import { MessagePublisher, type OutboundMessage } from '../src/orders/application/ports/out/message-publisher.js';

// Banco e tópicos separados: os testes apagam os dados e não podem tocar nos de desenvolvimento.
const prefix = `test-${randomUUID().slice(0, 8)}.`;
process.env.DB_NAME = 'db_orders_test';
process.env.JWT_SECRET = 'segredo-somente-para-testes-com-32-caracteres';
process.env.KAFKA_TOPIC_PREFIX = prefix;
process.env.OUTBOX_POLL_MS = '100';
process.env.CONSUMER_RETRY_MS = '20';

const brokers = (process.env.KAFKA_BROKERS ?? 'localhost:9092').split(',');
const TOPICS = ['orders.order-created', 'orders.order-confirm', 'orders.order-reject', 'orders.order-cancel', 'orders.dlq'];
const product = { id: '11111111-1111-4111-8111-11111111111a', name: 'Caneca', priceCents: 2590 };

interface Received {
  topic: string;
  key: string;
  value: string;
  headers: Record<string, string>;
}

/** Espera até 30 s, porque o grupo do consumidor leva alguns segundos para se formar. */
const eventually = <T>(check: () => T | Promise<T>) => vi.waitFor(check, { timeout: 30_000, interval: 50 });

describe('Mensageria (e2e, com Kafka)', { timeout: 60_000 }, () => {
  const admin = new Admin({ clientId: 'test-admin', bootstrapBrokers: brokers });
  const producer = new Producer({ clientId: 'test-producer', bootstrapBrokers: brokers });
  const reader = new Consumer({ clientId: 'test-reader', groupId: `${prefix}reader`, bootstrapBrokers: brokers });
  const received: Received[] = [];
  const apps: INestApplication[] = [];
  let productsApi: Server;
  let db: DataSource;

  /** Sem `worker`, as notificações só saem quando o teste chama notifyPending. */
  async function start(
    options: { worker?: boolean; consumer?: boolean; brokers?: string; publisher?: MessagePublisher; updates?: OrderStatusUpdate } = {},
  ) {
    const { AppModule } = await import('../src/app.module.js');
    const { OutboxWorker } = await import('../src/orders/infrastructure/adapters/in/worker/outbox.worker.js');
    const { OrderCommandsConsumer } = await import(
      '../src/orders/infrastructure/adapters/in/kafka/order-commands.consumer.js'
    );
    process.env.KAFKA_BROKERS = options.brokers ?? brokers.join(',');

    const builder = Test.createTestingModule({ imports: [AppModule] });
    if (!options.worker) builder.overrideProvider(OutboxWorker).useValue({});
    if (!options.consumer) builder.overrideProvider(OrderCommandsConsumer).useValue({});
    if (options.publisher) builder.overrideProvider(MessagePublisher).useValue(options.publisher);
    if (options.updates) builder.overrideProvider(OrderStatusUpdate).useValue(options.updates);

    const app = (await builder.compile()).createNestApplication();
    await app.init();
    apps.push(app);
    return app;
  }

  async function createOrder(app: INestApplication, correlationId: string = randomUUID()) {
    const token = await app.get(JwtService).signAsync({ sub: 'c1' });
    return request(app.getHttpServer())
      .post('/orders')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', randomUUID())
      .set('X-Correlation-Id', correlationId)
      .send({ items: [{ productId: product.id, quantity: 2 }] });
  }

  const notifyPending = (app: INestApplication) => app.get(OrderNotification).notifyPending();
  const row = async (id: string) => (await db.query('SELECT * FROM orders WHERE id = $1', [id]))[0];
  const created = (orderId: string) =>
    received.filter(({ topic, key }) => topic === 'orders.order-created' && key === orderId);
  const inDlq = (key: string) => received.filter((message) => message.topic === 'orders.dlq' && message.key === key);

  const command = (type: string, orderId: string, change: object = {}) => ({
    messageId: `${randomUUID()}:CONFIRMING`,
    type,
    version: 1,
    correlationId: randomUUID(),
    occurredAt: new Date().toISOString(),
    payload: { orderId },
    ...change,
  });
  const send = (topic: string, key: string, value: unknown) =>
    producer.send({
      messages: [
        {
          topic: prefix + topic,
          key: Buffer.from(key),
          value: Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)),
        },
      ],
    });

  beforeAll(async () => {
    await admin.createTopics({ topics: TOPICS.map((topic) => prefix + topic), partitions: 3, replicas: 1 });

    productsApi = createServer((_, res) => void res.end(JSON.stringify([product])));
    await new Promise<void>((resolve) => productsApi.listen(0, '127.0.0.1', resolve));
    process.env.PRODUCTS_URL = `http://127.0.0.1:${(productsApi.address() as AddressInfo).port}`;

    const { migrate } = await import('../src/database/migrate.js');
    const { databaseOptions } = await import('../src/database/database.options.js');
    await migrate();
    db = await new DataSource(databaseOptions()).initialize();

    const stream = await reader.consume({
      topics: ['orders.order-created', 'orders.dlq'].map((topic) => prefix + topic),
      mode: 'earliest',
      maxWaitTime: 200,
    });
    stream.on('data', ({ topic, key, value, headers }) => {
      received.push({
        topic: topic.slice(prefix.length),
        key: String(key),
        value: String(value),
        headers: Object.fromEntries([...headers].map(([name, content]) => [String(name), String(content)])),
      });
    });
  });

  beforeEach(() => db.query('TRUNCATE orders, order_items, order_status_history, processed_messages'));

  afterEach(async () => {
    await Promise.all(apps.splice(0).map((app) => app.close()));
  });

  afterAll(async () => {
    await reader.close(true);
    await producer.close();
    await admin.deleteTopics({ topics: TOPICS.map((topic) => prefix + topic) });
    await admin.deleteGroups({ groups: [`${prefix}reader`, `${prefix}api-orders`] }).catch(() => {});
    await admin.close();
    await db?.destroy();
    productsApi?.close();
  });

  describe('publicação', () => {
    it('publica order-created com o correlationId da requisição e marca o pedido', async () => {
      const app = await start({ worker: true });
      const correlationId = randomUUID();
      const { body: order } = await createOrder(app, correlationId);

      await eventually(() => expect(created(order.id)).toHaveLength(1));
      expect(JSON.parse(created(order.id)[0].value)).toEqual({
        messageId: `${order.id}:PENDING`,
        type: 'order-created',
        version: 1,
        correlationId,
        occurredAt: order.createdAt,
        payload: {
          orderId: order.id,
          customerId: 'c1',
          totalCents: 5180,
          items: [{ productId: product.id, quantity: 2 }],
        },
      });
      await eventually(async () =>
        expect(await row(order.id)).toMatchObject({
          notified: true,
          notified_at: expect.any(Date),
          notify_attempts: 0,
          correlation_id: correlationId,
        }),
      );
    });

    it('transação desfeita não deixa linha pendente', async () => {
      const app = await start();
      await db.query('ALTER TABLE order_status_history ADD CONSTRAINT ck_teste CHECK (false)');
      try {
        expect((await createOrder(app)).status).toBe(500);
      } finally {
        await db.query('ALTER TABLE order_status_history DROP CONSTRAINT ck_teste');
      }
      expect((await notifyPending(app)).results).toEqual([]);
      expect(await db.query('SELECT 1 FROM orders')).toEqual([]);
    });

    it('com o Kafka parado, cria o pedido; a mensagem sai quando ele volta', async () => {
      const offline = await start({ worker: true, brokers: '127.0.0.1:1' });
      const { status, body: order } = await createOrder(offline);
      expect(status).toBe(201);

      await eventually(async () => expect((await row(order.id)).notify_attempts).toBeGreaterThanOrEqual(1));
      expect(await row(order.id)).toMatchObject({ notified: false, notified_at: null });
      expect((await row(order.id)).next_notify_at.getTime()).toBeGreaterThan(Date.parse(order.createdAt));
      await offline.close();
      expect(created(order.id)).toHaveLength(0);

      await start({ worker: true });
      await eventually(() => expect(created(order.id)).toHaveLength(1));
    });

    it('adia cada nova tentativa por mais tempo', async () => {
      const app = await start({ publisher: { publish: () => Promise.reject(new Error('fora do ar')) } });
      const { body: order } = await createOrder(app);

      const delays: number[] = [];
      for (let attempt = 1; attempt <= 3; attempt++) {
        await db.query('UPDATE orders SET next_notify_at = now()');
        await notifyPending(app);
        const [{ attempts, delay }] = await db.query(
          'SELECT notify_attempts AS attempts, extract(epoch FROM next_notify_at - now())::float AS delay FROM orders',
        );
        expect(attempts).toBe(attempt);
        delays.push(Math.round(delay));
        // Ainda não chegou a hora: não é processado.
        expect((await notifyPending(app)).results).toEqual([]);
      }
      expect(delays).toEqual([1, 2, 4]);
      expect((await row(order.id)).notified).toBe(false);
    });

    it('queda depois de publicar e antes de gravar reenvia com o mesmo messageId', async () => {
      const app = await start();
      const { body: order } = await createOrder(app);

      const real = app.get(MessagePublisher);
      const publish = real.publish.bind(real);
      vi.spyOn(real, 'publish').mockImplementationOnce(async (message) => {
        await publish(message);
        // Derruba a conexão do worker: a transação dele não chega ao commit.
        await db.query(
          `SELECT pg_terminate_backend(pid) FROM pg_stat_activity
           WHERE datname = current_database() AND state = 'idle in transaction'`,
        );
      });
      await expect(notifyPending(app)).rejects.toThrow();
      expect((await row(order.id)).notified).toBe(false);

      await notifyPending(app);
      expect((await row(order.id)).notified).toBe(true);
      await eventually(() => expect(created(order.id)).toHaveLength(2));
      const ids = created(order.id).map(({ value }) => JSON.parse(value).messageId);
      expect(ids).toEqual([`${order.id}:PENDING`, `${order.id}:PENDING`]);
    });

    it('dois workers simultâneos não processam a mesma linha, e o estado não muda durante o envio', async () => {
      const release = { now: () => {} };
      const released = new Promise<void>((resolve) => (release.now = resolve));
      const sent: OutboundMessage[] = [];
      const publisher: MessagePublisher = {
        publish: async (message) => {
          sent.push(message);
          await released;
        },
      };
      const [a, b] = [await start({ publisher }), await start({ publisher })];
      const { body: order } = await createOrder(a);

      const first = notifyPending(a);
      await eventually(() => expect(sent).toHaveLength(1));
      expect((await notifyPending(b)).results).toEqual([]);

      let changed = false;
      const change = b
        .get(OrderStatusUpdate)
        .apply(order.id, 'CONFIRMED', { consumer: 'teste', messageId: 'm1' })
        .then(() => (changed = true));
      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(changed).toBe(false);

      release.now();
      await Promise.all([first, change]);
      expect(sent).toHaveLength(1);
      expect(await row(order.id)).toMatchObject({ status: 'CONFIRMED', notified: true, notified_at: null });
    });

    it('divide 50 pedidos entre dois workers sem repetir nenhum', async () => {
      const sent: string[] = [];
      const publisher: MessagePublisher = { publish: async ({ id }) => void sent.push(id) };
      const [a, b] = [await start({ publisher }), await start({ publisher })];
      await Promise.all(Array.from({ length: 50 }, () => createOrder(a)));

      while ((await Promise.all([notifyPending(a), notifyPending(b)])).some(({ results }) => results.length));
      expect(sent).toHaveLength(50);
      expect(new Set(sent).size).toBe(50);
    });

    it('o índice parcial cobre só o que falta notificar', async () => {
      const [{ indexdef }] = await db.query(
        `SELECT indexdef FROM pg_indexes WHERE indexname = 'ix_orders_pending_notification'`,
      );
      expect(indexdef).toMatch(/\(next_notify_at\) WHERE \(notified = false\)/);
    });
  });

  describe('consumo', () => {
    const history = async (orderId: string) =>
      (await db.query('SELECT status FROM order_status_history WHERE order_id = $1 ORDER BY id', [orderId])).map(
        ({ status }: { status: string }) => status,
      );

    it.each([
      ['order-confirm', 'CONFIRMED'],
      ['order-reject', 'REJECTED'],
      ['order-cancel', 'CANCELLED'],
    ])('%s entregue duas vezes tem um só efeito: %s', async (type, status) => {
      const app = await start({ consumer: true });
      const { body: order } = await createOrder(app);
      const message = command(type, order.id);

      await send(`orders.${type}`, order.id, message);
      await send(`orders.${type}`, order.id, message);
      // Mesma chave, mesma partição: quando esta chega à DLQ, as duas anteriores já foram tratadas.
      await send(`orders.${type}`, order.id, 'fim');
      await eventually(() => expect(inDlq(order.id)).toHaveLength(1));

      expect(inDlq(order.id)[0].value).toBe('fim');
      expect(await history(order.id)).toEqual(['PENDING', status]);
      expect(await row(order.id)).toMatchObject({ status, notified: true, notified_at: null, notify_attempts: 0 });
      expect(await db.query('SELECT consumer, message_id FROM processed_messages')).toEqual([
        { consumer: 'api-orders', message_id: message.messageId },
      ]);
    });

    it('ignora campo extra; versão desconhecida vai direto para a DLQ, sem alterar a mensagem', async () => {
      const app = await start({ consumer: true });
      const { body: order } = await createOrder(app);

      const unknown = command('order-confirm', order.id, { version: 99 });
      await send('orders.order-confirm', order.id, unknown);
      await send(
        'orders.order-confirm',
        order.id,
        command('order-confirm', order.id, { extra: 1, payload: { orderId: order.id, extra: 1 } }),
      );

      await eventually(async () => expect((await row(order.id)).status).toBe('CONFIRMED'));
      await eventually(() => expect(inDlq(order.id)).toHaveLength(1));
      const [dead] = inDlq(order.id);
      expect(JSON.parse(dead.value)).toEqual(unknown);
      expect(dead.headers['dlq-error']).toContain('Versão desconhecida');
      expect(dead.headers['dlq-source']).toMatch(/^orders\.order-confirm\[\d\]@\d+$/);
    });

    it('pedido inexistente ou mudança proibida vai direto para a DLQ, sem ficar como processada', async () => {
      const app = await start({ consumer: true });
      const { body: order } = await createOrder(app);
      const missing = randomUUID();
      await send('orders.order-confirm', missing, command('order-confirm', missing));
      await eventually(() => expect(inDlq(missing)).toHaveLength(1));
      expect(await db.query('SELECT 1 FROM processed_messages')).toEqual([]);

      await send('orders.order-confirm', order.id, command('order-confirm', order.id));
      await send('orders.order-confirm', order.id, command('order-confirm', order.id));
      await eventually(() => expect(inDlq(order.id)).toHaveLength(1));
      expect(await history(order.id)).toEqual(['PENDING', 'CONFIRMED']);
    });

    it('erro transitório é repetido e só vai para a DLQ após 5 tentativas', async () => {
      const attempts = new Map<string, number>();
      const recovers = randomUUID();
      const fails = randomUUID();
      const updates: OrderStatusUpdate = {
        apply: async (orderId) => {
          const attempt = (attempts.get(orderId) ?? 0) + 1;
          attempts.set(orderId, attempt);
          if (orderId === fails || attempt < 3) throw new Error('banco indisponível');
          return true;
        },
      };
      await start({ consumer: true, updates });

      await send('orders.order-confirm', recovers, command('order-confirm', recovers));
      await send('orders.order-confirm', fails, command('order-confirm', fails));
      await eventually(() => expect(inDlq(fails)).toHaveLength(1));
      await eventually(() => expect(attempts.get(recovers)).toBe(3));

      expect(attempts.get(fails)).toBe(5);
      expect(inDlq(fails)[0].headers['dlq-error']).toBe('banco indisponível');
      expect(inDlq(recovers)).toHaveLength(0);
    });
  });
});
