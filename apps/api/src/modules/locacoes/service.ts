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

export class LocacaoService {
  private readonly repo: LocacaoRepository;

  constructor(
    private readonly db: TenantPrisma,
    private readonly tenantId: string,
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
  async abrir(input: LocacaoCreateInput, audit: AuditContext) {
    return this.db.$transaction(async (tx) => {
      const repo = new LocacaoRepository(tx, this.tenantId);
      const [cliente, plano, moto, tenant] = await Promise.all([
        repo.findCliente(input.clienteId),
        repo.findPlano(input.planoId),
        repo.findMoto(input.motoId),
        repo.findTenant(),
      ]);

      if (!cliente || cliente.role !== Role.CLIENTE) throw new NotFoundError('Cliente', { clienteId: input.clienteId });
      if (!cliente.ativo) throw new BusinessRuleError('Cliente inativo', 'CLIENTE_INATIVO');
      // TODO(Fase 2): exigir KYC aprovado (ClienteProfile) e checar lista restritiva.
      if (!plano) throw new NotFoundError('Plano', { planoId: input.planoId });
      if (!plano.ativo) throw new BusinessRuleError('Plano inativo', 'PLANO_INATIVO');
      if (!moto) throw new NotFoundError('Moto', { motoId: input.motoId });
      if (moto.status !== 'DISPONIVEL') {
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
      if (!(await repo.reservarMoto(moto.id))) {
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
        statusPagamento: 'PENDENTE',
        observacoes: input.observacoes ?? null,
      });
      await repo.createPagamento({
        locacaoId: locacao.id,
        valorCentavos: plano.valorCentavos + plano.caucaoCentavos,
        vencimento: dataInicio,
        metodo: input.metodoPagamento,
        status: 'PENDENTE',
      });
      await registrarAuditoria(tx, audit, {
        acao: 'LOCACAO_ABERTA',
        entidade: 'Locacao',
        entidadeId: locacao.id,
        depois: { ...locacao, motoStatus: 'RESERVADA' },
      });
      return (await repo.findById(locacao.id))!;
    });
  }

  /**
   * Renova uma locação ATIVA/VENCIDA criando uma nova locação encadeada
   * (`locacaoOrigemId`) + novo pagamento. Se a origem ainda não venceu, a nova
   * começa no vencimento dela. A renovação nasce PENDENTE_ASSINATURA (aditivo).
   */
  async renovar(origemId: string, input: LocacaoRenovarInput, audit: AuditContext) {
    return this.db.$transaction(async (tx) => {
      const repo = new LocacaoRepository(tx, this.tenantId);
      const origem = await repo.findById(origemId);
      if (!origem) throw new NotFoundError('Locação', { id: origemId });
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
