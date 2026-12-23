'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { apenasDigitos, isCpfValido, isDataBrValida, mascaraCep, mascaraCpf, mascaraData, mascaraTelefone, mascaraUf } from '@mobloc/shared';
import { Aviso, Botao, Campo, Tela } from '@/components/cliente/ui';
import { apiCliente, TENANT_SLUG } from '@/lib/cliente/api';
import { useCliente, type ClienteLogado } from '@/lib/cliente/auth';
import { cn } from '@/lib/utils';

const ETAPAS = ['Seus dados', 'Endereço', 'Acesso'];
type Form = Record<'nome' | 'cpf' | 'dataNascimento' | 'telefone' | 'cep' | 'logradouro' | 'numero' | 'complemento' | 'bairro' | 'cidade' | 'uf' | 'email' | 'senha' | 'cnhNumero', string>;

/** Cadastro em 3 etapas: dados → endereço → acesso + termos. Depois vem a selfie com prova de vida (KYC). */
export default function Cadastro() {
  const { aplicarSessao } = useCliente();
  const router = useRouter();
  const [etapa, setEtapa] = useState(0);
  const [f, setF] = useState<Form>({ nome: '', cpf: '', dataNascimento: '', telefone: '', cep: '', logradouro: '', numero: '', complemento: '', bairro: '', cidade: '', uf: '', email: '', senha: '', cnhNumero: '' });
  const [tocado, setTocado] = useState<Partial<Record<keyof Form, boolean>>>({});
  const [aceite, setAceite] = useState(false);
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(false);

  const set = (k: keyof Form, v: string) => setF((x) => ({ ...x, [k]: v }));
  // Erro aparece ao sair de um campo preenchido (os vazios, ao tocar em Continuar) e some ao voltar a digitar.
  const sair = (k: keyof Form) => () => f[k].trim() && setTocado((t) => ({ ...t, [k]: true }));
  const editar = (k: keyof Form) => setTocado((t) => ({ ...t, [k]: false }));

  const erros: Partial<Record<keyof Form, string>> = {
    nome: f.nome.trim().length < 3 ? 'Escreva seu nome completo.' : undefined,
    cpf: !isCpfValido(f.cpf) ? 'Confira os números do CPF.' : undefined,
    dataNascimento: !isDataBrValida(f.dataNascimento) ? 'Use o formato DD/MM/AAAA.' : undefined,
    telefone: apenasDigitos(f.telefone).length < 10 ? 'Informe o celular com DDD.' : undefined,
    cep: apenasDigitos(f.cep).length !== 8 ? 'O CEP tem 8 números.' : undefined,
    logradouro: !f.logradouro.trim() ? 'Informe a rua.' : undefined,
    numero: !f.numero.trim() ? 'Informe o número.' : undefined,
    bairro: !f.bairro.trim() ? 'Informe o bairro.' : undefined,
    cidade: !f.cidade.trim() ? 'Informe a cidade.' : undefined,
    uf: f.uf.length !== 2 ? 'Sigla com 2 letras.' : undefined,
    email: !/\S+@\S+\.\S+/.test(f.email) ? 'Confira o e-mail.' : undefined,
    senha: f.senha.length < 8 ? 'Use pelo menos 8 caracteres.' : undefined,
  };
  const msg = (k: keyof Form) => (tocado[k] ? erros[k] : undefined);
  const campos: Array<Array<keyof Form>> = [['nome', 'cpf', 'dataNascimento', 'telefone'], ['cep', 'logradouro', 'numero', 'bairro', 'cidade', 'uf'], ['email', 'senha']];
  const etapaValida = campos[etapa]!.every((k) => !erros[k]) && (etapa < 2 || aceite);

  async function buscarCep(valor: string) {
    const cep = mascaraCep(valor);
    set('cep', cep);
    editar('cep');
    const limpo = apenasDigitos(cep);
    if (limpo.length !== 8) return;
    try {
      const r = await fetch(`https://viacep.com.br/ws/${limpo}/json/`);
      const j = (await r.json()) as { logradouro?: string; bairro?: string; localidade?: string; uf?: string; erro?: boolean };
      if (!j.erro) setF((x) => ({ ...x, cep, logradouro: j.logradouro || x.logradouro, bairro: j.bairro || x.bairro, cidade: j.localidade || x.cidade, uf: j.uf || x.uf }));
    } catch {
      /* sem internet ou CEP fora da base: a pessoa preenche à mão */
    }
  }

  function avancar(e: FormEvent) {
    e.preventDefault();
    if (!etapaValida) {
      setTocado((t) => ({ ...t, ...Object.fromEntries(campos[etapa]!.map((k) => [k, true])) }));
      return;
    }
    if (etapa < 2) {
      setEtapa(etapa + 1);
      window.scrollTo({ top: 0 });
      return;
    }
    void concluir();
  }

  async function concluir() {
    setErro('');
    setCarregando(true);
    try {
      const [d, m, a] = f.dataNascimento.split('/');
      const r = await apiCliente<{ token: string; user: ClienteLogado }>('/auth/cadastro', {
        body: {
          tenantSlug: TENANT_SLUG,
          nome: f.nome.trim(),
          cpf: f.cpf,
          email: f.email.trim(),
          telefone: apenasDigitos(f.telefone),
          senha: f.senha,
          dataNascimento: `${a}-${m}-${d}`,
          endereco: { cep: f.cep, logradouro: f.logradouro, numero: f.numero, complemento: f.complemento || undefined, bairro: f.bairro, cidade: f.cidade, uf: f.uf },
          cnhNumero: f.cnhNumero || undefined,
          aceiteTermos: true,
        },
      });
      aplicarSessao(r.token, r.user);
      router.replace('/app/verificacao');
    } catch (err) {
      setErro((err as Error).message);
    } finally {
      setCarregando(false);
    }
  }

  return (
    <Tela titulo={ETAPAS[etapa]} sub={`Etapa ${etapa + 1} de 3`} voltar={etapa === 0 ? '/app/entrar' : undefined} className="max-w-sm">
      <ol className="mb-5 flex gap-2" aria-label="Etapas do cadastro">
        {ETAPAS.map((t, i) => (
          <li key={t} className={cn('h-1.5 flex-1 rounded-full', i <= etapa ? 'bg-brand-blue' : 'bg-border')} aria-current={i === etapa ? 'step' : undefined}>
            <span className="sr-only">{t}</span>
          </li>
        ))}
      </ol>
      <form onSubmit={avancar} noValidate>
        {etapa === 0 && (
          <>
            <Campo rotulo="Nome completo" value={f.nome} onChange={(e) => (set('nome', e.target.value), editar('nome'))} onBlur={sair('nome')} erro={msg('nome')} autoComplete="name" />
            <Campo rotulo="CPF" value={f.cpf} onChange={(e) => (set('cpf', mascaraCpf(e.target.value)), editar('cpf'))} onBlur={sair('cpf')} erro={msg('cpf')} inputMode="numeric" />
            <Campo rotulo="Data de nascimento" placeholder="DD/MM/AAAA" value={f.dataNascimento} onChange={(e) => (set('dataNascimento', mascaraData(e.target.value)), editar('dataNascimento'))} onBlur={sair('dataNascimento')} erro={msg('dataNascimento')} inputMode="numeric" autoComplete="bday" />
            <Campo rotulo="Celular com DDD" value={f.telefone} onChange={(e) => (set('telefone', mascaraTelefone(e.target.value)), editar('telefone'))} onBlur={sair('telefone')} erro={msg('telefone')} inputMode="tel" autoComplete="tel-national" />
            <Campo rotulo="CNH (opcional)" value={f.cnhNumero} onChange={(e) => set('cnhNumero', apenasDigitos(e.target.value, 11))} inputMode="numeric" />
          </>
        )}
        {etapa === 1 && (
          <>
            <Campo rotulo="CEP" value={f.cep} onChange={(e) => void buscarCep(e.target.value)} onBlur={sair('cep')} erro={msg('cep')} inputMode="numeric" autoComplete="postal-code" dica="Preenchemos a rua para você." />
            <Campo rotulo="Rua" value={f.logradouro} onChange={(e) => (set('logradouro', e.target.value), editar('logradouro'))} onBlur={sair('logradouro')} erro={msg('logradouro')} autoComplete="address-line1" />
            <div className="grid grid-cols-3 gap-3">
              <Campo rotulo="Número" value={f.numero} onChange={(e) => (set('numero', e.target.value), editar('numero'))} onBlur={sair('numero')} erro={msg('numero')} inputMode="numeric" />
              <div className="col-span-2">
                <Campo rotulo="Complemento" value={f.complemento} onChange={(e) => set('complemento', e.target.value)} autoComplete="address-line2" />
              </div>
            </div>
            <Campo rotulo="Bairro" value={f.bairro} onChange={(e) => (set('bairro', e.target.value), editar('bairro'))} onBlur={sair('bairro')} erro={msg('bairro')} />
            <div className="grid grid-cols-4 gap-3">
              <div className="col-span-3">
                <Campo rotulo="Cidade" value={f.cidade} onChange={(e) => (set('cidade', e.target.value), editar('cidade'))} onBlur={sair('cidade')} erro={msg('cidade')} autoComplete="address-level2" />
              </div>
              <Campo rotulo="UF" value={f.uf} onChange={(e) => (set('uf', mascaraUf(e.target.value)), editar('uf'))} onBlur={sair('uf')} erro={msg('uf')} maxLength={2} autoCapitalize="characters" />
            </div>
          </>
        )}
        {etapa === 2 && (
          <>
            <Campo rotulo="E-mail" type="email" value={f.email} onChange={(e) => (set('email', e.target.value), editar('email'))} onBlur={sair('email')} erro={msg('email')} autoComplete="email" autoCapitalize="none" />
            <Campo rotulo="Senha" type="password" value={f.senha} onChange={(e) => (set('senha', e.target.value), editar('senha'))} onBlur={sair('senha')} erro={msg('senha')} autoComplete="new-password" dica="Pelo menos 8 caracteres." />
            <label className="my-3 flex min-h-11 cursor-pointer items-start gap-3 text-sm text-brand-navy">
              <input type="checkbox" checked={aceite} onChange={(e) => setAceite(e.target.checked)} className="mt-0.5 h-6 w-6 shrink-0 accent-brand-blue" />
              <span>
                Li e aceito os{' '}
                <Link href="/termos" target="_blank" className="font-semibold text-brand-blue underline">
                  Termos de Uso
                </Link>{' '}
                e a{' '}
                <Link href="/privacidade" target="_blank" className="font-semibold text-brand-blue underline">
                  Política de Privacidade
                </Link>{' '}
                (LGPD).
              </span>
            </label>
          </>
        )}
        {erro && <Aviso>{erro}</Aviso>}
        <div className="space-y-2">
          <Botao type="submit" carregando={carregando} disabled={etapa === 2 && !aceite}>
            {etapa < 2 ? 'Continuar' : 'Criar conta'}
          </Botao>
          {etapa > 0 && (
            <Botao variante="contorno" onClick={() => setEtapa(etapa - 1)}>
              Voltar
            </Botao>
          )}
        </div>
      </form>
    </Tela>
  );
}
