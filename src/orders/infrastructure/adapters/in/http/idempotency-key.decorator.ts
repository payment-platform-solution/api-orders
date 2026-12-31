import { BadRequestException, createParamDecorator, type ExecutionContext } from '@nestjs/common';

export const MAX_KEY_LENGTH = 255;

/** Valor do cabeçalho Idempotency-Key, que é obrigatório. */
export const IdempotencyKey = createParamDecorator((_: unknown, context: ExecutionContext): string => {
  const request = context.switchToHttp().getRequest<{ headers: Record<string, string | undefined> }>();
  const key = request.headers['idempotency-key']?.trim();
  if (!key) throw new BadRequestException('O cabeçalho Idempotency-Key é obrigatório');
  if (key.length > MAX_KEY_LENGTH) {
    throw new BadRequestException(`A Idempotency-Key aceita até ${MAX_KEY_LENGTH} caracteres`);
  }
  return key;
});
