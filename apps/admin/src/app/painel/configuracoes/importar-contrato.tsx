'use client';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { CheckCircle2, FileUp } from 'lucide-react';
import { MARCADOR_PENDENTE, resolverPendente, rotuloVariavelContrato, VARIAVEIS_CONTRATO, type PendenteContrato, type TrocaContrato } from '@mobloc/shared';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select, Textarea } from '@/components/ui/primitives';
import { post, useAcao } from '@/hooks/use-api';
import { api } from '@/lib/api';

interface Importado { nomeArquivo: string; formato: 'docx' | 'pdf' | 'texto'; conteudo: string; trocas: TrocaContrato[]; pendentes: PendenteContrato[] }
interface TemplateAtual { nome: string; tipo: string; versao: number; ativo: boolean }

const GRUPOS = [...new Set(VARIAVEIS_CONTRATO.map((v) => v.grupo))];

/** Escolha da variável do sistema, agrupada (Cliente, Moto, Plano e locação, Empresa, Datas). */
export function SeletorVariavel({ valor, onChange, rotulo }: { valor: string; onChange: (v: string) => void; rotulo: string }) {
  return (
    <Select aria-label={rotulo} value={valor} onChange={(e) => onChange(e.target.value)}>
      <option value="">Escolha o dado do sistema…</option>
      {GRUPOS.map((g) => (
        <optgroup key={g} label={g}>
          {VARIAVEIS_CONTRATO.filter((v) => v.grupo === g).map((v) => <option key={v.chave} value={v.chave}>{v.rotulo}</option>)}
        </optgroup>
      ))}
    </Select>
  );
}

/**
 * "Anexar contrato": o arquivo (Word, PDF ou .txt) vira modelo com os campos já trocados pelas variáveis;
 * a equipe confere o que o sistema não reconheceu e publica como nova versão.
 */
export function ImportarContrato({ templates }: { templates: TemplateAtual[] | undefined }) {
  const [aberto, setAberto] = useState(false);
  const [tipo, setTipo] = useState<'CONTRATO' | 'ADITIVO'>('CONTRATO');
  const [lendo, setLendo] = useState(false);
  const [r, setR] = useState<Importado | null>(null);
  const [conteudo, setConteudo] = useState('');
  const [nome, setNome] = useState('');
  const arquivo = useRef<HTMLInputElement>(null);

  const atual = templates?.find((t) => t.tipo === tipo && t.ativo);
  const pendentes = (r?.pendentes ?? []).filter((p) => conteudo.includes(p.marcador));
  const restam = (conteudo.match(MARCADOR_PENDENTE) ?? []).length;

  const fechar = () => {
    setAberto(false);
    setR(null);
    setConteudo('');
  };
  const publicar = useAcao(() => post('/contratos/templates', { nome: nome.trim() || atual?.nome || 'Contrato', tipo, conteudo }), {
    sucesso: 'Contrato anexado publicado. As próximas locações já usam este modelo.',
    invalidar: [['/contratos/templates']],
    onSucesso: fechar,
  });

  async function ler(f: File | undefined) {
    if (!f) return;
    setLendo(true);
    try {
      const form = new FormData();
      form.append('file', f, f.name);
      const res = await api<Importado>('/contratos/templates/importar', { form });
      setR(res);
      setConteudo(res.conteudo);
      setNome(atual?.nome ?? f.name.replace(/\.[^.]+$/, ''));
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLendo(false);
      if (arquivo.current) arquivo.current.value = '';
    }
  }

  return (
    <>
      <Button variant="outline" onClick={() => setAberto(true)}><FileUp className="h-4 w-4" aria-hidden /> Anexar contrato</Button>
      <Dialog aberto={aberto} onFechar={fechar} titulo={r ? `Revisar contrato anexado · ${r.nomeArquivo}` : 'Anexar contrato'} largura="max-w-3xl">
        {!r ? (
          <div className="space-y-4">
            <p className="text-sm text-muted">Envie o seu contrato em Word (.docx), PDF ou texto. O sistema troca sozinho os campos que reconhece (nome, CPF, endereço, chassi, valores, datas, dados da empresa) pelos dados de cada locação. Você confere antes de publicar.</p>
            <Field label="Usar como">
              <Select value={tipo} onChange={(e) => setTipo(e.target.value as 'CONTRATO' | 'ADITIVO')}>
                <option value="CONTRATO">Contrato de locação</option>
                <option value="ADITIVO">Aditivo de renovação</option>
              </Select>
            </Field>
            <input ref={arquivo} type="file" className="sr-only" aria-label="Arquivo do contrato" accept=".docx,.pdf,.txt,.md,application/pdf,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={(e) => void ler(e.target.files?.[0])} />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={fechar}>Cancelar</Button>
              <Button loading={lendo} onClick={() => arquivo.current?.click()}><FileUp className="h-4 w-4" aria-hidden /> Escolher arquivo</Button>
            </div>
            <p className="text-xs text-muted">PDF digitalizado (foto) não tem texto para ler: use o arquivo do Word ou o PDF salvo pelo editor.</p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-start gap-2 rounded-lg bg-success/10 p-3 text-sm">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden />
              <div>
                <p className="font-medium text-brand-navy">{r.trocas.length ? `${r.trocas.reduce((s, t) => s + t.vezes, 0)} campos trocados automaticamente` : 'Nenhum campo reconhecido automaticamente'}</p>
                {!!r.trocas.length && (
                  <details className="mt-1">
                    <summary className="min-h-8 cursor-pointer text-muted">Ver o que foi trocado</summary>
                    <ul className="mt-1 space-y-0.5 text-muted">
                      {r.trocas.map((t) => <li key={`${t.variavel}|${t.trecho}`}><span className="text-brand-navy">{t.trecho}</span> → {rotuloVariavelContrato(t.variavel)}{t.vezes > 1 ? ` (${t.vezes}×)` : ''}</li>)}
                    </ul>
                  </details>
                )}
              </div>
            </div>

            {pendentes.length > 0 && (
              <div className="space-y-2">
                <p className="text-sm font-medium text-brand-navy">Confira {pendentes.length === 1 ? 'este campo' : `estes ${pendentes.length} campos`}: o sistema não soube qual dado vai aqui</p>
                {pendentes.map((p) => (
                  <div key={p.marcador} className="grid gap-2 rounded-lg border border-border p-3 sm:grid-cols-[1fr_16rem_auto] sm:items-center">
                    <p className="min-w-0 break-words text-sm"><span className="font-medium">{p.contexto}</span> <span className="text-muted">{p.original}</span></p>
                    <SeletorVariavel rotulo={`Dado do sistema para ${p.contexto}`} valor="" onChange={(v) => v && setConteudo((c) => resolverPendente(c, p, v))} />
                    <Button variant="outline" size="sm" onClick={() => setConteudo((c) => resolverPendente(c, p, null))}>Manter como está</Button>
                  </div>
                ))}
              </div>
            )}

            <Field label="Nome do modelo"><Input value={nome} onChange={(e) => setNome(e.target.value)} /></Field>
            <Field label="Texto do contrato" dica="Os campos aparecem como {{...}} e são preenchidos em cada locação. Pode ajustar o texto à vontade.">
              <Textarea className="min-h-[40vh] font-mono text-xs" value={conteudo} onChange={(e) => setConteudo(e.target.value)} />
            </Field>
            <p className="text-xs text-muted">Publicar cria a versão v{(atual?.versao ?? 0) + 1} do {tipo === 'CONTRATO' ? 'contrato' : 'aditivo'}. Contratos já gerados mantêm a versão com que foram assinados.</p>
            <div className="flex flex-wrap items-center justify-end gap-2">
              {restam > 0 && <p className="mr-auto text-sm text-danger">Falta conferir {restam === 1 ? '1 campo' : `${restam} campos`}.</p>}
              <Button variant="outline" onClick={fechar}>Cancelar</Button>
              <Button disabled={restam > 0} loading={publicar.isPending} onClick={() => publicar.mutate(undefined)}>Publicar v{(atual?.versao ?? 0) + 1}</Button>
            </div>
          </div>
        )}
      </Dialog>
    </>
  );
}
