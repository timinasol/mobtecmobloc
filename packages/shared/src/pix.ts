/**
 * PIX "copia e cola" (BR Code estático, padrão EMV do Banco Central) a partir da chave da empresa.
 * O valor e o identificador (txid) vão no código: o cliente paga o valor exato e a equipe acha o
 * pagamento no extrato pelo identificador. O banco não avisa o sistema: a baixa é conferida no painel.
 */

export type TipoChavePix = 'CPF' | 'CNPJ' | 'EMAIL' | 'TELEFONE' | 'ALEATORIA';

const so = (v: string) => v.replace(/\D/g, '');

/** Reconhece o tipo da chave e devolve como ela entra no BR Code (CPF/CNPJ só dígitos, telefone +55...). */
export function normalizarChavePix(chave: string): { tipo: TipoChavePix; valor: string } | null {
  const c = chave.trim();
  if (!c) return null;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(c)) return { tipo: 'ALEATORIA', valor: c.toLowerCase() };
  if (c.includes('@')) return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c) ? { tipo: 'EMAIL', valor: c.toLowerCase() } : null;
  const d = so(c);
  if (c.startsWith('+')) return d.length >= 12 && d.length <= 13 ? { tipo: 'TELEFONE', valor: `+${d}` } : null;
  if (d.length === 14) return { tipo: 'CNPJ', valor: d };
  if (d.length === 11) {
    // 11 dígitos podem ser CPF ou celular com DDD: com máscara de telefone ou 9 na terceira posição sem pontuação de CPF.
    if (/[()\s-]/.test(c) && !/\./.test(c)) return { tipo: 'TELEFONE', valor: `+55${d}` };
    return { tipo: 'CPF', valor: d };
  }
  if (d.length === 10) return { tipo: 'TELEFONE', valor: `+55${d}` };
  return null;
}

function campo(id: string, valor: string): string {
  return `${id}${String(valor.length).padStart(2, '0')}${valor}`;
}

/** Remove acentos e caracteres fora do padrão do BR Code. */
function textoPix(v: string, max: number): string {
  return v
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9 .\-/]/g, '')
    .trim()
    .toUpperCase()
    .slice(0, max);
}

/** CRC16-CCITT (polinômio 0x1021, início 0xFFFF), exigido no campo 63. */
export function crc16Pix(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export interface PixCopiaEColaInput {
  chave: string;
  recebedor: string;
  cidade: string;
  valorCentavos: number;
  /** Identificador que aparece no extrato (até 25 letras/números). */
  txid?: string;
  descricao?: string;
}

export function gerarPixCopiaECola(input: PixCopiaEColaInput): string {
  const chave = normalizarChavePix(input.chave);
  if (!chave) throw new Error('Chave PIX inválida');
  if (!Number.isInteger(input.valorCentavos) || input.valorCentavos <= 0) throw new Error('Valor do PIX inválido');
  const descricao = input.descricao ? textoPix(input.descricao, 40) : '';
  const conta = campo('00', 'br.gov.bcb.pix') + campo('01', chave.valor) + (descricao ? campo('02', descricao) : '');
  const txid = (input.txid ?? '').replace(/[^A-Za-z0-9]/g, '').slice(0, 25) || '***';
  const recebedor = textoPix(input.recebedor, 25) || 'RECEBEDOR';
  const cidade = textoPix(input.cidade, 15) || 'BRASIL';
  const corpo =
    campo('00', '01') +
    campo('26', conta) +
    campo('52', '0000') +
    campo('53', '986') +
    campo('54', (input.valorCentavos / 100).toFixed(2)) +
    campo('58', 'BR') +
    campo('59', recebedor) +
    campo('60', cidade) +
    campo('62', campo('05', txid)) +
    '6304';
  return corpo + crc16Pix(corpo);
}
