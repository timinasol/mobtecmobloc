import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import { api, tokenStore } from './api';

interface Usuario {
  id: string;
  nome: string;
  email: string;
  role: string;
  tenantId: string;
}
interface AuthCtx {
  usuario: Usuario | null;
  carregando: boolean;
  entrar: (login: string, senha: string) => Promise<void>;
  aplicarSessao: (token: string, usuario: Usuario) => Promise<void>;
  sair: () => Promise<void>;
  biometria: { disponivel: boolean; ativa: boolean; alternar: (v: boolean) => Promise<void> };
}
const Ctx = createContext<AuthCtx | null>(null);
const USER = 'mobloc.user';
const BIO = 'mobloc.biometria';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [bio, setBio] = useState({ disponivel: false, ativa: false });

  const sair = useCallback(async () => {
    await tokenStore.clear();
    await SecureStore.deleteItemAsync(USER);
    setUsuario(null);
  }, []);

  useEffect(() => {
    tokenStore.onUnauthorized(() => void sair());
    (async () => {
      const disponivel = (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync());
      const ativa = (await SecureStore.getItemAsync(BIO)) === '1';
      setBio({ disponivel, ativa });
      const salvo = await SecureStore.getItemAsync(USER);
      if (salvo && (await tokenStore.get())) {
        // Com biometria ativa, a sessão salva só é liberada após Face ID / digital.
        const ok = !ativa || (await LocalAuthentication.authenticateAsync({ promptMessage: 'Entrar no Mobloc' })).success;
        if (ok) setUsuario(JSON.parse(salvo) as Usuario);
      }
      setCarregando(false);
    })();
  }, [sair]);

  const aplicarSessao = useCallback(async (token: string, u: Usuario) => {
    await tokenStore.set(token);
    await SecureStore.setItemAsync(USER, JSON.stringify(u));
    setUsuario(u);
  }, []);

  const entrar = useCallback(
    async (login: string, senha: string) => {
      const r = await api<{ token: string; user: Usuario }>('/auth/login', { body: { login, senha, manterConectado: true } });
      if (r.user.role !== 'CLIENTE') throw new Error('Este app é exclusivo para locatários. A equipe usa o painel web.');
      await aplicarSessao(r.token, r.user);
    },
    [aplicarSessao],
  );

  const alternar = useCallback(async (v: boolean) => {
    if (v) {
      const r = await LocalAuthentication.authenticateAsync({ promptMessage: 'Confirmar biometria' });
      if (!r.success) return;
    }
    await SecureStore.setItemAsync(BIO, v ? '1' : '0');
    setBio((b) => ({ ...b, ativa: v }));
  }, []);

  return <Ctx.Provider value={{ usuario, carregando, entrar, aplicarSessao, sair, biometria: { ...bio, alternar } }}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth fora do AuthProvider');
  return c;
}
