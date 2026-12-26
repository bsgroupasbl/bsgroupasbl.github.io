const CACHE_NAME = 'bs-pwa-v17';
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
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(STATIC_ASSETS);
    await cache.add('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm').catch(() => {});
    await cache.add('https://cdn.jsdelivr.net/npm/@emailjs/browser@4/dist/email.min.js').catch(() => {});
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

function isSupabaseRequest(url) {
  return url.origin.includes('supabase.co')
    || url.hostname.includes('supabase.co')
    || url.pathname.includes('/functions/v1/')
    || url.pathname.includes('/rest/v1/')
    || url.pathname.includes('/auth/v1/');
}

function isVersionedAsset(request, url) {
  return request.destination === 'script'
    || request.destination === 'style'
    || /\.(?:js|css)$/i.test(url.pathname);
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  if (isSupabaseRequest(url)) {
    event.respondWith(fetch(request));
    return;
  }

  if (url.hostname === 'cdn.jsdelivr.net') {
    event.respondWith((async () => {
      const cached = await caches.match(request);
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (response && response.ok) {
          const cache = await caches.open(CACHE_NAME);
          cache.put(request, response.clone());
        }
        return response;
      } catch {
        return cached || Response.error();
      }
    })());
    return;
  }

  if (url.origin !== self.location.origin) {
    event.respondWith(fetch(request));
    return;
  }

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
