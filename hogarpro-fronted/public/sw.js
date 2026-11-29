const CACHE_VERSION = 'v1';
const SHELL_CACHE = `hogarpro-shell-${CACHE_VERSION}`;
const STATIC_CACHE = `hogarpro-static-${CACHE_VERSION}`;
const API_CACHE = `hogarpro-api-${CACHE_VERSION}`;
const ACTIVE_CACHES = new Set([SHELL_CACHE, STATIC_CACHE, API_CACHE]);

const PRECACHE_SHELL = [
  '/',
  '/offline',
  '/servicios',
  '/mis-solicitudes',
  '/mensajes',
  '/solicitar',
];

const PRECACHE_STATIC = [
  '/manifest.webmanifest',
  '/hogarpro.svg',
  '/favicon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/apple-touch-icon.png',
  '/assets/search.svg',
  '/assets/gasfiteria.svg',
  '/assets/electricidad.svg',
  '/assets/limpieza.svg',
  '/assets/carpinteria.svg',
  '/assets/electrodomesticos.svg',
  '/assets/soporte-tecnico.svg',
  '/assets/location.svg',
  '/assets/home.svg',
  '/assets/requests.svg',
  '/assets/user.svg',
  '/assets/chevron.svg',
  '/assets/avatar.svg',
  '/assets/message.svg',
];

const STATIC_EXT_RE = /\.(?:css|js|mjs|woff2|woff|png|webp|jpg|jpeg|svg|ico|webmanifest)$/i;
const PRIVATE_API_PREFIXES = ['/api/auth/me', '/api/requests', '/api/me/', '/api/admin/'];

async function cacheUrls(cacheName, urls) {
  const cache = await caches.open(cacheName);
  await Promise.allSettled(
    urls.map(async (url) => {
      try {
        const res = await fetch(new Request(url, { cache: 'reload' }));
        if (res && res.ok) {
          await cache.put(url, res);
        }
      } catch {
        /* Ignore individual precache failures during install. */
      }
    }),
  );
}

self.addEventListener('install', (event) => {
  const isFirstInstall = !self.registration.active;
  event.waitUntil(
    (async () => {
      await Promise.all([
        cacheUrls(SHELL_CACHE, PRECACHE_SHELL),
        cacheUrls(STATIC_CACHE, PRECACHE_STATIC),
      ]);
      if (isFirstInstall) {
        await self.skipWaiting();
      }
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.filter((name) => !ACTIVE_CACHES.has(name)).map((name) => caches.delete(name)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  const type = event.data?.type;
  if (type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }
  if (type === 'CLEAR_AUTH_CACHE') {
    event.waitUntil(
      (async () => {
        const cache = await caches.open(API_CACHE);
        const requests = await cache.keys();
        await Promise.all(
          requests
            .filter((req) => PRIVATE_API_PREFIXES.some((prefix) => new URL(req.url).pathname.startsWith(prefix)))
            .map((req) => cache.delete(req)),
        );
      })(),
    );
  }
});

function isStaticAsset(pathname) {
  return (
    pathname.startsWith('/_astro/') ||
    pathname.startsWith('/icons/') ||
    pathname.startsWith('/assets/') ||
    pathname === '/manifest.webmanifest' ||
    pathname === '/hogarpro.svg' ||
    pathname.startsWith('/favicon.') ||
    STATIC_EXT_RE.test(pathname)
  );
}

async function handleStatic(request) {
  const cache = await caches.open(STATIC_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response && response.ok && response.type === 'basic') {
    await cache.put(request, response.clone());
  }
  return response;
}

async function handleApi(request) {
  const cache = await caches.open(API_CACHE);
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      await cache.put(request, response.clone());
    }
    return response;
  } catch {
    const cached = await cache.match(request);
    if (cached) {
      const headers = new Headers(cached.headers);
      headers.set('X-HogarPro-Offline-Cache', '1');
      return new Response(cached.body, {
        status: cached.status,
        statusText: cached.statusText,
        headers,
      });
    }
    return new Response(JSON.stringify({ error: 'Sin conexión a internet.' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }
}

async function handleNavigation(request) {
  const cache = await caches.open(SHELL_CACHE);
  const url = new URL(request.url);
  try {
    const response = await fetch(request);
    if (response && response.ok && !url.pathname.startsWith('/500')) {
      await cache.put(request, response.clone());
      await cache.put(url.pathname, response.clone());
    }
    return response;
  } catch {
    const exact = await cache.match(request);
    if (exact) return exact;
    const byPath = await cache.match(url.pathname);
    if (byPath) return byPath;
    const offlineFallback = await cache.match('/offline');
    if (offlineFallback) return offlineFallback;
    return new Response('Sin conexión a internet.', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname === '/sw.js') return;

  if (url.pathname.startsWith('/api/')) {
    event.respondWith(handleApi(request));
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(handleNavigation(request));
    return;
  }

  if (isStaticAsset(url.pathname)) {
    event.respondWith(handleStatic(request));
  }
});
