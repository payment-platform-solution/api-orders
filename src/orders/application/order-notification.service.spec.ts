import { describe, expect, it } from 'vitest';
import { InvalidTransitionError } from '../domain/errors.js';
import { Order } from '../domain/order.js';
import { retryDelayMs, toMessage } from './order-notification.service.js';

const order = Order.create('c1', 'r1', [{ productId: 'a', name: 'Caneca', unitPriceCents: 2590, quantity: 2 }]);

describe('Notificação de pedidos', () => {
  it('monta a mensagem de PENDING a partir do registro, com ID previsível', () => {
    expect(toMessage(order)).toEqual({
      id: `${order.id}:PENDING`,
      key: order.id,
      type: 'order-created',
      version: 1,
      correlationId: 'r1',
      occurredAt: order.statusChangedAt,
      payload: {
        orderId: order.id,
        customerId: 'c1',
        totalCents: 5180,
        items: [{ productId: 'a', quantity: 2 }],
      },
    });
    expect(toMessage(order).id).toBe(toMessage(order).id);
  });

  it.each(['CONFIRMED', 'REJECTED', 'CANCELLED'] as const)('%s não tem mensagem e já nasce notificado', (status) => {
    const changed = order.changeStatus(status);
    expect(changed).toMatchObject({ id: order.id, status, notified: true, correlationId: 'r1' });
    expect(() => toMessage(changed)).toThrow();
    expect(() => changed.changeStatus('CONFIRMED')).toThrow(InvalidTransitionError);
  });

  it('espera cada vez mais entre as tentativas, até 5 minutos', () => {
    expect([1, 2, 3, 4].map(retryDelayMs)).toEqual([1_000, 2_000, 4_000, 8_000]);
    expect(retryDelayMs(1_000)).toBe(300_000);
  });
});
