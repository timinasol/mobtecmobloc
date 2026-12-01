/**
 * Erros de domínio. Todos viram respostas `{ error: { code, message, details } }`
 * no error handler global (src/plugins/error-handler.ts).
 */
export class DomainError extends Error {
  constructor(
    message: string,
    public readonly code: string = 'DOMAIN_ERROR',
    public readonly statusCode: number = 422,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class ValidationError extends DomainError {
  constructor(message: string, details?: unknown, code = 'VALIDATION_ERROR') {
    super(message, code, 400, details);
  }
}

export class UnauthorizedError extends DomainError {
  constructor(message = 'Não autenticado', code = 'UNAUTHORIZED') {
    super(message, code, 401);
  }
}

export class ForbiddenError extends DomainError {
  constructor(message = 'Sem permissão para esta ação', code = 'FORBIDDEN') {
    super(message, code, 403);
  }
}

export class NotFoundError extends DomainError {
  constructor(entidade: string, details?: unknown) {
    super(`${entidade} não encontrado(a)`, 'NOT_FOUND', 404, details);
  }
}

export class ConflictError extends DomainError {
  constructor(message: string, code = 'CONFLICT', details?: unknown) {
    super(message, code, 409, details);
  }
}

export class BusinessRuleError extends DomainError {
  constructor(message: string, code = 'BUSINESS_RULE', details?: unknown) {
    super(message, code, 422, details);
  }
}

export class ExternalServiceError extends DomainError {
  constructor(message: string, code = 'EXTERNAL_SERVICE_ERROR', details?: unknown) {
    super(message, code, 502, details);
  }
}
