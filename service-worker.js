const CACHE_NAME = 'bs-pwa-v38';
const STATIC_ASSETS = [
  './',
  './stock.html',
  './bs-team-login.html',
  './index.html',
  './admin.html',
  './stock.css',
  './stylle.css',
  './loading.css',
  './stock.js',
  './messaging.js',
  './calls.js',
  './calls-config.js',
  './public-companies.js',
  './public-companies-data.js',
  './public-companies.css',
  './sitemap.xml',
  './supabase-js.bundle.mjs',
  './email.min.js',
  './loading.js',
  './auth-wave.js',
  './supabase-config.js',
  './manifest-bs-group.json',
  './manifest-bs-team.json',
  './icon-192.png',
  './icon-512.png',
  './icon-bs-group-192.png',
  './icon-bs-group-512.png',
  './icon-bs-team-192.png',
  './icon-bs-team-512.png',
  './BS TEAM.png',
  './logo bs group asbl.png',
  './whatsapp-logo.png'
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(STATIC_ASSETS);
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

let activeMessagingState = { open: false, conversationId: null, companyKey: null, visible: false, updatedAt: 0 };

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
  if (event.data && event.data.type === 'MESSAGING_ACTIVE_STATE') {
    activeMessagingState = {
      open: Boolean(event.data.open),
      conversationId: event.data.conversationId || null,
      companyKey: event.data.companyKey || null,
      visible: Boolean(event.data.visible),
      updatedAt: Date.now()
    };
  }
});

self.addEventListener('push', (event) => {
  event.waitUntil((async () => {
    let payload = {};
    try {
      payload = event.data ? event.data.json() : {};
    } catch {
      payload = { title: 'BS TEAM', body: event.data ? event.data.text() : 'Nouveau message' };
    }
    if (payload.type === 'CALL_ENDED') {
      const tag = payload.tag || (payload.call_id ? `bs-call-${payload.call_id}` : '');
      if (tag) {
        const active = await self.registration.getNotifications({ tag });
        for (const notification of active) notification.close();
      }
      return;
    }

    if (payload.type === 'CALL_INCOMING') {
      const callId = payload.call_id || null;
      const conversationId = payload.conversation_id || null;
      const companyKey = payload.company_key || null;
      const tag = payload.tag || (callId ? `bs-call-${callId}` : 'bs-call-incoming');
      const targetUrl = payload.url
        || `./stock.html?org=bs-team${companyKey ? `&company=${encodeURIComponent(companyKey)}` : ''}${conversationId ? `&conversation=${encodeURIComponent(conversationId)}` : ''}${callId ? `&call=${encodeURIComponent(callId)}` : ''}`;
      await self.registration.showNotification(payload.title || 'Appel entrant BS TEAM', {
        body: payload.body || 'Appel entrant',
        icon: './icon-bs-team-192.png',
        badge: './icon-bs-team-192.png',
        tag,
        renotify: true,
        requireInteraction: true,
        vibrate: [600, 300, 600, 300, 800],
        actions: [
          { action: 'accept', title: 'Accepter' },
          { action: 'decline', title: 'Refuser' }
        ],
        data: {
          type: 'CALL_INCOMING',
          url: targetUrl,
          call_id: callId,
          company_key: companyKey,
          conversation_id: conversationId
        }
      });
      return;
    }

    const conversationId = payload.conversation_id || null;
    const companyKey = payload.company_key || null;
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const hasFocusedConversation = clients.some((client) => client.visibilityState === 'visible')
      && activeMessagingState.open
      && activeMessagingState.visible
      && conversationId
      && activeMessagingState.conversationId === conversationId
      && (Date.now() - activeMessagingState.updatedAt < 60000);
    if (hasFocusedConversation) return;

    const targetUrl = payload.url
      || `./stock.html?org=bs-team${companyKey ? `&company=${encodeURIComponent(companyKey)}` : ''}${conversationId ? `&conversation=${encodeURIComponent(conversationId)}` : ''}`;

    await self.registration.showNotification(payload.title || 'Nouveau message', {
      body: payload.body || 'Vous avez reçu un nouveau message.',
      icon: './icon-bs-team-192.png',
      badge: './icon-bs-team-192.png',
      tag: conversationId ? `bs-msg-${conversationId}` : 'bs-msg-general',
      renotify: true,
      data: {
        url: targetUrl,
        company_key: companyKey,
        conversation_id: conversationId
      }
    });
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  if (data.type === 'CALL_INCOMING') {
    const callAction = event.action === 'accept' ? 'accept' : event.action === 'decline' ? 'decline' : '';
    const baseUrl = new URL(data.url || './stock.html?org=bs-team', self.registration.scope);
    if (callAction) baseUrl.searchParams.set('call_action', callAction);
    const callUrl = baseUrl.href;
    event.waitUntil((async () => {
      const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of clients) {
        if (client.url.startsWith(self.registration.scope) && client.url.includes('stock.html')) {
          if ('focus' in client) await client.focus();
          client.postMessage({
            type: 'CALL_OPEN',
            callId: data.call_id || null,
            callAction,
            companyKey: data.company_key || null,
            conversationId: data.conversation_id || null
          });
          return;
        }
      }
      if (self.clients.openWindow) {
        await self.clients.openWindow(callUrl);
      }
    })());
    return;
  }
  const targetUrl = new URL(data.url || './stock.html?org=bs-team', self.registration.scope).href;
  event.waitUntil((async () => {
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of clients) {
      if (client.url.startsWith(self.registration.scope) && client.url.includes('stock.html')) {
        if ('focus' in client) await client.focus();
        client.postMessage({
          type: 'MESSAGING_OPEN_CONVERSATION',
          companyKey: data.company_key || null,
          conversationId: data.conversation_id || null
        });
        return;
      }
    }
    if (self.clients.openWindow) {
      await self.clients.openWindow(targetUrl);
    }
  })());
});

function isVersionedAsset(request, url) {
  return request.destination === 'script'
    || request.destination === 'style'
    || /\.(?:js|css)$/i.test(url.pathname);
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response && response.ok) {
          const cache = await caches.open(CACHE_NAME);
          cache.put(request, response.clone());
        }
        return response;
      } catch {
        return await caches.match(request, { ignoreSearch: true })
          || await caches.match('./index.html', { ignoreSearch: true })
          || await caches.match('./', { ignoreSearch: true })
          || Response.error();
      }
    })());
    return;
  }

  if (isVersionedAsset(request, url)) {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response && response.ok) {
          const cache = await caches.open(CACHE_NAME);
          cache.put(request, response.clone());
        }
        return response;
      } catch {
        return await caches.match(request) || await caches.match(request, { ignoreSearch: true }) || Response.error();
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cached = await caches.match(request, { ignoreSearch: true });
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response && response.ok) {
        const cache = await caches.open(CACHE_NAME);
        cache.put(request, response.clone());
      }
      return response;
    } catch {
      return Response.error();
    }
  })());
});
