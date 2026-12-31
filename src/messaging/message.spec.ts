import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { decode, encode, InvalidMessageError } from './message.js';

const contracts = {
  greet: {
    topic: 'people.greet',
    versions: { 1: z.object({ name: z.string() }), 2: z.object({ fullName: z.string() }) },
  },
};
const message = {
  messageId: 'm1:PENDING',
  type: 'greet',
  version: 1,
  correlationId: '3f0c1c1e-0f0e-4b8e-9d0e-5a4f3c2b1a00',
  occurredAt: '2026-12-31T12:00:00.000Z',
  payload: { name: 'Ana' },
};
const read = (value: unknown, topic = 'people.greet') =>
  decode(Buffer.from(JSON.stringify(value)), topic, contracts);

describe('Mensagens', () => {
  it('lê o que foi escrito', () => {
    const { topic, value } = encode(message, contracts);
    expect(topic).toBe('people.greet');
    expect(decode(value, topic, contracts)).toEqual(message);
  });

  it('escolhe o schema pela versão', () => {
    const v2 = { ...message, version: 2, payload: { fullName: 'Ana Lima' } };
    expect(read(v2)).toEqual(v2);
    expect(() => read({ ...v2, version: 1 })).toThrow(InvalidMessageError);
  });

  it('ignora campos extras no envelope e no payload', () => {
    expect(read({ ...message, extra: 1, payload: { name: 'Ana', extra: 1 } })).toEqual(message);
  });

  it.each([
    ['versão desconhecida', { ...message, version: 9 }],
    ['tipo desconhecido', { ...message, type: 'toString' }],
    ['payload inválido', { ...message, payload: {} }],
    ['envelope incompleto', { ...message, correlationId: undefined }],
    ['valor que não é objeto', 'oi'],
  ])('recusa %s', (_, value) => {
    expect(() => read(value)).toThrow(InvalidMessageError);
  });

  it('recusa valor vazio, texto que não é JSON e tópico trocado', () => {
    expect(() => decode(null, 'people.greet', contracts)).toThrow(InvalidMessageError);
    expect(() => decode(Buffer.from('{'), 'people.greet', contracts)).toThrow(InvalidMessageError);
    expect(() => read(message, 'people.other')).toThrow(InvalidMessageError);
  });

  it('não deixa publicar um payload fora do schema', () => {
    expect(() => encode({ ...message, payload: { name: 1 } }, contracts)).toThrow(InvalidMessageError);
  });
});
