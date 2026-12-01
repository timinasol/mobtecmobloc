import { errorResponseSchema } from '@mobloc/shared';

/** Respostas de erro padrão para documentar no Swagger. */
export const erros = {
  400: errorResponseSchema,
  401: errorResponseSchema,
  403: errorResponseSchema,
  404: errorResponseSchema,
  409: errorResponseSchema,
  422: errorResponseSchema,
};
export const security = [{ bearerAuth: [] }];
