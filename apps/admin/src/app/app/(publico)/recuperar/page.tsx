'use client';
import { useState, type FormEvent } from 'react';
import { mascaraLogin } from '@mobloc/shared';
import { Aviso, Botao, BotaoLink, Campo, Tela } from '@/components/cliente/ui';
import { apiCliente, TENANT_SLUG } from '@/lib/cliente/api';

export default function Recuperar() {
  const [login, setLogin] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [enviado, setEnviado] = useState(false);
  const [erro, setErro] = useState('');

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    setCarregando(true);
    try {
      await apiCliente('/auth/recuperar-senha', { body: { tenantSlug: TENANT_SLUG, login } });
      setEnviado(true);
    } catch (err) {
      setErro((err as Error).message);
    } finally {
      setCarregando(false);
    }
  }

  return (
    <Tela titulo="Recuperar senha" sub="Mandamos um link por e-mail e WhatsApp para você criar uma senha nova." voltar="/app/entrar" className="max-w-sm">
      {enviado ? (
        <>
          <Aviso tom="azul">Se o cadastro existir, o link chega em instantes. Confira também a caixa de spam.</Aviso>
          <BotaoLink href="/app/entrar">Voltar para o login</BotaoLink>
        </>
      ) : (
        <form onSubmit={enviar} noValidate>
          <Campo rotulo="CPF ou e-mail" value={login} onChange={(e) => setLogin(mascaraLogin(e.target.value))} autoComplete="username" autoCapitalize="none" required />
          {erro && <Aviso>{erro}</Aviso>}
          <Botao type="submit" carregando={carregando} disabled={login.length < 5}>
            Enviar link
          </Botao>
        </form>
      )}
    </Tela>
  );
}
