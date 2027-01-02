const CACHE = 'khelbox-shell-wellness-v4';
const files = ['./index.html', './manifest.webmanifest', './icon.png', './assets/instructor/instructor.glb'];
const url = path => new URL(path, self.registration.scope).href;

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(files)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith('khelbox-shell-') && key !== CACHE)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});

// Both launch URLs use the same offline catalog, refreshed on each successful visit.
self.addEventListener('fetch', event => {
  const {request} = event;
  if (request.method !== 'GET') return;
  const key = request.url === url('./') ? './index.html' : files.find(file => url(file) === request.url);
  if (!key) return;
  const network = fetch(request);
  event.waitUntil(network.then(response => {
    if (!response.ok || response.redirected) return;
    const copy = response.clone();
    return caches.open(CACHE).then(cache => cache.put(key, copy));
  }).catch(() => {}));
  event.respondWith(network.catch(async () => (await caches.match(key, {cacheName: CACHE})) || Response.error()));
});
