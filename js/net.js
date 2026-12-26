/* Emberlight Hollow - net.js (v4)
   Playing together over the internet.
   One player HOSTS: their screen runs the game rules for everyone and sends what is happening.
   The partner JOINS with a 4-letter code: their screen sends what they press and shows what the host sends.
   Firebase Realtime Database. Everything for one game lives at emberlight/rooms/<CODE>.
   Step 8 (12/26): online play uses the family's shared Google sign-in (shared/core/signin.js, the one 'cutesytown' app, so a
   sign-in made in the town counts here too). Firebase is our own checked copy in shared/vendor/, never an outside host.
   Playing alone never loads any of it. Who may host or join is decided by the database rules (the town's approved list),
   not by this file. No chat, no list of rooms, and nothing about the account goes into the room.
   The room is deleted when the host leaves.
   Called by: main.js (EH.netLoad, EH.netUser, EH.netSignIn, EH.hostRoom, EH.joinRoom). */
(function (G) {
  'use strict';
  var EH = G.EH, C = EH.C;
  var ROOT = 'emberlight/rooms/';
  var LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ';   // no I, L or O: they look like 1 and 0
  var STALE = 120000;          // a host that has not checked in for 2 minutes is gone
  var SNAP_DT = 0.1;           // 10 snapshots a second
  var SLOW_DT = 0.5;           // camp, drops, world changes, partner's own stats: at most twice a second, only when changed
  var BEAT_MS = 20000;         // host check-in

  // ---------- small helpers ----------
  function r1(v) { return Math.round(v * 10); }          // 0.1 m steps, sent as whole numbers
  function r2(v) { return Math.round(v * 100); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function lerpAng(a, b, t) { var d = b - a; while (d > Math.PI) d -= 6.2832; while (d < -Math.PI) d += 6.2832; return a + d * t; }
  function dist(ax, az, bx, bz) { var dx = ax - bx, dz = az - bz; return Math.sqrt(dx * dx + dz * dz); }
  function now() { return (G.performance && performance.now) ? performance.now() : Date.now(); }

  // ---------- cleaning what arrives from the room (never trust it: it ends up on screen) ----------
  function num(v) { v = +v; return isFinite(v) ? v : 0; }            // any number, else 0
  function int(v) { return Math.floor(num(v)); }                       // whole number, else 0
  function text(v, max) { return (typeof v === 'string' ? v : v == null ? '' : String(v)).slice(0, max || 14); }
  function ints(a) { return Array.isArray(a) ? a.map(int) : []; }
  function counts(o) { var r = {}; o = o || {}; EH.ITEM_KEYS.forEach(function (k) { r[k] = Math.max(0, int(o[k])); }); return r; }
  var clean = EH.netClean = {
    num: num, int: int, text: text,
    camp: function (c) { return { ring: int(c.ring), posts: int(c.posts), bench: int(c.bench), store: c.store ? counts(c.store) : null, lp: !!c.lp, out: num(c.out) }; },
    drops: function (list) {
      return (Array.isArray(list) ? list : []).filter(function (a) { return Array.isArray(a) && EH.ITEM_KEYS.indexOf(a[1]) >= 0; })
        .map(function (a) { return { id: int(a[0]), item: a[1], n: int(a[2]), x: num(a[3]) / 10, z: num(a[4]) / 10 }; });
    },
    game: function (g) {
      var st = {}, k, s0 = g.st || {};
      for (k in s0) if (Object.prototype.hasOwnProperty.call(s0, k)) st[k] = num(s0[k]);
      return { day: int(g.day), night: int(g.night), won: !!g.won, over: g.over ? text(g.over, 20) : null, end: g.end ? text(g.end, 20) : null,
        un: (Array.isArray(g.un) ? g.un : []).filter(function (u) { return Object.prototype.hasOwnProperty.call(EH.UNLOCK_COLORS, u); }),
        fk: ints(g.fk), fl: ints(g.fl), st: g.st ? st : null };
    },
    tools: function (t) { t = t || {}; return { axe: int(t.axe), spear: int(t.spear), pack: Math.max(1, int(t.pack)), sling: !!t.sling, cloak: !!t.cloak, lantern: !!t.lantern }; },
    player: function (o) { return { slot: int(o.slot), n: text(o.n) || 'Explorer', av: o.av, tl: ints(o.tl) }; }
  };

  EH.makeCode = function () {
    var c = '';
    for (var i = 0; i < 4; i++) c += LETTERS.charAt(Math.floor(Math.random() * LETTERS.length));
    return c;
  };
  EH.cleanCode = function (txt) { return String(txt || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); };
  EH.validCode = function (c) { return /^([A-Z]{4}|TEST[A-Z0-9]{2,12})$/.test(c); };

  // this device, so a partner who drops out gets their place back
  EH.deviceId = function () {
    var ls = EH.storage(), id = null;
    try { id = ls && ls.getItem('emberlight_device'); } catch (e) { /* ignore */ }
    if (!id) {
      id = 'd' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
      try { if (ls) ls.setItem('emberlight_device', id); } catch (e) { /* ignore */ }
    }
    return id;
  };

  // ---------- the shared sign-in: Firebase loads only when someone taps Host or Join (playing alone never needs it) ----------
  // ?emu=9123&who=A (tests on this PC only, inert on github.io): the real Firebase SDK on the LOCAL database emulator, so the
  // real rules are enforced, with a pretend Google account player-a@example.com that starts signed out (same as the town's).
  var LOCAL = G.location && /^(localhost|127\.0\.0\.1)$/.test(G.location.hostname);
  var QS = LOCAL ? new URLSearchParams(G.location.search) : null;
  var EMU = QS && /^\d{4,5}$/.test(QS.get('emu') || '') && /^[A-Za-z0-9]{1,12}$/.test(QS.get('who') || '') ?
    { port: +QS.get('emu'), ns: /^[a-z0-9-]{3,40}$/.test(QS.get('ns') || '') ? QS.get('ns') : 'demo-cutesy',
      user: { uid: 'uEmu' + QS.get('who'), email: 'player-' + QS.get('who').toLowerCase() + '@example.com', name: 'Player ' + QS.get('who') } } : null;
  function EmuAuth(u) { this.u = u; this.on = false; this.subs = []; }
  EmuAuth.prototype.onUser = function (f) {
    var s = this; s.subs.push(f); Promise.resolve().then(function () { f(s.on ? s.u : null); });
    return function () { s.subs = s.subs.filter(function (x) { return x !== f; }); };
  };
  EmuAuth.prototype.signIn = function () { var s = this; s.on = true; s.subs.forEach(function (f) { f(s.u); }); return Promise.resolve(); };
  EmuAuth.prototype.signOut = function () { var s = this; s.on = false; s.subs.forEach(function (f) { f(null); }); return Promise.resolve(); };

  var loading = null, auth = null;
  // -> Promise of the database. Also gets the sign-in ready (auth), so the Sign in button can open Google's window at once.
  EH.netLoad = function () {
    if (loading) return loading;
    var FS = G.FamilySignin;
    if (!FS) return Promise.reject(new Error('nosignin'));
    loading = EMU ? FS.loadSdk().then(function () {
      var cfg = Object.assign({}, G.FAMILY_GAMES_FIREBASE, { databaseURL: 'https://' + EMU.ns + '.firebaseio.com' }), app;
      try { app = G.firebase.app('emberemu'); } catch (e) { app = G.firebase.initializeApp(cfg, 'emberemu'); }
      var db = app.database();
      db.useEmulator('127.0.0.1', EMU.port, { mockUserToken: { sub: EMU.user.uid, user_id: EMU.user.uid, email: EMU.user.email,
        email_verified: true, firebase: { sign_in_provider: 'google.com', identities: {} } } });
      auth = new EmuAuth(EMU.user);
      return db;
    }) : FS.load().then(function (r) { auth = r.auth; return r.db; });
    loading.catch(function () { loading = null; });
    return loading;
  };
  // -> Promise of the Google account signed in on this device ({uid, email, name}), or null if nobody is after ms
  EH.netUser = function (ms) {
    return EH.netLoad().then(function () {
      return new Promise(function (ok) {
        var off = null, done = false;
        function end(u) { if (done) return; done = true; if (off) off(); ok(u || null); }
        off = auth.onUser(end);
        if (done && off) off();
        setTimeout(function () { end(null); }, ms || 6000);
      });
    });
  };
  // Google's "choose an account" window. Call it straight from a tap (after netLoad), or the browser blocks the window.
  EH.netSignIn = function () { return auth ? auth.signIn() : Promise.reject(new Error('nosignin')); };
  EH.netEmu = function () { return !!EMU; };

  // events a partner hears even when they did not cause them
  var SHARED = { dusk: 1, nightstart: 1, dawn: 1, newday: 1, firelow: 1, fireout: 1, gameover: 1, win: 1, growl: 1, gloamcall: 1,
    gloamlunge: 1, gloamwindup: 1, gloamlost: 1, treefall: 1, chest: 1, shard: 1, feed: 1, relight: 1, lantern: 1, joined: 1, left: 1, wolfdie: 1 };
  function cleanEvent(e) {
    var o = {};
    for (var k in e) { var v = e[k]; if (v === null || typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean') o[k] = typeof v === 'number' ? Math.round(v * 100) / 100 : v; }
    return o;
  }

  // ---------- what the partner needs to draw the world ----------
  function worldBits(s) {
    var w = s.world, o = { T: [], S: [], P: [], M: [], U: [], C: [], H: [], K: [], R: [] }, i;
    for (i = 0; i < w.trees.length; i++) { var t = w.trees[i]; if (t.down > 0 || t.hp < EH.treeHp(t)) o.T.push([i, t.hp, t.down > 0 ? 1 : 0]); }
    for (i = 0; i < w.sticks.length; i++) if (w.sticks[i].taken > 0) o.S.push(i);
    for (i = 0; i < w.stonePiles.length; i++) if (w.stonePiles[i].taken > 0) o.P.push(i);
    for (i = 0; i < w.mushrooms.length; i++) if (w.mushrooms[i].taken > 0) o.M.push(i);
    for (i = 0; i < w.bushes.length; i++) if (w.bushes[i].berries < 3) o.U.push([i, w.bushes[i].berries]);
    for (i = 0; i < w.chests.length; i++) if (w.chests[i].opened) o.C.push(i);
    for (i = 0; i < w.shardChests.length; i++) if (w.shardChests[i].opened) o.H.push(i);
    for (i = 0; i < w.keepsakes.length; i++) if (w.keepsakes[i].found) o.K.push(i);
    for (i = 0; i < w.stones.length; i++) if (w.stones[i].read) o.R.push(i);
    return o;
  }
  function applyWorldBits(s, o) {
    var w = s.world, i, set;
    function mark(list, arr, field, onV, offV) { set = {}; (arr || []).forEach(function (k) { set[k] = 1; }); for (i = 0; i < list.length; i++) list[i][field] = set[i] ? onV : offV; }
    for (i = 0; i < w.trees.length; i++) { w.trees[i].down = 0; w.trees[i].hp = EH.treeHp(w.trees[i]); }
    (o.T || []).forEach(function (a) { var t = w.trees[a[0]]; if (t) { t.hp = a[1]; t.down = a[2] ? 1 : 0; } });
    mark(w.sticks, o.S, 'taken', 1, 0); mark(w.stonePiles, o.P, 'taken', 1, 0); mark(w.mushrooms, o.M, 'taken', 1, 0);
    for (i = 0; i < w.bushes.length; i++) w.bushes[i].berries = 3;
    (o.U || []).forEach(function (a) { var b = w.bushes[a[0]]; if (b) b.berries = a[1]; });
    mark(w.chests, o.C, 'opened', true, false); mark(w.shardChests, o.H, 'opened', true, false);
    mark(w.keepsakes, o.K, 'found', true, false); mark(w.stones, o.R, 'read', true, false);
  }
  function campBits(s) {
    var c = s.camp;
    return { ring: c.ring, posts: c.posts, bench: c.bench, store: c.store, lp: c.lanternPlaced, out: Math.round(c.outTimer) };
  }
  function gameBits(s) {
    return { day: s.day, night: s.night, won: s.won, over: s.gameOver, end: s.ending, un: s.unlocks, fk: s.found.keepsakes, fl: s.found.lore, st: s.stats };
  }
  function roster(s) {
    return EH.activePlayers(s).map(function (p) {
      return { slot: p.slot, n: p.name, av: p.avatar, tl: [p.tools.axe, p.tools.spear, p.tools.pack, p.tools.lantern ? 1 : 0] };
    });
  }
  function ownBits(p) {
    return { inv: p.inv, tools: p.tools, tc: p.torches, torch: Math.ceil(p.torch), hp: Math.round(p.hp), food: Math.round(p.food), warm: Math.round(p.warm),
      ko: p.ko > 0 ? 1 : 0, down: p.down ? 1 : 0, rv: r1(p.reviveT || 0), sick: p.sick > 0 ? 1 : 0, hurt: p.hurt > 0 ? 1 : 0,
      tp: p.tp || 0, x: r1(p.x), z: r1(p.z) };
  }
  // player flags in a snapshot
  function pFlags(p) { return (p.ko > 0 ? 1 : 0) | (p.down ? 2 : 0) | (p.torch > 0 ? 4 : 0) | (p.hidden ? 8 : 0) | (p.sprinting ? 16 : 0) | (p.helped ? 32 : 0); }
  var GSTATES = ['gone', 'away', 'stalk', 'circle', 'search', 'windup', 'lunge', 'recover', 'flee'];

  // the fast snapshot: players everywhere, creatures only near a partner
  function snapshot(s, guests) {
    var o = { t: Math.round(s.t * 1e5), f: r1(s.camp.fuel), P: [], B: [], W: [] }, i;
    EH.activePlayers(s).forEach(function (p) {
      o.P.push([p.slot, r1(p.x), r1(p.z), r2(p.yaw), r1(p.speed || 0), pFlags(p), p.emote || 0, r1(p.reviveT || 0)]);
    });
    function near(x, z, r) { for (var k = 0; k < guests.length; k++) if (dist(x, z, guests[k].x, guests[k].z) < r) return true; return false; }
    for (i = 0; i < s.bunnies.length; i++) { var b = s.bunnies[i]; if (b.dead <= 0 && near(b.x, b.z, 80)) o.B.push([i, r1(b.x), r1(b.z), r2(b.yaw)]); }
    for (i = 0; i < s.wolves.length; i++) { var w = s.wolves[i]; if (w.dead <= 0 && near(w.x, w.z, 90)) o.W.push([i, r1(w.x), r1(w.z), r2(w.yaw), r1(w.moving || 0)]); }
    var g = s.gloam;
    if (g.active) o.G = [r1(g.x), r1(g.z), r2(g.yaw), r2(g.alpha), Math.max(0, GSTATES.indexOf(g.state)), r2(g.near || 0)];
    return JSON.stringify(o);
  }

  // =====================================================================
  // HOST: runs the rules, owns the world
  // =====================================================================
  EH.hostRoom = function (db, state, opts) {
    opts = opts || {};
    var code = opts.code, ref = null, tries = 0;
    var SV = G.firebase.database.ServerValue;
    var offset = 0;
    db.ref('.info/serverTimeOffset').once('value').then(function (sn) { offset = sn.val() || 0; });
    function serverNow() { return Date.now() + offset; }

    var api = {
      code: null, state: state, inputs: {}, edges: {}, lastAc: {}, out: {}, sent: {}, bytes: 0, guests: 0,
      onStatus: opts.onStatus || function () {}, closed: false
    };
    var snapT = 0, slowT = 0, beat = null, listeners = [];

    function headerOf() { return { v: 1, n: state.player.name, at: SV.TIMESTAMP, seed: state.seed, max: C.MAX_PLAYERS }; }

    function claim() {
      var c = code || EH.makeCode();
      var r = db.ref(ROOT + c);
      return r.child('h').once('value').then(function (sn) {
        var h = sn.val();
        if (h && h.at && serverNow() - h.at < STALE && !(opts.reuse && opts.reuse === c)) {
          if (code || ++tries > 8) throw new Error('taken');
          return claim();
        }
        return r.set({ h: headerOf() }).then(function () { return c; });
      });
    }

    function start(c) {
      api.code = c; ref = db.ref(ROOT + c);
      EH.ensurePlayers(state);
      // re-arm the clean-up every time the connection comes back (it is used up on each disconnect)
      var conn = db.ref('.info/connected'), wasOn = false;
      var onConn = function (sn) {
        if (sn.val() === true) {
          ref.onDisconnect().remove();
          if (wasOn) { ref.child('h').set(headerOf()); api.sent = {}; }   // came back after a blip: put the room back
          wasOn = true; api.onStatus('online');
        } else if (wasOn) api.onStatus('offline');
      };
      conn.on('value', onConn); listeners.push(function () { conn.off('value', onConn); });
      beat = setInterval(function () { if (!api.closed) ref.child('h').set(headerOf()); }, BEAT_MS);

      // partners arriving and leaving
      var pRef = ref.child('p');
      var onP = function (sn) {
        var slot = +sn.key, v = sn.val() || {}, prof = v.j || {};
        if (prof.name != null) prof.name = text(prof.name);
        if (!(slot >= 1 && slot < C.MAX_PLAYERS)) return;
        var cur = state.players[slot];
        if (cur && cur.id === prof.id && prof.id) {
          if (cur.gone) { cur.gone = false; state.events.push({ type: 'joined', name: cur.name, slot: slot, back: true }); }
        } else EH.addPlayer(state, slot, prof);
        api.inputs[slot] = null; api.lastAc[slot] = -1; api.sent['m' + slot] = null;
        countGuests();
      };
      var onPgone = function (sn) {
        var slot = +sn.key, p = state.players[slot];
        if (p && !p.gone) { p.gone = true; if (p.down) { p.down = false; p.ko = 0; } state.events.push({ type: 'left', name: p.name, slot: slot }); }
        api.inputs[slot] = null;
        ref.child('e/' + slot).remove();
        countGuests();
      };
      pRef.on('child_added', onP); pRef.on('child_removed', onPgone);
      listeners.push(function () { pRef.off('child_added', onP); pRef.off('child_removed', onPgone); });

      // what partners press: a steady "stick + buttons" note, and a list of one-time taps
      var iRef = ref.child('i');
      var onI = function (sn) { var slot = +sn.key; if (slot >= 1 && slot < C.MAX_PLAYERS) api.inputs[slot] = sn.val(); };
      iRef.on('child_added', onI); iRef.on('child_changed', onI);
      listeners.push(function () { iRef.off('child_added', onI); iRef.off('child_changed', onI); });
      for (var sl = 1; sl < C.MAX_PLAYERS; sl++) (function (slot) {
        var qRef = ref.child('q/' + slot);
        var onQ = function (sn) {
          var v = sn.val() || {};
          var e = api.edges[slot] = api.edges[slot] || {};
          ['eat', 'cook', 'torch', 'sling', 'emote', 'craft', 'store', 'trade', 'drop', 'dropN', 'take'].forEach(function (k) { if (v[k] !== undefined && v[k] !== null) e[k] = v[k]; });
          if (v.look && state.players[slot]) {
            var p = state.players[slot];
            p.avatar = EH.normalizeAvatar(v.look.av); p.name = String(v.look.n || p.name).slice(0, 14);
          }
          sn.ref.remove();
        };
        qRef.on('child_added', onQ); listeners.push(function () { qRef.off('child_added', onQ); });
      })(sl);
      api.onStatus('ready');
      return c;
    }
    function countGuests() { api.guests = EH.activePlayers(state).length - 1; api.onStatus('guests'); }

    // intents for each partner this frame
    api.intents = function () {
      var list = [];
      for (var slot = 1; slot < C.MAX_PLAYERS; slot++) {
        var p = state.players[slot], v = api.inputs[slot];
        if (!p || p.gone) { list[slot] = null; continue; }
        var it = {};
        if (v) {
          if ((v.tp || 0) >= (p.tp || 0) && typeof v.x === 'number') {
            it.pos = { x: v.x / 10, z: v.z / 10, yaw: v.y / 100, speed: v.v / 10, stamina: v.st, tired: v.f & 1, sprinting: v.f & 2, hidden: v.f & 4, inFern: v.f & 8 };
          }
          it.hold = !!v.h;
          var ac = v.ac || 0;
          if (api.lastAc[slot] === -1) api.lastAc[slot] = ac;   // first note after joining: no old taps
          it.action = !!v.h || ac > api.lastAc[slot];
          api.lastAc[slot] = ac;
        }
        var e = api.edges[slot];
        if (e) { for (var k in e) it[k] = e[k]; api.edges[slot] = null; }
        list[slot] = it;
      }
      return list;
    };

    // share this frame's events: each partner gets theirs plus the ones everybody hears
    api.events = function (evs) {
      for (var slot = 1; slot < C.MAX_PLAYERS; slot++) {
        var p = state.players[slot];
        if (!p || p.gone) continue;
        for (var i = 0; i < evs.length; i++) {
          var e = evs[i];
          if (e.pid === slot || (e.pid === undefined && SHARED[e.type])) (api.out[slot] = api.out[slot] || []).push(cleanEvent(e));
        }
      }
    };

    function put(path, val) {
      var key = path, txt = typeof val === 'string' ? val : JSON.stringify(val);
      if (api.sent[key] === txt) return;
      api.sent[key] = txt;
      ref.child(path).set(val);
    }

    api.tick = function (dt) {
      if (api.closed || !ref) return;
      snapT -= dt; slowT -= dt;
      var guests = EH.activePlayers(state).filter(function (p) { return p.slot > 0; });
      if (!guests.length) return;
      if (snapT <= 0) {
        snapT = SNAP_DT;
        ref.child('s').set(snapshot(state, guests));
        for (var slot in api.out) if (api.out[slot] && api.out[slot].length) { ref.child('e/' + slot).push(JSON.stringify(api.out[slot])); api.out[slot] = null; }
      }
      if (slowT <= 0) {
        slowT = SLOW_DT;
        put('w/c', campBits(state));
        put('w/d', JSON.stringify(state.drops.map(function (d) { return [d.id, d.item, d.n, r1(d.x), r1(d.z)]; })));
        put('w/x', JSON.stringify(worldBits(state)));
        put('w/g', gameBits(state));
        put('r', JSON.stringify(roster(state)));
        guests.forEach(function (p) { put('m/' + p.slot, ownBits(p)); });
      }
    };
    api.close = function () {
      if (api.closed) return;
      api.closed = true;
      clearInterval(beat);
      listeners.forEach(function (f) { f(); });
      if (ref) { ref.onDisconnect().cancel(); return ref.remove(); }
      return Promise.resolve();
    };

    return claim().then(start).then(function () { return api; });
  };

  // =====================================================================
  // GUEST: shows the host's world, moves its own explorer, sends what it presses
  // =====================================================================
  EH.joinRoom = function (db, code, profile, opts) {
    opts = opts || {};
    var ref = db.ref(ROOT + code), SV = G.firebase.database.ServerValue;
    var myId = profile.id, slot = -1, state = null, me = null;
    var api = { code: code, slot: -1, state: null, hostAlive: true, closed: false, events: [], onStatus: opts.onStatus || function () {}, bytes: 0 };
    var sayHello = null, listeners = [], ac = 0, sendT = 0, lastSent = '', lastTp = 0, prev = null, next = null, lastSnapAt = 0, goneT = 0;
    var offset = 0;

    var ready = db.ref('.info/serverTimeOffset').once('value').then(function (sn) { offset = sn.val() || 0; })
      .then(function () { return ref.child('h').once('value'); })
      .then(function (sn) {
        var h = sn.val();
        if (!h || !h.at || Date.now() + offset - h.at > STALE) throw new Error('nohost');
        return ref.child('p').once('value').then(function (ps) {
          var p = ps.val() || {}, free = -1;
          for (var i = 1; i < (h.max || C.MAX_PLAYERS); i++) {
            if (p[i] && p[i].j && p[i].j.id === myId) { free = i; break; }
            if (!p[i] && free < 0) free = i;
          }
          if (free < 0) throw new Error('full');
          return { h: h, slot: free };
        });
      })
      .then(function (r) {
        slot = api.slot = r.slot;
        // the same forest as the host (it grows from the same seed)
        state = api.state = EH.newState({ seed: r.h.seed, name: profile.name, avatar: profile.avatar });
        me = state.player; me.slot = slot; me.id = myId;
        EH.cleanProgress(profile, me);
        me.x = slot * 1.5; me.z = 3.2;
        state.players = []; state.players[slot] = me;
        state.players[0] = EH.makePlayer({ name: text(r.h.n) }); state.players[0].slot = 0;
        state.flags.hintsOff = true;
        state.bunnies.forEach(function (b) { b.dead = 1; }); state.wolves.forEach(function (w) { w.dead = 1; });
        var mine = ['p/', 'i/', 'q/', 'e/', 'm/'].map(function (k) { return ref.child(k + slot); });
        function hello() {
          lastSent = '';   // send the stick note again too
          mine.forEach(function (m) { m.onDisconnect().remove(); });
          return mine[0].set({ j: profile, at: SV.TIMESTAMP });
        }
        var conn = db.ref('.info/connected'), wasOn = false;
        var onConn = function (sn) {
          if (sn.val() === true) { if (wasOn && api.hostAlive) hello(); wasOn = true; api.onStatus('online'); }
          else if (wasOn) api.onStatus('offline');
        };
        conn.on('value', onConn); listeners.push(function () { conn.off('value', onConn); });
        sayHello = hello;
        return hello();
      })
      .then(function () {
        function on(path, type, fn) { var r = ref.child(path); r.on(type, fn); listeners.push(function () { r.off(type, fn); }); }
        on('h', 'value', function (sn) {
          var alive = !!sn.val();
          // the host had a blip: their clean-up wiped the room, so say hello again
          if (alive && !api.hostAlive && sayHello && !api.closed) sayHello();
          api.hostAlive = alive; if (alive) goneT = 0;
        });
        on('s', 'value', function (sn) { var v = sn.val(); if (typeof v === 'string') { try { gotSnap(JSON.parse(v)); } catch (e) { /* skip a bad one */ } } });
        on('w/c', 'value', function (sn) { var c = sn.val(); if (!c) return; c = clean.camp(c); var k = state.camp; k.ring = c.ring; k.posts = c.posts; k.bench = c.bench; k.store = c.store || k.store; k.lanternPlaced = c.lp; k.outTimer = c.out; });
        on('w/d', 'value', function (sn) { var v = sn.val(); if (typeof v !== 'string') return; try { state.drops = clean.drops(JSON.parse(v)); } catch (e) { /* skip */ } });
        on('w/x', 'value', function (sn) { var v = sn.val(); if (typeof v !== 'string') return; try { applyWorldBits(state, JSON.parse(v)); } catch (e) { /* skip */ } });
        on('w/g', 'value', function (sn) {
          var g = sn.val(); if (!g) return; g = clean.game(g);
          state.day = g.day; state.night = g.night; state.unlocks = g.un || []; state.found.keepsakes = g.fk || []; state.found.lore = g.fl || [];
          if (g.st) state.stats = g.st;
          if (g.won && !state.won) { state.won = true; state.ending = g.end; api.events.push({ type: 'win', ending: g.end }); }
          if (g.over && !state.gameOver) { state.gameOver = g.over; api.events.push({ type: 'gameover', why: g.over }); }
        });
        on('r', 'value', function (sn) {
          var v = sn.val(); if (typeof v !== 'string') return;
          var list; try { list = JSON.parse(v); } catch (e) { return; }
          var seen = {};
          if (!Array.isArray(list)) return;
          list.forEach(function (o) {
            if (!o) return; o = clean.player(o);
            seen[o.slot] = 1;
            if (o.slot === slot) return;
            var p = state.players[o.slot];
            if (!p) { p = state.players[o.slot] = EH.makePlayer({ name: o.n, avatar: o.av }); p.slot = o.slot; p.x = o.slot * 1.5; p.z = 3.2; }
            p.name = o.n; p.avatar = EH.normalizeAvatar(o.av); p.gone = false;
            p.tools.axe = o.tl[0] || 0; p.tools.spear = o.tl[1] || 0; p.tools.pack = o.tl[2] || 1; p.tools.lantern = !!o.tl[3];
          });
          state.players.forEach(function (p, i) { if (p && i !== slot && !seen[i]) p.gone = true; });
        });
        on('m/' + slot, 'value', function (sn) {
          var m = sn.val(); if (!m) return;
          var inv = counts(m.inv); EH.ITEM_KEYS.forEach(function (k) { me.inv[k] = inv[k]; });
          if (m.tools) { var tl = clean.tools(m.tools); for (var k in tl) me.tools[k] = tl[k]; }
          me.torches = int(m.tc); me.torch = num(m.torch); me.hp = num(m.hp); me.food = num(m.food); me.warm = num(m.warm);
          me.ko = m.ko ? 1 : 0; me.down = !!m.down; me.reviveT = num(m.rv) / 10; me.sick = m.sick ? 1 : 0; me.hurt = m.hurt ? 0.3 : 0;
          if (num(m.tp) > lastTp) { lastTp = num(m.tp); me.x = num(m.x) / 10; me.z = num(m.z) / 10; }
          api.gotOwn = true;
        });
        on('e/' + slot, 'child_added', function (sn) {
          var v = sn.val();
          try { JSON.parse(v).forEach(function (e) { api.events.push(e); }); } catch (e) { /* skip */ }
          sn.ref.remove();
        });
        api.onStatus('joined');
        return api;
      });

    function gotSnap(o) {
      var t = now();
      prev = next; next = { o: o, at: t };
      if (prev && t - prev.at > 400) prev = null;   // a long gap: jump, do not slide
      lastSnapAt = t;
      state.t = o.t / 1e5; state.camp.fuel = o.f / 10;
    }

    // place remote things between the last two snapshots (drawn about 1 snapshot late, so it looks smooth)
    function interpolate() {
      if (!next) return;
      var o = next.o, a = 1;
      if (prev) a = Math.min(1, (now() - next.at) / Math.max(30, next.at - prev.at));
      var po = prev ? prev.o : null;
      function find(arr, id) { if (!arr) return null; for (var i = 0; i < arr.length; i++) if (arr[i][0] === id) return arr[i]; return null; }
      o.P.forEach(function (row) {
        var s2 = row[0], p = state.players[s2];
        if (s2 === slot) { me.helped = !!(row[5] & 32); return; }
        if (!p) return;
        var q = find(po && po.P, s2) || row;
        p.x = lerp(q[1], row[1], a) / 10; p.z = lerp(q[2], row[2], a) / 10; p.yaw = lerpAng(q[3] / 100, row[3] / 100, a);
        p.speed = row[4] / 10; var f = row[5];
        p.ko = f & 1 ? 1 : 0; p.down = !!(f & 2); p.torch = f & 4 ? 1 : 0; p.hidden = !!(f & 8); p.sprinting = !!(f & 16);
        p.emote = row[6] || null; p.emoteT = row[6] ? 1 : 0; p.reviveT = row[7] / 10; p.helped = !!(f & 32);
      });
      var seen = {};
      o.B.forEach(function (row) {
        var b = state.bunnies[row[0]]; if (!b) return; seen[row[0]] = 1;
        var q = find(po && po.B, row[0]) || row;
        var nx = lerp(q[1], row[1], a) / 10, nz = lerp(q[2], row[2], a) / 10;
        if (b.dead || dist(nx, nz, b.x, b.z) > 0.02) b.hop = (b.hop + 0.25) % 6.2832;
        b.dead = 0; b.x = nx; b.z = nz; b.yaw = lerpAng(q[3] / 100, row[3] / 100, a);
      });
      state.bunnies.forEach(function (b, i) { if (!seen[i]) b.dead = 1; });
      seen = {};
      o.W.forEach(function (row) {
        var w = state.wolves[row[0]]; if (!w) return; seen[row[0]] = 1;
        var q = find(po && po.W, row[0]) || row;
        w.dead = 0; w.x = lerp(q[1], row[1], a) / 10; w.z = lerp(q[2], row[2], a) / 10; w.yaw = lerpAng(q[3] / 100, row[3] / 100, a); w.moving = row[4] / 10;
      });
      state.wolves.forEach(function (w, i) { if (!seen[i]) w.dead = 1; });
      var g = state.gloam;
      if (o.G) {
        var qg = (po && po.G) || o.G;
        g.active = true; g.x = lerp(qg[0], o.G[0], a) / 10; g.z = lerp(qg[1], o.G[1], a) / 10; g.yaw = lerpAng(qg[2] / 100, o.G[2] / 100, a);
        g.alpha = o.G[3] / 100; g.state = GSTATES[o.G[4]] || 'stalk'; g.near = o.G[5] / 100;
      } else { g.active = false; g.alpha = 0; g.near = 0; }
    }

    // called every frame on the partner's screen
    api.frame = function (it, dt) {
      if (api.closed) return;
      if (!api.hostAlive) { if (!goneT) goneT = now(); if (now() - goneT > 30000) api.ended = 'left'; }   // give a host with a weak signal 30 s (real time) to come back
      if (now() - lastSnapAt > 8000 && lastSnapAt) api.waiting = true; else api.waiting = false;
      state.t += dt / C.CYCLE; if (state.t >= 1) state.t -= 1;
      interpolate();
      it = it || {};
      if (it.tap) ac++;
      if (me.ko <= 0) {
        EH.movePlayer(state, me, it, Math.min(dt, 0.1));
        state.player = me; EH.reveal(state);
      } else { me.speed = 0; me.sprinting = false; }
      // one-time taps go in a list so none get lost
      var e = null;
      ['eat', 'cook', 'torch', 'sling', 'emote', 'craft', 'store', 'trade', 'drop', 'dropN', 'take', 'look'].forEach(function (k) { if (it[k]) { e = e || {}; e[k] = it[k]; } });
      if (e && api.hostAlive) ref.child('q/' + slot).push(e);
      sendT -= dt;
      if (sendT <= 0 && api.hostAlive) {
        sendT = SNAP_DT;
        var v = { x: r1(me.x), z: r1(me.z), y: r2(me.yaw), v: r1(me.speed || 0), st: Math.round(me.stamina),
          f: (me.tired ? 1 : 0) | (me.sprinting ? 2 : 0) | (me.hidden ? 4 : 0) | (me.inFern ? 8 : 0),
          s: it.sprint ? 1 : 0, h: it.hold ? 1 : 0, ac: ac, tp: lastTp };
        var txt = JSON.stringify(v);
        if (txt !== lastSent) { lastSent = txt; ref.child('i/' + slot).set(v); }
      }
      var evs = api.events; api.events = [];
      return evs;
    };
    api.leave = function () {
      if (api.closed) return Promise.resolve();
      api.closed = true;
      listeners.forEach(function (f) { f(); });
      var ps = ['p/', 'i/', 'q/', 'e/', 'm/'].map(function (k) { var r = ref.child(k + slot); r.onDisconnect().cancel(); return r.remove(); });
      return Promise.all(ps);
    };
    return ready;
  };

  // a partner keeps their own sack and tools on their own device
  var PARTNER_KEY = 'emberlight_partner';
  EH.loadPartnerProgress = function () {
    try { var ls = EH.storage(); return JSON.parse((ls && ls.getItem(PARTNER_KEY)) || 'null'); } catch (e) { return null; }
  };
  EH.savePartnerProgress = function (p) {
    try { var ls = EH.storage(); if (ls) ls.setItem(PARTNER_KEY, JSON.stringify(EH.progressOf(p))); return true; } catch (e) { return false; }
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
