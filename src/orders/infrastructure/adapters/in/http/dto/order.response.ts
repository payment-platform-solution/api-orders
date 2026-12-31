import { AutoMap } from '@automapper/classes';
import { ApiProperty } from '@nestjs/swagger';

export class OrderItemResponse {
  @ApiProperty({ format: 'uuid' })
  @AutoMap()
  productId: string;

  @ApiProperty({ example: 'Caneca', description: 'Nome no momento da compra' })
  @AutoMap()
  name: string;

  @ApiProperty({ type: 'integer', example: 2590, description: 'Preço em centavos no momento da compra' })
  @AutoMap()
  unitPriceCents: number;

  @ApiProperty({ type: 'integer', example: 2 })
  @AutoMap()
  quantity: number;
}

export class OrderResponse {
  @ApiProperty({ format: 'uuid' })
  @AutoMap()
  id: string;

  @ApiProperty({ example: 'PENDING' })
  @AutoMap()
  status: string;

  @ApiProperty({ type: 'integer', example: 5180 })
  @AutoMap()
  totalCents: number;

  @ApiProperty({ type: [OrderItemResponse] })
  @AutoMap(() => [OrderItemResponse])
  items: OrderItemResponse[];

  @ApiProperty({ type: String, format: 'date-time' })
  @AutoMap(() => Date)
  createdAt: Date;
}
