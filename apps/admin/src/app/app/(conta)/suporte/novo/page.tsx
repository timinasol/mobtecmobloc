'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Camera, Loader2, X } from 'lucide-react';
import { toast } from 'sonner';
import { Aviso, Botao, Tela } from '@/components/cliente/ui';
import { apiCliente, enviarArquivo } from '@/lib/cliente/api';
import { useAcao } from '@/lib/cliente/hooks';
import { comprimirImagem, localizacaoAtual } from '@/lib/cliente/navegador';
import { cn } from '@/lib/utils';

const CATEGORIAS = [
  ['PNEU', 'Pneu'],
  ['BATERIA', 'Bateria'],
  ['PANE', 'Pane'],
  ['ACIDENTE', 'Acidente'],
  ['ROUBO_FURTO', 'Roubo ou furto'],
  ['OUTRO', 'Outro'],
] as const;

interface Foto { url: string; storageKey: string }

export default function NovoChamado() {
  const router = useRouter();
  const [categoria, setCategoria] = useState<string | null>(null);
  const [descricao, setDescricao] = useState('');
  const [fotos, setFotos] = useState<Foto[]>([]);
  const [enviandoFoto, setEnviandoFoto] = useState(false);
  const entrada = useRef<HTMLInputElement>(null);

  useEffect(() => () => fotos.forEach((f) => URL.revokeObjectURL(f.url)), [fotos]);

  const abrir = useAcao(
    async () => {
      const coords = await localizacaoAtual(8000);
      return apiCliente('/me/chamados', { body: { categoria, descricao: descricao.trim(), fotos: fotos.map((f) => ({ storageKey: f.storageKey })), ...(coords ?? {}) } });
    },
    { sucesso: 'Chamado aberto. A central já foi avisada e responde por aqui.', onSucesso: () => router.replace('/app/suporte') },
  );

  async function adicionarFoto(arquivo: File | undefined) {
    if (!arquivo) return;
    setEnviandoFoto(true);
    try {
      const reduzida = await comprimirImagem(arquivo);
      const up = await enviarArquivo<{ storageKey: string }>('/uploads', reduzida, { pasta: 'chamados' });
      setFotos((f) => [...f, { url: URL.createObjectURL(reduzida), storageKey: up.storageKey }]);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setEnviandoFoto(false);
      if (entrada.current) entrada.current.value = '';
    }
  }

  return (
    <Tela titulo="O que aconteceu?" sub="Mandamos sua localização junto, se você permitir." voltar="/app/suporte">
      <fieldset className="mb-4">
        <legend className="sr-only">Tipo do problema</legend>
        <div className="flex flex-wrap gap-2">
          {CATEGORIAS.map(([v, t]) => (
            <label
              key={v}
              className={cn(
                'inline-flex min-h-11 cursor-pointer items-center rounded-full border px-4 text-sm font-semibold focus-within:ring-2 focus-within:ring-brand-blue focus-within:ring-offset-2',
                categoria === v ? 'border-brand-blue bg-brand-blue text-white' : 'border-border bg-white text-brand-navy',
              )}
            >
              <input type="radio" name="categoria" className="sr-only" checked={categoria === v} onChange={() => setCategoria(v)} />
              {t}
            </label>
          ))}
        </div>
      </fieldset>
      {(categoria === 'ACIDENTE' || categoria === 'ROUBO_FURTO') && <Aviso>Em emergência ligue 190 (polícia) ou 192 (SAMU). A central Mobloc é acionada com prioridade.</Aviso>}

      <label htmlFor="descricao" className="mb-1 block text-sm font-semibold text-brand-navy">
        Descreva o problema
      </label>
      <textarea
        id="descricao"
        value={descricao}
        onChange={(e) => setDescricao(e.target.value)}
        rows={4}
        className="mb-4 w-full rounded-xl border border-border bg-white px-4 py-3 text-base outline-none focus:border-brand-blue focus:ring-2 focus:ring-brand-blue/20"
      />

      <p className="mb-2 text-sm font-semibold text-brand-navy">Fotos (opcional)</p>
      <div className="mb-5 flex flex-wrap gap-2">
        {fotos.map((f, i) => (
          <div key={f.storageKey} className="relative">
            {/* prévia local da foto tirada */}
            <img src={f.url} alt={`Foto ${i + 1}`} className="h-20 w-20 rounded-xl object-cover" />
            <button
              type="button"
              aria-label={`Remover foto ${i + 1}`}
              onClick={() => setFotos((x) => x.filter((y) => y.storageKey !== f.storageKey))}
              className="absolute -right-2 -top-2 inline-flex h-8 w-8 items-center justify-center rounded-full bg-brand-navy text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue"
            >
              <X className="h-4 w-4" aria-hidden />
            </button>
          </div>
        ))}
        <label className="inline-flex h-20 w-20 cursor-pointer items-center justify-center rounded-xl border-2 border-dashed border-border bg-white text-brand-blue focus-within:ring-2 focus-within:ring-brand-blue">
          <input ref={entrada} type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => void adicionarFoto(e.target.files?.[0])} disabled={enviandoFoto} />
          {enviandoFoto ? <Loader2 className="h-6 w-6 animate-spin" aria-hidden /> : <Camera className="h-7 w-7" aria-hidden />}
          <span className="sr-only">Tirar foto</span>
        </label>
      </div>

      <Botao disabled={!categoria || descricao.trim().length < 5 || enviandoFoto} carregando={abrir.isPending} onClick={() => abrir.mutate(undefined)}>
        Abrir chamado
      </Botao>
    </Tela>
  );
}
