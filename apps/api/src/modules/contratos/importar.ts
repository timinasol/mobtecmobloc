/**
 * Contrato anexado (Word .docx, PDF com texto ou .txt/.md) → marcação dos modelos.
 * A troca dos campos pelas variáveis fica em `substituirCamposContrato` (packages/shared).
 */
import mammoth from 'mammoth';
import { parse, NodeType, type HTMLElement, type Node } from 'node-html-parser';
import { extractText, getDocumentProxy } from 'unpdf';
import { juntarLinhasDePdf, marcarTitulos } from '@mobloc/shared';
import { ValidationError } from '@/lib/errors';

export type FormatoContrato = 'docx' | 'pdf' | 'texto';

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export function formatoDoArquivo(nome: string, mimetype: string): FormatoContrato | null {
  const ext = nome.toLowerCase().split('.').pop() ?? '';
  if (mimetype === DOCX || ext === 'docx') return 'docx';
  if (mimetype === 'application/pdf' || ext === 'pdf') return 'pdf';
  if (mimetype.startsWith('text/') || ext === 'txt' || ext === 'md') return 'texto';
  return null;
}

/** Texto de uma célula/linha numa linha só, sem quebrar a marcação de tabela. */
const umaLinha = (s: string) => s.replace(/\s*\n\s*/g, ' ').replace(/\|/g, '/').replace(/\s+/g, ' ').trim();

function inline(no: Node): string {
  if (no.nodeType === NodeType.TEXT_NODE) return no.text.replace(/\s+/g, ' ');
  if (no.nodeType !== NodeType.ELEMENT_NODE) return '';
  const el = no as HTMLElement;
  const tag = el.tagName?.toLowerCase();
  if (tag === 'br') return '\n';
  if (tag === 'img') return '';
  const dentro = el.childNodes.map(inline).join('');
  if ((tag === 'strong' || tag === 'b') && dentro.trim()) {
    // Espaços ficam fora do negrito ("**texto** seguinte").
    const [, ini = '', meio = '', fim = ''] = /^(\s*)([\s\S]*?)(\s*)$/.exec(dentro) ?? [];
    return `${ini}**${meio}**${fim}`;
  }
  return dentro;
}

function blocos(no: Node, saida: string[]): void {
  if (no.nodeType === NodeType.TEXT_NODE) {
    const t = no.text.trim();
    if (t) saida.push(t);
    return;
  }
  if (no.nodeType !== NodeType.ELEMENT_NODE) return;
  const el = no as HTMLElement;
  const tag = el.tagName?.toLowerCase();
  if (tag === 'p') {
    for (const linha of inline(el).split('\n')) {
      const t = linha.trim().replace(/\*\*\s*\*\*/g, '');
      if (t) saida.push(t);
    }
  } else if (tag === 'h1') saida.push(`# ${umaLinha(el.text)}`);
  else if (/^h[2-6]$/.test(tag ?? '')) saida.push(`## ${umaLinha(el.text)}`);
  else if (tag === 'table') {
    for (const tr of el.querySelectorAll('tr')) {
      const celulas = tr.querySelectorAll('td, th').map((c) => umaLinha(c.childNodes.map(inline).join(' ')));
      if (celulas.some((c) => c)) saida.push(`| ${celulas.join(' | ')} |`);
    }
  } else if (tag === 'ul' || tag === 'ol') {
    el.querySelectorAll('li').forEach((li, i) => {
      const t = umaLinha(li.childNodes.map(inline).join(''));
      if (t) saida.push(tag === 'ol' ? `${i + 1}. ${t}` : `• ${t}`);
    });
  } else el.childNodes.forEach((c) => blocos(c, saida));
}

async function docxParaLinhas(buffer: Buffer): Promise<string[]> {
  const { value } = await mammoth.convertToHtml({ buffer });
  const saida: string[] = [];
  parse(value).childNodes.forEach((c) => blocos(c, saida));
  return saida;
}

async function pdfParaLinhas(buffer: Buffer): Promise<string[]> {
  const pdf = await getDocumentProxy(new Uint8Array(buffer));
  const { text } = await extractText(pdf, { mergePages: false });
  const paginas = Array.isArray(text) ? text : [text];
  return juntarLinhasDePdf(paginas.join('\n'));
}

/** Lê o arquivo e devolve o contrato na marcação dos modelos (antes da troca dos campos). */
export async function documentoParaMarcacao(buffer: Buffer, formato: FormatoContrato): Promise<string> {
  let linhas: string[];
  try {
    if (formato === 'docx') linhas = await docxParaLinhas(buffer);
    else if (formato === 'pdf') linhas = await pdfParaLinhas(buffer);
    else linhas = buffer.toString('utf8').replace(/^\uFEFF/, '').split(/\r?\n/);
  } catch {
    throw new ValidationError('Não foi possível ler o arquivo. Envie o contrato em Word (.docx), PDF com texto ou .txt.', undefined, 'CONTRATO_ILEGIVEL');
  }
  const texto = formato === 'texto' ? linhas.join('\n').trim() : marcarTitulos(linhas);
  if (texto.replace(/\s/g, '').length < 50) {
    throw new ValidationError(
      formato === 'pdf'
        ? 'Este PDF não tem texto (parece uma foto ou digitalização). Envie o contrato em Word (.docx) ou num PDF gerado pelo editor de texto.'
        : 'O arquivo está vazio ou quase sem texto.',
      undefined,
      'CONTRATO_SEM_TEXTO',
    );
  }
  return texto;
}
