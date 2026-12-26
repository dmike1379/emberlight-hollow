/* ui/sound.js - the one sound player (Web Audio context) for a page.

   Why: an iPad allows only a few sound players per page, and a player made outside a tap stays silent until a
   tap wakes it. The town had about 10 places that each made their own player, so after a few places the next one
   stayed quiet. Now every place on a page shares the ONE player made here, and one tap anywhere wakes it.

   Who calls it: every place that makes sounds (town places, Emberlight's audio.js, the dollhouses' audio.js).
   Load it with a plain <script src="shared/ui/sound.js"> before them. A place asks for the player with
       var A = (G.FamilySound && G.FamilySound.Shared) || G.AudioContext || G.webkitAudioContext;  var ac = new A();
   `new FamilySound.Shared()` hands back the same shared player every time (so code written for its own player keeps
   working unchanged), and tests without this file still get their own stand-in. FamilySound.get() does the same
   without `new`, and returns null where the browser has no sound.

   Nothing here plays a sound by itself, and it never closes or pauses the player.
   One exception on purpose: the town's Movie Studio keeps its own 2 players, because it pauses them while a clip
   loads to keep sound and picture together in the movie; pausing the shared one would silence the whole town.
*/
(function (G) {
  'use strict';
  if (G.FamilySound) return;                        // loaded twice: keep the first (one player per page)
  var Real = G.AudioContext || G.webkitAudioContext;
  var ctx = null, made = 0;

  // The shared player, made on first use. A suspended one is asked to wake (allowed only inside a tap on tablets).
  function get() {
    if (!Real) return null;
    if (!ctx) { try { ctx = new Real(); made++; } catch (e) { ctx = null; return null; } }
    if (ctx.state === 'suspended' && ctx.resume) { try { ctx.resume().catch(function () {}); } catch (e) { /* not allowed yet */ } }
    return ctx;
  }
  // Used with `new`: returning an object from a constructor gives that object, so `new Shared()` is the shared player.
  function Shared() { var c = get(); if (!c) throw new Error('no sound on this device'); return c; }

  // One tap, key or touch anywhere wakes the player once it exists (every place used to add its own listener).
  function wake() { if (ctx && ctx.state === 'suspended' && ctx.resume) { try { ctx.resume().catch(function () {}); } catch (e) { /* fine */ } } }
  if (G.addEventListener) ['pointerdown', 'keydown', 'touchstart'].forEach(function (t) { G.addEventListener(t, wake, { passive: true }); });

  G.FamilySound = Object.freeze({
    get: get,
    Shared: Real ? Shared : null,                   // null where there is no sound: callers fall back to their own check
    wake: wake,
    made: function () { return made; }               // how many players this page made (the checks expect 0 or 1)
  });
})(typeof window !== 'undefined' ? window : globalThis);
