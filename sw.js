/* Emberlight Hollow service worker: cache first, so the game plays offline after the first load.
   Bump VERSION whenever any game file changes, or players keep the old copy (tools/sync.py in family-shared raises it
   by itself when a shared file changes). Only this app's own caches are touched.
   The logic is the shared one: shared/offline/sw_core.js (family-shared), way 'cache-first'.
   Called by: the small script at the bottom of index.html (registers it on https, and on localhost with ?sw=1). */
const VERSION = 'v4.10';
const PREFIX = 'emberlight-';
const BABYLON = 'shared/vendor/babylonjs/9.40.0/babylon.js';   // our own checked copy of the 3D engine (9 MB), saved apart and saved again if missing
// shared-files: written by family-shared tools/sync.py from shared.json. Do not edit by hand.
const SHARED_FILES = [
  'shared/config/firebase.js',
  'shared/config/libraries.js',
  'shared/core/signin.js',
  'shared/vendor/firebase/10.12.2/firebase-app-compat.js',
  'shared/vendor/firebase/10.12.2/firebase-auth-compat.js',
  'shared/vendor/firebase/10.12.2/firebase-database-compat.js',
  'shared/core/report.js',
  'shared/ui/sound.js',
  'shared/ui/message.js',
  'shared/game/avatar.js',
  'shared/ui/input.js',
];
const SHARED_STAMP = '1f9b2557ff67';
// end shared-files
const CORE = ['./', 'index.html', 'style.css', 'manifest.webmanifest',
  'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png',
  'js/core.js', 'js/sim.js', 'js/hints.js', 'js/render.js', 'js/audio.js',
  'js/ui.js', 'js/avatar_ui.js', 'js/net.js', 'js/totown.js', 'js/playrec.js', 'js/film.js', 'js/main.js', ...SHARED_FILES];

importScripts('shared/offline/sw_core.js?v=' + VERSION);   // ?v=: a new version never pairs with an old copy of the shared logic
familyOffline({ prefix: PREFIX, version: VERSION, files: CORE, big: [BABYLON], way: 'cache-first' });
