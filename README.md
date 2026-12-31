# api-orders

Criação de pedidos sem duplicar (H04) e mensageria com outbox por coluna (H05).
NestJS 12, TypeORM, AutoMapper, Postgres e Kafka, em arquitetura hexagonal.
Requer Node 26.15.1 (LTS), a versão indicada no `.nvmrc`. Com nvm-windows: `nvm use 26.15.1`.

## Rodar

```bash
# 1. Postgres e Kafka: ver api-gateway/infra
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

## Mensagens

| Mensagem | Tópico | Direção | Efeito |
|---|---|---|---|
| `order-created` v1 | `orders.order-created` | publica | avisa que o pedido está `PENDING` |
| `order-confirm` v1 | `orders.order-confirm` | consome | `PENDING` → `CONFIRMED` |
| `order-reject` v1 | `orders.order-reject` | consome | `PENDING` → `REJECTED` |
| `order-cancel` v1 | `orders.order-cancel` | consome | `PENDING` → `CANCELLED` |

Os três comandos têm o payload `{ "orderId": "<uuid>" }`. A chave no Kafka é o id do pedido. Os contratos ficam em
`src/orders/infrastructure/adapters/messaging.contracts.ts`; uma mudança incompatível entra como versão nova.

```json
{
  "messageId": "<id do pedido>:PENDING",
  "type": "order-created",
  "version": 1,
  "correlationId": "<uuid>",
  "occurredAt": "2026-12-31T12:00:00.000Z",
  "payload": {
    "orderId": "<uuid>",
    "customerId": "cliente-1",
    "totalCents": 5180,
    "items": [{ "productId": "<uuid>", "quantity": 2 }]
  }
}
```

**Publicação:** o estado e `notified = false` são gravados juntos. O `OutboxWorker` busca as linhas pendentes, publica,
espera o Kafka confirmar e grava `notified = true`. Se falhar, tenta de novo após 1 s, 2 s, 4 s... até 5 min.
Uma queda no meio pode repetir a mensagem, sempre com o mesmo `messageId`: quem consome precisa ignorar repetidas.

**Consumo:** o efeito e a linha em `processed_messages` são gravados na mesma transação, então uma repetida não faz nada.
Vão para `orders.dlq`: na hora, mensagem inválida, versão desconhecida, pedido inexistente ou mudança de estado proibida;
após 5 tentativas, os demais erros. A mensagem original não muda; o motivo vai nos cabeçalhos `dlq-*`.

**Correlação:** envie `X-Correlation-Id` com um UUID, ou um será gerado. Ele volta na resposta e segue para o
`api-products`, a coluna `correlation_id`, as mensagens e os logs.

## Arquitetura

```
src/messaging/     envelope, produtor, consumidor e DLQ, sem regras de pedido
src/correlation/   X-Correlation-Id
src/orders/
  domain/        regras do pedido, sem framework
  application/   caso de uso e portas (in / out), sem framework
  infrastructure/
    adapters/
      in/http/          controller, DTOs, erros para HTTP
      in/kafka/         comandos da saga
      in/worker/        publicação das notificações pendentes
      out/persistence/  entidades TypeORM e repositório
      out/http/         cliente do api-products
      out/kafka/        publicação de mensagens
      mapping/          perfil do AutoMapper
```

## Testes

```bash
npm test            # domínio, aplicação e contratos, sem banco nem Kafka
npm run test:e2e    # HTTP + Postgres + Kafka; usa e limpa o banco db_orders_test
```

Os testes e2e simulam o `api-products`, que não precisa estar rodando.
O Kafka é o real, com tópicos próprios (`test-*`) criados no início e apagados no fim.
