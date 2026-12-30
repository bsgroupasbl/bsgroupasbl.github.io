const CACHE_NAME = 'bs-pwa-v30';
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

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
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
