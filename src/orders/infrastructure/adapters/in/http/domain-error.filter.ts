import {
  BadRequestException,
  Catch,
  ServiceUnavailableException,
  UnprocessableEntityException,
  type ArgumentsHost,
} from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import {
  IdempotencyKeyReusedError,
  InvalidOrderError,
  ProductCatalogUnavailableError,
  UnknownProductsError,
} from '../../../../domain/errors.js';

/** Traduz erros de domínio para HTTP. */
@Catch(InvalidOrderError, UnknownProductsError, IdempotencyKeyReusedError, ProductCatalogUnavailableError)
export class DomainErrorFilter extends BaseExceptionFilter {
  override catch(error: Error, host: ArgumentsHost) {
    super.catch(toHttp(error), host);
  }
}

function toHttp(error: Error) {
  if (error instanceof ProductCatalogUnavailableError) return new ServiceUnavailableException(error.message);
  if (error instanceof InvalidOrderError) return new BadRequestException(error.message);
  return new UnprocessableEntityException(error.message);
}
