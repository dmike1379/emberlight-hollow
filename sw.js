/* Emberlight Hollow service worker: cache first, so the game plays offline after the first load.
   Bump VERSION whenever any game file changes, or players keep the old copy. Only this app's own caches are touched.
   Called by: the small script at the bottom of index.html (registers it on https, and on localhost with ?sw=1). */
const VERSION = 'v4.6';
const PREFIX = 'emberlight-';
const CACHE = PREFIX + VERSION;
const BABYLON = 'shared/vendor/babylonjs/9.40.0/babylon.js';   // our own checked copy of the 3D engine (9 MB), kept apart so it is saved again if missing
// the shared sign-in and its checked Firebase copy (family-shared, copied in by tools/sync.py): saved too, so online play can start fast
const SHARED = ['shared/config/firebase.js', 'shared/config/libraries.js', 'shared/core/signin.js',
  'shared/vendor/firebase/10.12.2/firebase-app-compat.js', 'shared/vendor/firebase/10.12.2/firebase-auth-compat.js', 'shared/vendor/firebase/10.12.2/firebase-database-compat.js'];
const CORE = ['./', 'index.html', 'style.css', 'manifest.webmanifest',
  'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png',
  'js/core.js', 'js/sim.js', 'js/hints.js', 'js/avatar.js', 'js/render.js', 'js/audio.js',
  'js/ui.js', 'js/avatar_ui.js', 'js/input.js', 'js/net.js', 'js/totown.js', 'js/playrec.js', 'js/film.js', 'js/main.js', ...SHARED];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE.map(u => new Request(u, {cache: 'reload'})))   // reload: never mix old and new files from the browser's own cache
    .then(() => fetch(new Request(BABYLON, {cache: 'reload'})))
    .then(r => { if (!r.ok) throw new Error('Babylon fetch ' + r.status); return c.put(BABYLON, r); }))
    .then(() => self.skipWaiting()));
});

// Re-save the 3D engine if it is missing from this version's cache (never blocks: offline just skips it).
function saveBabylonIfMissing() {
  return caches.open(CACHE).then(c => c.match(BABYLON).then(hit => hit || fetch(new Request(BABYLON, {cache: 'reload'}))
    .then(r => { if (r.ok) return c.put(BABYLON, r); }))).catch(() => {});
}
self.addEventListener('activate', e => {
  // Only remove our own old caches; other apps share this origin.
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith(PREFIX) && k !== CACHE)
    .map(k => caches.delete(k)))).then(() => { saveBabylonIfMissing(); return self.clients.claim(); }));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (u.origin !== location.origin) return;        // Google sign-in and the database always go to the network
  e.respondWith(caches.match(req, {ignoreSearch: true}).then(hit => {
    if (hit) return hit;
    return fetch(req).then(r => {
      if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(req, c)); }   // a file that went missing (the 3D engine too) is saved again
      return r;
    }).catch(() => req.mode === 'navigate' ? caches.match('./') : Response.error());
  }));
});
