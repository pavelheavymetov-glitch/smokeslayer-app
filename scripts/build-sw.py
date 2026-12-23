#!/usr/bin/env python3
"""Пересобрать www/sw.js после любых правок в www: иначе телефон покажет старую версию из кэша."""
import hashlib, json, pathlib
www = pathlib.Path(__file__).resolve().parent.parent / 'www'
files = sorted(p.relative_to(www).as_posix() for p in www.rglob('*')
               if p.is_file() and not p.name.startswith('.') and p.name != 'sw.js')
ver = hashlib.sha1(b''.join((www / f).read_bytes() for f in files)).hexdigest()[:8]
(www / 'sw.js').write_text(f"""// Игра открывается без интернета: все файлы кладём в кэш
const CACHE = 'smokeslayer-{ver}';
const FILES = {json.dumps(['./'] + files)};
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, {{ cache: 'reload' }})))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request))));
""")
print('sw.js', ver, len(files), 'files')
