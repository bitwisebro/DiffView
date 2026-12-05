const CACHE_NAME = 'diffview-v6';
const ASSETS = [
  './',
  './index.html',
  './privacy.html',
  './terms.html',
  './src/styles/main.css',
  './src/styles/tokens.css',
  './src/styles/base.css',
  './src/styles/workspace.css',
  './src/styles/diff.css',
  './src/styles/overlays-docs.css',
  './src/js/diff-engine.js',
  './src/js/diff-worker.js',
  './src/js/syntax.js',
  './src/js/sample-data.js',
  './src/js/share-export.js',
  './src/js/diff-renderer.js',
  './src/js/app.js',
  './manifest.json'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    caches.match(event.request).then((cached) => cached || fetch(event.request))
  );
});
