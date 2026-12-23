'use client';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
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
    <main className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-sm p-8">
        <Image src="/logo-mobloc.png" alt="Mobloc" width={170} height={40} className="mx-auto" priority />
        <p className="mt-2 text-center text-sm text-muted">Painel de gestão</p>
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
      <p className="mt-4 text-center text-sm text-muted">
        Aluga uma moto? <Link href="/app/entrar" className="inline-flex min-h-11 items-center font-medium text-brand-blue hover:underline">Entre no Mobloc</Link>
      </p>
    </main>
  );
}
