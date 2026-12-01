import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LocalStorageService } from '@/integrations/storage';

describe('LocalStorageService', () => {
  let dir: string;
  let storage: LocalStorageService;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'mobloc-storage-'));
    storage = new LocalStorageService({ dir, publicApiUrl: 'https://api.exemplo.com/', secret: 'segredo-de-teste-com-tamanho' });
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('grava, lê, informa o tipo e apaga', async () => {
    const salvo = await storage.put('t1/vistorias/a.png', Buffer.from('abc'), 'image/png');
    expect(salvo.tamanhoBytes).toBe(3);
    expect((await storage.get('t1/vistorias/a.png')).toString()).toBe('abc');
    expect(await storage.contentType('t1/vistorias/a.png')).toBe('image/png');
    await storage.delete('t1/vistorias/a.png');
    await expect(storage.get('t1/vistorias/a.png')).rejects.toThrow();
  });

  it('recusa chaves que saem do diretório raiz', async () => {
    await expect(storage.put('../fora.txt', Buffer.from('x'), 'text/plain')).rejects.toThrow('inválida');
    expect(() => storage.caminho('/etc/passwd')).toThrow('inválida');
  });

  it('gera link assinado válido e rejeita adulteração e expiração', async () => {
    const url = new URL(await storage.signedUrl('t1/c.pdf', 60));
    expect(url.origin + url.pathname).toBe('https://api.exemplo.com/api/v1/arquivos');
    const key = url.searchParams.get('key') ?? '';
    const exp = Number(url.searchParams.get('exp'));
    const sig = url.searchParams.get('sig') ?? '';
    expect(storage.verificar(key, exp, sig)).toBe(true);
    expect(storage.verificar('t1/outro.pdf', exp, sig)).toBe(false);
    expect(storage.verificar(key, exp + 1, sig)).toBe(false);
    expect(storage.verificar(key, Math.floor(Date.now() / 1000) - 1, sig)).toBe(false);
  });
});
