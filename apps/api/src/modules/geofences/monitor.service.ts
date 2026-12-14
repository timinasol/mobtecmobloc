import type { PrismaClient } from '@prisma/client';
import { distanciaKm, horaBrasilia } from '@mobloc/shared';
import type { FastifyBaseLogger } from 'fastify';
import { forTenant } from '@/lib/prisma';
import type { EventBus } from '@/lib/events';
import type { NotificationService } from '@/integrations/notification';
import type { BloqueioService } from '@/modules/rastreamento/bloqueio.service';
import { GeofenceRepository } from './repository';

export interface PosicaoMoto {
  tenantId: string;
  motoId: string;
  lat: number;
  lng: number;
  speedKmh: number;
  bateria: number | null;
  fixTime: Date;
}

/**
 * Monitoramento a cada posição recebida: cercas virtuais (entrada/saída),
 * bateria baixa e movimentos suspeitos. Gera EventoGeofence, Alerta, notificação
 * e — se a cerca tiver ação BLOQUEIO — bloqueio progressivo via BloqueioService
 * (que respeita a trava de velocidade e agenda se a moto estiver andando).
 */
export class MonitorService {
  private readonly geo: GeofenceRepository;

  constructor(
    private readonly prisma: PrismaClient,
    private readonly bloqueio: BloqueioService,
    private readonly notifier: NotificationService,
    private readonly events: EventBus,
    private readonly log: FastifyBaseLogger,
  ) {
    this.geo = new GeofenceRepository(prisma);
  }

  private async alertar(tenantId: string, motoId: string, tipo: Parameters<PrismaClient['alerta']['create']>[0]['data']['tipo'], severidade: 'INFO' | 'ATENCAO' | 'CRITICO', mensagem: string, dados?: Record<string, unknown>, dedupeMinutos = 60) {
    const db = forTenant(this.prisma, tenantId);
    const recente = await db.alerta.findFirst({ where: { tenantId, motoId, tipo, resolvido: false, criadoEm: { gte: new Date(Date.now() - dedupeMinutos * 60_000) } } });
    if (recente) return null;
    const a = await db.alerta.create({ data: { tenantId, motoId, tipo, severidade, mensagem, dados: dados as never } });
    this.events.emit('alerta.criado', { tenantId, alertaId: a.id, tipo: a.tipo, motoId, mensagem, severidade });
    return a;
  }

  private async clienteDaMoto(tenantId: string, motoId: string) {
    const loc = await forTenant(this.prisma, tenantId).locacao.findFirst({ where: { tenantId, motoId, status: { in: ['ATIVA', 'VENCIDA'] } }, select: { clienteId: true } });
    return loc?.clienteId ?? null;
  }

  async verificarGeofences(p: PosicaoMoto) {
    const [ativas, dentro] = await Promise.all([this.geo.ativas(p.tenantId), this.geo.contendoPonto(p.tenantId, p.lat, p.lng)]);
    if (!ativas.length) return [];
    const dentroIds = new Set(dentro.map((g) => g.id));
    const estados = await this.prisma.motoGeofenceEstado.findMany({ where: { motoId: p.motoId } });
    const estadoAnterior = new Map(estados.map((e) => [e.geofenceId, e.dentro]));
    const eventos: Array<{ geofence: (typeof ativas)[number]; tipo: 'ENTRADA' | 'SAIDA' }> = [];

    for (const g of ativas) {
      const agora = dentroIds.has(g.id);
      const antes = estadoAnterior.get(g.id);
      await this.prisma.motoGeofenceEstado.upsert({
        where: { motoId_geofenceId: { motoId: p.motoId, geofenceId: g.id } },
        update: { dentro: agora },
        create: { motoId: p.motoId, geofenceId: g.id, dentro: agora },
      });
      // Primeira leitura só registra o estado (sem evento).
      if (antes === undefined || antes === agora) continue;
      eventos.push({ geofence: g, tipo: agora ? 'ENTRADA' : 'SAIDA' });
    }

    for (const { geofence: g, tipo } of eventos) {
      await this.prisma.eventoGeofence.create({ data: { tenantId: p.tenantId, geofenceId: g.id, motoId: p.motoId, tipo, lat: p.lat, lng: p.lng, ocorridoEm: p.fixTime } });
      const violacao = (g.tipo === 'PERMITIDA' && tipo === 'SAIDA') || (g.tipo === 'PROIBIDA' && tipo === 'ENTRADA');
      if (!violacao) continue;
      const alertaTipo = g.tipo === 'PERMITIDA' ? 'SAIDA_CERCA' : 'ENTRADA_AREA_PROIBIDA';
      const msg = g.tipo === 'PERMITIDA' ? `Moto saiu da área permitida "${g.nome}"` : `Moto entrou na área proibida "${g.nome}"`;
      await this.alertar(p.tenantId, p.motoId, alertaTipo, g.acao === 'BLOQUEIO' ? 'CRITICO' : 'ATENCAO', msg, { geofenceId: g.id, lat: p.lat, lng: p.lng }, 5);
      const clienteId = await this.clienteDaMoto(p.tenantId, p.motoId);
      if (clienteId) {
        await this.notifier.notificar({
          tenantId: p.tenantId,
          userId: clienteId,
          tipo: 'SAIDA_CERCA',
          titulo: 'Atenção: área de circulação',
          corpo: g.acao === 'BLOQUEIO' ? `${msg}. Retorne imediatamente ou a moto será bloqueada assim que parar.` : `${msg}. Retorne à área permitida.`,
          canais: ['PUSH'],
        });
      }
      if (g.acao === 'BLOQUEIO') {
        const r = await this.bloqueio.executar({ tenantId: p.tenantId, motoId: p.motoId, bloquear: true, motivo: `Cerca virtual: ${msg}`, origem: 'SISTEMA', usuarioId: null });
        this.log.warn({ motoId: p.motoId, geofence: g.id, resultado: r.resultado }, 'Bloqueio progressivo por cerca virtual');
      }
    }
    return eventos;
  }

  async verificarBateria(p: PosicaoMoto, minimo: number) {
    if (p.bateria === null || p.bateria >= minimo) return;
    const a = await this.alertar(p.tenantId, p.motoId, 'BATERIA_BAIXA', p.bateria < 10 ? 'CRITICO' : 'ATENCAO', `Bateria em ${p.bateria}%`, { bateria: p.bateria }, 120);
    if (!a) return;
    const clienteId = await this.clienteDaMoto(p.tenantId, p.motoId);
    if (clienteId) {
      await this.notifier.notificar({ tenantId: p.tenantId, userId: clienteId, tipo: 'BATERIA_BAIXA', titulo: `Bateria em ${p.bateria}% 🔋`, corpo: 'Procure um ponto de recarga para não ficar sem energia.', canais: ['PUSH'], chaveDedupe: `bateria:${a.id}` });
    }
  }

  /** Moto andando sem locação vigente, ou andando estando bloqueada → alerta de violação. */
  async verificarMovimento(p: PosicaoMoto, moto: { status: string; bloqueada: boolean }) {
    if (p.speedKmh < 8) return;
    if (moto.bloqueada) {
      await this.alertar(p.tenantId, p.motoId, 'MOVIMENTO_COM_BLOQUEIO', 'CRITICO', `Moto bloqueada em movimento (${p.speedKmh} km/h) — possível violação`, { velocidade: p.speedKmh }, 15);
    } else if (!['LOCADA', 'BLOQUEADA'].includes(moto.status)) {
      await this.alertar(p.tenantId, p.motoId, 'MOVIMENTO_SEM_LOCACAO', 'CRITICO', `Moto em movimento sem locação ativa (status ${moto.status}, ${p.speedKmh} km/h)`, { velocidade: p.speedKmh }, 15);
    }
  }

  /**
   * Devolução: moto de locação vencida ou terminando (dentro da janela de aviso) chegou ao
   * ponto de retirada → alerta para a equipe fazer a vistoria e aviso ao cliente.
   */
  async verificarDevolucao(p: PosicaoMoto, opts: { raioMetros: number; janelaMinutos: number }) {
    const db = forTenant(this.prisma, p.tenantId);
    const loc = await db.locacao.findFirst({
      where: { tenantId: p.tenantId, motoId: p.motoId, deletedAt: null, OR: [{ status: 'VENCIDA' }, { status: 'ATIVA', dataFim: { lte: new Date(Date.now() + opts.janelaMinutos * 60_000) } }] },
      include: { moto: { select: { chassi: true, pontoRetirada: { select: { nome: true, lat: true, lng: true } } } }, cliente: { select: { nome: true } }, renovacoes: { where: { status: 'ATIVA' }, select: { id: true } } },
    });
    const ponto = loc?.moto.pontoRetirada;
    if (!loc || !ponto || loc.renovacoes.length) return null;
    const metros = distanciaKm(p.lat, p.lng, Number(ponto.lat), Number(ponto.lng)) * 1000;
    if (metros > opts.raioMetros) return null;
    const ja = await db.alerta.count({ where: { tenantId: p.tenantId, motoId: p.motoId, tipo: 'DEVOLUCAO_NO_PONTO', dados: { path: ['locacaoId'], equals: loc.id } } });
    if (ja) return null;
    const a = await this.alertar(p.tenantId, p.motoId, 'DEVOLUCAO_NO_PONTO', 'INFO', `${loc.cliente.nome} chegou com a moto ${loc.moto.chassi} em ${ponto.nome} (fim ${horaBrasilia(loc.dataFim)}). Faça a vistoria de devolução.`, { locacaoId: loc.id, distanciaM: Math.round(metros) }, 0);
    if (!a) return null;
    await this.notifier.notificarEquipe(p.tenantId, ['OPERACAO', 'VISTORIADOR', 'ADMIN'], { tipo: 'DEVOLUCAO_NO_PONTO', titulo: 'Moto chegou para devolução', corpo: a.mensagem, dados: { locacaoId: loc.id, motoId: p.motoId }, chaveDedupe: `devolucao-ponto:${loc.id}` }).catch(() => undefined);
    await this.notifier.notificar({ tenantId: p.tenantId, userId: loc.clienteId, tipo: 'DEVOLUCAO_NO_PONTO', titulo: `Você chegou em ${ponto.nome}`, corpo: 'Procure a equipe para a vistoria de devolução. Não saia com a moto.', canais: ['PUSH'], chaveDedupe: `devolucao-ponto-cliente:${loc.id}` }).catch(() => undefined);
    return a;
  }
}
