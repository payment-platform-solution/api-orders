export class InvalidOrderError extends Error {}

export class UnknownProductsError extends Error {
  constructor(ids: string[]) {
    super(`Produto não encontrado: ${ids.join(', ')}`);
  }
}

export class IdempotencyKeyReusedError extends Error {
  constructor() {
    super('A Idempotency-Key já foi usada em um pedido com outro conteúdo');
  }
}

export class ProductCatalogUnavailableError extends Error {
  constructor(options?: ErrorOptions) {
    super('O catálogo de produtos está indisponível. Tente novamente', options);
  }
}
