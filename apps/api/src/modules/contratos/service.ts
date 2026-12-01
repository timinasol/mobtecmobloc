import type { PrismaClient, TipoContrato } from '@prisma/client';
import { formatarBRL, formatarCpf, renderizarTemplate } from '@mobloc/shared';
import { BusinessRuleError, ConflictError, NotFoundError, ValidationError } from '@/lib/errors';
import { forTenant } from '@/lib/prisma';
import { decodeBase64Image, sha256 } from '@/lib/crypto';
import { gerarStorageKey } from '@/lib/storage-keys';
import type { StorageService } from '@/integrations/storage';
import { registrarAuditoria, type AuditContext } from '@/modules/audit/audit.service';
import { gerarPdfContrato } from './pdf';
import { TEMPLATE_ADITIVO_PADRAO, TEMPLATE_CONTRATO_PADRAO } from './template-padrao';

const dataBR = (d: Date) => d.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });

export interface AssinaturaInput {
  assinaturaBase64: string;
  selfieBase64?: string;
  lat?: number;
  lng?: number;
  dispositivo?: string;
  ip: string | null;
  userAgent: string | null;
}

export class ContratoService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly storage: StorageService,
  ) {}

  /** Template ativo mais recente do tipo; cria a versão 1 a partir do padrão se não houver. */
  async templateAtivo(tenantId: string, tipo: TipoContrato) {
    const db = forTenant(this.prisma, tenantId);
    const t = await db.contratoTemplate.findFirst({ where: { tenantId, tipo, ativo: true }, orderBy: { versao: 'desc' } });
    if (t) return t;
    return db.contratoTemplate.create({ data: { tenantId, tipo, versao: 1, nome: tipo === 'CONTRATO' ? 'Contrato padrão' : 'Aditivo padrão', conteudo: tipo === 'CONTRATO' ? TEMPLATE_CONTRATO_PADRAO : TEMPLATE_ADITIVO_PADRAO } });
  }

  /** Nova versão de template (as anteriores ficam inativas, contratos antigos mantêm a versão usada). */
  async novaVersaoTemplate(tenantId: string, input: { nome: string; tipo: TipoContrato; conteudo: string }, audit: AuditContext) {
    const db = forTenant(this.prisma, tenantId);
    // Valida o template com dados fictícios para evitar variáveis inexistentes.
    try {
      renderizarTemplate(input.conteudo, this.varsExemplo());
    } catch (err) {
      throw new ValidationError((err as Error).message, undefined, 'TEMPLATE_INVALIDO');
    }
    return db.$transaction(async (tx) => {
      const ultima = await tx.contratoTemplate.findFirst({ where: { tenantId, tipo: input.tipo }, orderBy: { versao: 'desc' } });
      await tx.contratoTemplate.updateMany({ where: { tenantId, tipo: input.tipo }, data: { ativo: false } });
      const t = await tx.contratoTemplate.create({ data: { tenantId, ...input, versao: (ultima?.versao ?? 0) + 1, ativo: true } });
      await registrarAuditoria(tx, audit, { acao: 'TEMPLATE_CONTRATO_VERSIONADO', entidade: 'ContratoTemplate', entidadeId: t.id, depois: { tipo: t.tipo, versao: t.versao } });
      return t;
    });
  }

  private varsExemplo() {
    return {
      empresa: { nome: 'Empresa', cnpj: '00.000.000/0001-00' },
      cliente: { nome: 'Fulano', cpf: '000.000.000-00', endereco: 'Rua X, 1' },
      moto: { chassi: 'X', numeroMotor: 'X', marca: 'X', modelo: 'X', cor: 'X', ano: 2025 },
      plano: { nome: 'X', duracaoDias: 7 },
      locacao: { valor: 'R$ 1,00', caucao: 'R$ 1,00', dataInicio: 'x', dataFim: 'x' },
      data: { hoje: 'x' },
    };
  }

  /** Gera o contrato (ou aditivo de renovação) de uma locação: renderiza, gera PDF, grava no storage com hash. */
  async gerarParaLocacao(tenantId: string, locacaoId: string) {
    const db = forTenant(this.prisma, tenantId);
    const loc = await db.locacao.findFirst({
      where: { id: locacaoId, tenantId },
      include: { cliente: { include: { clienteProfile: true } }, moto: true, plano: true, tenant: true, contratos: { where: { status: { not: 'CANCELADO' } } } },
    });
    if (!loc) throw new NotFoundError('Locação');
    if (loc.contratos.length) return loc.contratos[0]!;
    const tipo: TipoContrato = loc.locacaoOrigemId ? 'ADITIVO' : 'CONTRATO';
    const template = await this.templateAtivo(tenantId, tipo);
    const p = loc.cliente.clienteProfile;
    const endereco = p?.logradouro ? `${p.logradouro}, ${p.numero ?? 's/n'}${p.complemento ? ' ' + p.complemento : ''} — ${p.bairro}, ${p.cidade}/${p.uf}, CEP ${p.cep}` : 'endereço não informado';
    const conteudo = renderizarTemplate(template.conteudo, {
      empresa: { nome: loc.tenant.nome, cnpj: loc.tenant.cnpj.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') },
      cliente: { nome: loc.cliente.nome, cpf: loc.cliente.cpf ? formatarCpf(loc.cliente.cpf) : 'não informado', endereco },
      moto: { chassi: loc.moto.chassi, numeroMotor: loc.moto.numeroMotor, marca: loc.moto.marca, modelo: loc.moto.modelo, cor: loc.moto.cor, ano: loc.moto.ano },
      plano: { nome: loc.plano.nome, duracaoDias: loc.plano.duracaoDias },
      locacao: { valor: formatarBRL(loc.valorCentavos), caucao: formatarBRL(loc.caucaoCentavos), dataInicio: dataBR(loc.dataInicio), dataFim: dataBR(loc.dataFim) },
      data: { hoje: dataBR(new Date()) },
    });
    const pdf = await gerarPdfContrato(tipo === 'CONTRATO' ? 'Contrato de locação' : 'Aditivo de renovação', conteudo);
    const key = gerarStorageKey(tenantId, 'contratos', 'application/pdf');
    await this.storage.put(key, pdf, 'application/pdf');
    return db.contrato.create({
      data: { tenantId, locacaoId, templateId: template.id, tipo, conteudoRenderizado: conteudo, pdfKey: key, hashSha256: sha256(pdf) },
    });
  }

  /**
   * Assinatura eletrônica com evidências: confere a integridade do PDF original (hash),
   * grava assinatura/selfie, gera o PDF final com página de evidências (imutável) e
   * avança a locação (contrato → PENDENTE_VISTORIA; aditivo → ATIVA).
   */
  async assinar(tenantId: string, contratoId: string, userId: string, input: AssinaturaInput) {
    const db = forTenant(this.prisma, tenantId);
    const contrato = await db.contrato.findFirst({ where: { id: contratoId, tenantId }, include: { locacao: { include: { cliente: true } } } });
    if (!contrato || contrato.locacao.clienteId !== userId) throw new NotFoundError('Contrato');
    if (contrato.status === 'ASSINADO') throw new ConflictError('Contrato já assinado', 'CONTRATO_JA_ASSINADO');
    if (contrato.status === 'CANCELADO') throw new BusinessRuleError('Contrato cancelado', 'CONTRATO_CANCELADO');

    const original = await this.storage.get(contrato.pdfKey);
    if (sha256(original) !== contrato.hashSha256) throw new ConflictError('Integridade do contrato violada (hash divergente)', 'CONTRATO_ADULTERADO');

    const assinatura = decodeBase64Image(input.assinaturaBase64);
    const selfie = input.selfieBase64 ? decodeBase64Image(input.selfieBase64) : null;
    const assinaturaKey = gerarStorageKey(tenantId, 'assinaturas', assinatura.contentType);
    await this.storage.put(assinaturaKey, assinatura.buffer, assinatura.contentType);
    let selfieKey: string | null = null;
    if (selfie) {
      selfieKey = gerarStorageKey(tenantId, 'assinaturas', selfie.contentType);
      await this.storage.put(selfieKey, selfie.buffer, selfie.contentType);
    }
    const assinadoEm = new Date();
    const final = await gerarPdfContrato(contrato.tipo === 'CONTRATO' ? 'Contrato de locação' : 'Aditivo de renovação', contrato.conteudoRenderizado, {
      signatario: contrato.locacao.cliente.nome,
      cpf: contrato.locacao.cliente.cpf ? formatarCpf(contrato.locacao.cliente.cpf) : '-',
      hashDocumentoOriginal: contrato.hashSha256,
      ip: input.ip,
      userAgent: input.userAgent,
      dispositivo: input.dispositivo ?? null,
      lat: input.lat ?? null,
      lng: input.lng ?? null,
      assinadoEm,
      assinaturaPng: assinatura.buffer,
      selfiePng: selfie?.buffer ?? null,
    });
    const finalKey = gerarStorageKey(tenantId, 'contratos', 'application/pdf');
    await this.storage.put(finalKey, final, 'application/pdf');

    return db.$transaction(async (tx) => {
      await tx.assinaturaContrato.create({
        data: { contratoId, userId, hashDocumento: contrato.hashSha256, ip: input.ip, userAgent: input.userAgent, dispositivo: input.dispositivo, lat: input.lat, lng: input.lng, assinaturaKey, selfieKey, leituraCompletaEm: assinadoEm, assinadoEm },
      });
      const c = await tx.contrato.update({ where: { id: contratoId, tenantId }, data: { status: 'ASSINADO', assinadoEm, pdfAssinadoKey: finalKey, hashAssinadoSha256: sha256(final) } });
      if (contrato.locacao.status === 'PENDENTE_ASSINATURA') {
        await tx.locacao.update({ where: { id: contrato.locacaoId, tenantId }, data: { status: contrato.tipo === 'CONTRATO' ? 'PENDENTE_VISTORIA' : 'ATIVA' } });
      }
      await registrarAuditoria(tx, { tenantId, usuarioId: userId, ip: input.ip }, { acao: 'CONTRATO_ASSINADO', entidade: 'Contrato', entidadeId: contratoId, depois: { hash: contrato.hashSha256, hashFinal: c.hashAssinadoSha256, lat: input.lat, lng: input.lng } });
      return c;
    });
  }

  async urlPdf(tenantId: string, contratoId: string, restringirCliente?: string) {
    const c = await forTenant(this.prisma, tenantId).contrato.findFirst({ where: { id: contratoId, tenantId }, include: { locacao: { select: { clienteId: true } } } });
    if (!c || (restringirCliente && c.locacao.clienteId !== restringirCliente)) throw new NotFoundError('Contrato');
    return { url: await this.storage.signedUrl(c.pdfAssinadoKey ?? c.pdfKey), assinado: !!c.pdfAssinadoKey, hashSha256: c.hashAssinadoSha256 ?? c.hashSha256 };
  }
}
