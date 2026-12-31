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
  const timeoutMs = Number(process.env.PRODUCTS_TIMEOUT_MS ?? 3000);
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1) {
    throw new Error('PRODUCTS_TIMEOUT_MS precisa ser um inteiro maior que zero');
  }
  return { url: required('PRODUCTS_URL'), timeoutMs };
}
