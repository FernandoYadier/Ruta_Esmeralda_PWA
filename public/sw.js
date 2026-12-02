const VERSION = 'v1';
const PREFIX = 'ruta-esmeralda';

const CACHES = {
  precache: `${PREFIX}-precache-${VERSION}`,
  pages: `${PREFIX}-pages-${VERSION}`,
  static: `${PREFIX}-static-${VERSION}`,
  images: `${PREFIX}-images-${VERSION}`,
  tiles: `${PREFIX}-tiles-${VERSION}`,
};

// Máximo de entradas por caché (se borran las más antiguas)
const LIMITS = { pages: 30, static: 120, images: 80, tiles: 200 };

const OFFLINE_URL = '/offline.html';

// Debe existir sí o sí (si falla, el SW no se instala)
const PRECACHE_REQUIRED = [OFFLINE_URL];

// Opcionales: si alguno no existe, se ignora sin romper la instalación
const PRECACHE_OPTIONAL = ['/icons/icon-192.png', '/icons/icon-512.png'];

// Rutas que nunca se guardan en caché (ajusta según tus rutas)
const NEVER_CACHE_PATHS = ['/api', '/auth', '/login'];

// Servidores de tiles de mapas (solo aplica si usas Leaflet/OpenStreetMap, etc.)
const TILE_HOSTS = ['tile.openstreetmap.org', 'basemaps.cartocdn.com'];

/* ----------------------------- Utilidades ----------------------------- */

function isSupabase(url) {
  return /\.supabase\.(co|in)$/.test(url.hostname);
}

function isNeverCachePath(pathname) {
  return NEVER_CACHE_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

function isNextRsc(request, url) {
  return request.headers.has('RSC') || url.searchParams.has('_rsc');
}

// Solo guardamos respuestas correctas (o "opaque" de otros dominios, como tiles)
// y respetamos "no-store" (Next lo manda en páginas dinámicas/privadas).
function isCacheable(response) {
  if (!response) return false;
  const okStatus = response.status === 200 || response.type === 'opaque';
  if (!okStatus) return false;
  const cc = response.headers.get('Cache-Control') || '';
  return !cc.includes('no-store');
}

async function trimCache(cacheName, max) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  if (keys.length > max) {
    await Promise.all(keys.slice(0, keys.length - max).map((k) => cache.delete(k)));
  }
}

function saveInCache(event, cacheName, request, response, max) {
  event.waitUntil(
    caches
      .open(cacheName)
      .then((cache) => cache.put(request, response))
      .then(() => trimCache(cacheName, max))
      .catch(() => {})
  );
}

/* ---------------------------- Estrategias ----------------------------- */

async function cacheFirst(event, request, cacheName, max) {
  const cached = await caches.match(request, { cacheName });
  if (cached) return cached;

  const response = await fetch(request);
  if (isCacheable(response)) {
    saveInCache(event, cacheName, request, response.clone(), max);
  }
  return response;
}

async function staleWhileRevalidate(event, request, cacheName, max) {
  const cached = await caches.match(request, { cacheName });

  const network = fetch(request)
    .then((response) => {
      if (isCacheable(response)) {
        saveInCache(event, cacheName, request, response.clone(), max);
      }
      return response;
    })
    .catch(() => null);

  if (cached) {
    event.waitUntil(network);
    return cached;
  }
  return (await network) || Response.error();
}

async function handleNavigation(event, request, store) {
  try {
    const response = await fetch(request);
    if (store && isCacheable(response)) {
      saveInCache(event, CACHES.pages, request, response.clone(), LIMITS.pages);
    }
    return response;
  } catch (_) {
    const cached = await caches.match(request, { cacheName: CACHES.pages });
    if (cached) return cached;
    const offline = await caches.match(OFFLINE_URL);
    return offline || Response.error();
  }
}

/* ------------------------------ Ciclo de vida ------------------------- */

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHES.precache);
      await cache.addAll(PRECACHE_REQUIRED);
      await Promise.allSettled(PRECACHE_OPTIONAL.map((url) => cache.add(url)));
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const allowed = Object.values(CACHES);
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((n) => n.startsWith(PREFIX) && !allowed.includes(n))
          .map((n) => caches.delete(n))
      );
      await self.clients.claim();
    })()
  );
});

/* -------------------------------- Fetch ------------------------------- */

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Solo GET; POST/PUT/DELETE (formularios, Supabase, etc.) pasan directo
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  // Supabase (auth, base de datos, storage): nunca se intercepta
  if (isSupabase(url)) return;

  // Tiles de mapa
  if (TILE_HOSTS.some((h) => url.hostname.endsWith(h))) {
    event.respondWith(cacheFirst(event, request, CACHES.tiles, LIMITS.tiles));
    return;
  }

  // Cualquier otro dominio externo: no se toca
  if (url.origin !== self.location.origin) return;

  // El propio service worker
  if (url.pathname === '/sw.js') return;

  // Navegación entre páginas
  if (request.mode === 'navigate') {
    event.respondWith(handleNavigation(event, request, !isNeverCachePath(url.pathname)));
    return;
  }

  // Peticiones internas de Next (RSC / prefetch) y rutas privadas: siempre red
  if (isNextRsc(request, url) || isNeverCachePath(url.pathname)) return;

  // JS/CSS con hash de Next
  if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(cacheFirst(event, request, CACHES.static, LIMITS.static));
    return;
  }

  // Imágenes y fuentes (incluye /_next/image)
  if (request.destination === 'image' || request.destination === 'font') {
    event.respondWith(staleWhileRevalidate(event, request, CACHES.images, LIMITS.images));
    return;
  }

  // Todo lo demás (JSON de /public, etc.): se deja pasar a la red
});
