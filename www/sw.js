// Игра открывается без интернета: все файлы кладём в кэш
const CACHE = 'smokeslayer-bb2d13f1';
const FILES = ["./", "app.js", "fonts/tiny5-cyrillic-400-normal.woff2", "fonts/tiny5-latin-400-normal.woff2", "img/cover.jpg", "img/gold.jpg", "img/icon-180.png", "img/icon-192.png", "img/icon-512.png", "img/mage.jpg", "img/ranger.jpg", "img/warrior.jpg", "img/worm_0.jpg", "img/worm_100.jpg", "img/worm_50.jpg", "img/worm_thumb.jpg", "index.html", "manifest.webmanifest", "quests.js", "style.css"];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request))));
