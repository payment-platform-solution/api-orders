import { z } from 'zod';

/** Tópico e um schema de payload por versão. */
export interface Contract {
  topic: string;
  versions: Record<number, z.ZodType>;
}

/** Contratos por `type` da mensagem. */
export type Contracts = Record<string, Contract>;

const envelope = z.object({
  messageId: z.string().min(1).max(255),
  type: z.string(),
  version: z.int(),
  correlationId: z.guid(),
  occurredAt: z.iso.datetime(),
  payload: z.unknown(),
});

export type Message = z.infer<typeof envelope>;

/** A mensagem não segue o contrato: tentar de novo não resolve. */
export class InvalidMessageError extends Error {}

/** Valida a mensagem e devolve o tópico e o valor a publicar. */
export function encode(message: Message, contracts: Contracts): { topic: string; value: Buffer } {
  const { contract, parsed } = validate(message, contracts);
  return { topic: contract.topic, value: Buffer.from(JSON.stringify(parsed)) };
}

/** Lê e valida uma mensagem recebida de `topic`. Campos desconhecidos são descartados. */
export function decode(value: Buffer | null | undefined, topic: string, contracts: Contracts): Message {
  let json: unknown;
  try {
    json = JSON.parse(value?.toString() ?? '');
  } catch {
    throw new InvalidMessageError('O valor não é JSON');
  }

  const { contract, parsed } = validate(json, contracts);
  if (contract.topic !== topic) throw new InvalidMessageError(`${parsed.type} não pertence ao tópico ${topic}`);
  return parsed;
}

function validate(input: unknown, contracts: Contracts) {
  const message = parse(envelope, input, 'Envelope inválido');
  const contract = Object.hasOwn(contracts, message.type) ? contracts[message.type] : undefined;
  if (!contract) throw new InvalidMessageError(`Tipo desconhecido: ${message.type}`);

  const schema = contract.versions[message.version];
  if (!schema) throw new InvalidMessageError(`Versão desconhecida: ${message.type} v${message.version}`);

  const payload = parse(schema, message.payload, `Payload inválido em ${message.type} v${message.version}`);
  return { contract, parsed: { ...message, payload } };
}

function parse<T>(schema: z.ZodType<T>, input: unknown, problem: string): T {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  throw new InvalidMessageError(`${problem}: ${z.prettifyError(result.error).replaceAll('\n', ' ')}`);
}
