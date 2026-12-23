'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, Field, Input } from '@/components/ui/primitives';
import { api, ApiError } from '@/lib/api';

/** Padrão: Form (auth). Abre pelo link de primeiro acesso ou de "esqueci minha senha". */
export default function RedefinirSenhaPage() {
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-sm p-8">
        <Image src="/logo-mobloc.png" alt="Mobloc" width={170} height={40} className="mx-auto" priority />
        <Suspense fallback={null}>
          <Formulario />
        </Suspense>
      </Card>
    </main>
  );
}

function Formulario() {
  const params = useSearchParams();
  const [token] = useState(() => params.get('token') ?? '');
  const [senha, setSenha] = useState('');
  const [confirmacao, setConfirmacao] = useState('');
  const [erros, setErros] = useState<{ senha?: string; confirmacao?: string; geral?: string }>({});
  const [carregando, setCarregando] = useState(false);
  const [pronto, setPronto] = useState(false);

  // Tira o token da barra de endereço (histórico, prints, compartilhamento de tela).
  useEffect(() => {
    if (token) window.history.replaceState(null, '', '/redefinir-senha');
  }, [token]);

  const regraSenha = (v: string) => (v.length >= 8 ? undefined : 'Use pelo menos 8 caracteres');
  const regraConfirmacao = (v: string) => (v === senha ? undefined : 'As senhas não são iguais');

  if (!token) {
    return (
      <div className="mt-8 text-center">
        <h1 className="text-lg font-semibold">Link incompleto</h1>
        <p className="mt-2 text-sm text-muted">Abra o link do e-mail ou do WhatsApp de novo, sem cortar nenhuma parte. Se não der certo, peça um novo link à Mobloc.</p>
        <Link href="/login" className="mt-6 inline-flex min-h-11 items-center text-sm font-medium text-brand-blue hover:underline">Voltar ao login</Link>
      </div>
    );
  }

  if (pronto) {
    return (
      <div className="mt-8 text-center">
        <CheckCircle2 className="mx-auto h-10 w-10 text-success" aria-hidden />
        <h1 className="mt-3 text-lg font-semibold">Senha criada!</h1>
        <p className="mt-2 text-sm text-muted">Agora é só entrar no Mobloc com seu CPF ou e-mail e essa senha.</p>
        <Link href="/app/entrar" className="mt-6 inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-brand-blue px-5 text-base font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue focus-visible:ring-offset-2">Entrar no Mobloc</Link>
        <Link href="/login" className="mt-3 inline-flex min-h-11 items-center text-sm font-medium text-brand-blue hover:underline">É da equipe? Entrar no painel</Link>
      </div>
    );
  }

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    const novos = { senha: regraSenha(senha), confirmacao: regraConfirmacao(confirmacao) };
    setErros(novos);
    if (novos.senha || novos.confirmacao) return;
    setCarregando(true);
    try {
      await api('/auth/redefinir-senha', { method: 'POST', body: { token, senha } });
      setPronto(true);
    } catch (err) {
      const expirado = err instanceof ApiError && err.code === 'TOKEN_INVALIDO';
      setErros({ geral: expirado ? 'Este link expirou ou já foi usado. Peça um novo link à Mobloc.' : 'Não deu para salvar agora. Tente de novo em instantes.' });
    } finally {
      setCarregando(false);
    }
  };

  return (
    <>
      <h1 className="mt-6 text-center text-lg font-semibold">Crie sua senha</h1>
      <p className="mt-1 text-center text-sm text-muted">Você vai usar essa senha para entrar no Mobloc.</p>
      <form noValidate onSubmit={enviar} className="mt-6 space-y-4">
        <Field label="Nova senha" obrigatorio erro={erros.senha} dica="Pelo menos 8 caracteres.">
          <Input
            type="password"
            name="senha"
            value={senha}
            autoComplete="new-password"
            aria-invalid={erros.senha ? true : undefined}
            className="min-h-11"
            onChange={(e) => { setSenha(e.target.value); if (erros.senha) setErros((a) => ({ ...a, senha: undefined })); }}
            onBlur={(e) => setErros((a) => ({ ...a, senha: e.target.value ? regraSenha(e.target.value) : undefined }))}
          />
        </Field>
        <Field label="Repita a senha" obrigatorio erro={erros.confirmacao}>
          <Input
            type="password"
            name="confirmacao"
            value={confirmacao}
            autoComplete="new-password"
            aria-invalid={erros.confirmacao ? true : undefined}
            className="min-h-11"
            onChange={(e) => { setConfirmacao(e.target.value); if (erros.confirmacao) setErros((a) => ({ ...a, confirmacao: undefined })); }}
            onBlur={(e) => setErros((a) => ({ ...a, confirmacao: e.target.value ? regraConfirmacao(e.target.value) : undefined }))}
          />
        </Field>
        {erros.geral && <p role="alert" className="text-sm text-danger">{erros.geral}</p>}
        <Button className="min-h-11 w-full" loading={carregando}>Salvar senha</Button>
      </form>
      <Link href="/login" className="mt-4 flex min-h-11 items-center justify-center text-sm text-muted hover:text-brand-blue">Voltar ao login</Link>
    </>
  );
}
