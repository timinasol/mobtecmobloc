import { randomInt } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { BusinessRuleError, NotFoundError } from '@/lib/errors';
import type { TenantPrisma } from '@/lib/prisma';
import type { AuditContext } from '@/modules/audit/audit.service';
import { registrarAuditoria } from '@/modules/audit/audit.service';

/** Cliente com escopo da empresa ou a transação aberta nele. */
type ComAcessos = { acessoConvenio: Pick<TenantPrisma['acessoConvenio'], 'findMany'> };

/** Sem letras e números que se confundem (0/O, 1/I/L). */
const ALFABETO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** Código de hóspede de 8 caracteres (mostrado como XXXX-XXXX). */
export function gerarCodigoConvenio(): string {
  let c = '';
  for (let i = 0; i < 8; i++) c += ALFABETO[randomInt(ALFABETO.length)];
  return c;
}

export function normalizarCodigoConvenio(v: string): string {
  return v.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
}

export function formatarCodigoConvenio(c: string): string {
  return c.length === 8 ? `${c.slice(0, 4)}-${c.slice(4)}` : c;
}

/** Convênios que o cliente pode usar agora (acesso não revogado, dentro da validade, convênio ativo). */
export async function conveniosDoCliente(db: ComAcessos, tenantId: string, clienteId: string, agora = new Date()): Promise<string[]> {
  const acessos = await db.acessoConvenio.findMany({
    where: { tenantId, clienteId, revogadoEm: null, validoAte: { gt: agora }, convenio: { ativo: true, deletedAt: null } },
    select: { convenioId: true },
  });
  return [...new Set(acessos.map((a) => a.convenioId))];
}

/** Filtro de planos que o cliente vê e pode escolher: ativos, visíveis e sem convênio ou de um convênio liberado. */
export function filtroPlanosDoCliente(convenioIds: string[]): Prisma.PlanoWhereInput {
  return { ativo: true, visivelCliente: true, OR: [{ convenioId: null }, ...(convenioIds.length ? [{ convenioId: { in: convenioIds } }] : [])] };
}

/** O cliente digitou o código da recepção: libera os planos do convênio até o check-out. */
export async function resgatarCodigo(db: TenantPrisma, tenantId: string, clienteId: string, codigoDigitado: string, audit: AuditContext, agora = new Date()) {
  const codigo = normalizarCodigoConvenio(codigoDigitado);
  return db.$transaction(async (tx) => {
    const c = await tx.codigoConvenio.findFirst({ where: { tenantId, codigo }, include: { convenio: true } });
    if (!c || !c.convenio.ativo || c.convenio.deletedAt) throw new BusinessRuleError('Código não encontrado. Confira as letras e os números com a recepção do hotel.', 'CODIGO_INVALIDO');
    if (c.usadoEm && c.usadoPorId !== clienteId) throw new BusinessRuleError('Este código já foi usado. Peça um novo na recepção do hotel.', 'CODIGO_USADO');
    if (c.validoAte <= agora) throw new BusinessRuleError('Este código venceu. Peça um novo na recepção do hotel.', 'CODIGO_VENCIDO');
    // Uso único: a marcação é condicional para dois resgates ao mesmo tempo não passarem.
    if (!c.usadoEm) {
      const ok = await tx.codigoConvenio.updateMany({ where: { id: c.id, tenantId, usadoEm: null }, data: { usadoEm: agora, usadoPorId: clienteId } });
      if (!ok.count) throw new BusinessRuleError('Este código já foi usado. Peça um novo na recepção do hotel.', 'CODIGO_USADO');
    }
    const existente = await tx.acessoConvenio.findFirst({ where: { tenantId, clienteId, convenioId: c.convenioId, revogadoEm: null, validoAte: { gte: c.validoAte } } });
    const acesso =
      existente ??
      (await tx.acessoConvenio.create({ data: { tenantId, convenioId: c.convenioId, clienteId, validoAte: c.validoAte, origem: 'CODIGO', codigoId: c.id } }));
    await registrarAuditoria(tx, audit, { acao: 'CONVENIO_CODIGO_USADO', entidade: 'AcessoConvenio', entidadeId: acesso.id, depois: { convenio: c.convenio.nome, codigoId: c.id, validoAte: c.validoAte } });
    return { convenio: { id: c.convenio.id, nome: c.convenio.nome }, validoAte: acesso.validoAte };
  });
}

/** A equipe libera os planos do convênio na ficha do cliente (ex.: hóspede que não recebeu código). */
export async function liberarParaCliente(db: TenantPrisma, tenantId: string, input: { clienteId: string; convenioId: string; validoAte: Date }, audit: AuditContext, agora = new Date()) {
  if (input.validoAte <= agora) throw new BusinessRuleError('A validade precisa ser no futuro (data do check-out).', 'VALIDADE_PASSADA');
  return db.$transaction(async (tx) => {
    const [cliente, convenio] = await Promise.all([
      tx.user.findFirst({ where: { id: input.clienteId, tenantId, role: 'CLIENTE', deletedAt: null }, select: { id: true } }),
      tx.convenio.findFirst({ where: { id: input.convenioId, tenantId, deletedAt: null } }),
    ]);
    if (!cliente) throw new NotFoundError('Cliente');
    if (!convenio || !convenio.ativo) throw new NotFoundError('Convênio');
    const acesso = await tx.acessoConvenio.create({ data: { tenantId, convenioId: convenio.id, clienteId: cliente.id, validoAte: input.validoAte, origem: 'EQUIPE', liberadoPorId: audit.usuarioId } });
    await registrarAuditoria(tx, audit, { acao: 'CONVENIO_LIBERADO', entidade: 'AcessoConvenio', entidadeId: acesso.id, depois: { convenio: convenio.nome, clienteId: cliente.id, validoAte: input.validoAte } });
    return acesso;
  });
}
