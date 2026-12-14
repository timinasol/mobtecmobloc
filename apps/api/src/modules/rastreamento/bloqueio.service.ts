import type { Moto, Prisma, PrismaClient } from '@prisma/client';
import { avaliarSegurancaBloqueio, podeTransicionarMoto, type MotivoBloqueioNegado } from '@mobloc/shared';
import type { FastifyBaseLogger } from 'fastify';
import { forTenant } from '@/lib/prisma';
import type { EventBus } from '@/lib/events';
import type { TrackerService, VehicleTelemetry } from '@/integrations/tracker';
import type { NotificationService } from '@/integrations/notification';
import { registrarAuditoria } from '@/modules/audit/audit.service';

export interface ComandoBloqueioInput {
  tenantId: string;
  motoId: string;
  bloquear: boolean;
  motivo: string;
  origem: 'SISTEMA' | 'USUARIO';
  usuarioId: string | null;
  ip?: string | null;
}

export type ResultadoBloqueio =
  | { resultado: 'ENVIADO'; comandoId: string; moto: Moto }
  | { resultado: 'AGENDADO'; comandoId: string; motivoNegado: MotivoBloqueioNegado; telemetria: VehicleTelemetry | null }
  | { resultado: 'FALHOU'; comandoId: string; mensagem: string }
  | { resultado: 'SEM_RASTREADOR' }
  | { resultado: 'JA_NO_ESTADO'; moto: Moto };

/**
 * Regra única de bloqueio/desbloqueio remoto — usada pelo bloqueio manual (painel),
 * pela régua de inadimplência, pelas cercas virtuais e pelo desbloqueio após pagamento.
 *
 * - Bloqueio só é enviado com ignição desligada ou velocidade < BLOCK_MAX_SPEED_KMH.
 *   Caso contrário vira AGENDADO (reprocessado pelo job) e a central é alertada.
 * - Desbloqueio nunca tem trava.
 * - Todo comando gera ComandoRastreador + AuditLog.
 */
export class BloqueioService {
  constructor(
    private readonly prisma: PrismaClient,
    /** Rastreador fixo, ou um por empresa (Configurações → Integrações). */
    private readonly tracker: TrackerService | ((tenantId: string) => Promise<TrackerService>),
    private readonly log: FastifyBaseLogger,
    private readonly opts: { blockMaxSpeedKmh: number; notifier?: NotificationService; events?: EventBus },
  ) {}

  async executar(input: ComandoBloqueioInput): Promise<ResultadoBloqueio> {
    const db = forTenant(this.prisma, input.tenantId);
    const tracker = typeof this.tracker === 'function' ? await this.tracker(input.tenantId) : this.tracker;
    const moto = await db.moto.findFirst({ where: { id: input.motoId, tenantId: input.tenantId, deletedAt: null } });
    if (!moto) throw new Error(`Moto ${input.motoId} não encontrada`);
    const imei = moto.imeiRastreador;
    if (!imei) return { resultado: 'SEM_RASTREADOR' };
    if (input.origem === 'SISTEMA' && moto.bloqueada === input.bloquear) return { resultado: 'JA_NO_ESTADO', moto };

    const audit = { tenantId: input.tenantId, usuarioId: input.usuarioId, ip: input.ip ?? null };
    const tipo = input.bloquear ? 'BLOQUEIO' : 'DESBLOQUEIO';
    const base = {
      tenantId: input.tenantId,
      motoId: moto.id,
      imei,
      tipo,
      origem: input.origem,
      usuarioId: input.usuarioId,
      motivo: input.motivo,
    } as const;

    if (input.bloquear) {
      let telemetria: VehicleTelemetry | null = null;
      try {
        telemetria = await tracker.getVehicleTelemetry(imei);
      } catch (err) {
        this.log.warn({ err, imei }, 'Telemetria indisponível para avaliar a trava de bloqueio');
      }
      const decisao = avaliarSegurancaBloqueio(telemetria, this.opts.blockMaxSpeedKmh);
      if (!decisao.permitido) {
        const detalhes = {
          motivo: decisao.motivo,
          velocidadeKmh: telemetria?.speedKmh ?? null,
          ignicao: telemetria?.ignition ?? null,
          limiteKmh: this.opts.blockMaxSpeedKmh,
        };
        const comando = await db.comandoRastreador.create({ data: { ...base, status: 'AGENDADO', respostaProvedor: detalhes } });
        await registrarAuditoria(db, audit, { acao: 'MOTO_BLOQUEIO_NEGADO_TRAVA', entidade: 'Moto', entidadeId: moto.id, depois: { comandoId: comando.id, ...detalhes } });
        await this.alertarCentral(input.tenantId, moto, detalhes.velocidadeKmh, input.motivo);
        return { resultado: 'AGENDADO', comandoId: comando.id, motivoNegado: decisao.motivo, telemetria };
      }
    }

    const resultado = await tracker.sendBlockCommand(imei, input.bloquear).catch((err: unknown) => ({
      success: false,
      message: err instanceof Error ? err.message : 'Falha desconhecida',
      raw: undefined as unknown,
    }));
    const respostaProvedor = JSON.parse(JSON.stringify(resultado)) as Prisma.InputJsonValue;

    if (!resultado.success) {
      const comando = await db.comandoRastreador.create({ data: { ...base, status: 'FALHOU', respostaProvedor } });
      await registrarAuditoria(db, audit, {
        acao: `MOTO_${tipo}_FALHOU`,
        entidade: 'Moto',
        entidadeId: moto.id,
        depois: { comandoId: comando.id, motivo: input.motivo, resposta: resultado.message },
      });
      return { resultado: 'FALHOU', comandoId: comando.id, mensagem: resultado.message ?? 'Rastreador não confirmou' };
    }

    const r = await db.$transaction(async (tx) => {
      const comando = await tx.comandoRastreador.create({ data: { ...base, status: 'ENVIADO', respostaProvedor } });
      // Comandos de bloqueio agendados ficam obsoletos após um comando bem-sucedido.
      await tx.comandoRastreador.updateMany({
        where: { motoId: moto.id, tenantId: input.tenantId, status: 'AGENDADO', id: { not: comando.id } },
        data: { status: 'FALHOU' },
      });
      const data: Prisma.MotoUncheckedUpdateInput = { bloqueada: input.bloquear };
      if (input.bloquear && podeTransicionarMoto(moto.status, 'BLOQUEADA')) data.status = 'BLOQUEADA';
      if (!input.bloquear && moto.status === 'BLOQUEADA') {
        const vigente = await tx.locacao.count({
          where: { motoId: moto.id, tenantId: input.tenantId, status: { in: ['AGUARDANDO_CHECKIN', 'ATIVA', 'VENCIDA'] }, deletedAt: null },
        });
        data.status = vigente > 0 ? 'LOCADA' : 'DISPONIVEL';
      }
      const motoAtual = await tx.moto.update({ where: { id: moto.id, tenantId: input.tenantId }, data });
      await registrarAuditoria(tx, audit, {
        acao: `MOTO_${tipo}`,
        entidade: 'Moto',
        entidadeId: moto.id,
        antes: { bloqueada: moto.bloqueada, status: moto.status },
        depois: { bloqueada: motoAtual.bloqueada, status: motoAtual.status, comandoId: comando.id, motivo: input.motivo, origem: input.origem },
      });
      return { comandoId: comando.id, moto: motoAtual };
    });
    this.opts.events?.emit('moto.atualizada', { tenantId: input.tenantId, motoId: moto.id });
    await this.notificarCliente(input.tenantId, moto.id, input.bloquear);
    return { resultado: 'ENVIADO', ...r };
  }

  private async alertarCentral(tenantId: string, moto: Moto, velocidade: number | null, motivo: string) {
    const db = forTenant(this.prisma, tenantId);
    const existente = await db.alerta.findFirst({ where: { tenantId, motoId: moto.id, tipo: 'BLOQUEIO_PENDENTE', resolvido: false } });
    if (existente) return;
    const alerta = await db.alerta.create({
      data: {
        tenantId,
        motoId: moto.id,
        tipo: 'BLOQUEIO_PENDENTE',
        severidade: 'CRITICO',
        mensagem: `Bloqueio pendente (${motivo}): moto ${moto.chassi} em movimento (${velocidade ?? '?'} km/h). Nova tentativa automática.`,
        dados: { velocidade, motivo },
      },
    });
    this.opts.events?.emit('alerta.criado', { tenantId, alertaId: alerta.id, tipo: alerta.tipo, motoId: moto.id, mensagem: alerta.mensagem, severidade: alerta.severidade });
  }

  private async notificarCliente(tenantId: string, motoId: string, bloqueada: boolean) {
    if (!this.opts.notifier) return;
    const loc = await forTenant(this.prisma, tenantId).locacao.findFirst({
      where: { tenantId, motoId, status: { in: ['ATIVA', 'VENCIDA'] } },
      select: { clienteId: true },
    });
    if (!loc) return;
    await this.opts.notifier
      .notificar({
        tenantId,
        userId: loc.clienteId,
        tipo: bloqueada ? 'BLOQUEIO' : 'DESBLOQUEIO',
        titulo: bloqueada ? 'Moto bloqueada' : 'Moto desbloqueada',
        corpo: bloqueada
          ? 'Sua moto foi bloqueada. Regularize sua situação no app ou fale com a central.'
          : 'Sua moto foi desbloqueada. Boa viagem!',
        canais: ['PUSH', 'WHATSAPP'],
      })
      .catch((err) => this.log.warn({ err }, 'Falha ao notificar cliente sobre bloqueio'));
  }
}
