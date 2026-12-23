import type { Prisma } from '@prisma/client';
import { compararVistorias, podeTransicionarMoto, validarVistoria, type VistoriaCreateInput } from '@mobloc/shared';
import { BusinessRuleError, ConflictError, NotFoundError, ValidationError } from '@/lib/errors';
import type { TenantPrisma } from '@/lib/prisma';
import { chaveDoTenant, gerarStorageKey } from '@/lib/storage-keys';
import { decodeBase64Image } from '@/lib/crypto';
import type { StorageService } from '@/integrations/storage';
import { registrarAuditoria, type AuditContext } from '@/modules/audit/audit.service';
import { recalcularStatusPagamentoLocacao } from '@/modules/pagamentos/service';

/**
 * Vistoria por chassi. Entrega ativa a locação; devolução compara com a entrega,
 * registra avarias cobráveis, acerta a caução e encerra a locação.
 */
export class VistoriaService {
  constructor(
    private readonly db: TenantPrisma,
    private readonly tenantId: string,
    private readonly storage: StorageService,
  ) {}

  /** `checkin`: a empresa usa check-in por QR (a locação espera o cliente ler o QR da moto). */
  async registrar(input: VistoriaCreateInput, vistoriadorId: string, audit: AuditContext, opts: { checkin?: boolean } = {}) {
    const loc = await this.db.locacao.findFirst({
      where: { id: input.locacaoId, tenantId: this.tenantId, deletedAt: null },
      include: { moto: true, pagamentos: true, contratos: true, vistorias: true },
    });
    if (!loc) throw new NotFoundError('Locação');

    const problemas = validarVistoria({ chassiMoto: loc.moto.chassi, chassiConferido: input.chassiConferido, posicoesFotos: input.fotos.map((f) => f.posicao), checklist: input.checklistItens });
    if (problemas.length) {
      const divergente = problemas.some((p) => p.codigo === 'CHASSI_DIVERGENTE');
      throw new ValidationError(divergente ? 'Chassi conferido não confere com o cadastrado' : 'Vistoria incompleta', problemas, divergente ? 'CHASSI_DIVERGENTE' : 'VISTORIA_INCOMPLETA');
    }
    if (input.fotos.some((f) => !chaveDoTenant(f.storageKey, this.tenantId))) throw new ValidationError('Foto inválida (envie por POST /uploads)', undefined, 'FOTO_INVALIDA');
    if (loc.vistorias.some((v) => v.tipo === input.tipo)) throw new ConflictError(`Vistoria de ${input.tipo.toLowerCase()} já registrada`, 'VISTORIA_EXISTENTE');

    if (input.tipo === 'ENTREGA') {
      if (loc.status !== 'PENDENTE_VISTORIA') throw new BusinessRuleError(`Entrega exige locação PENDENTE_VISTORIA (atual: ${loc.status}) — contrato precisa estar assinado`, 'LOCACAO_NAO_PRONTA');
      const primeiro = loc.pagamentos.find((p) => p.tipo === 'LOCACAO');
      if (primeiro && primeiro.status !== 'PAGO') throw new BusinessRuleError('Pagamento inicial ainda não confirmado', 'PAGAMENTO_PENDENTE');
    } else if (loc.status !== 'ATIVA' && loc.status !== 'VENCIDA') {
      throw new BusinessRuleError(`Devolução exige locação ATIVA ou VENCIDA (atual: ${loc.status})`, 'LOCACAO_NAO_ATIVA');
    }

    const assinatura = decodeBase64Image(input.assinaturaClienteBase64);
    const assinaturaKey = gerarStorageKey(this.tenantId, 'vistorias', assinatura.contentType);
    await this.storage.put(assinaturaKey, assinatura.buffer, assinatura.contentType);

    const entrega = loc.vistorias.find((v) => v.tipo === 'ENTREGA');
    const diferencas = input.tipo === 'DEVOLUCAO' && entrega ? compararVistorias(entrega.checklistItens as never, input.checklistItens) : [];

    const resultado = await this.db.$transaction(async (tx) => {
      const vistoria = await tx.vistoria.create({
        data: {
          tenantId: this.tenantId,
          locacaoId: loc.id,
          motoId: loc.motoId,
          chassiConferido: input.chassiConferido.toUpperCase(),
          tipo: input.tipo,
          checklistItens: input.checklistItens as unknown as Prisma.InputJsonValue,
          bateriaPercentual: input.bateriaPercentual,
          hodometroKm: input.hodometroKm,
          assinaturaClienteUrl: assinaturaKey,
          vistoriadorId,
          observacoes: input.observacoes,
          fotos: { create: input.fotos.map((f) => ({ storageKey: f.storageKey, url: f.storageKey, posicao: f.posicao })) },
        },
      });
      const motoUpdate: Prisma.MotoUncheckedUpdateInput = { hodometroKm: input.hodometroKm, bateriaAtual: input.bateriaPercentual };

      if (input.tipo === 'ENTREGA') {
        // Com QR de check-in na moto, a locação só começa quando o cliente ler o QR (moto fica bloqueada até lá).
        const aguardandoCheckin = Boolean(opts.checkin && loc.moto.checkinToken);
        await tx.locacao.update({ where: { id: loc.id, tenantId: this.tenantId }, data: { status: aguardandoCheckin ? 'AGUARDANDO_CHECKIN' : 'ATIVA' } });
        if (podeTransicionarMoto(loc.moto.status, 'LOCADA')) motoUpdate.status = 'LOCADA';
        await tx.moto.update({ where: { id: loc.motoId, tenantId: this.tenantId }, data: motoUpdate });
        await registrarAuditoria(tx, audit, { acao: 'VISTORIA_ENTREGA', entidade: 'Vistoria', entidadeId: vistoria.id, depois: { locacaoId: loc.id, chassi: loc.moto.chassi, aguardandoCheckin } });
        return { vistoria, avarias: [], diferencas, acerto: null, aguardandoCheckin };
      }

      // ─── Devolução ───
      const avarias = [];
      for (const a of input.avarias) {
        avarias.push(await tx.avaria.create({ data: { tenantId: this.tenantId, vistoriaId: vistoria.id, locacaoId: loc.id, item: a.item.toUpperCase(), descricao: a.descricao, valorCentavos: a.valorCentavos } }));
      }
      const totalAvarias = avarias.reduce((s, a) => s + a.valorCentavos, 0);
      const caucaoPaga = loc.pagamentos.some((p) => p.tipo === 'LOCACAO' && p.status === 'PAGO') ? loc.caucaoCentavos : 0;
      // A caução cobre as avarias; o excedente vira cobrança. Sobra da caução é devolvida (ou retida, se decidido).
      const abatido = Math.min(caucaoPaga, totalAvarias);
      const aCobrar = Math.max(0, totalAvarias - caucaoPaga);
      const caucaoADevolver = input.devolverCaucao ? caucaoPaga - abatido : 0;
      let pagamentoAvaria = null;
      if (aCobrar > 0) {
        pagamentoAvaria = await tx.pagamento.create({
          data: { tenantId: this.tenantId, locacaoId: loc.id, tipo: 'AVARIA', descricao: `Avarias na devolução (${avarias.length} item(ns))`, valorCentavos: aCobrar, vencimento: new Date(Date.now() + 3 * 86_400_000), metodo: 'PIX' },
        });
        await tx.avaria.updateMany({ where: { vistoriaId: vistoria.id, tenantId: this.tenantId }, data: { pagamentoId: pagamentoAvaria.id } });
      }
      await tx.locacao.update({ where: { id: loc.id, tenantId: this.tenantId }, data: { status: 'ENCERRADA' } });
      await tx.locacao.updateMany({ where: { locacaoOrigemId: loc.id, tenantId: this.tenantId, status: { in: ['PENDENTE_ASSINATURA', 'PENDENTE_VISTORIA', 'PENDENTE_PAGAMENTO'] } }, data: { status: 'CANCELADA' } });
      await tx.pagamento.updateMany({ where: { tenantId: this.tenantId, locacao: { locacaoOrigemId: loc.id, status: 'CANCELADA' }, status: 'PENDENTE' }, data: { status: 'CANCELADO' } });
      const destino = avarias.length ? 'MANUTENCAO' : 'DISPONIVEL';
      if (podeTransicionarMoto(loc.moto.status, destino)) motoUpdate.status = destino;
      await tx.moto.update({ where: { id: loc.motoId, tenantId: this.tenantId }, data: motoUpdate });
      if (avarias.length) {
        await tx.manutencao.create({ data: { tenantId: this.tenantId, motoId: loc.motoId, tipo: 'CORRETIVA', descricao: `Avarias da devolução: ${avarias.map((a) => a.item).join(', ')}`, hodometroKm: input.hodometroKm, statusAnteriorMoto: loc.moto.status } });
      }
      await recalcularStatusPagamentoLocacao(tx, this.tenantId, loc.id);
      const acerto = { caucaoPaga, totalAvarias, abatidoDaCaucao: abatido, aCobrar, caucaoADevolver, caucaoRetida: !input.devolverCaucao, pagamentoAvariaId: pagamentoAvaria?.id ?? null };
      await registrarAuditoria(tx, audit, { acao: 'VISTORIA_DEVOLUCAO', entidade: 'Vistoria', entidadeId: vistoria.id, depois: { locacaoId: loc.id, diferencas, acerto } });
      return { vistoria, avarias, diferencas, acerto, aguardandoCheckin: false };
    });
    return resultado;
  }

  async comparar(locacaoId: string) {
    const vistorias = await this.db.vistoria.findMany({ where: { locacaoId, tenantId: this.tenantId, deletedAt: null }, include: { fotos: true, avarias: true } });
    const entrega = vistorias.find((v) => v.tipo === 'ENTREGA');
    const devolucao = vistorias.find((v) => v.tipo === 'DEVOLUCAO');
    const comUrls = async (v: (typeof vistorias)[number] | undefined) =>
      v ? { ...v, fotos: await Promise.all(v.fotos.map(async (f) => ({ ...f, url: await this.storage.signedUrl(f.storageKey ?? f.url) }))) } : null;
    return {
      entrega: await comUrls(entrega),
      devolucao: await comUrls(devolucao),
      diferencas: entrega && devolucao ? compararVistorias(entrega.checklistItens as never, devolucao.checklistItens as never) : [],
      kmRodados: entrega?.hodometroKm != null && devolucao?.hodometroKm != null ? devolucao.hodometroKm - entrega.hodometroKm : null,
    };
  }
}
