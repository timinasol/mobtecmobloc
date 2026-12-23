import type { PrismaClient } from '@prisma/client';
import type { FastifyBaseLogger } from 'fastify';
import { forTenant } from '@/lib/prisma';
import { BusinessRuleError, ConflictError, NotFoundError } from '@/lib/errors';
import type { CartaoOnlineDaEmpresa } from '@/modules/integracoes/runtime';
import type { PagamentoService } from './service';

const PROVEDOR = 'CIELO_LINK';
/** Prazo do link: o cliente paga na hora, no celular. */
const VALIDADE_LINK_MS = 2 * 3_600_000;

export interface CartaoOnlineDeps {
  prisma: PrismaClient;
  cartaoOnline: (tenantId: string) => Promise<CartaoOnlineDaEmpresa | null>;
  pagamentos: PagamentoService;
  log: FastifyBaseLogger;
}

/** Número do pedido na Cielo: único em 24 h, até 20 letras/números. */
function numeroPedido(pagamentoId: string, agora: Date) {
  return `ML${pagamentoId.slice(-10)}${agora.getTime().toString(36).slice(-8)}`.toUpperCase().slice(0, 20);
}

/**
 * Cartão de crédito e débito no app do cliente pelo Link de Pagamento Cielo.
 * O cliente paga na tela da Cielo; a baixa sai sozinha quando a consulta autenticada mostra o pagamento
 * aprovado (pelo retorno do cliente ao app, pela notificação da Cielo ou pelo job de 1 minuto).
 */
export class CartaoOnlineService {
  constructor(private readonly d: CartaoOnlineDeps) {}

  async disponivel(tenantId: string) {
    const c = await this.d.cartaoOnline(tenantId);
    return c ? { ativo: true as const, meios: c.meios, parcelasMax: c.parcelasMax } : { ativo: false as const, meios: [], parcelasMax: 0 };
  }

  /** Link de pagamento para uma fatura do cliente (reaproveita o que ainda vale). */
  async gerarLink(tenantId: string, pagamentoId: string, clienteId: string, agora = new Date()) {
    const cartao = await this.d.cartaoOnline(tenantId);
    if (!cartao) throw new BusinessRuleError('Pagamento com cartão pelo app ainda não está ativo. Pague por PIX ou na loja.', 'CARTAO_ONLINE_INDISPONIVEL');
    const db = forTenant(this.d.prisma, tenantId);
    const p = await db.pagamento.findFirst({
      where: { id: pagamentoId, tenantId, OR: [{ locacao: { clienteId } }, { reserva: { clienteId } }] },
      select: { id: true, status: true, valorCentavos: true, tipo: true, descricao: true },
    });
    if (!p) throw new NotFoundError('Pagamento', { id: pagamentoId });
    if (p.status !== 'PENDENTE' && p.status !== 'ATRASADO') throw new ConflictError(`Esta fatura está ${p.status.toLowerCase()}`, 'PAGAMENTO_NAO_COBRAVEL');

    const aberta = await db.cobrancaOnline.findFirst({
      where: { tenantId, pagamentoId: p.id, provedor: PROVEDOR, status: 'AGUARDANDO', expiraEm: { gt: new Date(agora.getTime() + 10 * 60_000) } },
      orderBy: { createdAt: 'desc' },
    });
    if (aberta && aberta.valorCentavos === p.valorCentavos) return { id: aberta.id, url: aberta.url, expiraEm: aberta.expiraEm };
    // Valor mudou ou link quase vencido: o antigo é cancelado antes de gerar outro (nunca dois links pagáveis).
    if (aberta) await this.cancelar(tenantId, aberta.id, cartao);

    const expiraEm = new Date(agora.getTime() + VALIDADE_LINK_MS);
    const nome = p.tipo === 'CAUCAO' ? 'Caução Mobloc' : p.tipo === 'RESERVA' ? 'Reserva Mobloc' : 'Locação Mobloc';
    const link = await cartao.client.criarLink({
      numeroPedido: numeroPedido(p.id, agora),
      nome,
      descricao: p.descricao ?? undefined,
      valorCentavos: p.valorCentavos,
      expiraEm,
      parcelasMax: cartao.parcelasMax,
      meios: cartao.meios,
    });
    const c = await db.cobrancaOnline.create({
      data: { tenantId, pagamentoId: p.id, provedor: PROVEDOR, externoId: link.id, url: link.url, valorCentavos: p.valorCentavos, expiraEm },
    });
    return { id: c.id, url: c.url, expiraEm: c.expiraEm };
  }

  private async cancelar(tenantId: string, cobrancaId: string, cartao: CartaoOnlineDaEmpresa) {
    const db = forTenant(this.d.prisma, tenantId);
    const c = await db.cobrancaOnline.findFirst({ where: { id: cobrancaId, tenantId } });
    if (!c) return;
    // Antes de cancelar, confere: o cliente pode ter pago no último minuto.
    if ((await this.conferir(tenantId, c.id, cartao)) === 'PAGO') return;
    await cartao.client.excluirLink(c.externoId).catch((err) => this.d.log.warn({ err, cobrancaId }, 'Link Cielo não excluído'));
    await db.cobrancaOnline.updateMany({ where: { id: c.id, tenantId, status: 'AGUARDANDO' }, data: { status: 'CANCELADO' } });
  }

  /** Consulta a Cielo e, se aprovado, dá baixa no pagamento. Devolve a situação da cobrança. */
  async conferir(tenantId: string, cobrancaId: string, cartao?: CartaoOnlineDaEmpresa | null, agora = new Date()): Promise<string> {
    const db = forTenant(this.d.prisma, tenantId);
    const c = await db.cobrancaOnline.findFirst({ where: { id: cobrancaId, tenantId } });
    if (!c) throw new NotFoundError('Cobrança');
    if (c.status !== 'AGUARDANDO') return c.status;
    const cfg = cartao ?? (await this.d.cartaoOnline(tenantId));
    if (!cfg) return c.status;
    const r = await cfg.client.consultarPagamentos(c.externoId);
    if (r.situacao === 'PAGO') {
      const marcada = await db.cobrancaOnline.updateMany({
        where: { id: c.id, tenantId, status: 'AGUARDANDO' },
        data: { status: 'PAGO', pagoEm: agora, detalhes: { pedido: r.pedido, parcelas: r.parcelas, valorPagoCentavos: r.valorPagoCentavos } },
      });
      if (marcada.count) {
        await this.d.pagamentos.confirmar(tenantId, c.pagamentoId, { valorPagoCentavos: r.valorPagoCentavos ?? c.valorCentavos, pagoEm: agora, origem: 'GATEWAY', metodo: 'CARTAO' });
      }
      return 'PAGO';
    }
    if (c.expiraEm <= agora) {
      await db.cobrancaOnline.updateMany({ where: { id: c.id, tenantId, status: 'AGUARDANDO' }, data: { status: 'EXPIRADO' } });
      await cfg.client.excluirLink(c.externoId).catch(() => undefined);
      return 'EXPIRADO';
    }
    // Negado: o link segue aberto para outra tentativa até expirar.
    if (r.situacao === 'NEGADO') await db.cobrancaOnline.update({ where: { id: c.id }, data: { detalhes: { ultimaTentativa: 'NEGADA', pedido: r.pedido } } });
    return r.situacao === 'NEGADO' ? 'NEGADO' : 'AGUARDANDO';
  }

  /** Situação da última cobrança online de uma fatura do cliente (o app chama ao voltar da Cielo). */
  async situacaoDoCliente(tenantId: string, pagamentoId: string, clienteId: string) {
    const db = forTenant(this.d.prisma, tenantId);
    const c = await db.cobrancaOnline.findFirst({
      where: { tenantId, pagamentoId, provedor: PROVEDOR, pagamento: { OR: [{ locacao: { clienteId } }, { reserva: { clienteId } }] } },
      orderBy: { createdAt: 'desc' },
    });
    if (!c) throw new NotFoundError('Cobrança');
    const situacao = await this.conferir(tenantId, c.id).catch((err) => {
      this.d.log.warn({ err, cobrancaId: c.id }, 'Consulta ao Link Cielo falhou');
      return c.status;
    });
    return { situacao };
  }

  /** Job e notificações: confere todas as cobranças esperando. */
  async sincronizarPendentes(agora = new Date(), tenantId?: string) {
    const abertas = await this.d.prisma.cobrancaOnline.findMany({
      where: { provedor: PROVEDOR, status: 'AGUARDANDO', ...(tenantId ? { tenantId } : {}) },
      select: { id: true, tenantId: true },
      take: 200,
    });
    const resumo = { conferidas: 0, pagas: 0, expiradas: 0, erros: 0 };
    for (const c of abertas) {
      try {
        const s = await this.conferir(c.tenantId, c.id, undefined, agora);
        resumo.conferidas++;
        if (s === 'PAGO') resumo.pagas++;
        if (s === 'EXPIRADO') resumo.expiradas++;
      } catch (err) {
        resumo.erros++;
        this.d.log.warn({ err, cobrancaId: c.id }, 'Cobrança online não conferida');
      }
    }
    return resumo;
  }
}
