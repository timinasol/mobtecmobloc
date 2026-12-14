'use client';
import { useRef, useState, type FocusEvent, type FormEvent } from 'react';
import { ChevronDown } from 'lucide-react';
import { CORES_MOTO, hexDaCor, isCpfOuCnpjValido, isVinValido, mascaraCpfOuCnpj, mascaraVin, type MotoResponse } from '@mobloc/shared';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/primitives';
import { patch, post, useAcao } from '@/hooks/use-api';
import { cn } from '@/lib/utils';

/**
 * Cadastro/edição de moto com os mesmos campos do Traccar.
 * "Necessário": Nome*, Identificador*, CPF/CNPJ do pagador*, Nº Nota, Chassi*.
 * "Extra" (opcional): dados técnicos que o Traccar não tem.
 */
type Campos = {
  nome: string; imeiRastreador: string; cpfCnpjPagador: string; numeroNota: string; chassi: string;
  numeroMotor: string; marca: string; modelo: string; cor: string; ano: string; autonomiaKm: string; potenciaW: string; modeloBateria: string;
};
type Chave = keyof Campos;

const REGRAS: Partial<Record<Chave, (v: string) => string | undefined>> = {
  nome: (v) => (v.trim() ? undefined : 'Informe o nome da moto, como no Traccar'),
  imeiRastreador: (v) =>
    !v.trim() ? 'Informe o IMEI ou número de série do rastreador'
      : /^[A-Za-z0-9._:-]{4,40}$/.test(v.trim()) ? undefined : 'Use de 4 a 40 letras ou números, sem espaços',
  cpfCnpjPagador: (v) =>
    !v.trim() ? 'Informe o CPF ou CNPJ do pagador'
      : isCpfOuCnpjValido(v) ? undefined : 'Confira os números: CPF tem 11 dígitos e CNPJ tem 14',
  chassi: (v) => (!v.trim() ? 'Informe o chassi (VIN)' : isVinValido(v) ? undefined : 'O VIN tem 17 caracteres, sem as letras I, O e Q'),
  ano: (v) => (!v || (Number(v) >= 2000 && Number(v) <= 2100) ? undefined : 'Use um ano entre 2000 e 2100'),
  numeroMotor: (v) => (!v.trim() || v.trim().length >= 3 ? undefined : 'Use pelo menos 3 caracteres'),
};
/** Máscaras de digitação por campo (o backend normaliza de novo). */
const MASCARAS: Partial<Record<Chave, (v: string) => string>> = {
  cpfCnpjPagador: mascaraCpfOuCnpj,
  chassi: mascaraVin,
  numeroMotor: (v) => v.toUpperCase().replace(/\s/g, ''),
};

const ORDEM: Chave[] = ['nome', 'imeiRastreador', 'cpfCnpjPagador', 'chassi', 'numeroMotor', 'ano'];

function inicial(m?: MotoResponse): Campos {
  return {
    nome: m?.nome ?? '',
    imeiRastreador: m?.imeiRastreador ?? '',
    cpfCnpjPagador: mascaraCpfOuCnpj(m?.cpfCnpjPagador ?? ''),
    numeroNota: m?.numeroNota ?? '',
    chassi: m?.chassi ?? '',
    numeroMotor: m?.numeroMotor ?? '',
    marca: m?.marca ?? 'Mobloc',
    modelo: m?.modelo ?? '',
    cor: m?.cor ?? '',
    ano: String(m?.ano ?? new Date().getFullYear()),
    autonomiaKm: m?.autonomiaKm ? String(m.autonomiaKm) : '',
    potenciaW: m?.potenciaW ? String(m.potenciaW) : '',
    modeloBateria: m?.modeloBateria ?? 'LITIO_72V',
  };
}

function corpo(f: Campos, editando: boolean) {
  const opcional = (v: string) => (v.trim() ? v.trim() : editando ? null : undefined);
  const numero = (v: string) => (v ? Number(v) : undefined);
  const b: Record<string, unknown> = {
    nome: f.nome.trim(),
    imeiRastreador: f.imeiRastreador.trim(),
    cpfCnpjPagador: f.cpfCnpjPagador,
    numeroNota: f.numeroNota.trim() || undefined,
    numeroMotor: opcional(f.numeroMotor),
    marca: f.marca.trim(),
    modelo: f.modelo.trim(),
    cor: f.cor.trim(),
    ano: numero(f.ano),
    autonomiaKm: numero(f.autonomiaKm),
    potenciaW: numero(f.potenciaW),
    modeloBateria: f.modeloBateria,
  };
  if (!editando) b.chassi = f.chassi;
  return Object.fromEntries(Object.entries(b).filter(([, v]) => v !== undefined));
}

export function MotoForm({ moto, onFechar, sugestao }: { moto?: MotoResponse; onFechar: () => void; sugestao?: Partial<Pick<Campos, 'nome' | 'imeiRastreador'>> }) {
  const editando = !!moto;
  const [f, setF] = useState<Campos>(() => ({ ...inicial(moto), ...sugestao }));
  const [erros, setErros] = useState<Partial<Record<Chave, string>>>({});
  const [extraAberto, setExtraAberto] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  // Foco que o próprio formulário dá ao 1º campo com erro não deve apagar a mensagem.
  const focoDoEnvio = useRef<Chave | null>(null);

  const salvar = useAcao(
    () => (editando ? patch(`/motos/${moto.id}`, corpo(f, true)) : post('/motos', corpo(f, false))),
    { sucesso: editando ? 'Moto atualizada' : 'Moto cadastrada', onSucesso: onFechar },
  );

  const validar = (k: Chave, v: string) => REGRAS[k]?.(v);
  const props = (k: Chave) => ({
    name: k,
    value: f[k],
    'aria-invalid': erros[k] ? true : undefined,
    className: cn(erros[k] && 'border-danger'),
    onChange: (e: { target: { value: string } }) => {
      setF((a) => ({ ...a, [k]: (MASCARAS[k] ?? ((v: string) => v))(e.target.value) }));
      if (erros[k]) setErros((a) => ({ ...a, [k]: undefined }));
    },
    onFocus: () => {
      if (focoDoEnvio.current === k) {
        focoDoEnvio.current = null;
        return;
      }
      if (erros[k]) setErros((a) => ({ ...a, [k]: undefined }));
    },
    onBlur: (e: FocusEvent<HTMLInputElement | HTMLSelectElement>) => setErros((a) => ({ ...a, [k]: validar(k, e.target.value) })),
  });

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    const novos = Object.fromEntries(ORDEM.filter((k) => !(editando && k === 'chassi')).map((k) => [k, validar(k, f[k])])) as Partial<Record<Chave, string>>;
    setErros(novos);
    const primeiro = ORDEM.find((k) => novos[k]);
    if (primeiro) {
      if (primeiro === 'numeroMotor' || primeiro === 'ano') setExtraAberto(true);
      requestAnimationFrame(() => {
        const el = form.current?.querySelector<HTMLInputElement>(`[name="${primeiro}"]`);
        el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
        focoDoEnvio.current = primeiro;
        el?.focus({ preventScroll: true });
      });
      return;
    }
    salvar.mutate(undefined);
  };

  return (
    <form ref={form} noValidate onSubmit={enviar} className="space-y-6">
      <fieldset className="grid gap-4">
        <legend className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted">Necessário</legend>
        <Field label="Nome" obrigatorio erro={erros.nome}>
          <Input {...props('nome')} required autoComplete="off" />
        </Field>
        <Field label="Identificador" obrigatorio erro={erros.imeiRastreador} dica="IMEI, número de série ou outro ID. Precisa ser único, igual ao do device no Traccar.">
          <Input {...props('imeiRastreador')} required autoComplete="off" spellCheck={false} className={cn('font-mono', erros.imeiRastreador && 'border-danger')} />
        </Field>
        <Field label="CPF/CNPJ do pagador" obrigatorio erro={erros.cpfCnpjPagador} dica="CPF (11 dígitos) ou CNPJ (14 dígitos); a pontuação entra sozinha. Usado para consultar os boletos de clientes.">
          <Input {...props('cpfCnpjPagador')} required inputMode="numeric" autoComplete="off" maxLength={18} />
        </Field>
        <Field label="Nº Nota">
          <Input {...props('numeroNota')} autoComplete="off" maxLength={40} />
        </Field>
        <Field label="Chassi" obrigatorio={!editando} erro={erros.chassi} dica={editando ? 'O chassi não pode ser alterado.' : 'VIN de 17 caracteres, sem I, O e Q.'}>
          <Input {...props('chassi')} required disabled={editando} maxLength={17} spellCheck={false} autoComplete="off" className={cn('font-mono uppercase', erros.chassi && 'border-danger')} />
        </Field>
      </fieldset>

      <fieldset className="rounded-xl border border-border">
        <legend className="sr-only">Extra (opcional)</legend>
        <button
          type="button"
          aria-expanded={extraAberto}
          aria-controls="moto-extra"
          onClick={() => setExtraAberto((v) => !v)}
          className="flex min-h-11 w-full items-center justify-between rounded-xl px-4 text-left text-sm font-semibold text-brand-navy hover:bg-bg"
        >
          <span>Extra <span className="font-normal text-muted">· opcional</span></span>
          <ChevronDown className={cn('h-4 w-4 transition-transform duration-200 motion-reduce:transition-none', extraAberto && 'rotate-180')} aria-hidden />
        </button>
        <div id="moto-extra" hidden={!extraAberto} className="grid gap-4 border-t border-border p-4 sm:grid-cols-2">
          <Field label="Nº do motor" erro={erros.numeroMotor}><Input {...props('numeroMotor')} autoComplete="off" className={cn('font-mono uppercase', erros.numeroMotor && 'border-danger')} /></Field>
          <Field label="Marca"><Input {...props('marca')} /></Field>
          <Field label="Modelo"><Input {...props('modelo')} /></Field>
          <Field label="Cor" dica="Escolha uma sugestão para o app mostrar a moto nesta cor.">
            <div className="relative">
              <span aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 rounded-full border border-border" style={{ backgroundColor: hexDaCor(f.cor) }} />
              <Input {...props('cor')} list="cores-moto" autoComplete="off" className="pl-9" />
              <datalist id="cores-moto">{CORES_MOTO.map((c) => <option key={c.nome} value={c.nome} />)}</datalist>
            </div>
          </Field>
          <Field label="Ano" erro={erros.ano}><Input {...props('ano')} type="number" inputMode="numeric" /></Field>
          <Field label="Bateria">
            <Select {...props('modeloBateria')}><option value="LITIO_72V">Lítio 72 V</option><option value="LITIO_60V">Lítio 60 V</option></Select>
          </Field>
          <Field label="Autonomia (km)"><Input {...props('autonomiaKm')} type="number" inputMode="numeric" /></Field>
          <Field label="Potência (W)"><Input {...props('potenciaW')} type="number" inputMode="numeric" /></Field>
        </div>
      </fieldset>

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onFechar}>Cancelar</Button>
        <Button type="submit" loading={salvar.isPending}>{editando ? 'Salvar alterações' : 'Cadastrar'}</Button>
      </div>
    </form>
  );
}
