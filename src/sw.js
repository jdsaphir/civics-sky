/* Offline support. FILES and VERSION are filled in by the build (vite.config.ts). */
const FILES = __FILES__, VERSION = '__VERSION__', CACHE = 'app-' + VERSION, BASE = new URL('./', self.location).href;
// "civics-data" holds the last downloaded answers and is never touched here.
self.addEventListener('install', e => e.waitUntil((async () => {
  const cache = await caches.open(CACHE), old = (await caches.keys()).filter(k => k.startsWith('app-') && k !== CACHE);
  await Promise.all(Object.entries(FILES).map(async ([path, rev]) => {
    const url = BASE + path;
    for (const k of old) { const hit = await (await caches.open(k)).match(url); if (hit && hit.headers.get('x-rev') === rev) return cache.put(url, hit); }
    const r = await fetch(url, { cache: 'no-cache' }); if (!r.ok) throw new Error(path + ' ' + r.status);
    const h = new Headers(r.headers); h.set('x-rev', rev); h.delete('content-encoding'); h.delete('content-length');
    await cache.put(url, new Response(await r.blob(), { headers: h }));
  }));
})()));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('app-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
// The page decides when to switch, so a round in progress is never interrupted.
self.addEventListener('message', e => { if (e.data === 'activate') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || !u.href.startsWith(BASE) || u.searchParams.has('t')) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    return (await cache.match(r.mode === 'navigate' ? BASE + 'index.html' : r.url.split(/[?#]/)[0])) || fetch(r);
  })());
});
