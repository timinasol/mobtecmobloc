/* Service worker do webapp do cliente (escopo /app): notificações do navegador. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  let dados = {};
  try {
    dados = e.data ? e.data.json() : {};
  } catch {
    dados = { corpo: e.data ? e.data.text() : '' };
  }
  const titulo = dados.titulo || 'Mobloc';
  e.waitUntil(
    self.registration.showNotification(titulo, {
      body: dados.corpo || '',
      icon: '/webapp/icone-192.png',
      badge: '/webapp/icone-192.png',
      lang: 'pt-BR',
      data: { url: destino(dados.dados || {}) },
    }),
  );
});

/** Para onde a notificação leva quando tocada. */
function destino(d) {
  if (d.pagamentoId) return '/app/pagamentos/' + encodeURIComponent(d.pagamentoId);
  if (d.contratoId) return '/app/contrato/' + encodeURIComponent(d.contratoId);
  if (d.chamadoId || d.tipo === 'SUPORTE') return '/app/suporte';
  return '/app';
}

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || '/app';
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((janelas) => {
      for (const j of janelas) {
        if (new URL(j.url).pathname.startsWith('/app') && 'focus' in j) {
          j.navigate(url);
          return j.focus();
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});
