import type { Prisma } from '@prisma/client';
import {
  assertTransicaoMoto,
  avaliarSegurancaBloqueio,
  podeTransicionarMoto,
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
import { toMotoResponse } from './mapper';

const CAMPOS_UNICOS: Record<string, string> = {
  chassi: 'Já existe uma moto com este chassi',
  numeroMotor: 'Já existe uma moto com este número de motor',
  imeiRastreador: 'Este IMEI já está vinculado a outra moto',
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
    const moto = await this.db
      .$transaction(async (tx) => {
        const m = await new MotoRepository(tx, this.tenantId).create({ ...input, trackerDeviceId });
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
   * Bloqueio/desbloqueio manual.
   * Trava de segurança: só bloqueia com ignição desligada ou velocidade < BLOCK_MAX_SPEED_KMH.
   * Todo comando (inclusive o negado) gera ComandoRastreador + AuditLog.
   */
  async bloquear(id: string, input: MotoBloqueioInput, audit: AuditContext) {
    const moto = await this.obterEntidade(id);
    const imei = moto.imeiRastreador;
    if (!imei) throw new BusinessRuleError('Moto sem rastreador vinculado', 'SEM_RASTREADOR');
    const tipo = input.bloquear ? 'BLOQUEIO' : 'DESBLOQUEIO';
    const base = { motoId: id, imei, tipo, origem: 'USUARIO', usuarioId: audit.usuarioId, motivo: input.motivo } as const;

    if (input.bloquear) {
      let telemetria: VehicleTelemetry | null = null;
      try {
        telemetria = await this.tracker.getVehicleTelemetry(imei);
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
        // TODO(Fase 2): job BullMQ que reprocessa comandos AGENDADOS quando a moto parar.
        const comando = await this.repo.registrarComando({ ...base, status: 'AGENDADO', respostaProvedor: detalhes });
        await registrarAuditoria(this.db, audit, {
          acao: 'MOTO_BLOQUEIO_NEGADO_TRAVA',
          entidade: 'Moto',
          entidadeId: id,
          depois: { comandoId: comando.id, ...detalhes },
        });
        throw new ConflictError(
          decisao.motivo === 'EM_MOVIMENTO'
            ? `Bloqueio não enviado: moto em movimento (${telemetria?.speedKmh ?? '?'} km/h). Comando agendado e central alertada.`
            : 'Bloqueio não enviado: telemetria indisponível para confirmar que a moto está parada.',
          'BLOQUEIO_INSEGURO',
          { ...detalhes, comandoId: comando.id },
        );
      }
    }

    const resultado = await this.tracker.sendBlockCommand(imei, input.bloquear).catch((err: unknown) => ({
      success: false,
      message: err instanceof Error ? err.message : 'Falha desconhecida',
      raw: undefined as unknown,
    }));

    const respostaProvedor = JSON.parse(JSON.stringify(resultado)) as Prisma.InputJsonValue;

    if (!resultado.success) {
      const comando = await this.repo.registrarComando({ ...base, status: 'FALHOU', respostaProvedor });
      await registrarAuditoria(this.db, audit, {
        acao: `MOTO_${tipo}_FALHOU`,
        entidade: 'Moto',
        entidadeId: id,
        depois: { comandoId: comando.id, motivo: input.motivo, resposta: resultado.message },
      });
      throw new ConflictError(`Rastreador não confirmou o comando: ${resultado.message ?? ''}`.trim(), 'COMANDO_FALHOU', {
        comandoId: comando.id,
      });
    }

    return this.db.$transaction(async (tx) => {
      const repo = new MotoRepository(tx, this.tenantId);
      const comando = await repo.registrarComando({ ...base, status: 'ENVIADO', respostaProvedor });
      const data: Prisma.MotoUncheckedUpdateInput = { bloqueada: input.bloquear };
      if (input.bloquear && podeTransicionarMoto(moto.status, 'BLOQUEADA')) data.status = 'BLOQUEADA';
      if (!input.bloquear && moto.status === 'BLOQUEADA') {
        data.status = (await repo.temLocacaoVigente(id)) ? 'LOCADA' : 'DISPONIVEL';
      }
      const motoAtual = await repo.update(id, data);
      await registrarAuditoria(tx, audit, {
        acao: `MOTO_${tipo}`,
        entidade: 'Moto',
        entidadeId: id,
        antes: { bloqueada: moto.bloqueada, status: moto.status },
        depois: { bloqueada: motoAtual.bloqueada, status: motoAtual.status, comandoId: comando.id, motivo: input.motivo },
      });
      return { moto: toMotoResponse(motoAtual), comando };
    });
  }
}
