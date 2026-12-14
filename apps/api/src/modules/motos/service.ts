import type { Prisma } from '@prisma/client';
import {
  assertTransicaoMoto,
  type DispositivosRastreadorResponse,
  type MotoBloqueioInput,
  type MotoCreateInput,
  type MotoListQuery,
  type MotoStatusUpdateInput,
  type MotoUpdateInput,
} from '@mobloc/shared';
import type { FastifyBaseLogger } from 'fastify';
import { BusinessRuleError, ConflictError, NotFoundError } from '@/lib/errors';
import { isUniqueViolation, type TenantPrisma } from '@/lib/prisma';
import { buildMeta } from '@/lib/pagination';
import type { TrackerService, VehicleTelemetry } from '@/integrations/tracker';
import { registrarAuditoria, type AuditContext } from '@/modules/audit/audit.service';
import { MotoRepository } from './repository';
import type { BloqueioService } from '@/modules/rastreamento/bloqueio.service';
import { toMotoResponse } from './mapper';

const CAMPOS_UNICOS: Record<string, string> = {
  chassi: 'Já existe uma moto com este chassi',
  numeroMotor: 'Já existe uma moto com este número de motor',
  imeiRastreador: 'Este identificador já está vinculado a outra moto',
};

function traduzirUnicidade(err: unknown): never {
  if (isUniqueViolation(err)) {
    const alvo = ([] as string[]).concat((err.meta?.target as string[] | string | undefined) ?? []);
    const campo = alvo.find((c) => c in CAMPOS_UNICOS);
    throw new ConflictError(campo ? (CAMPOS_UNICOS[campo] as string) : 'Registro duplicado', 'MOTO_DUPLICADA', { campo });
  }
  throw err;
}

export class MotoService {
  private readonly repo: MotoRepository;

  constructor(
    private readonly db: TenantPrisma,
    private readonly tenantId: string,
    private readonly tracker: TrackerService,
    private readonly log: FastifyBaseLogger,
    private readonly opts: { blockMaxSpeedKmh: number },
    private readonly bloqueio: BloqueioService,
  ) {
    this.repo = new MotoRepository(db, tenantId);
  }

  /** Resolve o deviceId no rastreador sem nunca impedir o fluxo principal. */
  private async tentarResolverDeviceId(imei: string | null | undefined): Promise<number | null> {
    if (!imei) return null;
    try {
      return await this.tracker.resolveDeviceId(imei);
    } catch (err) {
      this.log.warn({ err, imei }, 'Não foi possível resolver o deviceId no rastreador (seguindo sem ele)');
      return null;
    }
  }

  async criar(input: MotoCreateInput, audit: AuditContext) {
    const trackerDeviceId = await this.tentarResolverDeviceId(input.imeiRastreador);
    if (!input.pontoRetiradaId) {
      // Empresa com um único ponto ativo: a moto nova já nasce com o local de retirada/devolução.
      const pontos = await this.db.pontoRetirada.findMany({ where: { tenantId: this.tenantId, ativo: true }, select: { id: true }, take: 2 });
      if (pontos.length === 1) input = { ...input, pontoRetiradaId: pontos[0]!.id };
    }
    const moto = await this.db
      .$transaction(async (tx) => {
        const m = await new MotoRepository(tx, this.tenantId).create({ ...input, ano: input.ano ?? new Date().getFullYear(), trackerDeviceId });
        await registrarAuditoria(tx, audit, { acao: 'MOTO_CRIADA', entidade: 'Moto', entidadeId: m.id, depois: m });
        return m;
      })
      .catch(traduzirUnicidade);
    return toMotoResponse(moto);
  }

  async listar(q: MotoListQuery) {
    const { data, total } = await this.repo.list(q);
    return { data: data.map(toMotoResponse), meta: buildMeta(q, total) };
  }

  private async obterEntidade(id: string) {
    const m = await this.repo.findById(id);
    if (!m) throw new NotFoundError('Moto', { id });
    return m;
  }

  async obter(id: string) {
    return toMotoResponse(await this.obterEntidade(id));
  }

  /**
   * Dispositivos do rastreador da empresa, marcando os que já viraram moto aqui.
   * Desativados no Traccar vêm por último; cadastrados depois dos disponíveis.
   */
  async listarDispositivosRastreador(provedor: string): Promise<DispositivosRastreadorResponse> {
    const devices = await this.tracker.listDevices();
    const ids = devices.map((d) => d.uniqueId);
    const motos = ids.length
      ? await this.db.moto.findMany({
          where: { tenantId: this.tenantId, deletedAt: null, imeiRastreador: { in: ids } },
          select: { id: true, imeiRastreador: true },
        })
      : [];
    const porImei = new Map(motos.map((m) => [m.imeiRastreador, m.id]));
    const dispositivos = devices
      .map((d) => ({ ...d, motoId: porImei.get(d.uniqueId) ?? null }))
      .sort(
        (a, b) =>
          Number(a.desativado) - Number(b.desativado) ||
          Number(a.motoId !== null) - Number(b.motoId !== null) ||
          a.nome.localeCompare(b.nome, 'pt-BR'),
      );
    return { provedor, dispositivos };
  }

  async obterPorChassi(chassi: string) {
    const m = await this.repo.findByChassi(chassi);
    if (!m) throw new NotFoundError('Moto', { chassi });
    return toMotoResponse(m);
  }

  async atualizar(id: string, input: MotoUpdateInput, audit: AuditContext) {
    const antes = await this.obterEntidade(id);
    const data: Prisma.MotoUncheckedUpdateInput = { ...input };
    if (input.imeiRastreador !== undefined && input.imeiRastreador !== antes.imeiRastreador) {
      data.trackerDeviceId = await this.tentarResolverDeviceId(input.imeiRastreador);
    }
    const depois = await this.db
      .$transaction(async (tx) => {
        const m = await new MotoRepository(tx, this.tenantId).update(id, data);
        await registrarAuditoria(tx, audit, { acao: 'MOTO_ATUALIZADA', entidade: 'Moto', entidadeId: id, antes, depois: m });
        return m;
      })
      .catch(traduzirUnicidade);
    return toMotoResponse(depois);
  }

  async alterarStatus(id: string, input: MotoStatusUpdateInput, audit: AuditContext) {
    const antes = await this.obterEntidade(id);
    assertTransicaoMoto(antes.status, input.status);
    const depois = await this.db.$transaction(async (tx) => {
      const repo = new MotoRepository(tx, this.tenantId);
      if (!(await repo.compareAndSetStatus(id, antes.status, input.status))) {
        throw new ConflictError('O status da moto mudou durante a operação; tente novamente', 'STATUS_CONCORRENTE');
      }
      const m = await repo.findById(id);
      await registrarAuditoria(tx, audit, {
        acao: 'MOTO_STATUS_ALTERADO',
        entidade: 'Moto',
        entidadeId: id,
        antes: { status: antes.status },
        depois: { status: input.status, motivo: input.motivo },
      });
      return m!;
    });
    return toMotoResponse(depois);
  }

  async telemetria(id: string): Promise<VehicleTelemetry> {
    const moto = await this.obterEntidade(id);
    if (!moto.imeiRastreador) throw new BusinessRuleError('Moto sem rastreador vinculado', 'SEM_RASTREADOR');
    return this.tracker.getVehicleTelemetry(moto.imeiRastreador);
  }

  /**
   * Bloqueio/desbloqueio manual — delega ao BloqueioService (regra única com trava de velocidade).
   */
  async bloquear(id: string, input: MotoBloqueioInput, audit: AuditContext) {
    await this.obterEntidade(id);
    const r = await this.bloqueio.executar({
      tenantId: this.tenantId,
      motoId: id,
      bloquear: input.bloquear,
      motivo: input.motivo,
      origem: 'USUARIO',
      usuarioId: audit.usuarioId,
      ip: audit.ip,
    });
    switch (r.resultado) {
      case 'SEM_RASTREADOR':
        throw new BusinessRuleError('Moto sem rastreador vinculado', 'SEM_RASTREADOR');
      case 'AGENDADO':
        throw new ConflictError(
          r.motivoNegado === 'EM_MOVIMENTO'
            ? `Bloqueio não enviado: moto em movimento (${r.telemetria?.speedKmh ?? '?'} km/h). Comando agendado e central alertada.`
            : 'Bloqueio não enviado: rastreador offline ou sem telemetria para confirmar que a moto está parada. Comando agendado e central alertada.',
          'BLOQUEIO_INSEGURO',
          {
            motivo: r.motivoNegado,
            velocidadeKmh: r.telemetria?.speedKmh ?? null,
            ignicao: r.telemetria?.ignition ?? null,
            limiteKmh: this.opts.blockMaxSpeedKmh,
            comandoId: r.comandoId,
          },
        );
      case 'FALHOU':
        throw new ConflictError(`Rastreador não confirmou o comando: ${r.mensagem}`, 'COMANDO_FALHOU', { comandoId: r.comandoId });
      case 'JA_NO_ESTADO':
        return { moto: toMotoResponse(r.moto), comando: null };
      case 'ENVIADO': {
        const comando = await this.db.comandoRastreador.findUniqueOrThrow({ where: { id: r.comandoId } });
        return { moto: toMotoResponse(r.moto), comando };
      }
    }
  }
}
