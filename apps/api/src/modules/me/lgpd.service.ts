import type { PrismaClient } from '@prisma/client';
import { BusinessRuleError } from '@/lib/errors';
import { forTenant } from '@/lib/prisma';
import type { StorageService } from '@/integrations/storage';
import { registrarAuditoria, type AuditContext } from '@/modules/audit/audit.service';

/**
 * LGPD: exportação (portabilidade) e anonimização (eliminação).
 * Registros financeiros e contratos são mantidos pelo prazo legal (art. 16, I),
 * mas desvinculados dos dados pessoais identificáveis.
 */
export class LgpdService {
  constructor(private readonly prisma: PrismaClient) {}

  async exportar(tenantId: string, userId: string) {
    const db = forTenant(this.prisma, tenantId);
    const [user, locacoes, pagamentos, notificacoes, chamados, mensagens, documentos] = await Promise.all([
      db.user.findFirst({ where: { id: userId, tenantId }, select: { nome: true, email: true, cpf: true, telefone: true, createdAt: true, clienteProfile: true } }),
      db.locacao.findMany({ where: { clienteId: userId, tenantId } }),
      db.pagamento.findMany({ where: { tenantId, locacao: { clienteId: userId } }, omit: { gatewayPayload: true } }),
      db.notificacao.findMany({ where: { userId, tenantId } }),
      db.chamadoSuporte.findMany({ where: { clienteId: userId, tenantId } }),
      db.mensagemChat.findMany({ where: { clienteId: userId, tenantId } }),
      db.documento.findMany({ where: { userId, tenantId }, select: { tipo: true, createdAt: true, hashSha256: true } }),
    ]);
    return { geradoEm: new Date().toISOString(), titular: user, locacoes, pagamentos, notificacoes, chamados, mensagens, documentos };
  }

  /** `pelaEquipe`: exclusão pedida no painel (fica registrada como tal na auditoria). */
  async anonimizar(tenantId: string, userId: string, audit: AuditContext, storage: StorageService, pelaEquipe = false) {
    const db = forTenant(this.prisma, tenantId);
    const vigentes = await db.locacao.count({ where: { clienteId: userId, tenantId, status: { in: ['PENDENTE_ASSINATURA', 'PENDENTE_VISTORIA', 'AGUARDANDO_CHECKIN', 'PENDENTE_PAGAMENTO', 'ATIVA', 'VENCIDA'] } } });
    if (vigentes) throw new BusinessRuleError('Há uma locação em andamento. Encerre ou cancele a locação antes de excluir a conta', 'LOCACAO_VIGENTE');
    const reservas = await db.reserva.count({ where: { clienteId: userId, tenantId, status: { in: ['AGUARDANDO_PAGAMENTO', 'CONFIRMADA'] } } });
    if (reservas) throw new BusinessRuleError('Há uma reserva ativa. Cancele a reserva antes de excluir a conta', 'RESERVA_ATIVA');
    const debitos = await db.pagamento.count({ where: { tenantId, locacao: { clienteId: userId }, status: { in: ['PENDENTE', 'ATRASADO'] } } });
    if (debitos) throw new BusinessRuleError('Existem pagamentos em aberto. Receba ou cancele as cobranças antes de excluir a conta', 'DEBITOS_EM_ABERTO');

    const docs = await db.documento.findMany({ where: { userId, tenantId, deletedAt: null } });
    for (const d of docs) await storage.delete(d.storageKey).catch(() => undefined);

    const anon = `anonimo-${userId.slice(-8)}`;
    await db.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId, tenantId },
        data: { nome: 'Titular anonimizado', email: `${anon}@anonimizado.local`, cpf: null, telefone: null, ativo: false, deletedAt: new Date(), senhaHash: '!' },
      });
      await tx.clienteProfile.updateMany({
        where: { userId, tenantId },
        data: { dataNascimento: null, cep: null, logradouro: null, numero: null, complemento: null, bairro: null, cidade: null, uf: null, cnhNumero: null, cnhValidade: null, anonimizadoEm: new Date() },
      });
      await tx.documento.updateMany({ where: { userId, tenantId }, data: { deletedAt: new Date() } });
      await tx.inscricaoPush.deleteMany({ where: { userId, tenantId } });
      await tx.cartaoSalvo.updateMany({ where: { userId, tenantId }, data: { deletedAt: new Date() } });
      await tx.mensagemChat.updateMany({ where: { clienteId: userId, tenantId, deAtendente: false }, data: { texto: '[mensagem removida — LGPD]', anexoKey: null } });
      await registrarAuditoria(tx, audit, { acao: pelaEquipe ? 'CLIENTE_EXCLUIDO' : 'LGPD_ANONIMIZACAO', entidade: 'User', entidadeId: userId });
    });
  }
}
