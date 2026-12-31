import { Logger } from '@nestjs/common';
import { CORRELATION_HEADER } from '../../../../../correlation/correlation-id.js';
import { ProductCatalog, type CatalogProduct } from '../../../../application/ports/out/product-catalog.js';
import { ProductCatalogUnavailableError } from '../../../../domain/errors.js';

/** Consulta o api-products por HTTP. */
export class HttpProductCatalog extends ProductCatalog {
  private readonly logger = new Logger(HttpProductCatalog.name);

  constructor(
    private readonly baseUrl: string,
    private readonly timeoutMs: number,
  ) {
    super();
  }

  async findByIds(ids: string[], correlationId: string): Promise<CatalogProduct[]> {
    try {
      const response = await fetch(new URL('/internal/products/lookup', this.baseUrl), {
        method: 'POST',
        headers: { 'content-type': 'application/json', [CORRELATION_HEADER]: correlationId },
        body: JSON.stringify({ ids }),
        // Vale também para a leitura do corpo.
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (!response.ok) throw new Error(`status ${response.status}`);

      const body: unknown = await response.json();
      if (!Array.isArray(body) || !body.every(isProduct)) throw new Error('resposta fora do contrato');
      return body;
    } catch (cause) {
      this.logger.error(`Falha ao consultar o api-products: ${describe(cause)} correlationId=${correlationId}`);
      throw new ProductCatalogUnavailableError({ cause });
    }
  }
}

function isProduct(value: unknown): value is CatalogProduct {
  const product = value as Partial<CatalogProduct> | null;
  return (
    typeof product?.id === 'string' &&
    typeof product.name === 'string' &&
    Number.isInteger(product.priceCents) &&
    product.priceCents! > 0
  );
}

/** O fetch informa só "fetch failed"; o motivo real fica em cause. */
function describe(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const { code } = (error.cause ?? {}) as { code?: string };
  return code ? `${error.message} (${code})` : error.message;
}
