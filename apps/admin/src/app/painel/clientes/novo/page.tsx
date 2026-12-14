'use client';
import { useEffect, useRef, useState, type FocusEvent, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { isCpfValido, type DocumentoIdentidade } from '@mobloc/shared';
import { toast } from 'sonner';
import { CapturaDocumento } from '@/components/captura-documento';
import { Button } from '@/components/ui/button';
import { Field, Input, PageHeader, Select } from '@/components/ui/primitives';
import { post, useAcao } from '@/hooks/use-api';
import { api } from '@/lib/api';
import { guardarLinkAcesso } from '@/lib/link-acesso';
import { cn } from '@/lib/utils';

/**
 * Cadastro do cliente pela equipe (atendimento presencial). Padrão: Form (página).
 * O cliente não recebe senha aqui: ele cria a dele pelo link de primeiro acesso.
 */
type Campos = {
  nome: string; cpf: string; dataNascimento: string; email: string; telefone: string;
  cep: string; logradouro: string; numero: string; complemento: string; bairro: string; cidade: string; uf: string;
  cnhNumero: string; cnhValidade: string;
};
type Chave = keyof Campos;

const VAZIO: Campos = { nome: '', cpf: '', dataNascimento: '', email: '', telefone: '', cep: '', logradouro: '', numero: '', complemento: '', bairro: '', cidade: '', uf: '', cnhNumero: '', cnhValidade: '' };
const UFS = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');
const ENDERECO_OBRIGATORIO: Chave[] = ['cep', 'logradouro', 'numero', 'bairro', 'cidade', 'uf'];
const ORDEM: Chave[] = ['nome', 'cpf', 'dataNascimento', 'email', 'telefone', ...ENDERECO_OBRIGATORIO, 'cnhValidade'];

const digitos = (v: string) => v.replace(/\D/g, '');
const MASCARAS: Partial<Record<Chave, (v: string) => string>> = {
  cpf: (v) => digitos(v).slice(0, 11).replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2'),
  telefone: (v) => digitos(v).slice(0, 11).replace(/^(\d{2})(\d)/, '($1) $2').replace(/(\d{4,5})(\d{4})$/, '$1-$2'),
  cep: (v) => digitos(v).slice(0, 8).replace(/^(\d{5})(\d)/, '$1-$2'),
};

function idade(dataIso: string): number {
  const n = new Date(dataIso);
  const hoje = new Date();
  return hoje.getFullYear() - n.getFullYear() - (hoje < new Date(hoje.getFullYear(), n.getMonth(), n.getDate()) ? 1 : 0);
}

function regra(k: Chave, f: Campos): string | undefined {
  const v = f[k].trim();
  const temEndereco = ENDERECO_OBRIGATORIO.some((c) => f[c].trim()) || !!f.complemento.trim();
  switch (k) {
    case 'nome': return v.length >= 3 ? undefined : 'Informe o nome completo';
    case 'cpf': return !v ? 'Informe o CPF' : isCpfValido(v) ? undefined : 'CPF inválido: confira os 11 números';
    case 'dataNascimento': return !v ? 'Informe a data de nascimento' : idade(v) >= 18 ? undefined : 'O cliente precisa ter 18 anos ou mais';
    case 'email': return !v ? 'Informe o e-mail' : /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? undefined : 'E-mail inválido';
    case 'telefone': return digitos(v).length >= 10 ? undefined : 'Informe o celular com DDD';
    case 'cep': return !temEndereco ? undefined : digitos(v).length === 8 ? undefined : 'O CEP tem 8 números';
    case 'cnhValidade': return v && new Date(v) < new Date() ? 'Esta CNH está vencida' : undefined;
    default: return temEndereco && ENDERECO_OBRIGATORIO.includes(k) && !v ? 'Preencha para completar o endereço' : undefined;
  }
}

function corpo(f: Campos, enviarAcesso: boolean) {
  const t = (v: string) => v.trim() || undefined;
  const temEndereco = ENDERECO_OBRIGATORIO.some((c) => f[c].trim());
  return {
    nome: f.nome.trim(),
    cpf: digitos(f.cpf),
    dataNascimento: f.dataNascimento,
    email: f.email.trim(),
    telefone: digitos(f.telefone),
    endereco: temEndereco
      ? { cep: digitos(f.cep), logradouro: f.logradouro.trim(), numero: f.numero.trim(), complemento: t(f.complemento), bairro: f.bairro.trim(), cidade: f.cidade.trim(), uf: f.uf }
      : undefined,
    cnhNumero: t(f.cnhNumero),
    cnhValidade: t(f.cnhValidade),
    consentimentoPresencial: true,
    enviarAcesso,
  };
}

export default function NovoClientePage() {
  const router = useRouter();
  const [f, setF] = useState<Campos>(VAZIO);
  const [erros, setErros] = useState<Partial<Record<Chave | 'consentimento' | 'identidade', string>>>({});
  const [docTipo, setDocTipo] = useState<DocumentoIdentidade>('SELFIE');
  const [docArquivo, setDocArquivo] = useState<File | null>(null);
  const [consentimento, setConsentimento] = useState(false);
  const [enviarAcesso, setEnviarAcesso] = useState(true);
  const form = useRef<HTMLFormElement>(null);
  const [cepStatus, setCepStatus] = useState<'ocioso' | 'buscando' | 'achou' | 'falhou'>('ocioso');
  const buscaCep = useRef<AbortController | null>(null);

  /** Preenche rua, bairro, cidade e UF pelo CEP (ViaCEP, o mesmo do app). Se falhar, o endereço segue editável à mão. */
  async function buscarCep(cep: string) {
    buscaCep.current?.abort();
    const limpo = digitos(cep);
    if (limpo.length !== 8) {
      setCepStatus('ocioso');
      return;
    }
    const ctrl = new AbortController();
    buscaCep.current = ctrl;
    setCepStatus('buscando');
    try {
      const r = await fetch(`https://viacep.com.br/ws/${limpo}/json/`, { signal: ctrl.signal });
      const j = (await r.json()) as { erro?: boolean | string; logradouro?: string; bairro?: string; localidade?: string; uf?: string };
      if (!r.ok || j.erro) {
        setCepStatus('ocioso');
        setErros((a) => ({ ...a, cep: 'CEP não encontrado. Confira os números ou preencha o endereço à mão.' }));
        return;
      }
      setF((a) => ({ ...a, logradouro: j.logradouro || a.logradouro, bairro: j.bairro || a.bairro, cidade: j.localidade || a.cidade, uf: j.uf || a.uf }));
      setErros((a) => ({ ...a, cep: undefined, logradouro: undefined, bairro: undefined, cidade: undefined, uf: undefined }));
      setCepStatus('achou');
      // CEP geral da cidade vem sem rua: o cursor vai para a rua; senão, direto para o número.
      form.current?.querySelector<HTMLInputElement>(`[name="${j.logradouro ? 'numero' : 'logradouro'}"]`)?.focus();
    } catch (err) {
      if ((err as Error).name !== 'AbortError') setCepStatus('falhou');
    }
  }
  const focoDoEnvio = useRef<string | null>(null);
  const salvo = useRef(false);
  const sujo = Object.values(f).some((v) => v.trim()) || consentimento || !!docArquivo;

  // Avisa antes de sair com dados digitados (recarregar, fechar a aba).
  useEffect(() => {
    if (!sujo) return;
    const aviso = (e: BeforeUnloadEvent) => {
      if (salvo.current) return;
      e.preventDefault();
    };
    window.addEventListener('beforeunload', aviso);
    return () => window.removeEventListener('beforeunload', aviso);
  }, [sujo]);

  const salvar = useAcao(
    async () => {
      const r = await post<{ id: string; acessoEnviado: boolean; linkAcesso: string }>('/clientes', corpo(f, enviarAcesso));
      // A verificação vai logo depois do cadastro; se falhar, o cliente já existe e a equipe envia pela ficha.
      let verificado = false;
      try {
        const form = new FormData();
        form.append('file', docArquivo!);
        verificado = (await api<{ kycAprovado: boolean }>(`/clientes/${r.id}/documentos`, { method: 'POST', form, query: { tipo: docTipo } })).kycAprovado;
      } catch {
        verificado = false;
      }
      return { ...r, verificado };
    },
    {
      onSucesso: (r) => {
        salvo.current = true;
        guardarLinkAcesso(r.id, r.linkAcesso);
        if (r.verificado) toast.success(r.acessoEnviado ? 'Cliente cadastrado e aprovado. Link de acesso enviado' : 'Cliente cadastrado e aprovado');
        else toast.warning('Cliente cadastrado, mas a verificação de identidade não foi enviada. Envie de novo na ficha para aprovar.');
        router.replace(`/painel/clientes/${r.id}`);
      },
    },
  );

  const props = (k: Chave) => ({
    name: k,
    value: f[k],
    'aria-invalid': erros[k] ? true : undefined,
    className: cn('h-11', erros[k] && 'border-danger'),
    onChange: (e: { target: { value: string } }) => {
      const valor = (MASCARAS[k] ?? ((v: string) => v))(e.target.value);
      setF((a) => ({ ...a, [k]: valor }));
      if (k === 'cep') void buscarCep(valor);
      if (erros[k]) setErros((a) => ({ ...a, [k]: undefined }));
    },
    onFocus: () => {
      if (focoDoEnvio.current === k) {
        focoDoEnvio.current = null;
        return;
      }
      if (erros[k]) setErros((a) => ({ ...a, [k]: undefined }));
    },
    onBlur: (e: FocusEvent<HTMLInputElement | HTMLSelectElement>) => setErros((a) => ({ ...a, [k]: regra(k, { ...f, [k]: e.target.value }) })),
  });

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    const novos: Partial<Record<Chave | 'consentimento' | 'identidade', string>> = Object.fromEntries(ORDEM.map((k) => [k, regra(k, f)]));
    if (!docArquivo) novos.identidade = docTipo === 'SELFIE' ? 'Tire a selfie do cliente ou envie a foto' : 'Fotografe o documento ou envie o arquivo';
    if (!consentimento) novos.consentimento = 'Confirme que o cliente autorizou o uso dos dados';
    setErros(novos);
    const primeiro = [...ORDEM, 'identidade', 'consentimento'].find((k) => novos[k as Chave]);
    if (primeiro) {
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

  const cancelar = () => {
    if (sujo && !window.confirm('Sair sem salvar? Os dados digitados serão perdidos.')) return;
    router.push('/painel/clientes');
  };

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader titulo="Cadastrar cliente" descricao="Para atendimento no balcão. Com a verificação de identidade, o cliente já sai aprovado e cria a senha do app pelo link de acesso." />
      <form ref={form} noValidate onSubmit={enviar} className="space-y-8">
        <fieldset className="grid gap-4 sm:grid-cols-2">
          <legend className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted">Dados pessoais</legend>
          <Field label="Nome completo" obrigatorio erro={erros.nome} className="sm:col-span-2">
            <Input {...props('nome')} autoComplete="off" maxLength={120} />
          </Field>
          <Field label="CPF" obrigatorio erro={erros.cpf}>
            <Input {...props('cpf')} inputMode="numeric" autoComplete="off" maxLength={14} />
          </Field>
          <Field label="Data de nascimento" obrigatorio erro={erros.dataNascimento}>
            <Input {...props('dataNascimento')} type="date" />
          </Field>
          <Field label="E-mail" obrigatorio erro={erros.email} dica="O link de acesso chega aqui.">
            <Input {...props('email')} type="email" autoComplete="off" spellCheck={false} />
          </Field>
          <Field label="Celular (WhatsApp)" obrigatorio erro={erros.telefone}>
            <Input {...props('telefone')} type="tel" inputMode="numeric" autoComplete="off" maxLength={15} />
          </Field>
        </fieldset>

        <fieldset className="grid gap-4 sm:grid-cols-6">
          <legend className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted">Endereço <span className="font-normal normal-case tracking-normal">(opcional)</span></legend>
          <Field
            label="CEP"
            erro={erros.cep}
            dica={{ ocioso: 'Preenche o endereço sozinho.', buscando: 'Buscando endereço…', achou: 'Endereço preenchido.', falhou: 'Busca fora do ar: preencha à mão.' }[cepStatus]}
            className="sm:col-span-2"
          >
            <Input {...props('cep')} inputMode="numeric" autoComplete="postal-code" maxLength={9} aria-busy={cepStatus === 'buscando'} />
          </Field>
          <Field label="Rua" erro={erros.logradouro} className="sm:col-span-4"><Input {...props('logradouro')} /></Field>
          <Field label="Número" erro={erros.numero} className="sm:col-span-2"><Input {...props('numero')} /></Field>
          <Field label="Complemento (opcional)" className="sm:col-span-4"><Input {...props('complemento')} /></Field>
          <Field label="Bairro" erro={erros.bairro} className="sm:col-span-3"><Input {...props('bairro')} /></Field>
          <Field label="Cidade" erro={erros.cidade} className="sm:col-span-2"><Input {...props('cidade')} /></Field>
          <Field label="UF" erro={erros.uf} className="sm:col-span-1">
            <Select {...props('uf')}><option value="">—</option>{UFS.map((u) => <option key={u}>{u}</option>)}</Select>
          </Field>
        </fieldset>

        <fieldset className="grid gap-4 sm:grid-cols-2">
          <legend className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted">CNH <span className="font-normal normal-case tracking-normal">(opcional)</span></legend>
          <Field label="Número da CNH"><Input {...props('cnhNumero')} inputMode="numeric" maxLength={20} /></Field>
          <Field label="Validade" erro={erros.cnhValidade}><Input {...props('cnhValidade')} type="date" /></Field>
        </fieldset>

        <fieldset className="grid gap-3">
          <legend className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted">Verificação de identidade <span className="text-danger" aria-hidden>*</span></legend>
          <p className="text-sm text-muted">Confira o rosto do cliente com o documento. Com a verificação, o cadastro já sai aprovado para locar.</p>
          <Field label="Como verificar">
            <Select
              name="identidade"
              value={docTipo}
              className="h-11"
              onChange={(e) => { setDocTipo(e.target.value as DocumentoIdentidade); setDocArquivo(null); }}
            >
              <option value="SELFIE">Selfie do cliente</option>
              <option value="CNH">Foto da CNH</option>
              <option value="RG_FRENTE">Foto do RG (frente)</option>
            </Select>
          </Field>
          <CapturaDocumento
            selfie={docTipo === 'SELFIE'}
            arquivo={docArquivo}
            invalido={!!erros.identidade}
            onChange={(a) => { setDocArquivo(a); if (a) setErros((x) => ({ ...x, identidade: undefined })); }}
          />
          {erros.identidade && <p role="alert" className="text-xs text-danger">{erros.identidade}</p>}
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted">Autorização e acesso</legend>
          <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border border-border p-3 text-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-blue">
            <input
              type="checkbox"
              name="consentimento"
              checked={consentimento}
              aria-invalid={erros.consentimento ? true : undefined}
              onChange={(e) => {
                setConsentimento(e.target.checked);
                setErros((a) => ({ ...a, consentimento: undefined }));
              }}
              className="mt-0.5 h-5 w-5 shrink-0 accent-brand-blue"
            />
            <span>
              <span className="font-medium">O cliente autorizou o uso dos dados (LGPD) <span className="text-danger" aria-hidden>*</span></span>
              <span className="mt-0.5 block text-xs text-muted">Ele estava presente, leu os termos de uso e a política de privacidade e concordou. Fica registrado em seu nome.</span>
              {erros.consentimento && <span role="alert" className="mt-1 block text-xs text-danger">{erros.consentimento}</span>}
            </span>
          </label>
          <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border border-border p-3 text-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-blue">
            <input type="checkbox" checked={enviarAcesso} onChange={(e) => setEnviarAcesso(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-brand-blue" />
            <span>
              <span className="font-medium">Enviar link de acesso por e-mail e WhatsApp</span>
              <span className="mt-0.5 block text-xs text-muted">O cliente cria a senha e entra no app. O link vale 7 dias e também aparece na ficha para você copiar.</span>
            </span>
          </label>
        </fieldset>

        <div className="sticky bottom-0 -mx-4 flex justify-end gap-2 border-t border-border bg-bg/95 px-4 py-3 sm:mx-0 sm:px-0">
          <Button type="button" variant="outline" className="min-h-11" onClick={cancelar}>Cancelar</Button>
          <Button type="submit" className="min-h-11" loading={salvar.isPending}>Cadastrar cliente</Button>
        </div>
      </form>
    </div>
  );
}
