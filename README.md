# api-orders

Criação de pedidos sem duplicar (H04). NestJS 12, TypeORM, AutoMapper e Postgres, em arquitetura hexagonal.
Requer Node 26.15.1 (LTS), a versão indicada no `.nvmrc`. Com nvm-windows: `nvm use 26.15.1`.

## Rodar

```bash
# 1. Postgres: ver api-gateway/infra
# 2. api-products em http://localhost:3001, com o mesmo JWT_SECRET
# 3. Neste projeto
cp .env.example .env     # preencha DB_PASSWORD e JWT_SECRET
npm install
npm run migration:run    # cria db_orders e as tabelas
npm run start:dev        # http://localhost:3002
```

## Documentação (Swagger)

- Interface: http://localhost:3002/docs
- OpenAPI em JSON: http://localhost:3002/docs-json

## Criar um pedido

```http
POST /orders
Authorization: Bearer <jwt>
Idempotency-Key: 7d0c1c1e-0f0e-4b8e-9d0e-5a4f3c2b1a00

{ "items": [{ "productId": "<uuid>", "quantity": 2 }] }
```

De 1 a 100 itens, sem repetir produto; `quantity` de 1 a 10.000.

| Status | Quando |
|---|---|
| 201 | Pedido criado, ou o original se a chave e o corpo forem os mesmos |
| 400 | Dados inválidos, campo extra (como `price`) ou `Idempotency-Key` ausente |
| 401 | Token ausente, inválido, expirado ou sem `sub` |
| 422 | Produto inexistente, ou chave já usada com outro corpo |
| 503 | `api-products` indisponível; nada é gravado, e a mesma chave pode ser reenviada |

**Token:** `Authorization: Bearer <jwt>`, assinado em HS256 com `JWT_SECRET`. O cliente é a claim `sub`.

**Preços:** nome e preço vêm do `api-products` e são copiados para os itens. Mudanças no catálogo não alteram o pedido.

## Como a duplicação é evitada

1. Se já existe um pedido com a chave, ele é comparado e devolvido, sem consultar o catálogo.
2. Se não existe, os preços são buscados, e pedido, itens e histórico são gravados em uma transação.
3. `UNIQUE (customer_id, idempotency_key)` com `ON CONFLICT DO NOTHING` decide as corridas. Quem perde lê o pedido existente.

A comparação usa `request_hash`, o SHA-256 dos itens ordenados por produto. A ordem dos itens no corpo não importa.

O pedido nasce com `status = PENDING` e `notified = false`. O `notified` não aparece na resposta.

## Arquitetura

```
src/orders/
  domain/        regras do pedido, sem framework
  application/   caso de uso e portas (in / out), sem framework
  infrastructure/
    adapters/
      in/http/          controller, DTOs, erros para HTTP
      out/persistence/  entidades TypeORM e repositório
      out/http/         cliente do api-products
      mapping/          perfil do AutoMapper
```

## Testes

```bash
npm test            # domínio e aplicação, sem banco
npm run test:e2e    # HTTP + Postgres; usa e limpa o banco db_orders_test
```

Os testes e2e simulam o `api-products`, que não precisa estar rodando.
