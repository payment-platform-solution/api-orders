import { existsSync } from 'node:fs';

// Variáveis já definidas no ambiente têm prioridade sobre o .env.
if (existsSync('.env')) process.loadEnvFile('.env');

export function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Defina a variável de ambiente ${name}`);
  return value;
}

export function jwtSecret(): string {
  const secret = required('JWT_SECRET');
  if (secret.length < 32) throw new Error('JWT_SECRET precisa de pelo menos 32 caracteres');
  return secret;
}

export function productsApi(): { url: string; timeoutMs: number } {
  return { url: required('PRODUCTS_URL'), timeoutMs: positiveInt('PRODUCTS_TIMEOUT_MS', 3000) };
}

export function kafkaOptions() {
  return {
    brokers: (process.env.KAFKA_BROKERS ?? 'localhost:9092').split(','),
    /** Separa ambientes no mesmo broker. Vazio em uso normal; os testes definem o seu. */
    topicPrefix: process.env.KAFKA_TOPIC_PREFIX ?? '',
    /** Espera antes da segunda tentativa de consumo; dobra a cada falha. */
    retryMs: positiveInt('CONSUMER_RETRY_MS', 1000),
  };
}

export function outboxPollMs(): number {
  return positiveInt('OUTBOX_POLL_MS', 1000);
}

function positiveInt(name: string, fallback: number): number {
  const value = Number(process.env[name] ?? fallback);
  if (!Number.isInteger(value) || value < 1) throw new Error(`${name} precisa ser um inteiro maior que zero`);
  return value;
}
