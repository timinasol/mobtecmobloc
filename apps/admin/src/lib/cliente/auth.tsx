'use client';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { apiCliente, tokenCliente } from './api';
import { cancelarPush } from './push';

export interface ClienteLogado {
  id: string;
  nome: string;
  email: string;
  role: string;
  tenantId: string;
}

interface Ctx {
  usuario: ClienteLogado | null;
  carregando: boolean;
  entrar: (login: string, senha: string) => Promise<void>;
  aplicarSessao: (token: string, usuario: ClienteLogado) => void;
  sair: () => Promise<void>;
}

const AuthCtx = createContext<Ctx | null>(null);
const USER_KEY = 'mobloc.cliente.user';

/** Login do locatário no webapp. A sessão fica guardada no aparelho até ele sair. */
export function ClienteAuthProvider({ children }: { children: ReactNode }) {
  const [usuario, setUsuario] = useState<ClienteLogado | null>(null);
  const [carregando, setCarregando] = useState(true);
  const qc = useQueryClient();

  useEffect(() => {
    const salvo = window.localStorage.getItem(USER_KEY);
    if (salvo && tokenCliente.get()) {
      try {
        setUsuario(JSON.parse(salvo) as ClienteLogado);
      } catch {
        window.localStorage.removeItem(USER_KEY);
      }
    }
    setCarregando(false);
  }, []);

  const aplicarSessao = useCallback((token: string, u: ClienteLogado) => {
    tokenCliente.set(token, true);
    window.localStorage.setItem(USER_KEY, JSON.stringify(u));
    setUsuario(u);
  }, []);

  const entrar = useCallback(
    async (login: string, senha: string) => {
      const r = await apiCliente<{ token: string; user: ClienteLogado }>('/auth/login', { body: { login, senha, manterConectado: true } });
      if (r.user.role !== 'CLIENTE') throw new Error('Esta área é dos locatários. A equipe entra pelo painel em /login.');
      aplicarSessao(r.token, r.user);
    },
    [aplicarSessao],
  );

  const sair = useCallback(async () => {
    await cancelarPush().catch(() => undefined);
    await apiCliente('/auth/sair', { method: 'POST' }).catch(() => undefined);
    tokenCliente.clear();
    window.localStorage.removeItem(USER_KEY);
    qc.clear();
    setUsuario(null);
  }, [qc]);

  return <AuthCtx.Provider value={{ usuario, carregando, entrar, aplicarSessao, sair }}>{children}</AuthCtx.Provider>;
}

export function useCliente() {
  const c = useContext(AuthCtx);
  if (!c) throw new Error('useCliente fora do ClienteAuthProvider');
  return c;
}
