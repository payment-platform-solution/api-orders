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

export class OrderNotFoundError extends Error {
  constructor(id: string) {
    super(`Pedido ${id} não encontrado`);
  }
}

export class InvalidTransitionError extends Error {
  constructor(id: string, from: string, to: string) {
    super(`O pedido ${id} não pode passar de ${from} para ${to}`);
  }
}

export class ProductCatalogUnavailableError extends Error {
  constructor(options?: ErrorOptions) {
    super('O catálogo de produtos está indisponível. Tente novamente', options);
  }
}
