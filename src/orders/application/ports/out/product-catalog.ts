export interface CatalogProduct {
  id: string;
  name: string;
  priceCents: number;
}

/** Porta de saída para o catálogo de produtos. */
export abstract class ProductCatalog {
  /**
   * IDs inexistentes são omitidos do resultado.
   * @throws ProductCatalogUnavailableError se o catálogo não responder corretamente.
   */
  abstract findByIds(ids: string[], correlationId: string): Promise<CatalogProduct[]>;
}
