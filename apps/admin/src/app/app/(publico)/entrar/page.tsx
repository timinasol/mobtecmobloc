'use client';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState, type FormEvent } from 'react';
import { mascaraLogin } from '@mobloc/shared';
import { Aviso, Botao, BotaoLink, Campo } from '@/components/cliente/ui';
import { destinoSeguro } from '@/lib/cliente/api';
import { useCliente } from '@/lib/cliente/auth';

function Entrar() {
  const { entrar, usuario, carregando: lendo } = useCliente();
  const router = useRouter();
  const destino = destinoSeguro(useSearchParams().get('voltar'));
  const [login, setLogin] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(false);

  useEffect(() => {
    if (!lendo && usuario) router.replace(destino);
  }, [lendo, usuario, router, destino]);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    setCarregando(true);
    try {
      await entrar(login, senha);
      router.replace(destino);
    } catch (err) {
      setErro((err as Error).message);
    } finally {
      setCarregando(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center px-4 py-8">
      <div className="mb-8 text-center">
        <Image src="/logo-mobloc.png" alt="Mobloc" width={220} height={50} className="mx-auto h-auto w-[200px]" priority />
        <p className="mt-4 inline-flex items-center gap-2 rounded-full bg-brand-blue px-3 py-1 text-xs font-bold uppercase tracking-wider text-white">Área do cliente</p>
        <p className="mt-3 text-sm text-muted">Alugue, pague e acompanhe sua moto elétrica</p>
      </div>
      <form onSubmit={enviar} noValidate>
        <h1 className="sr-only">Entrar</h1>
        <Campo rotulo="CPF ou e-mail" value={login} onChange={(e) => setLogin(mascaraLogin(e.target.value))} autoComplete="username" inputMode="email" autoCapitalize="none" required />
        <Campo rotulo="Senha" type="password" value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="current-password" required />
        {erro && <Aviso>{erro}</Aviso>}
        <Botao type="submit" carregando={carregando} disabled={!login || !senha}>
          Entrar
        </Botao>
      </form>
      <Link href="/app/recuperar" className="mx-auto mt-4 inline-flex min-h-11 items-center px-3 text-sm font-medium text-brand-blue">
        Esqueci minha senha
      </Link>
      <div className="mt-6 border-t border-border pt-6">
        <p className="mb-2 text-center text-sm text-muted">Primeira vez na Mobloc?</p>
        <BotaoLink href="/app/cadastro" variante="secundario">
          Criar conta
        </BotaoLink>
      </div>
    </main>
  );
}

export default function EntrarPage() {
  return (
    <Suspense>
      <Entrar />
    </Suspense>
  );
}
