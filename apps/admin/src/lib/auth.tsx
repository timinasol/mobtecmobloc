'use client';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Role } from '@mobloc/shared';
import { api, tokenStore } from './api';

export interface UsuarioLogado {
  id: string;
  nome: string;
  email: string;
  role: Role;
  tenantId: string;
}

interface AuthCtx {
  usuario: UsuarioLogado | null;
  carregando: boolean;
  entrar: (login: string, senha: string) => Promise<void>;
  sair: () => void;
  pode: (...roles: Role[]) => boolean;
}

const Ctx = createContext<AuthCtx | null>(null);
const USER_KEY = 'mobloc.user';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [usuario, setUsuario] = useState<UsuarioLogado | null>(null);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    const salvo = window.localStorage.getItem(USER_KEY);
    if (salvo && tokenStore.get()) setUsuario(JSON.parse(salvo) as UsuarioLogado);
    setCarregando(false);
  }, []);

  const entrar = useCallback(async (login: string, senha: string) => {
    const r = await api<{ token: string; user: UsuarioLogado }>('/auth/login', { body: { login, senha } });
    if (r.user.role === 'CLIENTE') throw new Error('Este painel é exclusivo da equipe Mobloc. Use o app.');
    tokenStore.set(r.token);
    window.localStorage.setItem(USER_KEY, JSON.stringify(r.user));
    setUsuario(r.user);
  }, []);

  const sair = useCallback(() => {
    tokenStore.clear();
    window.localStorage.removeItem(USER_KEY);
    setUsuario(null);
    window.location.href = '/login';
  }, []);

  const pode = useCallback((...roles: Role[]) => !!usuario && (usuario.role === 'SUPER_ADMIN' || roles.includes(usuario.role)), [usuario]);

  return <Ctx.Provider value={{ usuario, carregando, entrar, sair, pode }}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth fora do AuthProvider');
  return c;
}
