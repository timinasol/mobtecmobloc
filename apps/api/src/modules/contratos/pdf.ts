import PDFDocument from 'pdfkit';
import { LOGO_MOBLOC_PNG } from './logo';

export interface EvidenciasAssinatura {
  signatario: string;
  cpf: string;
  hashDocumentoOriginal: string;
  ip: string | null;
  userAgent: string | null;
  dispositivo: string | null;
  lat: number | null;
  lng: number | null;
  assinadoEm: Date;
  assinaturaPng: Buffer;
  selfiePng?: Buffer | null;
}

// Paleta do Manual de Identidade (v4): azul-noite (texto/títulos), azul Mobloc (destaques), azul profundo (faixa do timbrado).
const AZUL = '#2A3A59';
const AZUL_MOBLOC = '#2D65A2';
const AZUL_PROFUNDO = '#0A2463';
const GRAFITE = '#3B4252';
const NEVOA = '#EEF2F7';
const MARGEM = 56;

type Bloco =
  | { tipo: 'titulo' | 'secao' | 'paragrafo'; texto: string }
  | { tipo: 'tabela'; linhas: string[][] }
  | { tipo: 'pagina' };

/** Marcação simples dos templates: "# " título, "## " seção, "| a | b |" tabela, "---" nova página, "**negrito**". */
export function lerBlocos(texto: string): Bloco[] {
  const blocos: Bloco[] = [];
  let par: string[] = [];
  let tabela: string[][] = [];
  const fecharPar = () => {
    if (par.length) blocos.push({ tipo: 'paragrafo', texto: par.join('\n') });
    par = [];
  };
  const fecharTabela = () => {
    if (tabela.length) blocos.push({ tipo: 'tabela', linhas: tabela });
    tabela = [];
  };
  for (const bruta of texto.split('\n')) {
    const l = bruta.trimEnd();
    if (/^\|.*\|$/.test(l.trim())) {
      fecharPar();
      tabela.push(l.trim().slice(1, -1).split('|').map((c) => c.trim()));
      continue;
    }
    fecharTabela();
    if (!l.trim()) fecharPar();
    else if (l.trim() === '---') {
      fecharPar();
      blocos.push({ tipo: 'pagina' });
    } else if (l.startsWith('## ')) {
      fecharPar();
      blocos.push({ tipo: 'secao', texto: l.slice(3).trim() });
    } else if (l.startsWith('# ')) {
      fecharPar();
      blocos.push({ tipo: 'titulo', texto: l.slice(2).trim() });
    } else par.push(l);
  }
  fecharPar();
  fecharTabela();
  return blocos;
}

/** Texto com trechos **em negrito** (justificado só sem negrito: o pdfkit erra o espaçamento em texto encadeado). */
function textoRico(doc: PDFKit.PDFDocument, texto: string, opts: PDFKit.Mixins.TextOptions, x?: number, y?: number) {
  const partes = texto.split(/\*\*/).map((t, i) => ({ t, negrito: i % 2 === 1 })).filter((p) => p.t.length > 0);
  if (partes.length === 0) return;
  const align = partes.length === 1 && !partes[0]!.negrito ? opts.align : 'left';
  partes.forEach((p, i) => {
    doc.font(p.negrito ? 'Helvetica-Bold' : 'Helvetica');
    const o = { ...opts, align, continued: i < partes.length - 1 };
    if (i === 0 && x !== undefined) doc.text(p.t, x, y, o);
    else doc.text(p.t, o);
  });
  doc.font('Helvetica');
}

function cabecalho(doc: PDFKit.PDFDocument) {
  doc.save().rect(0, 0, doc.page.width, 14).fill(AZUL_PROFUNDO).restore();
  try {
    doc.image(LOGO_MOBLOC_PNG, MARGEM, 30, { height: 26 });
  } catch {
    doc.fillColor(AZUL).fontSize(16).text('mobloc', MARGEM, 32);
  }
  doc.save().moveTo(MARGEM, 66).lineTo(doc.page.width - MARGEM, 66).lineWidth(0.5).strokeColor('#D6DCE6').stroke().restore();
  doc.fillColor('#222').font('Helvetica').fontSize(10);
  doc.x = MARGEM;
  doc.y = 84;
}

function tabela(doc: PDFKit.PDFDocument, linhas: string[][]) {
  const largura = doc.page.width - MARGEM * 2;
  const col1 = Math.round(largura * 0.36);
  const pad = 5;
  doc.fontSize(9.5);
  for (const [a = '', b = ''] of linhas) {
    const hA = doc.font('Helvetica-Bold').heightOfString(a.replace(/\*\*/g, ''), { width: col1 - pad * 2 });
    const hB = doc.font('Helvetica').heightOfString(b.replace(/\*\*/g, ''), { width: largura - col1 - pad * 2 });
    const h = Math.max(hA, hB) + pad * 2;
    if (doc.y + h > doc.page.height - 70) doc.addPage();
    const y = doc.y;
    doc.save().rect(MARGEM, y, col1, h).fill(NEVOA).restore();
    doc.save().rect(MARGEM, y, largura, h).lineWidth(0.5).strokeColor('#C9D2DF').stroke().moveTo(MARGEM + col1, y).lineTo(MARGEM + col1, y + h).stroke().restore();
    doc.fillColor(AZUL).font('Helvetica-Bold').text(a.replace(/\*\*/g, ''), MARGEM + pad, y + pad, { width: col1 - pad * 2 });
    doc.fillColor('#222');
    textoRico(doc, b, { width: largura - col1 - pad * 2 }, MARGEM + col1 + pad, y + pad);
    doc.x = MARGEM;
    doc.y = y + h;
  }
  doc.moveDown(0.6);
}

/** Gera o PDF do contrato. Com `evidencias`, acrescenta a página de assinatura (PDF final imutável). */
export function gerarPdfContrato(titulo: string, texto: string, evidencias?: EvidenciasAssinatura): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margins: { top: 84, bottom: 70, left: MARGEM, right: MARGEM }, bufferPages: true, info: { Title: titulo, Author: 'Mobloc', Creator: 'Mobloc API' } });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.on('pageAdded', () => cabecalho(doc));
    cabecalho(doc);

    const blocos = lerBlocos(texto);
    // Template antigo sem marcação: a 1ª linha vira título.
    if (!blocos.some((b) => b.tipo === 'titulo') && blocos[0]?.tipo === 'paragrafo') {
      const [primeira, ...resto] = blocos[0].texto.split('\n');
      blocos.splice(0, 1, { tipo: 'titulo', texto: primeira ?? titulo }, ...(resto.length ? [{ tipo: 'paragrafo' as const, texto: resto.join('\n') }] : []));
    }
    for (const b of blocos) {
      if (b.tipo === 'pagina') doc.addPage();
      else if (b.tipo === 'titulo') {
        doc.moveDown(0.4).fillColor(AZUL).font('Helvetica-Bold').fontSize(14).text(b.texto, { align: 'center' });
        doc.save().rect(doc.page.width / 2 - 18, doc.y + 4, 36, 3).fill('#FCCA18').restore();
        doc.moveDown(1.2).fontSize(10);
      } else if (b.tipo === 'secao') {
        if (doc.y > doc.page.height - 140) doc.addPage();
        doc.moveDown(0.5).fillColor(AZUL_MOBLOC).font('Helvetica-Bold').fontSize(10.5).text(b.texto);
        doc.moveDown(0.35);
      } else if (b.tipo === 'tabela') tabela(doc, b.linhas);
      else {
        doc.fillColor('#222').fontSize(10);
        textoRico(doc, b.texto, { align: 'justify', lineGap: 2 });
        doc.moveDown(0.6);
      }
    }

    if (evidencias) {
      doc.addPage();
      doc.fillColor(AZUL).fontSize(14).text('Página de assinatura eletrônica e evidências', { align: 'center' });
      doc.moveDown();
      doc.fillColor('#222').fontSize(10);
      const linhas = [
        ['Signatário', `${evidencias.signatario} — CPF ${evidencias.cpf}`],
        ['Data/hora (UTC)', evidencias.assinadoEm.toISOString()],
        ['Hash SHA-256 do documento assinado', evidencias.hashDocumentoOriginal],
        ['Endereço IP', evidencias.ip ?? 'não informado'],
        ['Dispositivo', evidencias.dispositivo ?? 'não informado'],
        ['Navegador / app', evidencias.userAgent ?? 'não informado'],
        ['Geolocalização', evidencias.lat !== null && evidencias.lng !== null ? `${evidencias.lat}, ${evidencias.lng}` : 'não autorizada'],
      ];
      for (const [k, v] of linhas) doc.font('Helvetica-Bold').text(`${k}: `, { continued: true }).font('Helvetica').text(v ?? '');
      doc.moveDown();
      doc.font('Helvetica-Bold').text('Assinatura:');
      try {
        doc.image(evidencias.assinaturaPng, { fit: [260, 110] });
      } catch {
        doc.font('Helvetica').text('[imagem de assinatura inválida]');
      }
      if (evidencias.selfiePng) {
        doc.moveDown().font('Helvetica-Bold').text('Selfie no momento da assinatura:');
        try {
          doc.image(evidencias.selfiePng, { fit: [160, 160] });
        } catch {
          doc.font('Helvetica').text('[selfie inválida]');
        }
      }
      doc.moveDown().font('Helvetica').fontSize(8).fillColor('#666').text('O(A) signatário(a) declarou ter lido integralmente o documento antes de assinar. A integridade pode ser verificada recalculando o SHA-256 do PDF original.');
    }
    // Rodapé: assinatura de segurança do manual + paginação.
    const paginas = doc.bufferedPageRange();
    for (let i = 0; i < paginas.count; i++) {
      doc.switchToPage(paginas.start + i);
      const y = doc.page.height - 44;
      doc.page.margins.bottom = 0;
      doc.font('Helvetica').fontSize(7.5).fillColor(GRAFITE).text('Desacelere. Seu bem maior é a vida.', MARGEM, y, { lineBreak: false });
      doc.text(`Página ${i + 1} de ${paginas.count}`, MARGEM, y, { width: doc.page.width - MARGEM * 2, align: 'right', lineBreak: false });
    }
    doc.end();
  });
}
