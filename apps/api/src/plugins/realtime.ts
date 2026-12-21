import fp from 'fastify-plugin';
import { Server } from 'socket.io';
import type { JwtPayload } from '@mobloc/shared';
import { ROLES_INTERNOS } from '@mobloc/shared';

/**
 * Tempo real (Socket.IO em /socket.io). Autenticação pelo mesmo JWT da API
 * (`io(url, { auth: { token } })`).
 *
 * Salas: `tenant:<id>:interno` (painel) e `usuario:<id>` (app do cliente / atendente).
 * Eventos emitidos: moto:posicao, moto:atualizada, alerta, chat:mensagem, chamado:atualizado, notificacao,
 * whatsapp:mensagem, whatsapp:conexao.
 * Eventos recebidos: chat:enviar { texto, clienteId? }, chat:digitando { clienteId? }.
 */
export default fp(
  async (app) => {
    const io = new Server(app.server, {
      path: '/socket.io',
      cors: { origin: app.env.CORS_ORIGIN === '*' ? true : app.env.CORS_ORIGIN.split(',').map((s) => s.trim()), credentials: true },
    });
    app.decorate('io', io);

    io.use((socket, next) => {
      try {
        const token = String(socket.handshake.auth?.token ?? socket.handshake.headers.authorization?.replace(/^Bearer /, '') ?? '');
        socket.data.user = app.jwt.verify<JwtPayload>(token);
        next();
      } catch {
        next(new Error('UNAUTHORIZED'));
      }
    });

    io.on('connection', (socket) => {
      const user = socket.data.user as JwtPayload;
      const interno = ROLES_INTERNOS.includes(user.role);
      socket.join(`usuario:${user.sub}`);
      if (interno) socket.join(`tenant:${user.tenantId}:interno`);

      socket.on('chat:enviar', async (msg: { texto?: string; clienteId?: string }, ack?: (r: unknown) => void) => {
        try {
          const texto = String(msg?.texto ?? '').trim().slice(0, 4000);
          if (!texto) throw new Error('Mensagem vazia');
          const clienteId = interno ? msg.clienteId : user.sub;
          if (!clienteId) throw new Error('clienteId obrigatório');
          const cliente = await app.prisma.user.findFirst({ where: { id: clienteId, tenantId: user.tenantId, role: 'CLIENTE' }, select: { id: true } });
          if (!cliente) throw new Error('Cliente não encontrado');
          const m = await app.prisma.mensagemChat.create({ data: { tenantId: user.tenantId, clienteId, autorId: user.sub, deAtendente: interno, texto } });
          app.events.emit('chat.mensagem', { tenantId: user.tenantId, clienteId, mensagem: { id: m.id, texto: m.texto, deAtendente: interno, autorId: user.sub, criadaEm: m.criadaEm, anexoKey: null } });
          ack?.({ ok: true, id: m.id });
        } catch (err) {
          ack?.({ ok: false, erro: (err as Error).message });
        }
      });

      socket.on('chat:digitando', (msg: { clienteId?: string }) => {
        if (interno && msg?.clienteId) io.to(`usuario:${msg.clienteId}`).emit('chat:digitando', { deAtendente: true });
        if (!interno) io.to(`tenant:${user.tenantId}:interno`).emit('chat:digitando', { clienteId: user.sub });
      });
    });

    const offs = [
      app.events.on('moto.telemetria', (e) => io.to(`tenant:${e.tenantId}:interno`).emit('moto:posicao', e)),
      app.events.on('moto.atualizada', (e) => io.to(`tenant:${e.tenantId}:interno`).emit('moto:atualizada', e)),
      app.events.on('alerta.criado', (e) => io.to(`tenant:${e.tenantId}:interno`).emit('alerta', e)),
      app.events.on('chat.mensagem', (e) => {
        io.to(`tenant:${e.tenantId}:interno`).emit('chat:mensagem', { clienteId: e.clienteId, ...e.mensagem });
        io.to(`usuario:${e.clienteId}`).emit('chat:mensagem', e.mensagem);
      }),
      app.events.on('chamado.atualizado', (e) => io.to(`usuario:${e.clienteId}`).emit('chamado:atualizado', e)),
      app.events.on('whatsapp.mensagem', (e) => io.to(`tenant:${e.tenantId}:interno`).emit('whatsapp:mensagem', { telefone: e.telefone, ...e.mensagem })),
      app.events.on('whatsapp.conexao', (e) => io.to(`tenant:${e.tenantId}:interno`).emit('whatsapp:conexao', { estado: e.estado })),
      app.events.on('notificacao.criada', (e) => io.to(`usuario:${e.userId}`).emit('notificacao', e)),
      app.events.on('pagamento.confirmado', (e) => {
        io.to(`tenant:${e.tenantId}:interno`).emit('pagamento:confirmado', e);
        if (e.clienteId) io.to(`usuario:${e.clienteId}`).emit('pagamento:confirmado', e);
      }),
    ];

    app.addHook('onClose', async () => {
      offs.forEach((off) => off());
      await io.close();
    });
  },
  { name: 'realtime', dependencies: ['context', 'auth'] },
);
