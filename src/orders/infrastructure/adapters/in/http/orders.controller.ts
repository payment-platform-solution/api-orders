import type { Mapper } from '@automapper/core';
import { InjectMapper } from '@automapper/nestjs';
import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiHeader,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { CorrelationId, CORRELATION_HEADER } from '../../../../../correlation/correlation-id.js';
import { CustomerGuard, CustomerId } from '../../../../../security/customer.guard.js';
import { OrderPlacement } from '../../../../application/ports/in/order-placement.js';
import { Order } from '../../../../domain/order.js';
import { CreateOrderRequest } from './dto/create-order.request.js';
import { OrderResponse } from './dto/order.response.js';
import { IdempotencyKey, MAX_KEY_LENGTH } from './idempotency-key.decorator.js';

@ApiTags('Pedidos')
@Controller('orders')
export class OrdersController {
  constructor(
    private readonly orders: OrderPlacement,
    @InjectMapper() private readonly mapper: Mapper,
  ) {}

  @ApiOperation({
    summary: 'Cria um pedido',
    description:
      'Não espera estoque nem pagamento: o pedido nasce PENDING. ' +
      'Repetir a mesma chave com o mesmo corpo devolve o pedido original.',
  })
  @ApiBearerAuth()
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description: 'Identifica a tentativa de compra. Gere uma por pedido e repita-a ao tentar de novo.',
    schema: { type: 'string', maxLength: MAX_KEY_LENGTH },
  })
  @ApiHeader({
    name: CORRELATION_HEADER,
    required: false,
    description: 'UUID que acompanha a requisição nas mensagens e nos logs. Se faltar, é gerado. Volta na resposta.',
    schema: { type: 'string', format: 'uuid' },
  })
  @ApiCreatedResponse({ type: OrderResponse })
  @ApiBadRequestResponse({ description: 'Dados inválidos, campo extra ou Idempotency-Key ausente' })
  @ApiUnauthorizedResponse({ description: 'Token ausente, inválido ou expirado' })
  @ApiUnprocessableEntityResponse({ description: 'Produto inexistente ou chave já usada com outro corpo' })
  @ApiServiceUnavailableResponse({ description: 'api-products indisponível; nada foi gravado' })
  @Post()
  @UseGuards(CustomerGuard)
  async create(
    @CustomerId() customerId: string,
    @IdempotencyKey() idempotencyKey: string,
    @CorrelationId() correlationId: string,
    @Body() { items }: CreateOrderRequest,
  ): Promise<OrderResponse> {
    const order = await this.orders.place({ customerId, idempotencyKey, correlationId, items });
    return this.mapper.map(order, Order, OrderResponse);
  }
}
