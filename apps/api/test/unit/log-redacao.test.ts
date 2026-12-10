import { describe, expect, it } from 'vitest';
import { ocultarSegredosDaUrl } from '@/app';

describe('logs não gravam segredos da URL', () => {
  it('oculta o token do webhook do Traccar e assinaturas de links', () => {
    expect(ocultarSegredosDaUrl('/api/v1/webhooks/tracker?token=abc123')).toBe('/api/v1/webhooks/tracker?token=[oculto]');
    expect(ocultarSegredosDaUrl('/api/v1/arquivos?key=a%2Fb&exp=1&sig=ff00')).toBe('/api/v1/arquivos?key=a%2Fb&exp=1&sig=[oculto]');
    expect(ocultarSegredosDaUrl('/api/v1/motos?page=2')).toBe('/api/v1/motos?page=2');
  });
});
