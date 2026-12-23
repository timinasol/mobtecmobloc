'use client';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ArrowRight, UserRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, Field, Input } from '@/components/ui/primitives';
import { useAuth } from '@/lib/auth';

const LEMBRAR_KEY = 'mobloc.manterConectado';
const LOGIN_KEY = 'mobloc.ultimoLogin';

export default function LoginPage() {
  const { entrar, usuario, carregando: verificando } = useAuth();
  const router = useRouter();
  const [login, setLogin] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [manter, setManter] = useState(true);
  // Acesso salvo ("manter conectado"): entra direto, sem pedir a senha de novo.
  useEffect(() => {
    if (!verificando && usuario) router.replace('/painel');
  }, [verificando, usuario, router]);
  // Lembra a última escolha (e o login, só se "manter conectado" estava marcado).
  useEffect(() => {
    try {
      if (window.localStorage.getItem(LEMBRAR_KEY) === 'nao') setManter(false);
      const ultimo = window.localStorage.getItem(LOGIN_KEY);
      if (ultimo) setLogin(ultimo);
    } catch { /* armazenamento bloqueado: segue sem lembrar */ }
  }, []);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-5 p-4">
      <Image src="/logo-mobloc.png" alt="Mobloc" width={170} height={40} priority />
      {/* Locatário não entra aqui: a Área do cliente é outro acesso. */}
      <section aria-labelledby="titulo-cliente" className="w-full max-w-sm rounded-xl border-2 border-brand-blue bg-white p-5">
        <h2 id="titulo-cliente" className="flex items-center gap-2 font-semibold text-brand-navy">
          <UserRound className="h-5 w-5 text-brand-blue" aria-hidden /> Aluga ou quer alugar uma moto?
        </h2>
        <p className="mt-1 text-sm text-muted">Clientes entram pela Área do cliente, não por este painel.</p>
        <Link href="/app/entrar" className="mt-3 inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-brand-blue text-sm font-semibold text-white hover:bg-brand-blue/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue">
          Ir para a Área do cliente <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
      </section>
      <Card className="w-full max-w-sm p-8">
        <h1 className="text-center text-lg font-semibold text-brand-navy">Acesso da equipe</h1>
        <p className="mt-1 text-center text-sm text-muted">Painel de gestão Mobloc</p>
        <form
          className="mt-8 space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setErro('');
            setCarregando(true);
            try {
              await entrar(login, senha, manter);
              try {
                window.localStorage.setItem(LEMBRAR_KEY, manter ? 'sim' : 'nao');
                if (manter) window.localStorage.setItem(LOGIN_KEY, login.trim());
                else window.localStorage.removeItem(LOGIN_KEY);
              } catch { /* sem armazenamento */ }
              router.replace('/painel');
            } catch (err) {
              setErro((err as Error).message);
            } finally {
              setCarregando(false);
            }
          }}
        >
          <Field label="E-mail ou CPF"><Input value={login} onChange={(e) => setLogin(e.target.value)} autoComplete="username" required /></Field>
          <Field label="Senha"><Input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="current-password" required /></Field>
          <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm">
            <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-brand-blue" checked={manter} onChange={(e) => setManter(e.target.checked)} />
            <span>
              Manter conectado neste computador
              <span className="block text-xs text-muted">Entra direto por 30 dias. Desmarque em computador compartilhado.</span>
            </span>
          </label>
          {erro && <p role="alert" className="text-sm text-danger">{erro}</p>}
          <Button className="w-full" loading={carregando}>Entrar</Button>
        </form>
      </Card>
    </main>
  );
}
