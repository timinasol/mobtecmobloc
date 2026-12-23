import { randomBytes } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { calcularFimPlano, distanciaKm, lerConfiguracoesTenant, podeTransicionarMoto, ROTULO_ITEM_CHECKIN, rotuloDuracaoPlano, rotuloMotoCliente, type ItemCheckin } from '@mobloc/shared';
import { BusinessRuleError, ConflictError, DomainError, NotFoundError } from '@/lib/errors';
import { forTenant } from '@/lib/prisma';
import type { EventBus } from '@/lib/events';
import { registrarAuditoria } from '@/modules/audit/audit.service';
import type { BloqueioService } from '@/modules/rastreamento/bloqueio.service';

/** Motivo dos bloqueios feitos depois da vistoria de entrega, à espera do check-in. */
export const MOTIVO_BLOQUEIO_CHECKIN = 'Aguardando check-in';

export function novoTokenCheckin(): string {
  return randomBytes(18).toString('base64url');
}

export interface ItemVerificado {
  item: ItemCheckin;
  rotulo: string;
  ok: boolean;
  detalhe: string;
}

/**
 * Check-in pela moto: o cliente lê o QR colado nela; conferimos cadastro, reserva, contrato,
 * pagamento e vistoria, a proximidade do celular com a moto e então liberamos (desbloqueio) e
 * começamos a contar o tempo da locação.
 */
export class CheckinService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly bloqueio: BloqueioService,
    private readonly opts: { events?: EventBus; now?: () => Date } = {},
  ) {}

  private agora() {
    return this.opts.now?.() ?? new Date();
  }

  private async carregar(tenantId: string, where: { clienteId?: string; id?: string }) {
    const db = forTenant(this.prisma, tenantId);
    const loc = await db.locacao.findFirst({
      where: { tenantId, deletedAt: null, status: 'AGUARDANDO_CHECKIN', ...where },
      orderBy: { createdAt: 'desc' },
      include: {
        plano: { select: { duracaoDias: true, duracaoHoras: true, nome: true } },
        moto: { select: { id: true, modelo: true, marca: true, cor: true, status: true, checkinToken: true, ultimaLat: true, ultimaLng: true, ultimaComunicacaoEm: true, pontoRetirada: { select: { nome: true, endereco: true } } } },
        pagamentos: { where: { tipo: 'LOCACAO' }, select: { status: true }, orderBy: { createdAt: 'asc' } },
        contratos: { where: { tipo: 'CONTRATO' }, select: { status: true } },
        vistorias: { where: { tipo: 'ENTREGA' }, select: { id: true } },
        reserva: { select: { status: true } },
        cliente: { select: { nome: true, clienteProfile: { select: { statusKyc: true } } } },
      },
    });
    return loc;
  }

  private verificar(loc: NonNullable<Awaited<ReturnType<CheckinService['carregar']>>>): ItemVerificado[] {
    const kyc = loc.cliente.clienteProfile?.statusKyc;
    const pagamento = loc.pagamentos[0]?.status;
    const itens: Array<[ItemCheckin, boolean, string]> = [
      ['CADASTRO', kyc === 'APROVADO', kyc === 'APROVADO' ? 'Identidade verificada' : 'Cadastro ainda não aprovado pela equipe'],
      ['RESERVA', !loc.reserva || loc.reserva.status === 'CONVERTIDA', loc.reserva ? (loc.reserva.status === 'CONVERTIDA' ? 'Reserva paga e convertida em locação' : 'Reserva não confirmada') : 'Locação feita no balcão'],
      ['CONTRATO', loc.contratos.some((c) => c.status === 'ASSINADO'), loc.contratos.some((c) => c.status === 'ASSINADO') ? 'Contrato assinado' : 'Falta assinar o contrato'],
      ['PAGAMENTO', pagamento === 'PAGO', pagamento === 'PAGO' ? 'Primeiro pagamento confirmado' : 'Pagamento ainda não confirmado'],
      ['VISTORIA', loc.vistorias.length > 0, loc.vistorias.length > 0 ? 'Moto conferida pela equipe' : 'Vistoria de entrega pendente'],
    ];
    return itens.map(([item, ok, detalhe]) => ({ item, rotulo: ROTULO_ITEM_CHECKIN[item], ok, detalhe }));
  }

  /** O que o app mostra antes de abrir a câmera. */
  async situacao(tenantId: string, clienteId: string) {
    const loc = await this.carregar(tenantId, { clienteId });
    if (!loc) return { locacao: null, itens: [], pronto: false };
    const itens = this.verificar(loc);
    const { checkinToken: _t, ultimaLat: _la, ultimaLng: _ln, marca: _ma, modelo: _mo, ...resto } = loc.moto;
    // O cliente vê a moto pela cor ("Veículo Preto - Mobloc"), nunca por modelo, nome interno ou chassi.
    const moto = { ...resto, cor: resto.cor ?? '', nome: rotuloMotoCliente(resto.cor) };
    return {
      locacao: { id: loc.id, plano: loc.plano.nome, duracaoDias: loc.plano.duracaoDias, duracao: rotuloDuracaoPlano(loc.plano), moto },
      itens,
      pronto: itens.every((i) => i.ok),
    };
  }

  /** Check-in pelo app (QR lido + posição do celular). */
  async checkin(input: { tenantId: string; clienteId: string; token: string; lat?: number; lng?: number; ip?: string | null }) {
    const loc = await this.carregar(input.tenantId, { clienteId: input.clienteId });
    if (!loc) throw new NotFoundError('Locação aguardando check-in');
    const pendentes = this.verificar(loc).filter((i) => !i.ok);
    if (pendentes.length) throw new BusinessRuleError(`Ainda não dá para liberar: ${pendentes.map((p) => p.detalhe.toLowerCase()).join('; ')}.`, 'CHECKIN_PENDENTE', { pendentes });
    if (!loc.moto.checkinToken || loc.moto.checkinToken !== input.token) {
      throw new BusinessRuleError(`Esse QR Code não é da sua moto. Procure o ${rotuloMotoCliente(loc.moto.cor)}${loc.moto.pontoRetirada ? ` em ${loc.moto.pontoRetirada.nome}` : ''}.`, 'QR_DE_OUTRA_MOTO');
    }
    const tenant = await this.prisma.tenant.findUnique({ where: { id: input.tenantId }, select: { configuracoes: true } });
    const cfg = lerConfiguracoesTenant(tenant?.configuracoes);
    let distanciaM: number | null = null;
    if (loc.moto.ultimaLat != null && loc.moto.ultimaLng != null) {
      if (input.lat == null || input.lng == null) throw new BusinessRuleError('Ative a localização do celular para fazer o check-in.', 'LOCALIZACAO_OBRIGATORIA');
      distanciaM = Math.round(distanciaKm(input.lat, input.lng, Number(loc.moto.ultimaLat), Number(loc.moto.ultimaLng)) * 1000);
      if (distanciaM > cfg.raioCheckinMetros) throw new BusinessRuleError(`Você precisa estar perto da moto para liberar (está a ${distanciaM >= 1000 ? `${(distanciaM / 1000).toFixed(1).replace('.', ',')} km` : `${distanciaM} m`}).`, 'LONGE_DA_MOTO', { distanciaM, raioM: cfg.raioCheckinMetros });
    }
    return this.liberar({ tenantId: input.tenantId, locacaoId: loc.id, usuarioId: input.clienteId, ip: input.ip ?? null, origem: 'QR_CODE', distanciaM });
  }

  /** Liberação manual pela equipe (QR danificado, celular sem câmera...). */
  async liberarPelaEquipe(input: { tenantId: string; locacaoId: string; usuarioId: string; ip?: string | null }) {
    const loc = await this.carregar(input.tenantId, { id: input.locacaoId });
    if (!loc) throw new BusinessRuleError('Locação não está aguardando check-in', 'LOCACAO_NAO_AGUARDA_CHECKIN');
    const pendentes = this.verificar(loc).filter((i) => !i.ok);
    if (pendentes.length) throw new BusinessRuleError(`Ainda não dá para liberar: ${pendentes.map((p) => p.detalhe.toLowerCase()).join('; ')}.`, 'CHECKIN_PENDENTE', { pendentes });
    return this.liberar({ ...input, ip: input.ip ?? null, origem: 'EQUIPE', distanciaM: null });
  }

  private async liberar(input: { tenantId: string; locacaoId: string; usuarioId: string; ip: string | null; origem: 'QR_CODE' | 'EQUIPE'; distanciaM: number | null }) {
    const db = forTenant(this.prisma, input.tenantId);
    const loc = await db.locacao.findFirstOrThrow({ where: { id: input.locacaoId, tenantId: input.tenantId }, include: { plano: { select: { duracaoDias: true, duracaoHoras: true } } } });
    // Bloqueio de espera ainda agendado (moto andava na hora da vistoria) não vale mais.
    await db.comandoRastreador.updateMany({ where: { tenantId: input.tenantId, motoId: loc.motoId, status: 'AGENDADO', tipo: 'BLOQUEIO', motivo: { startsWith: MOTIVO_BLOQUEIO_CHECKIN } }, data: { status: 'FALHOU' } });
    const r = await this.bloqueio.executar({ tenantId: input.tenantId, motoId: loc.motoId, bloquear: false, motivo: `Check-in (${input.origem === 'QR_CODE' ? 'QR Code' : 'equipe'}) da locação ${loc.id}`, origem: 'SISTEMA', usuarioId: input.usuarioId, ip: input.ip });
    if (r.resultado === 'FALHOU' || r.resultado === 'SEM_RASTREADOR') {
      throw new DomainError('Não conseguimos liberar a moto agora. Tente de novo em instantes ou fale com a central.', 'LIBERACAO_FALHOU', 502, { resultado: r.resultado });
    }
    const agora = this.agora();
    const dataFim = calcularFimPlano(agora, loc.plano);
    const ativada = await db.$transaction(async (tx) => {
      const n = await tx.locacao.updateMany({ where: { id: loc.id, tenantId: input.tenantId, status: 'AGUARDANDO_CHECKIN' }, data: { status: 'ATIVA', checkinEm: agora, dataInicio: agora, dataFim } });
      if (n.count !== 1) throw new ConflictError('Check-in já foi feito', 'CHECKIN_JA_FEITO');
      const moto = await tx.moto.findFirstOrThrow({ where: { id: loc.motoId, tenantId: input.tenantId } });
      if (moto.status !== 'LOCADA' && podeTransicionarMoto(moto.status, 'LOCADA')) await tx.moto.update({ where: { id: moto.id, tenantId: input.tenantId }, data: { status: 'LOCADA' } });
      await tx.alerta.updateMany({ where: { tenantId: input.tenantId, motoId: loc.motoId, tipo: 'BLOQUEIO_PENDENTE', resolvido: false }, data: { resolvido: true, resolvidoEm: agora } });
      await registrarAuditoria(tx, { tenantId: input.tenantId, usuarioId: input.usuarioId, ip: input.ip }, {
        acao: 'LOCACAO_CHECKIN',
        entidade: 'Locacao',
        entidadeId: loc.id,
        antes: { status: loc.status, dataInicio: loc.dataInicio, dataFim: loc.dataFim },
        depois: { status: 'ATIVA', dataInicio: agora, dataFim, origem: input.origem, distanciaM: input.distanciaM, liberacao: r.resultado },
      });
      return tx.locacao.findFirstOrThrow({ where: { id: loc.id, tenantId: input.tenantId }, select: { id: true, status: true, dataInicio: true, dataFim: true, checkinEm: true } });
    });
    this.opts.events?.emit('moto.atualizada', { tenantId: input.tenantId, motoId: loc.motoId });
    return { locacao: ativada, liberacao: r.resultado };
  }
}
