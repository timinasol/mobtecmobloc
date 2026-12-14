import {
  calcularDataFim,
  calcularInicioRenovacao,
  lerConfiguracoesTenant,
  rastreadorOnline,
  Role,
  type LocacaoCreateInput,
  type LocacaoListQuery,
  type LocacaoRenovarInput,
} from '@mobloc/shared';
import { BusinessRuleError, ConflictError, NotFoundError } from '@/lib/errors';
import type { TenantPrisma } from '@/lib/prisma';
import { buildMeta } from '@/lib/pagination';
import { registrarAuditoria, type AuditContext } from '@/modules/audit/audit.service';
import { LocacaoRepository } from './repository';
import type { FastifyBaseLogger } from 'fastify';

export class LocacaoService {
  private readonly repo: LocacaoRepository;

  constructor(
    private readonly db: TenantPrisma,
    private readonly tenantId: string,
    private readonly hooks: { contratos?: { gerarParaLocacao(tenantId: string, locacaoId: string): Promise<unknown>; cancelarDaLocacao(tenantId: string, locacaoId: string): Promise<void> }; log?: FastifyBaseLogger } = {},
    private readonly now: () => Date = () => new Date(),
  ) {
    this.repo = new LocacaoRepository(db, tenantId);
  }

  /**
   * Abre uma locação (contrato). Tudo em uma transação:
   *  1. valida cliente ativo, plano ativo, moto DISPONIVEL com rastreador online;
   *  2. moto → RESERVADA (lock otimista: falha se outra locação pegou a moto antes);
   *  3. cria a locação PENDENTE_ASSINATURA com dataFim calculada pelo plano;
   *  4. cria o 1º pagamento PENDENTE (valor do plano + caução);
   *  5. grava AuditLog.
   */
  async abrir(input: LocacaoCreateInput, audit: AuditContext, opts: { reservaId?: string } = {}) {
    const locacao = await this.db.$transaction(async (tx) => {
      const repo = new LocacaoRepository(tx, this.tenantId);
      const [cliente, plano, moto, tenant] = await Promise.all([
        repo.findCliente(input.clienteId),
        repo.findPlano(input.planoId),
        repo.findMoto(input.motoId),
        repo.findTenant(),
      ]);

      if (!cliente || cliente.role !== Role.CLIENTE) throw new NotFoundError('Cliente', { clienteId: input.clienteId });
      if (!cliente.ativo) throw new BusinessRuleError('Cliente inativo', 'CLIENTE_INATIVO');
      const perfil = await repo.findPerfil(cliente.id);
      if (perfil?.listaRestritiva) throw new BusinessRuleError('Cliente está na lista restritiva', 'CLIENTE_RESTRITO');
      if (perfil?.statusKyc !== 'APROVADO') {
        throw new BusinessRuleError('Cadastro do cliente (KYC) ainda não aprovado', 'KYC_NAO_APROVADO', { statusKyc: perfil?.statusKyc ?? null });
      }
      if (!plano) throw new NotFoundError('Plano', { planoId: input.planoId });
      if (!plano.ativo) throw new BusinessRuleError('Plano inativo', 'PLANO_INATIVO');
      if (!moto) throw new NotFoundError('Moto', { motoId: input.motoId });
      const reserva = opts.reservaId ? await repo.findReserva(opts.reservaId) : null;
      if (opts.reservaId && (!reserva || reserva.status !== 'CONFIRMADA' || reserva.motoId !== moto.id)) {
        throw new ConflictError('Reserva inválida, não confirmada ou de outra moto', 'RESERVA_INVALIDA');
      }
      if (reserva ? moto.status !== 'RESERVADA' : moto.status !== 'DISPONIVEL') {
        throw new ConflictError(`Moto não está disponível (status atual: ${moto.status})`, 'MOTO_INDISPONIVEL', { status: moto.status });
      }
      if (!moto.imeiRastreador) throw new BusinessRuleError('Moto sem rastreador vinculado', 'SEM_RASTREADOR');

      const config = lerConfiguracoesTenant(tenant?.configuracoes);
      if (!rastreadorOnline(moto.ultimaComunicacaoEm, config.rastreadorOnlineHoras, this.now())) {
        throw new BusinessRuleError(
          `Rastreador sem comunicação nas últimas ${config.rastreadorOnlineHoras} h`,
          'RASTREADOR_OFFLINE',
          { ultimaComunicacaoEm: moto.ultimaComunicacaoEm },
        );
      }
      if ((await repo.contarAbertasDaMoto(moto.id)) > 0) {
        throw new ConflictError('Moto já possui locação em aberto', 'MOTO_COM_LOCACAO_ABERTA');
      }
      if (!reserva && !(await repo.reservarMoto(moto.id))) {
        throw new ConflictError('Moto foi reservada por outra operação', 'MOTO_INDISPONIVEL');
      }

      const dataInicio = input.dataInicio ?? this.now();
      const dataFim = calcularDataFim(dataInicio, plano.duracaoDias);
      const locacao = await repo.create({
        clienteId: cliente.id,
        motoId: moto.id,
        planoId: plano.id,
        valorCentavos: plano.valorCentavos,
        caucaoCentavos: plano.caucaoCentavos,
        dataInicio,
        dataFim,
        status: 'PENDENTE_ASSINATURA',
        statusPagamento: reserva ? 'PAGO' : 'PENDENTE',
        observacoes: input.observacoes ?? null,
      });
      if (reserva) {
        // O pagamento da reserva vira o 1º pagamento da locação.
        await repo.vincularPagamentosReserva(reserva.id, locacao.id);
        await repo.converterReserva(reserva.id, locacao.id);
      } else {
        await repo.createPagamento({
          locacaoId: locacao.id,
          tipo: 'LOCACAO',
          descricao: `Locação ${plano.nome} + caução`,
          valorCentavos: plano.valorCentavos + plano.caucaoCentavos,
          vencimento: dataInicio,
          metodo: input.metodoPagamento,
          status: 'PENDENTE',
        });
      }
      await registrarAuditoria(tx, audit, {
        acao: 'LOCACAO_ABERTA',
        entidade: 'Locacao',
        entidadeId: locacao.id,
        depois: { ...locacao, motoStatus: 'RESERVADA', reservaId: reserva?.id },
      });
      return (await repo.findById(locacao.id))!;
    });
    await this.posCriacao(locacao.id);
    return locacao;
  }

  /** Gera contrato/aditivo após a transação (falha aqui não desfaz a locação; pode ser regerado). */
  private async posCriacao(locacaoId: string) {
    if (!this.hooks.contratos) return;
    try {
      await this.hooks.contratos.gerarParaLocacao(this.tenantId, locacaoId);
    } catch (err) {
      this.hooks.log?.error({ err, locacaoId }, 'Falha ao gerar contrato — use POST /contratos/locacao/:id/gerar');
    }
  }

  /**
   * Renova uma locação ATIVA/VENCIDA criando uma nova locação encadeada
   * (`locacaoOrigemId`) + novo pagamento. Se a origem ainda não venceu, a nova
   * começa no vencimento dela. A renovação nasce PENDENTE_ASSINATURA (aditivo).
   */
  async renovar(origemId: string, input: LocacaoRenovarInput, audit: AuditContext, solicitante?: { clienteId: string }) {
    const nova = await this.db.$transaction(async (tx) => {
      const repo = new LocacaoRepository(tx, this.tenantId);
      const origem = await repo.findById(origemId);
      if (!origem || (solicitante && origem.clienteId !== solicitante.clienteId)) throw new NotFoundError('Locação', { id: origemId });
      if (origem.status !== 'ATIVA' && origem.status !== 'VENCIDA') {
        throw new BusinessRuleError(
          `Só é possível renovar locações ATIVA ou VENCIDA (status atual: ${origem.status})`,
          'LOCACAO_NAO_RENOVAVEL',
        );
      }
      if ((await repo.contarRenovacoesPendentes(origem.id)) > 0) {
        throw new ConflictError('Esta locação já possui uma renovação', 'RENOVACAO_EXISTENTE');
      }
      const plano = await repo.findPlano(input.planoId ?? origem.planoId);
      if (!plano) throw new NotFoundError('Plano', { planoId: input.planoId ?? origem.planoId });
      if (!plano.ativo) throw new BusinessRuleError('Plano inativo', 'PLANO_INATIVO');

      const dataInicio = calcularInicioRenovacao(origem.dataFim, this.now());
      const dataFim = calcularDataFim(dataInicio, plano.duracaoDias);
      const nova = await repo.create({
        clienteId: origem.clienteId,
        motoId: origem.motoId,
        planoId: plano.id,
        valorCentavos: plano.valorCentavos,
        caucaoCentavos: 0, // a caução já está retida na locação de origem
        dataInicio,
        dataFim,
        status: 'PENDENTE_ASSINATURA',
        statusPagamento: 'PENDENTE',
        locacaoOrigemId: origem.id,
        observacoes: input.observacoes ?? null,
      });
      await repo.createPagamento({
        locacaoId: nova.id,
        tipo: 'RENOVACAO',
        descricao: `Renovação ${plano.nome}`,
        valorCentavos: plano.valorCentavos,
        vencimento: dataInicio,
        metodo: input.metodoPagamento,
        status: 'PENDENTE',
      });
      await registrarAuditoria(tx, audit, {
        acao: 'LOCACAO_RENOVADA',
        entidade: 'Locacao',
        entidadeId: nova.id,
        antes: { locacaoOrigemId: origem.id, dataFimOrigem: origem.dataFim },
        depois: nova,
      });
      return (await repo.findById(nova.id))!;
    });
    await this.posCriacao(nova.id);
    return nova;
  }

  /** Cancela locação ainda não iniciada (PENDENTE_*): libera a moto e cancela cobranças em aberto. */
  async cancelar(id: string, motivo: string, audit: AuditContext) {
    const r = await this.db.$transaction(async (tx) => {
      const repo = new LocacaoRepository(tx, this.tenantId);
      const loc = await repo.findById(id);
      if (!loc) throw new NotFoundError('Locação', { id });
      if (loc.status !== 'PENDENTE_ASSINATURA' && loc.status !== 'PENDENTE_VISTORIA' && loc.status !== 'AGUARDANDO_CHECKIN' && loc.status !== 'PENDENTE_PAGAMENTO') {
        throw new BusinessRuleError(`Só é possível cancelar locações não iniciadas (status: ${loc.status})`, 'LOCACAO_NAO_CANCELAVEL');
      }
      await tx.locacao.update({ where: { id, tenantId: this.tenantId }, data: { status: 'CANCELADA' } });
      await tx.pagamento.updateMany({ where: { locacaoId: id, tenantId: this.tenantId, status: { in: ['PENDENTE', 'ATRASADO'] } }, data: { status: 'CANCELADO' } });
      if (!loc.locacaoOrigemId) {
        // Aguardando check-in a moto já está LOCADA (vistoriada); volta para o estoque (segue bloqueada até a equipe liberar).
        await tx.moto.updateMany({ where: { id: loc.motoId, tenantId: this.tenantId, status: { in: loc.status === 'AGUARDANDO_CHECKIN' ? ['RESERVADA', 'LOCADA'] : ['RESERVADA'] } }, data: { status: 'DISPONIVEL' } });
      }
      const pagos = loc.pagamentos.filter((p) => p.status === 'PAGO');
      await registrarAuditoria(tx, audit, { acao: 'LOCACAO_CANCELADA', entidade: 'Locacao', entidadeId: id, antes: { status: loc.status }, depois: { status: 'CANCELADA', motivo, pagamentosAEstornar: pagos.map((p) => p.id) } });
      return pagos.map((p) => p.id);
    });
    // Contratos pendentes (e envelopes na Clicksign) são cancelados fora da transação (chamada externa).
    await this.hooks.contratos?.cancelarDaLocacao(this.tenantId, id);
    return { ...(await this.repo.findById(id))!, pagamentosAEstornar: r };
  }

  /** Troca de moto durante a locação (ex.: pane): nova moto DISPONIVEL → LOCADA, anterior → MANUTENCAO. */
  async trocarMoto(id: string, novaMotoId: string, motivo: string, audit: AuditContext) {
    return this.db.$transaction(async (tx) => {
      const repo = new LocacaoRepository(tx, this.tenantId);
      const loc = await repo.findById(id);
      if (!loc) throw new NotFoundError('Locação', { id });
      if (loc.status !== 'ATIVA' && loc.status !== 'VENCIDA') throw new BusinessRuleError('Só é possível trocar a moto de locação ativa', 'LOCACAO_NAO_ATIVA');
      const nova = await repo.findMoto(novaMotoId);
      if (!nova || nova.status !== 'DISPONIVEL' || !nova.imeiRastreador) throw new ConflictError('Nova moto indisponível ou sem rastreador', 'MOTO_INDISPONIVEL');
      const ok = await tx.moto.updateMany({ where: { id: nova.id, tenantId: this.tenantId, status: 'DISPONIVEL' }, data: { status: 'LOCADA' } });
      if (!ok.count) throw new ConflictError('Nova moto foi alocada por outra operação', 'MOTO_INDISPONIVEL');
      await tx.moto.update({ where: { id: loc.motoId, tenantId: this.tenantId }, data: { status: 'MANUTENCAO' } });
      await tx.manutencao.create({ data: { tenantId: this.tenantId, motoId: loc.motoId, tipo: 'CORRETIVA', descricao: `Troca de moto na locação ${id}: ${motivo}`, statusAnteriorMoto: 'LOCADA' } });
      await tx.locacao.update({ where: { id, tenantId: this.tenantId }, data: { motoId: nova.id } });
      // Renovações já criadas acompanham a nova moto.
      await tx.locacao.updateMany({ where: { locacaoOrigemId: id, tenantId: this.tenantId, status: { notIn: ['ENCERRADA', 'CANCELADA'] } }, data: { motoId: nova.id } });
      await registrarAuditoria(tx, audit, { acao: 'LOCACAO_TROCA_MOTO', entidade: 'Locacao', entidadeId: id, antes: { motoId: loc.motoId }, depois: { motoId: nova.id, motivo } });
      return (await repo.findById(id))!;
    });
  }

  async listar(q: LocacaoListQuery) {
    const { data, total } = await this.repo.list(q);
    return { data, meta: buildMeta(q, total) };
  }

  async obter(id: string, restringirAoCliente?: string) {
    const l = await this.repo.findById(id);
    if (!l || (restringirAoCliente && l.clienteId !== restringirAoCliente)) throw new NotFoundError('Locação', { id });
    return l;
  }
}
