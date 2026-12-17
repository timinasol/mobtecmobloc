import { z } from 'zod';
import { Role } from '../enums';

export const loginBodySchema = z.object({
  /** E-mail ou CPF (somente dígitos ou formatado). */
  login: z.string().min(3),
  senha: z.string().min(6),
  /** Opcional: quando o mesmo e-mail existe em mais de um tenant. */
  tenantId: z.string().optional(),
  /** Mantém a sessão por mais tempo (JWT_LEMBRAR_EXPIRES_IN, padrão 30 dias) — o painel guarda o acesso. */
  manterConectado: z.boolean().optional(),
});
export type LoginBody = z.infer<typeof loginBodySchema>;

export const roleSchema = z.nativeEnum(Role);

export const loginResponseSchema = z.object({
  token: z.string(),
  user: z.object({
    id: z.string(),
    nome: z.string(),
    email: z.string(),
    role: roleSchema,
    tenantId: z.string(),
  }),
});

/** Conteúdo do JWT. */
export interface JwtPayload {
  sub: string;
  tenantId: string;
  role: Role;
  nome: string;
  /** Sessão longa ("manter conectado"). */
  lembrar?: boolean;
}

/** Tela aberta no painel (log de acesso). */
export const registrarTelaSchema = z.object({ tela: z.string().trim().min(1).max(200) });
