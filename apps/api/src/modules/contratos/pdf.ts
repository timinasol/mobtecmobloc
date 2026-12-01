import PDFDocument from 'pdfkit';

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

const AZUL = '#2B3A58';

/** Gera o PDF do contrato. Com `evidencias`, acrescenta a página de assinatura (PDF final imutável). */
export function gerarPdfContrato(titulo: string, texto: string, evidencias?: EvidenciasAssinatura): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 56, info: { Title: titulo, Author: 'Mobloc', Creator: 'Mobloc API' } });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.fillColor(AZUL).fontSize(18).text('mobloc', { continued: true }).fillColor('#2E66A5').text('  ·  locação de motos elétricas', { align: 'left' });
    doc.moveDown();
    const [primeira, ...resto] = texto.split('\n');
    doc.fillColor(AZUL).fontSize(13).text(primeira ?? titulo, { align: 'center' });
    doc.moveDown();
    doc.fillColor('#222').fontSize(10.5).text(resto.join('\n'), { align: 'justify', lineGap: 2 });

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
    doc.end();
  });
}
