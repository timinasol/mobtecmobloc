import type { Prisma, StatusLocacao } from '@prisma/client';
import type { LocacaoListQuery } from '@mobloc/shared';
import type { TenantTx } from '@/lib/prisma';
import { toSkipTake } from '@/lib/pagination';

/** Status em que a locação "ocupa" a moto. */
export const STATUS_LOCACAO_ABERTA: StatusLocacao[] = ['PENDENTE_ASSINATURA', 'PENDENTE_VISTORIA', 'AGUARDANDO_CHECKIN', 'PENDENTE_PAGAMENTO', 'ATIVA', 'VENCIDA'];

const include = {
  pagamentos: { orderBy: { vencimento: 'asc' }, omit: { gatewayPayload: true }, include: { partes: { orderBy: { createdAt: 'asc' } } } },
  cliente: { select: { id: true, nome: true, cpf: true, telefone: true } },
  moto: { select: { nome: true, id: true, chassi: true, modelo: true, cor: true, bloqueada: true, status: true } },
  plano: { select: { id: true, nome: true, tipo: true } },
  contratos: { select: { id: true, tipo: true, status: true, assinadoEm: true, provedorAssinatura: true, statusExterno: true } },
} satisfies Prisma.LocacaoInclude;

export class LocacaoRepository {
  constructor(
    private readonly db: TenantTx,
    private readonly tenantId: string,
  ) {}

  findById(id: string) {
    return this.db.locacao.findFirst({ where: { id, tenantId: this.tenantId, deletedAt: null }, include });
  }

  async list(q: LocacaoListQuery) {
    const where: Prisma.LocacaoWhereInput = {
      tenantId: this.tenantId,
      deletedAt: null,
      ...(q.status ? { status: q.status } : {}),
      ...(q.statusPagamento ? { statusPagamento: q.statusPagamento } : {}),
      ...(q.clienteId ? { clienteId: q.clienteId } : {}),
      ...(q.motoId ? { motoId: q.motoId } : {}),
    };
    const [data, total] = await Promise.all([
      this.db.locacao.findMany({ where, include, orderBy: { createdAt: 'desc' }, ...toSkipTake(q) }),
      this.db.locacao.count({ where }),
    ]);
    return { data, total };
  }

  findCliente(id: string) {
    return this.db.user.findFirst({ where: { id, tenantId: this.tenantId, deletedAt: null } });
  }

  findPlano(id: string) {
    return this.db.plano.findFirst({ where: { id, tenantId: this.tenantId, deletedAt: null } });
  }

  findMoto(id: string) {
    return this.db.moto.findFirst({ where: { id, tenantId: this.tenantId, deletedAt: null } });
  }

  findPerfil(userId: string) {
    return this.db.clienteProfile.findFirst({ where: { userId, tenantId: this.tenantId } });
  }

  findReserva(id: string) {
    return this.db.reserva.findFirst({ where: { id, tenantId: this.tenantId } });
  }

  vincularPagamentosReserva(reservaId: string, locacaoId: string) {
    return this.db.pagamento.updateMany({ where: { reservaId, tenantId: this.tenantId }, data: { locacaoId } });
  }

  converterReserva(reservaId: string, locacaoId: string) {
    return this.db.reserva.update({ where: { id: reservaId, tenantId: this.tenantId }, data: { status: 'CONVERTIDA', locacaoId } });
  }

  findTenant() {
    return this.db.tenant.findUnique({ where: { id: this.tenantId } });
  }

  contarAbertasDaMoto(motoId: string) {
    return this.db.locacao.count({
      where: { motoId, tenantId: this.tenantId, deletedAt: null, status: { in: STATUS_LOCACAO_ABERTA } },
    });
  }

  contarRenovacoesPendentes(origemId: string) {
    return this.db.locacao.count({
      where: { locacaoOrigemId: origemId, tenantId: this.tenantId, deletedAt: null, status: { notIn: ['CANCELADA'] } },
    });
  }

  create(data: Omit<Prisma.LocacaoUncheckedCreateInput, 'tenantId'>) {
    return this.db.locacao.create({ data: { ...data, tenantId: this.tenantId } });
  }

  createPagamento(data: Omit<Prisma.PagamentoUncheckedCreateInput, 'tenantId'>) {
    return this.db.pagamento.create({ data: { ...data, tenantId: this.tenantId } });
  }

  async reservarMoto(motoId: string): Promise<boolean> {
    const r = await this.db.moto.updateMany({
      where: { id: motoId, tenantId: this.tenantId, status: 'DISPONIVEL', deletedAt: null },
      data: { status: 'RESERVADA' },
    });
    return r.count === 1;
  }
}
