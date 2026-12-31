export interface OutboundMessage {
  /** Previsível: um reenvio usa o mesmo ID. */
  id: string;
  type: string;
  version: number;
  /** Mensagens com a mesma chave chegam em ordem. */
  key: string;
  correlationId: string;
  occurredAt: Date;
  payload: object;
}

/** Porta de saída para as mensagens. */
export abstract class MessagePublisher {
  /** Só termina quando o broker confirma o recebimento. */
  abstract publish(message: OutboundMessage): Promise<void>;
}
