'use client';
/** Pattern 3 — Form (passo a passo): vistoria feita no celular, um passo por tela, botão de avançar sempre à mão. */
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Camera, Check, CheckCircle2, ChevronRight, Plus, RotateCcw, Search, Trash2, TriangleAlert } from 'lucide-react';
import { toast } from 'sonner';
import { CHECKLIST_PADRAO, FOTOS_OBRIGATORIAS, normalizarVin, type LocacaoResponse } from '@mobloc/shared';
import Link from 'next/link';
import { LiberarMotoQr } from '@/components/liberar-moto-qr';
import { MotoIcone, MotoNome } from '@/components/moto';
import { Button } from '@/components/ui/button';
import { Card, Field, Input, PageHeader, Textarea } from '@/components/ui/primitives';
import { post, useAcao, useGet } from '@/hooks/use-api';
import { api } from '@/lib/api';
import { rotulo } from '@/lib/rotulos';
import { brl, cn, reaisParaCentavos } from '@/lib/utils';

const FOTO: Record<string, { nome: string; dica: string }> = {
  FRENTE: { nome: 'Frente', dica: 'De frente, a moto inteira no quadro, farol aparecendo.' },
  TRASEIRA: { nome: 'Traseira', dica: 'Por trás, com lanterna e para-lama.' },
  LATERAL_ESQUERDA: { nome: 'Lateral esquerda', dica: 'Do lado esquerdo, a moto de ponta a ponta.' },
  LATERAL_DIREITA: { nome: 'Lateral direita', dica: 'Do lado direito, a moto de ponta a ponta.' },
  PAINEL: { nome: 'Painel', dica: 'Painel ligado, com bateria e km legíveis.' },
  CHASSI: { nome: 'Chassi gravado', dica: 'Perto do número gravado no quadro, sem reflexo.' },
};

type Passo = 'locacao' | 'chassi' | 'fotos' | 'checklist' | 'medicoes' | 'avarias' | 'assinatura';
const NOME_PASSO: Record<Passo, string> = { locacao: 'Locação', chassi: 'Chassi', fotos: 'Fotos', checklist: 'Checklist', medicoes: 'Bateria e km', avarias: 'Avarias', assinatura: 'Assinatura' };

export default function NovaVistoriaPage() {
  return <Suspense><NovaVistoria /></Suspense>;
}

function NovaVistoria() {
  const router = useRouter();
  const params = useSearchParams();
  const [locacaoId, setLocacaoId] = useState(params.get('locacao') ?? '');
  const { data: candidatas, isLoading } = useGet<{ data: LocacaoResponse[] }>('/locacoes', { pageSize: 100 });
  // Também aparecem as que esperam a assinatura (bloqueadas, com o motivo) e as que esperam a liberação da moto.
  const abertas = useMemo(() => candidatas?.data.filter((l) => ['PENDENTE_ASSINATURA', 'PENDENTE_VISTORIA', 'AGUARDANDO_CHECKIN', 'ATIVA', 'VENCIDA'].includes(l.status)) ?? [], [candidatas]);
  const loc = abertas.find((l) => l.id === locacaoId);
  // Depois da entrega (ou ao escolher uma locação esperando liberação): ler o QR da moto e desbloquear.
  const [liberar, setLiberar] = useState(false);
  const tipo = loc?.status === 'PENDENTE_VISTORIA' ? 'ENTREGA' : 'DEVOLUCAO';
  const passos: Passo[] = ['locacao', 'chassi', 'fotos', 'checklist', 'medicoes', ...(tipo === 'DEVOLUCAO' ? (['avarias'] as Passo[]) : []), 'assinatura'];
  const [passo, setPasso] = useState<Passo>(params.get('locacao') ? 'chassi' : 'locacao');

  const [chassi, setChassi] = useState('');
  const [fotos, setFotos] = useState<Record<string, { key: string; preview: string }>>({});
  const [enviando, setEnviando] = useState<string | null>(null);
  const [checklist, setChecklist] = useState(CHECKLIST_PADRAO.map((item) => ({ item: item as string, ok: null as boolean | null, observacao: '' })));
  const [bateria, setBateria] = useState('');
  const [km, setKm] = useState('');
  const [obs, setObs] = useState('');
  const [avarias, setAvarias] = useState<Array<{ item: string; descricao: string; valor: string }>>([]);
  const [devolverCaucao, setDevolverCaucao] = useState(true);
  const [assinou, setAssinou] = useState(false);
  const assinatura = useRef<HTMLCanvasElement>(null);

  const vin = normalizarVin(chassi);
  const chassiOk = !!loc?.moto && vin === loc.moto.chassi;
  const faltandoFotos = FOTOS_OBRIGATORIAS.filter((p) => !fotos[p]);
  const checklistOk = checklist.every((c) => c.ok === true || (c.ok === false && c.observacao.trim().length > 0));
  const medicoesOk = bateria !== '' && Number(bateria) >= 0 && Number(bateria) <= 100 && km !== '' && Number(km) >= 0;
  const avariasOk = avarias.every((a) => a.item.trim() && a.descricao.trim());

  const pronto: Record<Passo, boolean> = { locacao: !!loc, chassi: chassiOk, fotos: !faltandoFotos.length, checklist: checklistOk, medicoes: medicoesOk, avarias: avariasOk, assinatura: assinou };
  const indice = passos.indexOf(passo);
  const liberado = (p: Passo) => passos.slice(0, passos.indexOf(p)).every((x) => pronto[x]);
  const ir = (p: Passo) => { if (liberado(p)) { setPasso(p); window.scrollTo({ top: 0 }); } };
  const avancar = () => indice < passos.length - 1 && ir(passos[indice + 1]!);
  const voltar = () => indice > 0 && setPasso(passos[indice - 1]!);

  async function enviarFoto(posicao: string, file: File) {
    setEnviando(posicao);
    const form = new FormData();
    form.append('file', file);
    try {
      const r = await api<{ storageKey: string }>('/uploads', { form, query: { pasta: 'vistorias' } });
      setFotos((f) => ({ ...f, [posicao]: { key: r.storageKey, preview: URL.createObjectURL(file) } }));
    } catch (e) {
      toast.error(`Não deu para enviar a foto: ${(e as Error).message}`);
    } finally {
      setEnviando(null);
    }
  }

  // Assinatura com o dedo: o canvas acompanha a largura da tela e a densidade de pixels do celular.
  useEffect(() => {
    const c = assinatura.current;
    if (passo !== 'assinatura' || !c) return;
    const dpr = window.devicePixelRatio || 1;
    const { width, height } = c.getBoundingClientRect();
    c.width = width * dpr;
    c.height = height * dpr;
    const ctx = c.getContext('2d')!;
    ctx.scale(dpr, dpr);
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#2A3A59';
    setAssinou(false);
    let desenhando = false;
    const pos = (e: PointerEvent) => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] as const; };
    const down = (e: PointerEvent) => { desenhando = true; c.setPointerCapture(e.pointerId); const [x, y] = pos(e); ctx.beginPath(); ctx.moveTo(x, y); };
    const move = (e: PointerEvent) => { if (!desenhando) return; const [x, y] = pos(e); ctx.lineTo(x, y); ctx.stroke(); setAssinou(true); };
    const up = () => { desenhando = false; };
    c.addEventListener('pointerdown', down);
    c.addEventListener('pointermove', move);
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    return () => { c.removeEventListener('pointerdown', down); c.removeEventListener('pointermove', move); c.removeEventListener('pointerup', up); c.removeEventListener('pointercancel', up); };
  }, [passo]);
  const limparAssinatura = () => { const c = assinatura.current; c?.getContext('2d')?.clearRect(0, 0, c.width, c.height); setAssinou(false); };

  const salvar = useAcao(
    () => post<{ acerto: { aCobrar: number; caucaoADevolver: number } | null; aguardandoCheckin?: boolean }>('/vistorias', {
      locacaoId,
      tipo,
      chassiConferido: vin,
      checklistItens: checklist.map((c) => ({ item: c.item, ok: c.ok === true, observacao: c.observacao || null })),
      fotos: Object.entries(fotos).map(([posicao, f]) => ({ posicao, storageKey: f.key })),
      bateriaPercentual: Number(bateria),
      hodometroKm: Number(km),
      assinaturaClienteBase64: assinatura.current!.toDataURL('image/png'),
      observacoes: obs || undefined,
      avarias: avarias.map((a) => ({ item: a.item, descricao: a.descricao, valorCentavos: reaisParaCentavos(a.valor || '0') })),
      devolverCaucao,
    }),
    {
      sucesso: tipo === 'ENTREGA' ? 'Entrega registrada' : 'Devolução registrada',
      onSucesso: (r) => {
        if (r.acerto) toast.info(`Acerto: cobrar ${brl(r.acerto.aCobrar)} · devolver caução ${brl(r.acerto.caucaoADevolver)}`, { duration: 10_000 });
        if (r.aguardandoCheckin) {
          // A moto fica bloqueada até um usuário autorizado ler o QR dela.
          setLiberar(true);
          window.scrollTo({ top: 0 });
          return;
        }
        router.push(`/painel/locacoes/${locacaoId}`);
      },
    },
  );

  const proximaFoto = FOTOS_OBRIGATORIAS.find((p) => !fotos[p]);
  const totalAvarias = avarias.reduce((s, a) => s + reaisParaCentavos(a.valor || '0'), 0);

  if (loc && (liberar || loc.status === 'AGUARDANDO_CHECKIN')) {
    const motoRotulo = [loc.moto?.nome || loc.moto?.modelo, loc.moto?.cor].filter(Boolean).join(' ');
    return (
      <div className="mx-auto max-w-2xl pb-28">
        <PageHeader titulo="Liberar a moto" descricao={`${loc.cliente?.nome ?? ''}${liberar ? ' · vistoria de entrega registrada' : ''}`} />
        <div className="mb-4 rounded-lg bg-bg p-3"><MotoNome moto={loc.moto} tamanho="md" /></div>
        <LiberarMotoQr locacaoId={loc.id} moto={motoRotulo || 'moto'} onLiberada={() => window.setTimeout(() => router.push(`/painel/locacoes/${loc.id}`), 1500)} />
        <Button variant="ghost" className="mt-4 min-h-11 w-full" onClick={() => router.push(`/painel/locacoes/${loc.id}`)}>Liberar depois</Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl pb-28">
      <PageHeader titulo={loc ? `Vistoria de ${tipo === 'ENTREGA' ? 'entrega' : 'devolução'}` : 'Nova vistoria'} descricao={loc ? `${loc.cliente?.nome ?? ''}` : 'Escolha a locação para começar'} />

      {/* Passos: no celular, só o atual com a contagem; no computador, a trilha inteira. */}
      <nav aria-label="Passos da vistoria" className="mb-4">
        <p className="text-sm font-medium sm:hidden">Passo {indice + 1} de {passos.length} · {NOME_PASSO[passo]}</p>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-border sm:hidden"><div className="h-full bg-brand-blue transition-[width]" style={{ width: `${((indice + 1) / passos.length) * 100}%` }} /></div>
        <ol className="hidden flex-wrap gap-1 sm:flex">
          {passos.map((p, i) => (
            <li key={p}>
              <button type="button" disabled={!liberado(p)} onClick={() => ir(p)} aria-current={p === passo ? 'step' : undefined}
                className={cn('flex min-h-9 items-center gap-1.5 rounded-full px-3 text-xs font-medium disabled:opacity-40', p === passo ? 'bg-brand-blue text-white' : pronto[p] ? 'bg-green-50 text-success' : 'bg-white text-muted')}>
                {pronto[p] && p !== passo ? <Check className="h-3.5 w-3.5" aria-hidden /> : <span>{i + 1}</span>} {NOME_PASSO[p]}
              </button>
            </li>
          ))}
        </ol>
      </nav>

      {passo === 'locacao' && <EscolherLocacao abertas={abertas} carregando={isLoading} valor={locacaoId} onEscolher={(id) => { setLocacaoId(id); setChassi(''); setLiberar(false); setPasso('chassi'); }} />}

      {passo === 'chassi' && loc && (
        <Card>
          <div className="mb-4 rounded-lg bg-bg p-3"><MotoNome moto={loc.moto} tamanho="md" /></div>
          <Field label="Chassi gravado na moto" dica={`Leia direto no quadro. O cadastrado termina em ${loc.moto?.chassi.slice(-6)}.`}>
            <Input value={chassi} onChange={(e) => setChassi(e.target.value)} className="h-14 text-center font-mono text-lg uppercase tracking-widest" maxLength={17} autoCapitalize="characters" autoComplete="off" spellCheck={false} />
          </Field>
          <div className="mt-3 flex items-center justify-between text-sm" aria-live="polite">
            <span className="text-muted">{vin.length}/17 caracteres</span>
            {vin.length === 17 && (chassiOk
              ? <span className="flex items-center gap-1 font-medium text-success"><CheckCircle2 className="h-4 w-4" aria-hidden /> Confere com o cadastro</span>
              : <span className="flex items-center gap-1 font-medium text-danger"><TriangleAlert className="h-4 w-4" aria-hidden /> Não confere. Leia de novo.</span>)}
          </div>
        </Card>
      )}

      {passo === 'fotos' && (
        <div className="grid gap-4">
          {proximaFoto && (
            <Card className="text-center">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">Próxima foto · {FOTOS_OBRIGATORIAS.length - faltandoFotos.length + 1} de {FOTOS_OBRIGATORIAS.length}</p>
              <p className="mt-1 text-lg font-semibold">{FOTO[proximaFoto]!.nome}</p>
              <p className="mt-1 text-sm text-muted">{FOTO[proximaFoto]!.dica}</p>
              <label className={cn('mt-4 flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-lg bg-brand-blue px-4 text-base font-medium text-white', enviando && 'pointer-events-none opacity-60')}>
                <Camera className="h-5 w-5" aria-hidden /> {enviando === proximaFoto ? 'Enviando…' : 'Tirar foto'}
                <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void enviarFoto(proximaFoto, f); }} />
              </label>
            </Card>
          )}
          {!proximaFoto && <p className="flex items-center gap-2 rounded-lg bg-green-50 p-3 text-sm font-medium text-success"><CheckCircle2 className="h-4 w-4" aria-hidden /> Todas as fotos tiradas. Toque numa foto para refazer.</p>}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {FOTOS_OBRIGATORIAS.map((p) => (
              <label key={p} className={cn('relative flex aspect-[4/3] cursor-pointer flex-col items-center justify-center gap-1 overflow-hidden rounded-lg border-2 text-xs', fotos[p] ? 'border-success' : 'border-dashed border-border bg-white text-muted')}>
                {fotos[p] ? (
                  <>
                    <img src={fotos[p]!.preview} alt={`Foto ${FOTO[p]!.nome}`} className="absolute inset-0 h-full w-full object-cover" />
                    <span className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-black/55 px-2 py-1 text-white"><span>{FOTO[p]!.nome}</span><RotateCcw className="h-3.5 w-3.5" aria-label="Refazer" /></span>
                  </>
                ) : (
                  <>{enviando === p ? <span>Enviando…</span> : <Camera className="h-5 w-5" aria-hidden />}<span>{FOTO[p]!.nome}</span></>
                )}
                <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void enviarFoto(p, f); }} />
              </label>
            ))}
          </div>
        </div>
      )}

      {passo === 'checklist' && (
        <Card className="p-0">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border p-4">
            <p className="text-sm text-muted">Toque em cada item. Problema pede uma observação.</p>
            <Button size="sm" variant="outline" className="min-h-11 whitespace-nowrap" onClick={() => setChecklist(checklist.map((c) => (c.ok === null ? { ...c, ok: true } : c)))}>Marcar o resto como OK</Button>
          </div>
          <ul className="divide-y divide-border">
            {checklist.map((c, i) => {
              const marcar = (ok: boolean) => setChecklist(checklist.map((x, j) => (j === i ? { ...x, ok } : x)));
              return (
                <li key={c.item} className="p-4">
                  <div className="flex items-center gap-3">
                    <span className="flex-1 font-medium">{rotulo(c.item)}</span>
                    <div role="radiogroup" aria-label={rotulo(c.item)} className="flex gap-2">
                      <button type="button" role="radio" aria-checked={c.ok === true} onClick={() => marcar(true)} className={cn('min-h-11 min-w-16 rounded-lg border px-3 text-sm font-medium', c.ok === true ? 'border-success bg-green-50 text-success' : 'border-border text-muted')}>OK</button>
                      <button type="button" role="radio" aria-checked={c.ok === false} onClick={() => marcar(false)} className={cn('min-h-11 min-w-16 rounded-lg border px-3 text-sm font-medium', c.ok === false ? 'border-danger bg-red-50 text-danger' : 'border-border text-muted')}>Problema</button>
                    </div>
                  </div>
                  {c.ok === false && (
                    <Input className="mt-3" aria-label={`O que há com ${rotulo(c.item)}`} placeholder="O que há de errado?" value={c.observacao} onChange={(e) => setChecklist(checklist.map((x, j) => (j === i ? { ...x, observacao: e.target.value } : x)))} />
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      {passo === 'medicoes' && (
        <Card className="grid gap-6">
          <Field label="Bateria (%)" dica="Como aparece no painel da moto.">
            <div className="flex items-center gap-3">
              <input type="range" min={0} max={100} step={1} value={bateria || 0} onChange={(e) => setBateria(e.target.value)} className="h-11 flex-1 accent-brand-blue" aria-label="Bateria em porcentagem" />
              <Input type="number" inputMode="numeric" min={0} max={100} value={bateria} onChange={(e) => setBateria(e.target.value)} className="h-12 w-24 text-center text-lg" />
            </div>
          </Field>
          <Field label="Hodômetro (km)">
            <Input type="number" inputMode="numeric" min={0} value={km} onChange={(e) => setKm(e.target.value)} className="h-12 text-lg" />
          </Field>
          <Field label="Observações (opcional)"><Textarea value={obs} onChange={(e) => setObs(e.target.value)} /></Field>
        </Card>
      )}

      {passo === 'avarias' && (
        <Card className="grid gap-4">
          <p className="text-sm text-muted">Registre só o que será cobrado. O valor sai da caução; o que passar vira cobrança.</p>
          {avarias.map((a, i) => (
            <div key={i} className="grid gap-2 rounded-lg border border-border p-3">
              <div className="flex items-center justify-between"><span className="text-sm font-medium">Avaria {i + 1}</span><Button size="icon" variant="ghost" aria-label={`Remover avaria ${i + 1}`} onClick={() => setAvarias(avarias.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button></div>
              <Input placeholder="Peça (ex.: retrovisor)" aria-label="Peça" value={a.item} onChange={(e) => setAvarias(avarias.map((x, j) => (j === i ? { ...x, item: e.target.value } : x)))} />
              <Input placeholder="O que aconteceu" aria-label="Descrição" value={a.descricao} onChange={(e) => setAvarias(avarias.map((x, j) => (j === i ? { ...x, descricao: e.target.value } : x)))} />
              <Input placeholder="Valor (R$)" aria-label="Valor em reais" inputMode="decimal" value={a.valor} onChange={(e) => setAvarias(avarias.map((x, j) => (j === i ? { ...x, valor: e.target.value } : x)))} />
            </div>
          ))}
          <Button variant="outline" className="min-h-11" onClick={() => setAvarias([...avarias, { item: '', descricao: '', valor: '' }])}><Plus className="h-4 w-4" /> {avarias.length ? 'Outra avaria' : 'Registrar avaria'}</Button>
          {avarias.length > 0 && <p className="text-sm">Total das avarias: <strong>{brl(totalAvarias)}</strong> · caução {brl(loc?.caucaoCentavos)}</p>}
          <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" className="h-5 w-5 accent-brand-blue" checked={devolverCaucao} onChange={(e) => setDevolverCaucao(e.target.checked)} /> Devolver a caução (descontadas as avarias)</label>
        </Card>
      )}

      {passo === 'assinatura' && loc && (
        <Card className="grid gap-4">
          <ul className="grid gap-1 text-sm">
            <li className="flex items-center gap-2"><MotoIcone cor={loc.moto?.cor} tamanho="sm" /> {loc.moto?.nome || loc.moto?.modelo} · chassi confere</li>
            <li>{FOTOS_OBRIGATORIAS.length} fotos · checklist com {checklist.filter((c) => c.ok === false).length} problema(s)</li>
            <li>Bateria {bateria}% · {km} km</li>
            {tipo === 'DEVOLUCAO' && <li>Avarias {brl(totalAvarias)} · {devolverCaucao ? 'devolve a caução' : 'retém a caução'}</li>}
          </ul>
          <div>
            <div className="mb-1 flex items-center justify-between"><span className="text-sm font-medium">Assinatura do cliente</span><Button size="sm" variant="ghost" onClick={limparAssinatura}>Limpar</Button></div>
            <canvas ref={assinatura} aria-label="Área para o cliente assinar com o dedo" className="h-44 w-full touch-none rounded-lg border-2 border-dashed border-border bg-white" />
            <p className="mt-1 text-xs text-muted">{loc.cliente?.nome} assina com o dedo, confirmando o estado da moto.</p>
          </div>
        </Card>
      )}

      {/* Barra fixa no rodapé: avançar sempre à mão do polegar. */}
      {passo !== 'locacao' && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-white/95 px-4 py-3 backdrop-blur lg:left-60">
          <div className="mx-auto flex max-w-2xl items-center gap-3">
            <Button variant="outline" className="min-h-12" onClick={voltar} aria-label="Voltar"><ArrowLeft className="h-4 w-4" /> <span className="hidden sm:inline">Voltar</span></Button>
            {passo === 'assinatura' ? (
              <Button className="min-h-12 flex-1" disabled={!assinou} loading={salvar.isPending} onClick={() => salvar.mutate(undefined)}>Registrar {tipo === 'ENTREGA' ? 'entrega' : 'devolução'}</Button>
            ) : (
              <Button className="min-h-12 flex-1" disabled={!pronto[passo] || !!enviando} onClick={avancar}>
                {pronto[passo] ? <>Continuar <ChevronRight className="h-4 w-4" /></> : passo === 'fotos' ? `Faltam ${faltandoFotos.length} foto(s)` : passo === 'chassi' ? 'Confira o chassi' : passo === 'checklist' ? 'Marque os itens e descreva os problemas' : 'Preencha para continuar'}
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function EscolherLocacao({ abertas, carregando, valor, onEscolher }: { abertas: LocacaoResponse[]; carregando: boolean; valor: string; onEscolher: (id: string) => void }) {
  const [busca, setBusca] = useState('');
  const t = busca.trim().toLowerCase();
  const lista = abertas.filter((l) => !t || [l.cliente?.nome, l.moto?.nome, l.moto?.cor, l.moto?.modelo].some((x) => x?.toLowerCase().includes(t)));
  return (
    <div className="grid gap-3">
      <label className="relative block">
        <span className="sr-only">Buscar por cliente, nome ou cor da moto</span>
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
        <Input type="search" placeholder="Buscar cliente, nome ou cor da moto" value={busca} onChange={(e) => setBusca(e.target.value)} className="h-12 pl-9" />
      </label>
      {carregando && <p className="text-sm text-muted">Carregando locações…</p>}
      {!carregando && !lista.length && <Card><p className="text-sm text-muted">{busca ? 'Nenhuma locação com essa busca.' : 'Nenhuma locação esperando vistoria agora.'}</p></Card>}
      {lista.map((l) => {
        if (l.status === 'PENDENTE_ASSINATURA') {
          // Contrato sem assinatura: não dá para vistoriar nem liberar a moto.
          return (
            <div key={l.id} className="flex min-h-16 w-full min-w-0 items-center gap-3 rounded-xl border border-dashed border-border bg-white p-3 opacity-80">
              <MotoIcone cor={l.moto?.cor} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{l.cliente?.nome}</span>
                <span className="block text-xs text-muted">Falta o cliente assinar o contrato. A vistoria e a liberação da moto ficam travadas até a assinatura.</span>
              </span>
              <Link href={`/painel/locacoes/${l.id}`} className="shrink-0 rounded-full bg-yellow-50 px-2 py-1 text-xs font-medium text-brand-navy hover:underline">Ver contrato</Link>
            </div>
          );
        }
        const entrega = l.status === 'PENDENTE_VISTORIA';
        const liberacao = l.status === 'AGUARDANDO_CHECKIN';
        return (
          <button key={l.id} type="button" onClick={() => onEscolher(l.id)} className={cn('flex min-h-16 w-full min-w-0 items-center gap-3 rounded-xl border bg-white p-3 text-left hover:border-brand-blue', valor === l.id ? 'border-brand-blue' : 'border-border')}>
            <MotoIcone cor={l.moto?.cor} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{l.cliente?.nome}</span>
              <span className="block truncate text-xs text-muted">{[l.moto?.nome || l.moto?.modelo, l.moto?.cor].filter(Boolean).join(' · ')}</span>
            </span>
            <span className={cn('shrink-0 rounded-full px-2 py-1 text-xs font-medium', liberacao ? 'bg-green-50 text-success' : entrega ? 'bg-blue-50 text-brand-blue' : 'bg-yellow-50 text-brand-navy')}>{liberacao ? 'Liberar moto' : entrega ? 'Entrega' : 'Devolução'}</span>
            <ChevronRight className="h-4 w-4 shrink-0 text-muted" aria-hidden />
          </button>
        );
      })}
    </div>
  );
}
