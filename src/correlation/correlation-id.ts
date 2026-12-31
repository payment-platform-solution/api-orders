import { randomUUID } from 'node:crypto';
import { createParamDecorator, Injectable, Logger, type ExecutionContext, type NestMiddleware } from '@nestjs/common';

export const CORRELATION_HEADER = 'x-correlation-id';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

interface CorrelatedRequest {
  method: string;
  originalUrl: string;
  headers: Record<string, string | string[] | undefined>;
  correlationId?: string;
}

interface CorrelatedResponse {
  statusCode: number;
  setHeader(name: string, value: string): void;
  on(event: 'finish', listener: () => void): void;
}

/** Usa o X-Correlation-Id recebido, se for um UUID, ou gera um novo. Ele volta na resposta. */
@Injectable()
export class CorrelationIdMiddleware implements NestMiddleware<CorrelatedRequest, CorrelatedResponse> {
  private readonly logger = new Logger('HTTP');

  use(request: CorrelatedRequest, response: CorrelatedResponse, next: () => void) {
    const received = request.headers[CORRELATION_HEADER];
    const correlationId =
      typeof received === 'string' && UUID.test(received) ? received.toLowerCase() : randomUUID();

    request.correlationId = correlationId;
    response.setHeader(CORRELATION_HEADER, correlationId);
    response.on('finish', () => {
      this.logger.log(
        `${request.method} ${request.originalUrl} ${response.statusCode} correlationId=${correlationId}`,
      );
    });
    next();
  }
}

export const CorrelationId = createParamDecorator((_: unknown, context: ExecutionContext) => {
  return context.switchToHttp().getRequest<CorrelatedRequest>().correlationId;
});
