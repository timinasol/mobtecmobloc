import fp from 'fastify-plugin';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import { jsonSchemaTransform } from 'fastify-type-provider-zod';

export default fp(
  async (app) => {
    await app.register(swagger, {
      openapi: {
        openapi: '3.0.3',
        info: {
          title: 'Mobloc API',
          description:
            'API do SaaS de locação de motos elétricas Mobloc. Autentique em `POST /api/v1/auth/login` e use o token em **Authorize**.',
          version: '0.1.0',
        },
        servers: [{ url: `http://localhost:${app.env.PORT}`, description: 'Local' }],
        tags: [
          { name: 'Auth', description: 'Autenticação' },
          { name: 'Motos', description: 'Frota — identificação por chassi (VIN)' },
          { name: 'Locações', description: 'Abertura e renovação de locações' },
          { name: 'Webhooks', description: 'Eventos de sistemas externos (Traccar)' },
          { name: 'Saúde', description: 'Health check' },
        ],
        components: {
          securitySchemes: {
            bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
            trackerSecret: { type: 'apiKey', in: 'header', name: 'x-tracker-secret' },
          },
        },
      },
      transform: jsonSchemaTransform,
    });
    await app.register(swaggerUi, { routePrefix: '/docs', uiConfig: { persistAuthorization: true } });
  },
  { name: 'swagger', dependencies: ['context'] },
);
