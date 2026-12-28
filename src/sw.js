// いつかえたの Service Worker。範囲は登録時に /itsukaeta/（確認用は /itsukaeta/preview/）に限る。
// 引用符つきの __…__ は、組み立てのときに vite.config.ts が置き換える。
const PREFIX = '__PREFIX__';
const CACHE = PREFIX + '__VERSION__';
const FILES = ['__FILES__'];
const SCOPE = new URL(self.registration.scope).pathname;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(FILES.map((f) => new Request(SCOPE + f, { cache: 'reload' })))),
  );
});

self.addEventListener('activate', (event) => {
  // 同じドメインの他アプリのキャッシュに触れないよう、自分の名前で始まる古いものだけを消す
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || !url.pathname.startsWith(SCOPE)) return;
  const path = url.pathname.slice(SCOPE.length);
  // 本番の範囲に含まれる確認用ページは、確認用の側に任せる
  if (path === 'preview' || path.startsWith('preview/')) return;
  const key = request.mode === 'navigate' ? 'index.html' : path;
  if (!FILES.includes(key)) return;
  event.respondWith(
    caches
      .open(CACHE)
      .then((cache) => cache.match(SCOPE + key))
      .then((hit) => hit || fetch(request)),
  );
});
