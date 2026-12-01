import type { Prisma, StatusMoto, StatusComando, TipoComando, OrigemComando } from '@prisma/client';
import type { MotoListQuery } from '@mobloc/shared';
import type { TenantTx } from '@/lib/prisma';
import { toSkipTake } from '@/lib/pagination';

export class MotoRepository {
  constructor(
    private readonly db: TenantTx,
    private readonly tenantId: string,
  ) {}

  findById(id: string) {
    return this.db.moto.findFirst({ where: { id, tenantId: this.tenantId, deletedAt: null } });
  }

  findByChassi(chassi: string) {
    return this.db.moto.findFirst({ where: { chassi, tenantId: this.tenantId, deletedAt: null } });
  }

  async list(q: MotoListQuery) {
    const where: Prisma.MotoWhereInput = {
      tenantId: this.tenantId,
      deletedAt: null,
      ...(q.status ? { status: q.status } : {}),
      ...(q.modelo ? { modelo: { contains: q.modelo, mode: 'insensitive' } } : {}),
      ...(q.cor ? { cor: { contains: q.cor, mode: 'insensitive' } } : {}),
      ...(q.busca
        ? {
            OR: [
              { chassi: { contains: q.busca.toUpperCase() } },
              { imeiRastreador: { contains: q.busca } },
              { numeroMotor: { contains: q.busca.toUpperCase() } },
            ],
          }
        : {}),
    };
    const [data, total] = await Promise.all([
      this.db.moto.findMany({ where, orderBy: { createdAt: 'desc' }, ...toSkipTake(q) }),
      this.db.moto.count({ where }),
    ]);
    return { data, total };
  }

  create(data: Omit<Prisma.MotoUncheckedCreateInput, 'tenantId'>) {
    return this.db.moto.create({ data: { ...data, tenantId: this.tenantId } });
  }

  update(id: string, data: Prisma.MotoUncheckedUpdateInput) {
    return this.db.moto.update({ where: { id, tenantId: this.tenantId }, data });
  }

  /**
   * Muda o status somente se ainda estiver no status esperado (lock otimista).
   * Retorna `false` se outra operação mudou o status antes.
   */
  async compareAndSetStatus(id: string, de: StatusMoto, para: StatusMoto): Promise<boolean> {
    const r = await this.db.moto.updateMany({ where: { id, tenantId: this.tenantId, status: de }, data: { status: para } });
    return r.count === 1;
  }

  registrarComando(data: {
    motoId: string;
    imei: string;
    tipo: TipoComando;
    origem: OrigemComando;
    usuarioId: string | null;
    motivo: string;
    status: StatusComando;
    respostaProvedor?: Prisma.InputJsonValue;
  }) {
    return this.db.comandoRastreador.create({ data: { ...data, tenantId: this.tenantId } });
  }

  temLocacaoVigente(motoId: string) {
    return this.db.locacao
      .count({ where: { motoId, tenantId: this.tenantId, status: { in: ['ATIVA', 'VENCIDA'] }, deletedAt: null } })
      .then((n) => n > 0);
  }
}
