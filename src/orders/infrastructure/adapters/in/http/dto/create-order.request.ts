import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsInt,
  IsObject,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { MAX_ITEMS, MAX_QUANTITY } from '../../../../../domain/order.js';

export class OrderItemRequest {
  // Minúsculas: é a forma em que o catálogo devolve o id.
  @ApiProperty({ format: 'uuid' })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.toLowerCase() : value))
  @IsUUID()
  productId: string;

  @ApiProperty({ type: 'integer', example: 2, minimum: 1, maximum: MAX_QUANTITY })
  @IsInt()
  @Min(1)
  @Max(MAX_QUANTITY)
  quantity: number;
}

export class CreateOrderRequest {
  @ApiProperty({
    type: [OrderItemRequest],
    minItems: 1,
    maxItems: MAX_ITEMS,
    description: 'Cada produto aparece uma só vez',
  })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(MAX_ITEMS)
  @ArrayUnique((item?: OrderItemRequest) => item?.productId, { message: 'items não pode repetir um produto' })
  // O ValidateNested ignora itens nulos.
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => OrderItemRequest)
  items: OrderItemRequest[];
}
