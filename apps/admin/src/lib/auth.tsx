'use client';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { Permissao, Role } from '@mobloc/shared';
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
  entrar: (login: string, senha: string, manterConectado?: boolean) => Promise<void>;
  sair: () => Promise<void>;
  /** Checa o perfil (use para o que não é configurável, ex.: editar permissões = só ADMIN). */
  pode: (...roles: Role[]) => boolean;
  /** Tem ao menos uma das permissões (matriz da empresa). ADMIN/SUPER_ADMIN sempre. */
  tem: (...permissoes: Permissao[]) => boolean;
  permissoesCarregadas: boolean;
}

const Ctx = createContext<AuthCtx | null>(null);
const USER_KEY = 'mobloc.user';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [usuario, setUsuario] = useState<UsuarioLogado | null>(null);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    const salvo = window.localStorage.getItem(USER_KEY) ?? window.sessionStorage.getItem(USER_KEY);
    if (salvo && tokenStore.get()) setUsuario(JSON.parse(salvo) as UsuarioLogado);
    setCarregando(false);
  }, []);

  const entrar = useCallback(async (login: string, senha: string, manterConectado = false) => {
    const r = await api<{ token: string; user: UsuarioLogado }>('/auth/login', { body: { login, senha, manterConectado } });
    if (r.user.role === 'CLIENTE') throw new Error('Este acesso é só da equipe. Clientes entram pela Área do cliente (botão acima).');
    tokenStore.set(r.token, manterConectado);
    window.localStorage.removeItem(USER_KEY);
    window.sessionStorage.removeItem(USER_KEY);
    (manterConectado ? window.localStorage : window.sessionStorage).setItem(USER_KEY, JSON.stringify(r.user));
    setUsuario(r.user);
  }, []);

  // Permissões efetivas: recarrega ao voltar para a aba (o ADMIN pode ter mudado a matriz).
  const qc = useQueryClient();
  const minhas = useQuery({
    queryKey: ['permissoes-minhas', usuario?.id, usuario?.role],
    queryFn: () => api<{ permissoes: Permissao[] }>('/admin/permissoes/minhas'),
    enabled: !!usuario,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });

  const sair = useCallback(async () => {
    // Registra a saída no log de acesso; se a API não responder, sai do mesmo jeito.
    await api('/auth/sair', { method: 'POST' }).catch(() => undefined);
    qc.clear();
    tokenStore.clear();
    window.localStorage.removeItem(USER_KEY);
    window.sessionStorage.removeItem(USER_KEY);
    setUsuario(null);
    window.location.href = '/login';
  }, []);

  const pode = useCallback((...roles: Role[]) => !!usuario && (usuario.role === 'SUPER_ADMIN' || roles.includes(usuario.role)), [usuario]);
  const lista = minhas.data?.permissoes;
  const tem = useCallback(
    (...permissoes: Permissao[]) =>
      !!usuario && (usuario.role === 'SUPER_ADMIN' || usuario.role === 'ADMIN' || permissoes.some((p) => lista?.includes(p))),
    [usuario, lista],
  );
  const permissoesCarregadas = !!usuario && (usuario.role === 'ADMIN' || usuario.role === 'SUPER_ADMIN' || !!lista);

  return <Ctx.Provider value={{ usuario, carregando, entrar, sair, pode, tem, permissoesCarregadas }}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth fora do AuthProvider');
  return c;
}
