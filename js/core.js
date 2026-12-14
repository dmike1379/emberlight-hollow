/* Emberlight Hollow - core.js
   Settings, recipes, seeded random numbers, terrain height, world generation,
   new game state, save and load. No drawing and no page access here, so it
   also runs in Node for tests. */
(function (G) {
  'use strict';
  var EH = G.EH = G.EH || {};

  // ---------- settings ----------
  var C = EH.C = {
    SAVE_KEY: 'emberlight_hollow_v1',
    CHECKPOINT_KEY: 'emberlight_hollow_v1_dusk',
    SAVE_VERSION: 1,
    WORLD_HALF: 120,          // map is -120..120 m in x and z
    PLAY_RADIUS: 112,         // player cannot walk past this
    CYCLE: 540,               // seconds per full day+night
    DAY_END: 0.583,           // t where dusk starts
    DUSK_END: 0.639,          // t where night starts (night counter +1)
    NIGHT_END: 0.972,         // t where dawn starts
    START_T: 0.06,
    NIGHTS_TO_WIN: 10,
    WALK: 4.2, SPRINT: 6.6,
    CAP: 40, CAP_PACK: 80,
    FUEL_PER_WOOD: 10,
    FUEL_BASE_MAX: 100, FUEL_RING_BONUS: 60,
    BURN_DAY: 0.14, BURN_NIGHT: 0.2,
    FIRE_OUT_GRACE: 20,
    TORCH_TIME: 120,
    MAP_N: 64,
    REVEAL_R: 20
  };

  EH.ITEMS = {
    wood: 'Wood', stone: 'Stone', berries: 'Berries', mushroom: 'Mushroom',
    redcap: 'Red Mushroom', meat: 'Raw Meat', cooked: 'Cooked Meat',
    fur: 'Fur', pelt: 'Pelt', shards: 'Sun Shard'
  };
  EH.ITEM_KEYS = ['wood', 'stone', 'berries', 'mushroom', 'redcap', 'meat', 'cooked', 'fur', 'pelt', 'shards'];

  // id, name, cost, kind (tool | camp | torch | lantern), needsFire, description
  EH.RECIPES = [
    { id: 'axe', name: 'Stone Axe', cost: { wood: 3, stone: 2 }, kind: 'tool', desc: 'Chop trees faster. Hit harder.' },
    { id: 'spear', name: 'Spear', cost: { wood: 4, stone: 2 }, kind: 'tool', desc: 'The best way to fight wolves.' },
    { id: 'sling', name: 'Sling', cost: { wood: 2, fur: 2 }, kind: 'tool', desc: 'Throw stones from far away.' },
    { id: 'torch', name: 'Torch', cost: { wood: 2, fur: 1 }, kind: 'torch', desc: 'Light for the dark. The Gloam stays back.' },
    { id: 'cloak', name: 'Pelt Cloak', cost: { pelt: 3 }, kind: 'tool', desc: 'Keeps you warm at night.' },
    { id: 'pack', name: 'Fur Pack', cost: { fur: 4 }, kind: 'tool', desc: 'Carry twice as many things.' },
    { id: 'ring', name: 'Stone Ring', cost: { stone: 8 }, kind: 'camp', needsFire: true, max: 2, desc: 'Makes the fire hold more wood.' },
    { id: 'posts', name: 'Lantern Posts', cost: { wood: 10, stone: 4 }, kind: 'camp', needsFire: true, max: 2, desc: 'Makes the safe ring bigger.' },
    { id: 'chest', name: 'Camp Chest', cost: { wood: 12 }, kind: 'camp', needsFire: true, max: 1, desc: 'Keep things safe at camp.' },
    { id: 'lantern', name: 'Dawn Lantern', cost: { shards: 5, wood: 3 }, kind: 'lantern', needsFire: true, desc: 'Made from 5 Sun Shards. Put it by the fire.' }
  ];

  EH.KEEPSAKES = ['Brass Compass', 'Carved Owl', 'Blue Marble', 'Tin Whistle', 'Silver Button', 'Painted Pebble',
    'Old Iron Key', 'Feather Quill', 'Acorn Locket', 'Glass Bead', 'Wooden Fox', 'Star Map'];

  EH.LORE = [
    'Long ago, a Sun Lantern kept this forest safe. Nights were short.',
    'A storm broke the Lantern into 5 Sun Shards. They were hidden in iron chests.',
    'Then the Gloam came. It is made of smoke and thorns.',
    'The Gloam is scared of fire. A torch makes it back away.',
    'If the Gloam hunts you, hide in ferns. Stand very still.',
    'Feed the fire lots of wood. Big fire, big safe ring.',
    'Find all 5 Shards. Make the Dawn Lantern. Put it by the fire.'
  ];


  // ---------- avatar (a plain object of option ids and hex colors, ready for Firebase later) ----------
  function opts(list) { return list.map(function (x) { return { id: x[0], name: x[1] }; }); }
  var FUN = ['#d9534f', '#f08a24', '#f2c12e', '#5cb85c', '#2bb3a3', '#3b82f6', '#8b5cf6', '#e75ea8', '#f4f1e8', '#6b4a2e', '#3a3f4a', '#1f6f4a'];
  EH.AVATAR = {
    skin: { label: 'Skin', colors: ['#ffe0c7', '#f6caa0', '#e8b58b', '#d39a6a', '#b57a4e', '#8d5a36', '#6b4226', '#4a2c18'] },
    eyes: { label: 'Eyes', options: opts([['dots', 'Dots'], ['big', 'Big'], ['happy', 'Happy'], ['sleepy', 'Sleepy'], ['wink', 'Wink'], ['sparkle', 'Sparkle']]) },
    eyeColor: { label: 'Eye color', colors: ['#5a3a22', '#3b82f6', '#3f9d5a', '#9a7b3c', '#8b5cf6', '#2b2b2b'] },
    facePaint: { label: 'Face', options: opts([['none', 'Plain'], ['freckles', 'Freckles'], ['blush', 'Rosy cheeks'], ['whiskers', 'Whiskers'], ['stripes', 'Brave stripes'], ['star', 'Star'], ['leaf', 'Leaf']]) },
    hair: { label: 'Hair', options: opts([['short', 'Short'], ['long', 'Long'], ['ponytail', 'Ponytail'], ['braids', 'Braids'], ['bun', 'Bun'], ['curly', 'Curly'], ['pigtails', 'Pigtails'], ['buzz', 'Buzz'], ['none', 'None']]) },
    hairColor: { label: 'Hair color', colors: ['#2a1a10', '#5a3418', '#8a5a2b', '#c98b3c', '#e8c46a', '#b23a1e', '#e8e3d8', '#e75ea8', '#2bb3a3', '#8b5cf6', '#3b82f6'] },
    hat: { label: 'Hat', options: opts([['none', 'No hat'], ['beanie', 'Beanie'], ['ranger', 'Ranger hat'], ['foxhood', 'Fox-ear hood'], ['bearhood', 'Bear-ear hood'], ['cap', 'Cap'], ['leafcrown', 'Leaf crown'], ['mushroom', 'Mushroom hat'], ['feather', 'Feather band']]) },
    hatColor: { label: 'Hat color', colors: FUN },
    outfit: { label: 'Outfit', options: opts([['parka', 'Puffy parka'], ['flannel', 'Flannel'], ['vest', 'Explorer vest'], ['raincoat', 'Raincoat'], ['overalls', 'Overalls'], ['tunic', 'Ranger tunic']]) },
    outfitColor: { label: 'Outfit color', colors: FUN },
    pantsColor: { label: 'Pants color', colors: ['#3a2e24', '#2e3a52', '#4a4f2e', '#5a5a5a', '#7a2e2e', '#2b2b2b', '#8b5cf6', '#e75ea8'] },
    backpack: { label: 'Backpack', options: opts([['none', 'None'], ['daypack', 'Daypack'], ['hiking', 'Hiking pack'], ['satchel', 'Satchel'], ['acorn', 'Acorn pack']]) },
    packColor: { label: 'Pack color', colors: FUN },
    scarf: { label: 'Neck', options: opts([['none', 'None'], ['scarf', 'Scarf'], ['bandana', 'Bandana']]) },
    scarfColor: { label: 'Neck color', colors: FUN },
    boots: { label: 'Boots', options: opts([['hiking', 'Hiking boots'], ['sneakers', 'Sneakers'], ['rain', 'Rain boots'], ['fuzzy', 'Fuzzy boots']]) },
    bootsColor: { label: 'Boots color', colors: ['#5a3a22', '#2b2b2b', '#f2c12e', '#d9534f', '#3b82f6', '#e75ea8', '#f4f1e8', '#5cb85c'] },
    glasses: { label: 'Glasses', options: opts([['none', 'None'], ['round', 'Round'], ['star', 'Star'], ['goggles', 'Goggles'], ['shades', 'Shades']]) },
    emote: { label: 'Favorite move', options: opts([['wave', 'Wave'], ['cheer', 'Cheer'], ['dance', 'Dance'], ['bow', 'Bow']]) }
  };
  EH.AVATAR_KEYS = Object.keys(EH.AVATAR);
  EH.defaultAvatar = function (color) {
    return { skin: '#e8b58b', eyes: 'dots', eyeColor: '#5a3a22', facePaint: 'none', hair: 'ponytail', hairColor: '#5a3418',
      hat: 'beanie', hatColor: '#f2c12e', outfit: 'parka', outfitColor: color || '#d9534f', pantsColor: '#2e3a52',
      backpack: 'daypack', packColor: '#5cb85c', scarf: 'scarf', scarfColor: '#f2c12e', boots: 'hiking', bootsColor: '#5a3a22',
      glasses: 'none', emote: 'wave' };
  };
  EH.randomAvatar = function (rand) {
    rand = rand || Math.random;
    var a = {};
    EH.AVATAR_KEYS.forEach(function (k) {
      var d = EH.AVATAR[k], list = d.colors || d.options;
      var pick = list[Math.floor(rand() * list.length)];
      a[k] = d.colors ? pick : pick.id;
    });
    if (rand() < 0.4) a.glasses = 'none';
    if (rand() < 0.3) a.facePaint = 'none';
    return a;
  };
  // fill gaps and drop unknown values, so old or odd saves always draw
  EH.normalizeAvatar = function (a, color) {
    var d = EH.defaultAvatar(color), out = {};
    a = a || {};
    EH.AVATAR_KEYS.forEach(function (k) {
      var def = EH.AVATAR[k], v = a[k];
      var ok = def.colors ? (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v))
        : def.options.some(function (o) { return o.id === v; });
      out[k] = ok ? v : d[k];
    });
    return out;
  };

  // ---------- random numbers ----------
  EH.rng = function (seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  function hash2(ix, iz, seed) {
    var h = (ix * 374761393 + iz * 668265263 + seed * 2147483647) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h = h ^ (h >>> 16);
    return (h >>> 0) / 4294967296;
  }
  function smooth(t) { return t * t * (3 - 2 * t); }
  function vnoise(x, z, seed) {
    var ix = Math.floor(x), iz = Math.floor(z);
    var fx = smooth(x - ix), fz = smooth(z - iz);
    var a = hash2(ix, iz, seed), b = hash2(ix + 1, iz, seed);
    var c = hash2(ix, iz + 1, seed), d = hash2(ix + 1, iz + 1, seed);
    return (a + (b - a) * fx) + ((c + (d - c) * fx) - (a + (b - a) * fx)) * fz;
  }
  EH.noise = vnoise;

  EH.clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
  EH.dist = function (ax, az, bx, bz) { var dx = ax - bx, dz = az - bz; return Math.sqrt(dx * dx + dz * dz); };
  EH.smoothstep = function (a, b, v) { var t = EH.clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  // ---------- terrain ----------
  EH.heightAt = function (seed, x, z) {
    var h = (vnoise(x / 38, z / 38, seed) - 0.5) * 5.0 + (vnoise(x / 12, z / 12, seed + 7) - 0.5) * 1.2;
    var r = Math.sqrt(x * x + z * z);
    var flat = EH.smoothstep(9, 26, r);           // camp hollow is flat and a bit lower
    h = h * flat - (1 - flat) * 0.6;
    if (r > 100) h += (r - 100) * 0.35;           // hills at the edge of the map
    return h;
  };

  // ---------- world generation ----------
  // spacing check uses an 8 m grid so placing about 1300 things stays fast
  function Taken() { this.cells = {}; }
  Taken.prototype.key = function (cx, cz) { return cx + ',' + cz; };
  Taken.prototype.push = function (p) {
    var k = this.key(Math.floor(p.x / 8), Math.floor(p.z / 8));
    (this.cells[k] = this.cells[k] || []).push(p);
  };
  Taken.prototype.free = function (x, z, spacing) {
    var cx = Math.floor(x / 8), cz = Math.floor(z / 8);
    for (var i = -1; i <= 1; i++) for (var j = -1; j <= 1; j++) {
      var list = this.cells[this.key(cx + i, cz + j)];
      if (!list) continue;
      for (var n = 0; n < list.length; n++) {
        var t = list[n], need = Math.max(spacing, t.s || 0);
        if (EH.dist(t.x, t.z, x, z) < need) return false;
      }
    }
    return true;
  };
  function placer(rng, minR, maxR, taken, spacing) {
    for (var tries = 0; tries < 60; tries++) {
      var a = rng() * Math.PI * 2;
      var r = minR + Math.sqrt(rng()) * (maxR - minR);
      var x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (taken.free(x, z, spacing)) { var p = { x: x, z: z, s: spacing }; taken.push(p); return p; }
    }
    return null;
  }

  EH.generateWorld = function (seed) {
    var rng = EH.rng(seed);
    var taken = new Taken();
    var w = {
      trees: [], boulders: [], sticks: [], stonePiles: [], bushes: [], mushrooms: [], ferns: [],
      chests: [], shardChests: [], stones: [], keepsakes: [], dens: []
    };
    var i, p, a, r;
    // fixed specials first so they get good spots
    var shardBase = rng() * Math.PI * 2;
    for (i = 0; i < 5; i++) {
      a = shardBase + i * (Math.PI * 2 / 5) + (rng() - 0.5) * 0.5;
      r = 72 + rng() * 26;
      p = { x: Math.cos(a) * r, z: Math.sin(a) * r, s: 6 };
      taken.push(p);
      w.shardChests.push({ x: p.x, z: p.z, opened: false, idx: i });
    }
    for (i = 0; i < 7; i++) {
      p = placer(rng, 24, 70, taken, 6);
      if (p) w.stones.push({ x: p.x, z: p.z, read: false, idx: i });
    }
    for (i = 0; i < 4; i++) {
      a = shardBase + 0.6 + i * (Math.PI / 2) + (rng() - 0.5) * 0.4;
      r = 58 + rng() * 34;
      p = { x: Math.cos(a) * r, z: Math.sin(a) * r, s: 8 };
      taken.push(p);
      w.dens.push({ x: p.x, z: p.z });
    }
    for (i = 0; i < 16; i++) {
      p = placer(rng, 20, 104, taken, 5);
      if (p) w.chests.push({ x: p.x, z: p.z, opened: false, yaw: rng() * 6.28 });
    }
    for (i = 0; i < EH.KEEPSAKES.length; i++) {
      p = placer(rng, 16, 106, taken, 4);
      if (p) w.keepsakes.push({ x: p.x, z: p.z, found: false, idx: i });
    }
    for (i = 0; i < 30; i++) {
      p = placer(rng, 16, 106, taken, 4);
      if (p) w.ferns.push({ x: p.x, z: p.z, r: 2.4 });
    }
    for (i = 0; i < 48; i++) {
      p = placer(rng, 14, 106, taken, 3);
      if (p) w.bushes.push({ x: p.x, z: p.z, berries: 3, regrow: 0 });
    }
    for (i = 0; i < 64; i++) {
      p = placer(rng, 12, 106, taken, 1.5);
      if (p) w.mushrooms.push({ x: p.x, z: p.z, red: rng() < 0.3, taken: 0 });
    }
    for (i = 0; i < 80; i++) {
      p = placer(rng, 9, 106, taken, 1.5);
      if (p) w.sticks.push({ x: p.x, z: p.z, yaw: rng() * 6.28, taken: 0 });
    }
    for (i = 0; i < 44; i++) {
      p = placer(rng, 12, 106, taken, 2);
      if (p) w.stonePiles.push({ x: p.x, z: p.z, taken: 0 });
    }
    for (i = 0; i < 70; i++) {
      p = placer(rng, 16, 112, taken, 3);
      if (p) w.boulders.push({ x: p.x, z: p.z, r: 0.8 + rng() * 1.3, yaw: rng() * 6.28 });
    }
    // trees last: denser further out, a few paths stay open because of spacing
    for (i = 0; i < 900; i++) {
      p = placer(rng, 15, 118, taken, 2.6);
      if (!p) continue;
      var rr = Math.sqrt(p.x * p.x + p.z * p.z);
      var roll = rng();
      var type = roll < 0.55 ? 0 : (roll < 0.8 ? 1 : 2);
      w.trees.push({ x: p.x, z: p.z, type: type, s: 0.8 + rng() * 0.6 + (rr > 60 ? 0.2 : 0), yaw: rng() * 6.28, hp: 4, down: 0 });
    }
    return w;
  };

  EH.makeAnimals = function (world, seed) {
    var rng = EH.rng(seed + 99);
    var bunnies = [], wolves = [], i, j;
    for (i = 0; i < 20; i++) {
      var a = rng() * 6.28, r = 20 + rng() * 80;
      bunnies.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, hx: Math.cos(a) * r, hz: Math.sin(a) * r, hp: 6, state: 'roam', timer: rng() * 3, tx: 0, tz: 0, yaw: 0, dead: 0, hop: 0 });
    }
    for (i = 0; i < world.dens.length; i++) {
      var d = world.dens[i];
      for (j = 0; j < 3; j++) {
        wolves.push({ x: d.x + (rng() - 0.5) * 6, z: d.z + (rng() - 0.5) * 6, den: i, hp: 40, state: 'roam', timer: rng() * 3, tx: d.x, tz: d.z, yaw: 0, bite: 0, dead: 0 });
      }
    }
    return { bunnies: bunnies, wolves: wolves };
  };

  EH.newState = function (opts) {
    opts = opts || {};
    var seed = (opts.seed != null ? opts.seed : Math.floor(Math.random() * 1e9)) >>> 0;
    var world = EH.generateWorld(seed);
    var an = EH.makeAnimals(world, seed);
    var inv = {};
    EH.ITEM_KEYS.forEach(function (k) { inv[k] = 0; });
    var store = {};
    EH.ITEM_KEYS.forEach(function (k) { store[k] = 0; });
    var explored = [];
    for (var i = 0; i < C.MAP_N * C.MAP_N; i++) explored.push(0);
    return {
      version: C.SAVE_VERSION,
      seed: seed,
      created: Date.now(),
      t: C.START_T,
      day: 1,
      night: 0,
      playTime: 0,
      player: {
        name: (opts.name || 'Explorer').slice(0, 14),
        avatar: EH.normalizeAvatar(opts.avatar, opts.color),
        color: (opts.avatar && opts.avatar.outfitColor) || opts.color || '#d9534f',
        emote: null, emoteT: 0,
        x: 0, z: 5, yaw: Math.PI, speed: 0,
        hp: 100, food: 90, warm: 100,
        inv: inv, tools: { axe: false, spear: false, sling: false, cloak: false, pack: false, lantern: false },
        torches: 0, torch: 0,
        atkCd: 0, ko: 0, still: 0, hidden: false, sick: 0, hurt: 0
      },
      camp: { fuel: 60, ring: 0, posts: 0, chest: false, store: store, lanternPlaced: false, outTimer: 0 },
      world: world,
      bunnies: an.bunnies,
      wolves: an.wolves,
      gloam: { active: false, x: 0, z: -60, yaw: 0, state: 'gone', timer: 0, seen: 0, alpha: 0 },
      explored: explored,
      found: { keepsakes: [], lore: [] },
      stats: { wood: 0, bunnies: 0, wolves: 0, chests: 0, kos: 0, meals: 0, dist: 0 },
      flags: {},
      gameOver: null,
      won: false,
      ending: null,
      events: []
    };
  };

  // ---------- save and load (plain JSON object) ----------
  EH.serialize = function (state) {
    var copy = {};
    for (var k in state) if (Object.prototype.hasOwnProperty.call(state, k) && k !== 'events') copy[k] = state[k];
    copy.savedAt = Date.now();
    return JSON.stringify(copy);
  };
  EH.deserialize = function (text) {
    try {
      var s = JSON.parse(text);
      if (!s || s.version !== C.SAVE_VERSION || !s.player || !s.world) return null;
      s.player.avatar = EH.normalizeAvatar(s.player.avatar, s.player.color);
      s.events = [];
      return s;
    } catch (e) { return null; }
  };
  EH.storage = function () {
    try { if (typeof localStorage !== 'undefined') return localStorage; } catch (e) { /* blocked */ }
    return null;
  };
  EH.save = function (state, key) {
    var ls = EH.storage(); if (!ls) return false;
    try { ls.setItem(key || C.SAVE_KEY, EH.serialize(state)); return true; } catch (e) { return false; }
  };
  EH.load = function (key) {
    var ls = EH.storage(); if (!ls) return null;
    var txt = null;
    try { txt = ls.getItem(key || C.SAVE_KEY); } catch (e) { return null; }
    return txt ? EH.deserialize(txt) : null;
  };
  EH.clearSave = function () {
    var ls = EH.storage(); if (!ls) return;
    try { ls.removeItem(C.SAVE_KEY); ls.removeItem(C.CHECKPOINT_KEY); } catch (e) { /* ignore */ }
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = EH;
})(typeof globalThis !== 'undefined' ? globalThis : this);
