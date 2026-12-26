/* Emberlight Hollow service worker: cache first, so the game plays offline after the first load.
   Bump VERSION whenever any game file changes, or players keep the old copy. */
const VERSION = 'v4.5';
const PREFIX = 'emberlight-';
const CACHE = PREFIX + VERSION;
const BABYLON = 'https://cdn.jsdelivr.net/npm/babylonjs@9.40.0/babylon.js';
const CORE = ['./', 'index.html', 'style.css', 'manifest.webmanifest',
  'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png',
  'js/core.js', 'js/sim.js', 'js/hints.js', 'js/avatar.js', 'js/render.js', 'js/audio.js',
  'js/ui.js', 'js/avatar_ui.js', 'js/input.js', 'js/firebase_config.js', 'js/net.js', 'js/totown.js', 'js/playrec.js', 'js/film.js', 'js/main.js'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE.map(u => new Request(u, {cache: 'reload'})))   // reload: never mix old and new files from the browser's own cache
    .then(() => fetch(new Request(BABYLON, {mode: 'cors'})))
    .then(r => { if (!r.ok) throw new Error('Babylon fetch ' + r.status); return c.put(BABYLON, r); }))
    .then(() => self.skipWaiting()));
});

// Re-save the 3D engine if it is missing from this version's cache (never blocks: offline just skips it).
function saveBabylonIfMissing() {
  return caches.open(CACHE).then(c => c.match(BABYLON).then(hit => hit || fetch(new Request(BABYLON, {mode: 'cors'}))
    .then(r => { if (r.ok) return c.put(BABYLON, r); }))).catch(() => {});
}
self.addEventListener('activate', e => {
  // Only remove our own old caches; other apps may share this origin.
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith(PREFIX) && k !== CACHE)
    .map(k => caches.delete(k)))).then(() => { saveBabylonIfMissing(); return self.clients.claim(); }));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);
  const ours = u.origin === location.origin, cdn = u.href === BABYLON;
  if (!ours && !cdn) return;
  e.respondWith(caches.match(cdn ? BABYLON : req, {ignoreSearch: ours}).then(hit => {
    if (hit) return hit;
    return fetch(cdn ? new Request(BABYLON, {mode: 'cors'}) : req).then(r => {
      if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(cdn ? BABYLON : req, c)); }   // the 3D engine is saved again if it went missing
      return r;
    }).catch(() => req.mode === 'navigate' ? caches.match('./') : Response.error());
  }));
});
