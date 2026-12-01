'use client';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, Field, Input } from '@/components/ui/primitives';
import { useAuth } from '@/lib/auth';

export default function LoginPage() {
  const { entrar } = useAuth();
  const router = useRouter();
  const [login, setLogin] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(false);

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
              await entrar(login, senha);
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
          {erro && <p className="text-sm text-danger">{erro}</p>}
          <Button className="w-full" loading={carregando}>Entrar</Button>
        </form>
      </Card>
    </main>
  );
}
