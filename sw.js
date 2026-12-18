'use strict';
// オフライン用の仕組み(Service Worker)。
// 一度開いたら、ページ・設定・動画をまとめて iPad の中に保存する。
// 以降は保存したものをすぐ使い、ネットがつながっているときだけ裏で新しい版に入れ替える。
// (中身を直したら、次に開いたときに裏で取り込み、その次に開いたときから反映される)

const CACHE = 'touch-kare-v1';
const SHELL = [
  './',
  'index.html',
  'style.css',
  'app.js',
  'config.json',
  'manifest.webmanifest',
  'icons/icon-180.png',
  'icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })));
    // config.json に書いてある動画とセリフ画像も全部保存する
    const config = await (await cache.match('config.json')).json();
    const videos = new Set([config.idle]);
    for (const r of Object.values(config.reactions || {})) {
      videos.add(r.video);
      for (const l of r.lines || []) if (l.image) videos.add(l.image);
    }
    await cache.addAll([...videos].map((u) => new Request(u, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  event.respondWith(staleWhileRevalidate(event, req));
});

async function staleWhileRevalidate(event, req) {
  const cache = await caches.open(CACHE);
  const key = new URL(req.url);
  key.search = '';           // ?debug などは同じページ扱い
  const cached = await cache.match(key.href);

  const update = fetch(key.href, { cache: 'no-cache' }).then(async (res) => {
    if (res.ok && res.status === 200) await cache.put(key.href, res.clone());
    return res;
  }).catch(() => null);

  if (cached) {
    event.waitUntil(update);
    return cached;
  }
  const res = await update;
  return res || new Response('オフラインで、まだ保存されていないファイルです', { status: 504 });
}
