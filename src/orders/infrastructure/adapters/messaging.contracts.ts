import { z } from 'zod';
import type { Contracts } from '../../../messaging/message.js';

// Uma mudança incompatível entra como versão nova, ao lado da anterior.

export const PUBLISHED = {
  'order-created': {
    topic: 'orders.order-created',
    versions: {
      1: z.object({
        orderId: z.guid(),
        customerId: z.string().min(1),
        totalCents: z.int().positive(),
        items: z.array(z.object({ productId: z.guid(), quantity: z.int().positive() })).min(1),
      }),
    },
  },
} satisfies Contracts;

const orderCommand = z.object({ orderId: z.guid() });
export type OrderCommand = z.infer<typeof orderCommand>;

export const CONSUMED = {
  'order-confirm': { topic: 'orders.order-confirm', versions: { 1: orderCommand } },
  'order-reject': { topic: 'orders.order-reject', versions: { 1: orderCommand } },
  'order-cancel': { topic: 'orders.order-cancel', versions: { 1: orderCommand } },
} satisfies Contracts;

export const DLQ = 'orders.dlq';
