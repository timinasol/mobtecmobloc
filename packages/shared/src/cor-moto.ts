/**
 * Cores de moto: o cadastro da frota guarda a cor como texto ("Preta", "Azul Royal"...).
 * Aqui ela vira um tom para o ícone da moto no app e a bolinha de cor no painel.
 */
export interface CorMoto {
  nome: string;
  hex: string;
}

/** Sugestões do campo "Cor" no painel, na ordem em que aparecem. */
export const CORES_MOTO: readonly CorMoto[] = [
  { nome: 'Preta', hex: '#1F2329' },
  { nome: 'Branca', hex: '#F4F5F7' },
  { nome: 'Cinza', hex: '#8A9099' },
  { nome: 'Prata', hex: '#C3C8CF' },
  { nome: 'Azul', hex: '#2E66A5' },
  { nome: 'Vermelha', hex: '#D23A3A' },
  { nome: 'Verde', hex: '#2F9E5B' },
  { nome: 'Amarela', hex: '#FCC917' },
  { nome: 'Laranja', hex: '#F2862E' },
  { nome: 'Rosa', hex: '#E86FA6' },
  { nome: 'Roxa', hex: '#7A4FC4' },
  { nome: 'Marrom', hex: '#7B5136' },
  { nome: 'Bege', hex: '#D9C3A0' },
  { nome: 'Dourada', hex: '#C9A13B' },
];

/** Cor usada quando o texto não corresponde a nenhuma cor conhecida (azul da marca). */
export const COR_MOTO_PADRAO = '#2E66A5';

const RAIZES: Array<[string, string]> = [
  ['pret', 'Preta'], ['black', 'Preta'], ['branc', 'Branca'], ['white', 'Branca'], ['cinz', 'Cinza'], ['grafite', 'Cinza'],
  ['prat', 'Prata'], ['azul', 'Azul'], ['blue', 'Azul'], ['vermelh', 'Vermelha'], ['red', 'Vermelha'], ['verde', 'Verde'],
  ['green', 'Verde'], ['amarel', 'Amarela'], ['yellow', 'Amarela'], ['laranj', 'Laranja'], ['rosa', 'Rosa'], ['pink', 'Rosa'],
  ['rox', 'Roxa'], ['lilas', 'Roxa'], ['marrom', 'Marrom'], ['bege', 'Bege'], ['dourad', 'Dourada'], ['ouro', 'Dourada'],
];

function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

/** Tom da cor cadastrada; a primeira palavra conhecida vale ("Azul Royal" → azul). */
export function hexDaCor(cor: string | null | undefined): string {
  if (!cor) return COR_MOTO_PADRAO;
  const t = normalizar(cor);
  if (/^#[0-9a-f]{6}$/.test(t)) return t.toUpperCase();
  for (const palavra of t.split(/[\s/,-]+/)) {
    const achada = RAIZES.find(([raiz]) => palavra.startsWith(raiz));
    if (achada) return CORES_MOTO.find((c) => c.nome === achada[1])!.hex;
  }
  return COR_MOTO_PADRAO;
}

/** Cores muito claras precisam de contorno para aparecer sobre fundo branco. */
export function corClara(hex: string): boolean {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.8;
}

const MASCULINO: Record<string, string> = {
  preta: 'preto', branca: 'branco', vermelha: 'vermelho', amarela: 'amarelo', roxa: 'roxo', dourada: 'dourado',
  prateada: 'prateado', escura: 'escuro', clara: 'claro', fosca: 'fosco', metalica: 'metálico', metálica: 'metálico',
};

/**
 * Como o cliente vê a moto no app: só a cor e a marca da locadora, nunca chassi, nome interno ou placa.
 * Ex.: "Preta" → "Veículo Preto - Mobloc".
 */
export function rotuloMotoCliente(cor: string | null | undefined, marca = 'Mobloc'): string {
  const palavras = (cor ?? '').trim().split(/\s+/).filter(Boolean);
  if (!palavras.length) return `Veículo ${marca}`;
  const corMasc = palavras
    .map((p) => {
      const m = MASCULINO[p.toLowerCase()] ?? MASCULINO[normalizar(p)];
      const w = m ?? p.toLowerCase();
      return w.charAt(0).toUpperCase() + w.slice(1);
    })
    .join(' ');
  return `Veículo ${corMasc} - ${marca}`;
}
