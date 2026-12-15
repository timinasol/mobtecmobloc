import { describe, expect, it } from 'vitest';
import { alertaListQuerySchema, booleanoQuery, clienteListQuerySchema } from '../src';

describe('booleanoQuery', () => {
  it('lê "false" como false (z.coerce.boolean leria como true)', () => {
    expect(booleanoQuery.parse('false')).toBe(false);
    expect(booleanoQuery.parse('0')).toBe(false);
    expect(booleanoQuery.parse('true')).toBe(true);
    expect(booleanoQuery.parse('1')).toBe(true);
    expect(booleanoQuery.parse(true)).toBe(true);
  });
  it('recusa texto que não é booleano', () => {
    expect(booleanoQuery.safeParse('talvez').success).toBe(false);
  });
  it('filtro de alertas abertos e de lista restritiva', () => {
    expect(alertaListQuerySchema.parse({ resolvido: 'false' }).resolvido).toBe(false);
    expect(alertaListQuerySchema.parse({}).resolvido).toBeUndefined();
    expect(clienteListQuerySchema.parse({ listaRestritiva: 'false' }).listaRestritiva).toBe(false);
  });
});
