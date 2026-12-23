/* Emberlight Hollow service worker: cache first, so the game plays offline after the first load.
   Bump VERSION whenever any game file changes, or players keep the old copy. */
const VERSION = 'v4.3';
const PREFIX = 'emberlight-';
const CACHE = PREFIX + VERSION;
const BABYLON = 'https://cdn.jsdelivr.net/npm/babylonjs@9.40.0/babylon.js';
const CORE = ['./', 'index.html', 'style.css', 'manifest.webmanifest',
  'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png',
  'js/core.js', 'js/sim.js', 'js/hints.js', 'js/avatar.js', 'js/render.js', 'js/audio.js',
  'js/ui.js', 'js/avatar_ui.js', 'js/input.js', 'js/firebase_config.js', 'js/net.js', 'js/totown.js', 'js/playrec.js', 'js/film.js', 'js/main.js'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)
    .then(() => fetch(new Request(BABYLON, {mode: 'cors'})))
    .then(r => { if (!r.ok) throw new Error('Babylon fetch ' + r.status); return c.put(BABYLON, r); }))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  // Only remove our own old caches; other apps may share this origin.
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith(PREFIX) && k !== CACHE)
    .map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);
  const ours = u.origin === location.origin, cdn = u.href === BABYLON;
  if (!ours && !cdn) return;
  e.respondWith(caches.match(cdn ? BABYLON : req, {ignoreSearch: ours}).then(hit => {
    if (hit) return hit;
    return fetch(req).then(r => {
      if (r.ok && ours) { const c = r.clone(); caches.open(CACHE).then(x => x.put(req, c)); }
      return r;
    }).catch(() => req.mode === 'navigate' ? caches.match('./') : Response.error());
  }));
});
