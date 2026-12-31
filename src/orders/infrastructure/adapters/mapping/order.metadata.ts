import { AutoMap } from '@automapper/classes';
import { Order, OrderItem } from '../../../domain/order.js';

// O domínio não conhece o AutoMapper: os metadados dele são registrados aqui, por fora.
const itemFields = {
  productId: String,
  name: String,
  unitPriceCents: Number,
  quantity: Number,
} as const;

const orderFields = {
  id: String,
  customerId: String,
  status: String,
  totalCents: Number,
  notified: Boolean,
  correlationId: String,
  createdAt: Date,
  statusChangedAt: Date,
} as const;

for (const [field, type] of Object.entries(itemFields)) {
  AutoMap(() => type)(OrderItem.prototype, field);
}
for (const [field, type] of Object.entries(orderFields)) {
  AutoMap(() => type)(Order.prototype, field);
}
AutoMap(() => [OrderItem])(Order.prototype, 'items');
