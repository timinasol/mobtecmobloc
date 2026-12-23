import { Prisma, PrismaClient } from '@prisma/client';

export function createPrismaClient(databaseUrl?: string, log: Prisma.LogLevel[] = ['warn', 'error']): PrismaClient {
  return new PrismaClient({
    datasources: databaseUrl ? { db: { url: databaseUrl } } : undefined,
    log,
  });
}

/** Modelos que têm `tenantId` e portanto são sempre filtrados por tenant. */
const TENANT_MODELS = new Set<string>([
  'ClienteProfile',
  'Convenio',
  'CodigoConvenio',
  'AcessoConvenio',
  'CobrancaOnline',
  'Documento',
  'CartaoSalvo',
  'Reserva',
  'ContratoTemplate',
  'Contrato',
  'Avaria',
  'PontoRetirada',
  'Geofence',
  'EventoGeofence',
  'Alerta',
  'Manutencao',
  'Sinistro',
  'ChamadoSuporte',
  'MensagemChat',
  'Notificacao',
  'InscricaoPush',
  'Integracao',
  'User',
  'Moto',
  'Plano',
  'Locacao',
  'Pagamento',
  'Vistoria',
  'LogRastreamento',
  'ComandoRastreador',
  'AuditLog',
  'PagamentoParte',
  'AtividadeUsuario',
  'CobrancaMaquininha',
  'MensagemWhatsapp',
]);

const WHERE_OPERATIONS = new Set([
  'findUnique',
  'findUniqueOrThrow',
  'findFirst',
  'findFirstOrThrow',
  'findMany',
  'count',
  'aggregate',
  'groupBy',
  'update',
  'updateMany',
  'delete',
  'deleteMany',
  'upsert',
]);

export class TenantIsolationError extends Error {
  constructor(model: string) {
    super(`Tentativa de gravar ${model} em outro tenant`);
    this.name = 'TenantIsolationError';
  }
}

type AnyArgs = Record<string, unknown> & { where?: Record<string, unknown>; data?: unknown; create?: unknown };

function assertTenantData(model: string, data: unknown, tenantId: string): void {
  const rows = Array.isArray(data) ? data : [data];
  for (const row of rows) {
    if (row && typeof row === 'object' && 'tenantId' in row && (row as { tenantId: unknown }).tenantId !== tenantId) {
      throw new TenantIsolationError(model);
    }
  }
}

/**
 * Cliente Prisma com escopo de tenant (defesa em profundidade).
 *
 * - Leituras, updates e deletes recebem `tenantId` no `where` automaticamente.
 * - Criações com `tenantId` diferente do tenant do contexto são rejeitadas.
 *
 * Os repositories continuam passando `tenantId` explicitamente (para tipagem);
 * esta extensão garante que um esquecimento não vaze dados entre tenants.
 */
export function forTenant(prisma: PrismaClient, tenantId: string) {
  return prisma.$extends({
    name: 'tenant-scope',
    query: {
      $allModels: {
        async $allOperations({ model, operation: op, args, query }) {
          if (!TENANT_MODELS.has(model)) return query(args);
          // Alguns modelos (ex.: Geofence, com coluna PostGIS obrigatória) não têm `create` no client,
          // o que estreita a união de operações — tratamos como string.
          const operation = op as string;
          const a = (args ?? {}) as AnyArgs;
          if (WHERE_OPERATIONS.has(operation)) {
            a.where = { ...(a.where ?? {}), tenantId };
          }
          if (operation === 'create' || operation === 'createMany' || operation === 'createManyAndReturn') {
            assertTenantData(model, a.data, tenantId);
          }
          if (operation === 'upsert') assertTenantData(model, a.create, tenantId);
          return query(a as typeof args);
        },
      },
    },
  });
}

export type TenantPrisma = ReturnType<typeof forTenant>;
/** Cliente utilizável dentro de `$transaction(async (tx) => ...)`. */
export type TenantTx = Omit<TenantPrisma, '$connect' | '$disconnect' | '$on' | '$transaction' | '$extends'>;

export function isUniqueViolation(err: unknown): err is Prisma.PrismaClientKnownRequestError {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
}

export function decimalToNumber(v: Prisma.Decimal | null | undefined): number | null {
  return v === null || v === undefined ? null : Number(v);
}
