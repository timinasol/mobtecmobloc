'use client';
import { useQueryClient } from '@tanstack/react-query';
import { Bell, BellOff, BellRing, Check, Volume2, VolumeX, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { post, useGet } from '@/hooks/use-api';
import { useAuth } from '@/lib/auth';
import { useRealtime } from '@/lib/realtime';
import { rotulo } from '@/lib/rotulos';
import { definirSom, prepararSom, somBloqueado, somLigado, tocarAviso } from '@/lib/som';
import { cn, dataHora } from '@/lib/utils';

export interface AvisoTempoReal {
  alertaId: string;
  tipo: string;
  mensagem: string;
  severidade: string;
  autorId?: string | null;
  link?: string | null;
}

interface AlertaLista {
  id: string;
  tipo: string;
  severidade: string;
  mensagem: string;
  criadoEm: string;
  dados: { link?: string } | null;
}
interface Lista { data: AlertaLista[]; meta: { total: number } }

/** Tela que resolve cada tipo de alerta, quando o alerta não trouxe o link. */
const TELA_POR_TIPO: Record<string, string> = {
  SAIDA_CERCA: '/painel/rastreamento',
  ENTRADA_AREA_PROIBIDA: '/painel/rastreamento',
  BATERIA_BAIXA: '/painel/rastreamento',
  RASTREADOR_OFFLINE: '/painel/frota',
  MOVIMENTO_SEM_LOCACAO: '/painel/rastreamento',
  MOVIMENTO_COM_BLOQUEIO: '/painel/rastreamento',
  VIOLACAO: '/painel/rastreamento',
  BLOQUEIO_PENDENTE: '/painel/rastreamento',
  INADIMPLENCIA: '/painel/financeiro?aba=atrasados',
  LOCACAO_VENCIDA: '/painel/devolucoes',
  DEVOLUCAO_NO_PONTO: '/painel/devolucoes',
  LOCACAO_APP: '/painel/reservas',
  RESERVA_NOVA: '/painel/reservas',
  PAGAMENTO_INFORMADO: '/painel/financeiro?aba=pix',
  PAGAMENTO_RECEBIDO: '/painel/financeiro?aba=pagos',
  KYC_PENDENTE: '/painel/clientes',
  CLIENTE_NOVO: '/painel/clientes',
  LOCACAO_NOVA: '/painel/locacoes',
  CONTRATO_ASSINADO: '/painel/locacoes',
  MOTO_LIBERADA: '/painel/locacoes',
};
export const linkDoAlerta = (tipo: string, link?: string | null) => link || TELA_POR_TIPO[tipo] || '/painel/alertas';

const LISTA = { resolvido: 'false', pageSize: 8 };

/**
 * Avisos da equipe em qualquer tela do painel: cada movimentação (cliente novo, cadastro para aprovar, reserva,
 * locação, contrato assinado, pagamento, alertas da frota) toca o som, aparece no canto da tela e no sino.
 * Quem fez a ação não ouve o próprio aviso.
 */
export function useAvisosEquipe() {
  const { usuario } = useAuth();
  const qc = useQueryClient();
  const router = useRouter();
  const avisouBloqueio = useRef(false);

  useEffect(() => prepararSom(), []);

  const aoChegar = useCallback(
    (a: AvisoTempoReal) => {
      void qc.invalidateQueries({ queryKey: ['/alertas'] });
      if (a.autorId && a.autorId === usuario?.id) return;
      const link = linkDoAlerta(a.tipo, a.link);
      const titulo = rotulo(a.tipo);
      const opcoes = { description: a.mensagem, duration: a.severidade === 'CRITICO' ? 20_000 : 8_000, action: { label: 'Abrir', onClick: () => router.push(link) } };
      if (a.severidade === 'CRITICO') toast.error(titulo, opcoes);
      else if (a.severidade === 'ATENCAO') toast.warning(titulo, opcoes);
      else toast.info(titulo, opcoes);

      const tocou = tocarAviso(a.severidade);
      if (!tocou && somLigado() && somBloqueado() && !avisouBloqueio.current) {
        avisouBloqueio.current = true;
        toast('Clique em qualquer lugar do painel para ligar o som dos avisos.', { duration: 10_000 });
      }
      // Aba em segundo plano: aviso do sistema (Windows/macOS/Android) se a pessoa permitiu.
      if (document.hidden && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        const n = new Notification(`Mobloc · ${titulo}`, { body: a.mensagem, tag: a.alertaId, requireInteraction: a.severidade === 'CRITICO' });
        n.onclick = () => {
          window.focus();
          router.push(link);
          n.close();
        };
      }
    },
    [qc, router, usuario?.id],
  );
  useRealtime<AvisoTempoReal>('alerta', aoChegar);
}

/** Sino com o número de avisos em aberto, a lista dos mais recentes e o controle do som. */
export function Sino({ className }: { className?: string }) {
  const { tem } = useAuth();
  const router = useRouter();
  const qc = useQueryClient();
  const [aberto, setAberto] = useState(false);
  const [som, setSom] = useState(true);
  const [permissaoNavegador, setPermissaoNavegador] = useState<NotificationPermission | 'indisponivel'>('default');
  const painel = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const pode = tem('alertas.ver');
  const podeMarcar = tem('alertas.resolver');
  const { data } = useGet<Lista>(pode ? '/alertas' : null, LISTA, { refetchInterval: 60_000 });
  const total = data?.meta.total ?? 0;

  useEffect(() => {
    setSom(somLigado());
    setPermissaoNavegador(typeof Notification === 'undefined' ? 'indisponivel' : Notification.permission);
  }, []);

  // Número de avisos no título da aba: dá para ver de outra aba.
  useEffect(() => {
    const base = document.title.replace(/^\(\d+\+?\)\s*/, '');
    document.title = total > 0 ? `(${total > 99 ? '99+' : total}) ${base}` : base;
  }, [total]);

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: PointerEvent) => {
      if (!painel.current?.contains(e.target as Node) && !botao.current?.contains(e.target as Node)) setAberto(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAberto(false);
        botao.current?.focus();
      }
    };
    document.addEventListener('pointerdown', fora);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', fora);
      document.removeEventListener('keydown', esc);
    };
  }, [aberto]);

  if (!pode) return null;

  const marcar = async (ids?: string[]) => {
    const r = await post<{ vistos: number }>('/alertas/vistos', ids ? { ids } : { todos: true });
    await qc.invalidateQueries({ queryKey: ['/alertas'] });
    if (!ids) toast.success(r.vistos ? `${r.vistos} ${r.vistos === 1 ? 'aviso marcado' : 'avisos marcados'} como visto${r.vistos === 1 ? '' : 's'}.` : 'Nenhum aviso em aberto.');
  };
  const abrir = (a: AlertaLista) => {
    setAberto(false);
    // Abrir um aviso conta como visto.
    if (podeMarcar) void marcar([a.id]);
    router.push(linkDoAlerta(a.tipo, a.dados?.link));
  };
  const alternarSom = () => {
    const novo = !som;
    definirSom(novo);
    setSom(novo);
    if (novo) tocarAviso('INFO');
  };
  const pedirNavegador = async () => {
    if (typeof Notification === 'undefined') return;
    setPermissaoNavegador(await Notification.requestPermission());
  };
  const Icone = total > 0 ? BellRing : Bell;

  return (
    <div className={cn('relative', className)}>
      <button
        ref={botao}
        type="button"
        onClick={() => setAberto((v) => !v)}
        aria-label={total ? `Avisos: ${total} em aberto` : 'Avisos: nenhum em aberto'}
        aria-expanded={aberto}
        aria-controls="painel-avisos"
        className="relative flex h-11 w-11 items-center justify-center rounded-lg text-brand-navy hover:bg-bg focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-blue"
      >
        <Icone className="h-5 w-5" aria-hidden />
        {total > 0 && (
          <span className="absolute right-1 top-1 inline-flex min-w-5 items-center justify-center rounded-full bg-danger px-1 text-[11px] font-semibold leading-5 text-white">
            {total > 99 ? '99+' : total}
          </span>
        )}
      </button>

      {aberto && (
        <div
          ref={painel}
          id="painel-avisos"
          role="dialog"
          aria-label="Avisos da equipe"
          className="fixed inset-x-2 top-16 z-50 flex max-h-[80vh] flex-col overflow-hidden rounded-xl border border-border bg-white shadow-xl lg:inset-x-auto lg:left-[15.5rem] lg:top-4 lg:w-[26rem]"
        >
          <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
            <p className="font-semibold text-brand-navy">Avisos {total > 0 && <span className="text-muted">({total})</span>}</p>
            <div className="flex items-center gap-1">
              <button type="button" onClick={alternarSom} aria-pressed={som} className="flex h-9 items-center gap-1.5 rounded-lg px-2 text-sm text-brand-navy hover:bg-bg">
                {som ? <Volume2 className="h-4 w-4" aria-hidden /> : <VolumeX className="h-4 w-4" aria-hidden />}
                {som ? 'Som ligado' : 'Som desligado'}
              </button>
              <button type="button" onClick={() => setAberto(false)} aria-label="Fechar avisos" className="flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-bg">
                <X className="h-4 w-4" aria-hidden />
              </button>
            </div>
          </div>

          {permissaoNavegador === 'default' && (
            <button type="button" onClick={() => void pedirNavegador()} className="flex items-center gap-2 border-b border-border bg-blue-50 px-4 py-2.5 text-left text-sm text-brand-blue hover:bg-blue-100">
              <BellRing className="h-4 w-4 shrink-0" aria-hidden />
              Receber avisos também com o painel em outra aba
            </button>
          )}
          {permissaoNavegador === 'denied' && (
            <p className="flex items-center gap-2 border-b border-border px-4 py-2.5 text-xs text-muted">
              <BellOff className="h-4 w-4 shrink-0" aria-hidden />
              Avisos do navegador bloqueados: libere no cadeado ao lado do endereço.
            </p>
          )}

          <ul className="flex-1 divide-y divide-border overflow-y-auto">
            {!data?.data.length && <li className="px-4 py-8 text-center text-sm text-muted">Nenhum aviso em aberto. Quando algo acontecer, ele aparece aqui com som.</li>}
            {data?.data.map((a) => (
              <li key={a.id}>
                <button type="button" onClick={() => abrir(a)} className="flex w-full gap-3 px-4 py-3 text-left hover:bg-bg">
                  <span
                    aria-hidden
                    className={cn('mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full', a.severidade === 'CRITICO' ? 'bg-danger' : a.severidade === 'ATENCAO' ? 'bg-brand-yellow' : 'bg-brand-blue')}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="text-sm font-medium text-brand-navy">{rotulo(a.tipo)}</span>
                      <span className="shrink-0 text-xs text-muted">{dataHora(a.criadoEm)}</span>
                    </span>
                    <span className="mt-0.5 block text-sm text-muted">{a.mensagem}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>

          <div className="flex items-center justify-between gap-2 border-t border-border px-4 py-3">
            {podeMarcar ? (
              <button type="button" onClick={() => void marcar()} className="flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg px-2 text-sm font-medium text-brand-blue hover:bg-bg">
                <Check className="h-4 w-4" aria-hidden /> Marcar todos como vistos
              </button>
            ) : <span />}
            <Link href="/painel/alertas" onClick={() => setAberto(false)} className="flex h-9 items-center whitespace-nowrap rounded-lg px-2 text-sm font-medium text-brand-blue hover:bg-bg">
              Ver todos
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
