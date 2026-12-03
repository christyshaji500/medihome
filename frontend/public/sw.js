/* Medihome service worker — makes the caregiver app installable and keeps the
   ~7 MB face-recognition models cached so check-in works fast on mobile data.
   API calls are never cached (always network) so attendance data is always live. */
const CACHE = 'medihome-v2';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  // Cache-first for models, fonts and hashed build assets (they never change at the same URL).
  if (url.pathname.startsWith('/models/') || url.pathname.startsWith('/_next/static/')) {
    e.respondWith(caches.open(CACHE).then(async (c) => (await c.match(e.request)) || fetch(e.request).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; })));
  }
});
