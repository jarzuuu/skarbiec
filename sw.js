// Service worker Skarbiec. Zwiększ V przy każdej nowej wersji aplikacji.
const V = 'skarbiec-v17';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'portfel.js', 'wydatki.js', 'dodatki.js', 'kalkulator.js', 'silnik-kredytu.js', 'kredyt.js', 'parametry.js', 'slownik.js', 'ikze.js', 'pit.js', 'grupy.js', 'lata.js', 'cele.js', 'config.js', 'manifest.webmanifest', 'icon.svg'];

self.addEventListener('install', e =>
  e.waitUntil(caches.open(V).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))))
);
self.addEventListener('message', e => { if (e.data === 'skip') self.skipWaiting(); });
self.addEventListener('activate', e =>
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))))
);
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (u.hostname.endsWith('supabase.co')) return;           // dane: zawsze z sieci, nigdy z cache
  if (u.origin !== location.origin && u.hostname !== 'cdn.jsdelivr.net') return;
  e.respondWith(caches.match(r, { ignoreSearch: true }).then(hit => {
    const net = fetch(r).then(res => {
      if (res && (res.ok || res.type === 'opaque')) { const cp = res.clone(); caches.open(V).then(c => c.put(r, cp)); }
      return res;
    }).catch(() => hit || (r.mode === 'navigate' ? caches.match('index.html') : Response.error()));
    return hit || net;
  }));
});
