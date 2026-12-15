'use client';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { Camera, Check, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { CHECKLIST_PADRAO, FOTOS_OBRIGATORIAS, normalizarVin, type LocacaoResponse } from '@mobloc/shared';
import { Button } from '@/components/ui/button';
import { Card, CardTitle, Field, Input, PageHeader, Select, Textarea } from '@/components/ui/primitives';
import { post, useAcao, useGet } from '@/hooks/use-api';
import { api } from '@/lib/api';
import { brl, reaisParaCentavos } from '@/lib/utils';
import { rotulo } from '@/lib/rotulos';

const ROTULO: Record<string, string> = { FRENTE: 'Frente', TRASEIRA: 'Traseira', LATERAL_ESQUERDA: 'Lateral esq.', LATERAL_DIREITA: 'Lateral dir.', PAINEL: 'Painel', CHASSI: 'Chassi gravado' };

const ROTULO_LOCACAO: Record<string, string> = { PENDENTE_VISTORIA: 'aguardando vistoria de entrega', ATIVA: 'ativa', VENCIDA: 'vencida' };

export default function NovaVistoriaPage() {
  return <Suspense><NovaVistoria /></Suspense>;
}

function NovaVistoria() {
  const router = useRouter();
  const params = useSearchParams();
  const [locacaoId, setLocacaoId] = useState(params.get('locacao') ?? '');
  const { data: candidatas } = useGet<{ data: LocacaoResponse[] }>('/locacoes', { pageSize: 100 });
  const abertas = candidatas?.data.filter((l) => ['PENDENTE_VISTORIA', 'ATIVA', 'VENCIDA'].includes(l.status)) ?? [];
  const loc = abertas.find((l) => l.id === locacaoId);
  const tipo = loc?.status === 'PENDENTE_VISTORIA' ? 'ENTREGA' : 'DEVOLUCAO';

  const [chassi, setChassi] = useState('');
  const [fotos, setFotos] = useState<Record<string, string>>({});
  const [checklist, setChecklist] = useState(CHECKLIST_PADRAO.map((item) => ({ item: item as string, ok: true, observacao: '' })));
  const [bateria, setBateria] = useState('');
  const [km, setKm] = useState('');
  const [obs, setObs] = useState('');
  const [avarias, setAvarias] = useState<Array<{ item: string; descricao: string; valor: string }>>([]);
  const [devolverCaucao, setDevolverCaucao] = useState(true);
  const assinatura = useRef<HTMLCanvasElement>(null);
  const [assinou, setAssinou] = useState(false);

  const chassiOk = !!loc?.moto && !!chassi && normalizarVin(chassi) === loc.moto.chassi;

  async function enviarFoto(posicao: string, file: File) {
    const form = new FormData();
    form.append('file', file);
    try {
      const r = await api<{ storageKey: string }>('/uploads', { form, query: { pasta: 'vistorias' } });
      setFotos((f) => ({ ...f, [posicao]: r.storageKey }));
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  useEffect(() => {
    const c = assinatura.current;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#2B3A58';
    let desenhando = false;
    const pos = (e: PointerEvent) => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] as const; };
    const down = (e: PointerEvent) => { desenhando = true; const [x, y] = pos(e); ctx.beginPath(); ctx.moveTo(x, y); };
    const move = (e: PointerEvent) => { if (!desenhando) return; const [x, y] = pos(e); ctx.lineTo(x, y); ctx.stroke(); setAssinou(true); };
    const up = () => { desenhando = false; };
    c.addEventListener('pointerdown', down);
    c.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => { c.removeEventListener('pointerdown', down); c.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
  }, [loc]);

  const salvar = useAcao(
    () => post<{ acerto: { aCobrar: number; caucaoADevolver: number } | null; aguardandoCheckin?: boolean }>('/vistorias', {
      locacaoId,
      tipo,
      chassiConferido: chassi,
      checklistItens: checklist.map((c) => ({ item: c.item, ok: c.ok, observacao: c.observacao || null })),
      fotos: Object.entries(fotos).map(([posicao, storageKey]) => ({ posicao, storageKey })),
      bateriaPercentual: Number(bateria),
      hodometroKm: Number(km),
      assinaturaClienteBase64: assinatura.current!.toDataURL('image/png'),
      observacoes: obs || undefined,
      avarias: avarias.map((a) => ({ item: a.item, descricao: a.descricao, valorCentavos: reaisParaCentavos(a.valor || '0') })),
      devolverCaucao,
    }),
    {
      sucesso: 'Vistoria registrada',
      onSucesso: (r) => {
        if (r.aguardandoCheckin) toast.info('Moto bloqueada até o check-in: o cliente lê o QR Code da moto no app para liberar.', { duration: 10_000 });
        if (r.acerto) toast.info(`Acerto: cobrar ${brl(r.acerto.aCobrar)} · devolver caução ${brl(r.acerto.caucaoADevolver)}`, { duration: 10_000 });
        router.push(`/painel/locacoes/${locacaoId}`);
      },
    },
  );
  const faltando = FOTOS_OBRIGATORIAS.filter((p) => !fotos[p]);

  return (
    <>
      <PageHeader titulo="Nova vistoria" descricao="Use no tablet/celular: as fotos abrem a câmera" />
      <Card className="mb-6">
        <Field label="Locação"><Select value={locacaoId} onChange={(e) => setLocacaoId(e.target.value)}><option value="">Selecione</option>{abertas.map((l) => <option key={l.id} value={l.id}>{l.cliente?.nome} · {l.moto?.modelo} · {ROTULO_LOCACAO[l.status] ?? l.status}</option>)}</Select></Field>
        {loc && <p className="mt-3 text-sm">Tipo: <strong>{tipo === 'ENTREGA' ? 'Entrega' : 'Devolução'}</strong> · chassi cadastrado termina em <strong>{loc.moto?.chassi.slice(-6)}</strong></p>}
      </Card>
      {loc && (
        <div className="grid gap-6 xl:grid-cols-2">
          <Card>
            <CardTitle>1. Conferência do chassi</CardTitle>
            <Field label="Digite o chassi gravado na moto" dica={chassi ? (chassiOk ? '✅ Confere com o cadastro' : '❌ Não confere') : 'Leia direto do quadro'}>
              <Input value={chassi} onChange={(e) => setChassi(e.target.value)} className="font-mono uppercase" maxLength={17} />
            </Field>
            <CardTitle className="mt-6">2. Fotos obrigatórias</CardTitle>
            <div className="grid grid-cols-3 gap-3">
              {FOTOS_OBRIGATORIAS.map((p) => (
                <label key={p} className={`flex h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed text-xs ${fotos[p] ? 'border-success bg-green-50 text-success' : 'border-border text-muted'}`}>
                  {fotos[p] ? <Check className="h-5 w-5" /> : <Camera className="h-5 w-5" />}
                  {ROTULO[p]}
                  <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => e.target.files?.[0] && enviarFoto(p, e.target.files[0])} />
                </label>
              ))}
            </div>
            <div className="mt-6 grid grid-cols-2 gap-4">
              <Field label="Bateria (%)"><Input type="number" min={0} max={100} value={bateria} onChange={(e) => setBateria(e.target.value)} /></Field>
              <Field label="Hodômetro (km)"><Input type="number" min={0} value={km} onChange={(e) => setKm(e.target.value)} /></Field>
            </div>
          </Card>
          <Card>
            <CardTitle>3. Checklist</CardTitle>
            {checklist.map((c, i) => (
              <div key={c.item} className="flex items-center gap-3 border-b border-border py-2 text-sm">
                <span className="w-32 font-medium">{rotulo(c.item)}</span>
                <button type="button" onClick={() => setChecklist(checklist.map((x, j) => (j === i ? { ...x, ok: !x.ok } : x)))} className={`rounded-full px-3 py-1 text-xs ${c.ok ? 'bg-green-50 text-success' : 'bg-red-50 text-danger'}`}>{c.ok ? 'OK' : 'Problema'}</button>
                <Input className="h-8 flex-1" placeholder="Observação" value={c.observacao} onChange={(e) => setChecklist(checklist.map((x, j) => (j === i ? { ...x, observacao: e.target.value } : x)))} />
              </div>
            ))}
            {tipo === 'DEVOLUCAO' && (
              <>
                <CardTitle className="mt-6">4. Avarias cobráveis</CardTitle>
                {avarias.map((a, i) => (
                  <div key={i} className="mb-2 grid grid-cols-[1fr_2fr_110px_36px] gap-2">
                    <Input placeholder="Item" value={a.item} onChange={(e) => setAvarias(avarias.map((x, j) => (j === i ? { ...x, item: e.target.value } : x)))} />
                    <Input placeholder="Descrição" value={a.descricao} onChange={(e) => setAvarias(avarias.map((x, j) => (j === i ? { ...x, descricao: e.target.value } : x)))} />
                    <Input placeholder="R$" value={a.valor} onChange={(e) => setAvarias(avarias.map((x, j) => (j === i ? { ...x, valor: e.target.value } : x)))} />
                    <Button size="icon" variant="ghost" onClick={() => setAvarias(avarias.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button>
                  </div>
                ))}
                <Button size="sm" variant="outline" onClick={() => setAvarias([...avarias, { item: '', descricao: '', valor: '' }])}><Plus className="h-4 w-4" /> Avaria</Button>
                <label className="mt-4 flex items-center gap-2 text-sm"><input type="checkbox" checked={devolverCaucao} onChange={(e) => setDevolverCaucao(e.target.checked)} /> Devolver a caução (descontadas as avarias)</label>
              </>
            )}
            <Field label="Observações" className="mt-4"><Textarea value={obs} onChange={(e) => setObs(e.target.value)} /></Field>
            <CardTitle className="mt-6">Assinatura do cliente</CardTitle>
            <canvas ref={assinatura} width={460} height={140} className="w-full touch-none rounded-lg border border-border bg-white" />
            <Button size="sm" variant="ghost" className="mt-1" onClick={() => { assinatura.current?.getContext('2d')?.clearRect(0, 0, 460, 140); setAssinou(false); }}>Limpar</Button>
          </Card>
          <div className="flex items-center justify-end gap-3 xl:col-span-2">
            {faltando.length > 0 && <span className="text-sm text-muted">Faltam fotos: {faltando.map((p) => ROTULO[p]).join(', ')}</span>}
            <Button size="lg" disabled={!chassiOk || faltando.length > 0 || !assinou || !bateria || !km} loading={salvar.isPending} onClick={() => salvar.mutate(undefined)}>Registrar {tipo === 'ENTREGA' ? 'entrega' : 'devolução'}</Button>
          </div>
        </div>
      )}
    </>
  );
}
