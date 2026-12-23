import JSZip from 'jszip';
import PDFDocument from 'pdfkit';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { auth, closeTestContext, createTestContext, multipart, resetDb, seedBase, type TestContext } from '../helpers/app';

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/** .docx mínimo: título, cláusula em negrito, parágrafo com lacunas e uma tabela. */
async function docx(): Promise<Buffer> {
  const p = (t: string, negrito = false) => `<w:p><w:r>${negrito ? '<w:rPr><w:b/></w:rPr>' : ''}<w:t xml:space="preserve">${t}</w:t></w:r></w:p>`;
  const celula = (t: string) => `<w:tc><w:p><w:r><w:t xml:space="preserve">${t}</w:t></w:r></w:p></w:tc>`;
  const corpo = [
    p('CONTRATO DE LOCAÇÃO DE MOTO ELÉTRICA', true),
    p('CLÁUSULA PRIMEIRA – DAS PARTES', true),
    p('LOCADORA: Mobloc Teste, CNPJ 40.131.901/0001-37. LOCATÁRIO: [NOME DO LOCATÁRIO], portador do CPF nº ____________, RG nº ________.'),
    `<w:tbl><w:tr>${celula('Chassi')}${celula('')}</w:tr><w:tr>${celula('Valor semanal')}${celula('R$ ______')}</w:tr></w:tbl>`,
    p('Data: {DATA DO CONTRATO}'),
  ].join('');
  const zip = new JSZip();
  zip.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  zip.file('_rels/.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  zip.file('word/document.xml', `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${corpo}</w:body></w:document>`);
  return zip.generateAsync({ type: 'nodebuffer' });
}

function pdf(linhas: string[]): Promise<Buffer> {
  return new Promise((resolve) => {
    const doc = new PDFDocument();
    const partes: Buffer[] = [];
    doc.on('data', (b: Buffer) => partes.push(b));
    doc.on('end', () => resolve(Buffer.concat(partes)));
    for (const l of linhas) doc.text(l);
    doc.end();
  });
}

describe('Anexar contrato (Configurações → Contratos)', () => {
  let ctx: TestContext;
  let base: Awaited<ReturnType<typeof seedBase>>;
  beforeAll(async () => {
    ctx = await createTestContext();
  });
  afterAll(async () => closeTestContext(ctx));
  beforeEach(async () => {
    await resetDb(ctx.prisma);
    base = await seedBase(ctx);
    await ctx.prisma.tenant.update({ where: { id: base.tenant.id }, data: { cnpj: '40131901000137' } });
  });

  const importar = (buf: Buffer, tipo: string, nome: string, token = base.adminToken) => {
    const mp = multipart(buf, tipo, nome);
    return ctx.app.inject({ method: 'POST', url: '/api/v1/contratos/templates/importar', headers: { ...auth(token), ...mp.headers }, payload: mp.payload });
  };

  it('Word: vira modelo com os campos trocados, revisa o pendente e publica', async () => {
    const r = await importar(await docx(), DOCX, 'contrato.docx');
    expect(r.statusCode, r.body).toBe(200);
    const corpo = r.json() as { formato: string; conteudo: string; trocas: Array<{ variavel: string }>; pendentes: Array<{ marcador: string; contexto: string }> };
    expect(corpo.formato).toBe('docx');
    expect(corpo.conteudo).toContain('# CONTRATO DE LOCAÇÃO DE MOTO ELÉTRICA');
    expect(corpo.conteudo).toContain('## CLÁUSULA PRIMEIRA – DAS PARTES');
    expect(corpo.conteudo).toContain('LOCADORA: {{empresa.razaoSocial}}, CNPJ {{empresa.cnpj}}.');
    expect(corpo.conteudo).toContain('LOCATÁRIO: {{cliente.nome}}, portador do CPF nº {{cliente.cpf}}');
    expect(corpo.conteudo).toContain('| Chassi | {{moto.chassi}} |');
    expect(corpo.conteudo).toContain('| Valor semanal | {{locacao.valor}} |');
    expect(corpo.conteudo).toContain('Data: {{data.hoje}}');
    expect(corpo.pendentes).toHaveLength(1);
    expect(corpo.pendentes[0]!.contexto).toContain('RG');

    // O pendente é resolvido no painel; publicar valida as variáveis como sempre.
    const conteudo = corpo.conteudo.replace(corpo.pendentes[0]!.marcador, '________');
    const pub = await ctx.app.inject({ method: 'POST', url: '/api/v1/contratos/templates', headers: auth(base.adminToken), payload: { nome: 'Contrato anexado', tipo: 'CONTRATO', conteudo } });
    expect(pub.statusCode, pub.body).toBe(201);
    expect((pub.json() as { versao: number }).versao).toBeGreaterThan(0);
  });

  it('PDF com texto e .txt também; PDF sem texto e outros formatos são recusados', async () => {
    const r = await importar(
      await pdf(['CONTRATO DE LOCAÇÃO', 'CLÁUSULA PRIMEIRA – DO OBJETO', 'Locação da moto de chassi ____________ ao locatário', 'Nome: ____________ inscrito no CPF sob o nº ____________.']),
      'application/pdf',
      'contrato.pdf',
    );
    expect(r.statusCode, r.body).toBe(200);
    const corpo = r.json() as { conteudo: string };
    expect(corpo.conteudo).toContain('## CLÁUSULA PRIMEIRA – DO OBJETO');
    expect(corpo.conteudo).toContain('chassi {{moto.chassi}}');
    expect(corpo.conteudo).toContain('Nome: {{cliente.nome}} inscrito no CPF sob o nº {{cliente.cpf}}.');

    const txt = await importar(Buffer.from('Contrato simples de locação entre as partes.\nCliente: <<NOME>> – CPF <<CPF>>\nMoto chassi [CHASSI].'), 'text/plain', 'contrato.txt');
    expect((txt.json() as { conteudo: string }).conteudo).toContain('Cliente: {{cliente.nome}} – CPF {{cliente.cpf}}');

    const vazio = await importar(await pdf([]), 'application/pdf', 'escaneado.pdf');
    expect(vazio.json().error.code).toBe('CONTRATO_SEM_TEXTO');
    const img = await importar(Buffer.from('x'), 'image/png', 'foto.png');
    expect(img.json().error.code).toBe('FORMATO_NAO_ACEITO');
  });

  it('só quem edita os modelos de contrato pode anexar', async () => {
    const r = await importar(Buffer.from('texto'), 'text/plain', 'c.txt', base.clienteToken);
    expect(r.statusCode).toBe(403);
  });
});
