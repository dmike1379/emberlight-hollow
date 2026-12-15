/* Emberlight Hollow - sim.js
   All game rules. EH.step(state, intents, dt) changes the state object only.
   No Babylon, no page. Events for sound and pictures go to state.events. */
(function (G) {
  'use strict';
  var EH = G.EH = G.EH || {};
  var C = EH.C;
  var dist = EH.dist, clamp = EH.clamp;

  function ev(s, type, data) { var e = data || {}; e.type = type; s.events.push(e); }

  // ---------- helpers other files use too ----------
  EH.isNight = function (s) { return s.t >= C.DUSK_END && s.t < C.NIGHT_END; };
  EH.phase = function (s) {
    if (s.t < C.DAY_END) return 'day';
    if (s.t < C.DUSK_END) return 'dusk';
    if (s.t < C.NIGHT_END) return 'night';
    return 'dawn';
  };
  EH.fuelMax = function (s) { return C.FUEL_BASE_MAX + s.camp.ring * C.FUEL_RING_BONUS; };
  EH.safeRadius = function (s) {
    if (s.camp.fuel <= 0) return 0;
    return 3.5 + 9 * clamp(s.camp.fuel / 100, 0, 1.6) + s.camp.posts * 4 + (s.camp.lanternPlaced ? 3 : 0);
  };
  EH.carried = function (s) {
    var n = 0, inv = s.player.inv;
    for (var k in inv) if (k !== 'shards') n += inv[k];
    return n;
  };
  EH.capacity = function (s) { return EH.SACK_CAP[Math.min(3, s.player.tools.pack || 1)]; };
  EH.canAfford = function (s, cost) {
    for (var k in cost) if ((s.player.inv[k] || 0) < cost[k]) return false;
    return true;
  };
  EH.recipeState = function (s, r) {
    // returns 'ok' | 'owned' | 'max' | 'needbench' | 'needbetter' | 'missing'
    var p = s.player;
    r = EH.recipeView(s, r);
    if (r.kind === 'tier' && r.level >= r.max) return 'max';
    if (r.kind === 'tool' && p.tools[r.id]) return 'owned';
    if (r.kind === 'lantern' && (p.tools.lantern || s.camp.lanternPlaced)) return 'owned';
    if (r.kind === 'camp') {
      var lvl = r.id === 'chest' ? (s.camp.chest ? 1 : 0) : s.camp[r.id];
      if (lvl >= r.max) return 'max';
    }
    if (r.kind !== 'torch') {
      if (dist(p.x, p.z, EH.BENCH.x, EH.BENCH.z) > C.BENCH_REACH) return 'needbench';
      if ((s.camp.bench || 1) < (r.bench || 1)) return 'needbetter';
    }
    if (!EH.canAfford(s, r.cost)) return 'missing';
    return 'ok';
  };

  // ---------- things lying on the ground (v3) ----------
  // Logs, meat, fur, pelts and chest treasure fall on the ground. Pick them up with ACT.
  EH.dropItem = function (s, key, n, x, z) {
    if (!n) return null;
    for (var i = 0; i < s.drops.length; i++) {
      var d = s.drops[i];
      if (d.item === key && dist(d.x, d.z, x, z) < 1.2) { d.n += n; return d; }
    }
    var nd = { id: s.nextDrop++, item: key, n: n, x: x, z: z };
    s.drops.push(nd);
    if (s.drops.length > C.MAX_DROPS) s.drops.shift();
    return nd;
  };
  function scatter(s, items, x, z) {
    var k = 0;
    for (var key in items) {
      var a = k * 2.1 + 0.4, r = 0.8 + (k % 2) * 0.4;
      EH.dropItem(s, key, items[key], x + Math.cos(a) * r, z + Math.sin(a) * r); k++;
    }
  }
  function pickDrop(s, d) {
    var got = addItem(s, d.item, d.n, true);
    if (!got) return;
    d.n -= got;
    if (d.n <= 0) s.drops.splice(s.drops.indexOf(d), 1);
    ev(s, 'pickup', { item: d.item, n: got });
    ev(s, 'toast', { text: '+' + got + ' ' + EH.ITEMS[d.item] + (d.n > 0 ? '. Your sack is full!' : '') });
  }
  // put things from the sack on the ground, or in the Camp Box when standing by it
  function dropFromSack(s, key, n) {
    var p = s.player;
    if (key === 'shards' || !p.inv[key]) return;
    n = Math.min(n || p.inv[key], p.inv[key]);
    p.inv[key] -= n;
    if (dist(p.x, p.z, EH.BOX.x, EH.BOX.z) < C.BOX_REACH) { s.camp.store[key] += n; ev(s, 'store'); ev(s, 'toast', { text: 'Put ' + n + ' ' + EH.ITEMS[key] + ' in the Camp Box.' }); }
    else { EH.dropItem(s, key, n, p.x + Math.sin(p.yaw) * 1.1, p.z + Math.cos(p.yaw) * 1.1); ev(s, 'drop'); }
  }
  function takeFromBox(s, key) {
    var p = s.player;
    if (dist(p.x, p.z, EH.BOX.x, EH.BOX.z) > C.BOX_REACH) { ev(s, 'toast', { text: 'Go to the Camp Box at the fire.' }); return; }
    var room = EH.capacity(s) - EH.carried(s), n = Math.min(room, s.camp.store[key] || 0);
    if (room <= 0) { ev(s, 'toast', { text: 'Your sack is full!' }); return; }
    if (n <= 0) return;
    s.camp.store[key] -= n; p.inv[key] += n; ev(s, 'pickup', { item: key, n: n });
  }
  // Bramble's trades
  EH.canTrade = function (s, t) {
    if (dist(s.player.x, s.player.z, s.world.trader.x, s.world.trader.z) > C.TRADER_REACH) return 'far';
    if (t.get.unlock && s.unlocks.indexOf(t.get.unlock) >= 0) return 'owned';
    return EH.canAfford(s, t.give) ? 'ok' : 'missing';
  };
  function trade(s, id) {
    var t = null;
    EH.TRADES.forEach(function (x) { if (x.id === id) t = x; });
    if (!t) return;
    var st = EH.canTrade(s, t), p = s.player;
    if (st !== 'ok') { ev(s, 'toast', { text: { far: 'Go see Bramble to trade.', owned: 'You have that already.', missing: 'You need more stuff.' }[st] }); ev(s, 'deny'); return; }
    var k;
    for (k in t.give) p.inv[k] -= t.give[k];
    for (k in t.get) {
      if (k === 'unlock') s.unlocks.push(t.get.unlock);
      else if (k === 'torches') p.torches += t.get[k];
      else if (!addItem(s, k, t.get[k], true)) EH.dropItem(s, k, t.get[k], p.x, p.z);
    }
    s.stats.trades = (s.stats.trades || 0) + 1;
    ev(s, 'trade', { id: id }); ev(s, 'toast', { text: 'Thank you! Happy trading!' });
  }

  function addItem(s, key, n, quiet) {
    var p = s.player;
    if (key !== 'shards') {
      var room = EH.capacity(s) - EH.carried(s);
      if (room <= 0) { ev(s, 'toast', { text: 'Your bag is full!' }); return 0; }
      n = Math.min(n, room);
    }
    p.inv[key] = (p.inv[key] || 0) + n;
    if (!quiet) ev(s, 'pickup', { item: key, n: n });
    return n;
  }

  // ---------- obstacle grid (built once per world, not saved) ----------
  function grid(s) {
    if (s._grid && s._gridSeed === s.seed) return s._grid;
    var g = {};
    function put(o) {
      var k = Math.floor(o.x / 8) + ',' + Math.floor(o.z / 8);
      (g[k] = g[k] || []).push(o);
    }
    s.world.trees.forEach(function (t) { put({ x: t.x, z: t.z, r: 0.35 * t.s + 0.15, tree: t }); });
    s.world.boulders.forEach(function (b) { put({ x: b.x, z: b.z, r: b.r * 0.9 }); });
    s.world.chests.forEach(function (c) { put({ x: c.x, z: c.z, r: 0.6 }); });
    s.world.shardChests.forEach(function (c) { put({ x: c.x, z: c.z, r: 0.7 }); });
    s.world.stones.forEach(function (c) { put({ x: c.x, z: c.z, r: 0.6 }); });
    put({ x: 0, z: 0, r: 1.1 });
    Object.defineProperty(s, '_grid', { value: g, writable: true, enumerable: false, configurable: true });
    Object.defineProperty(s, '_gridSeed', { value: s.seed, writable: true, enumerable: false, configurable: true });
    return g;
  }
  function collide(s, o, rad) {
    var g = grid(s);
    var cx = Math.floor(o.x / 8), cz = Math.floor(o.z / 8);
    for (var i = -1; i <= 1; i++) for (var j = -1; j <= 1; j++) {
      var list = g[(cx + i) + ',' + (cz + j)];
      if (!list) continue;
      for (var n = 0; n < list.length; n++) {
        var b = list[n];
        if (b.tree && b.tree.down > 0) continue;
        var dx = o.x - b.x, dz = o.z - b.z, d = Math.sqrt(dx * dx + dz * dz), need = b.r + rad;
        if (d < need && d > 0.0001) { o.x = b.x + dx / d * need; o.z = b.z + dz / d * need; }
      }
    }
    var r = Math.sqrt(o.x * o.x + o.z * o.z);
    if (r > C.PLAY_RADIUS) { o.x *= C.PLAY_RADIUS / r; o.z *= C.PLAY_RADIUS / r; }
  }
  EH.collide = collide;

  // ---------- what is near the player (prompt and action) ----------
  EH.findTarget = function (s) {
    var p = s.player, w = s.world, best = null, bd = 99;
    function consider(kind, o, reach, label) {
      var d = dist(p.x, p.z, o.x, o.z);
      if (d < reach && d < bd) { bd = d; best = { kind: kind, o: o, label: label, d: d }; }
    }
    var i, o;
    // fire first when close
    var df = dist(p.x, p.z, 0, 0);
    if (df < 3.2) {
      var label = s.camp.fuel <= 0 ? 'Light the fire (3 wood)' : 'Feed the fire';
      if (s.player.tools.lantern && !s.camp.lanternPlaced) label = 'Put the Lantern here';
      best = { kind: 'fire', o: null, label: label, d: df }; bd = df - 1.2;
    }
    for (i = 0; i < s.bunnies.length; i++) { o = s.bunnies[i]; if (!o.dead) consider('bunny', o, 2.4, 'Catch the bunny'); }
    for (i = 0; i < s.wolves.length; i++) { o = s.wolves[i]; if (!o.dead) consider('wolf', o, 2.6, 'Hit the wolf'); }
    if (best && (best.kind === 'bunny' || best.kind === 'wolf')) return best;
    for (i = 0; i < s.drops.length; i++) { o = s.drops[i]; consider('drop', o, 2.0, 'Pick up ' + o.n + ' ' + EH.ITEMS[o.item]); }
    consider('bench', EH.BENCH, 2.4, 'Use the bench');
    consider('box', EH.BOX, 2.2, 'Open the Camp Box');
    consider('trader', s.world.trader, 3.0, 'Trade with Bramble');
    for (i = 0; i < w.sticks.length; i++) { o = w.sticks[i]; if (!o.taken) consider('stick', o, 1.9, 'Pick up stick'); }
    for (i = 0; i < w.stonePiles.length; i++) { o = w.stonePiles[i]; if (!o.taken) consider('stones', o, 2.0, 'Pick up stones'); }
    for (i = 0; i < w.bushes.length; i++) { o = w.bushes[i]; if (o.berries > 0) consider('bush', o, 2.2, 'Pick berries'); }
    for (i = 0; i < w.mushrooms.length; i++) { o = w.mushrooms[i]; if (!o.taken) consider('mushroom', o, 1.8, o.red ? 'Pick red mushroom' : 'Pick mushroom'); }
    for (i = 0; i < w.chests.length; i++) { o = w.chests[i]; if (!o.opened) consider('chest', o, 2.3, 'Open chest'); }
    for (i = 0; i < w.shardChests.length; i++) { o = w.shardChests[i]; if (!o.opened) consider('shardchest', o, 2.5, 'Open iron chest'); }
    for (i = 0; i < w.stones.length; i++) { o = w.stones[i]; consider('stone', o, 2.5, o.read ? 'Read the stone again' : 'Read the stone'); }
    for (i = 0; i < w.keepsakes.length; i++) { o = w.keepsakes[i]; if (!o.found) consider('keepsake', o, 1.9, 'Pick up the shiny thing'); }
    if (!best) {
      var g = grid(s), cx = Math.floor(p.x / 8), cz = Math.floor(p.z / 8);
      for (var a = -1; a <= 1; a++) for (var b = -1; b <= 1; b++) {
        var list = g[(cx + a) + ',' + (cz + b)]; if (!list) continue;
        for (var n = 0; n < list.length; n++) if (list[n].tree && !list[n].tree.down) consider('tree', list[n].tree, 1.6 + list[n].r, 'Chop tree');
      }
    }
    return best;
  };

  function weaponDamage(p) { return p.tools.spear ? EH.TIER_POWER.spear[p.tools.spear] : (p.tools.axe ? 13 : 7); }

  function hitAnimal(s, kind, a, dmg) {
    a.hp -= dmg;
    ev(s, 'hit', { x: a.x, z: a.z, kind: kind });
    if (kind === 'wolf') { a.state = a.hp < 12 ? 'flee' : 'chase'; a.timer = 2.5; }
    else { a.state = 'flee'; a.timer = 2; }
    if (a.hp <= 0) {
      if (kind === 'bunny') {
        a.dead = 90; s.stats.bunnies++;
        scatter(s, { meat: 1, fur: 1 }, a.x, a.z);
        ev(s, 'toast', { text: 'Got it! Pick up the meat and fur.' });
      } else {
        a.dead = 240; s.stats.wolves++;
        var loot = { meat: 2, pelt: 1 };
        if (Math.random() < C.SILVER_CHANCE) loot.silver = 1;
        scatter(s, loot, a.x, a.z);
        ev(s, 'toast', { text: loot.silver ? 'A Silver Pelt! Pick it up.' : 'The wolf ran off. Pick up the pelt.' });
        ev(s, 'wolfdie', { x: a.x, z: a.z });
      }
    }
  }

  // chest treasure (v3): returned as a list; it lands on the ground around the chest
  function rollLoot(s) {
    var r = Math.random(), got = {};
    got.wood = 2 + Math.floor(Math.random() * 3);
    if (r < 0.5) got.stone = 2 + Math.floor(Math.random() * 2);
    if (r > 0.3) got.cooked = 1 + Math.floor(Math.random() * 2);
    if (Math.random() < 0.45) got.fur = 1 + Math.floor(Math.random() * 2);
    if (Math.random() < 0.3) got.pelt = 1;
    if (Math.random() < 0.6) got.iron = 1 + (Math.random() < 0.3 ? 1 : 0);
    if (Math.random() < 0.35) s.player.torches++;
    return got;
  }

  function doAction(s) {
    var p = s.player;
    if (p.atkCd > 0) return;
    var tg = EH.findTarget(s);
    p.atkCd = 0.45;
    if (!tg) { ev(s, 'swing'); return; }
    var o = tg.o, k = tg.kind;
    if (k === 'bunny' || k === 'wolf') {
      p.yaw = Math.atan2(o.x - p.x, o.z - p.z);
      ev(s, 'swing');
      hitAnimal(s, k, o, weaponDamage(p));
      return;
    }
    p.yaw = o ? Math.atan2(o.x - p.x, o.z - p.z) : p.yaw;
    switch (k) {
      case 'fire':
        if (p.tools.lantern && !s.camp.lanternPlaced) {
          p.tools.lantern = false; s.camp.lanternPlaced = true;
          ev(s, 'lantern'); ev(s, 'toast', { text: 'The Dawn Lantern glows by the fire!', long: true });
        } else if (s.camp.fuel <= 0) {
          if (p.inv.wood >= 3) { p.inv.wood -= 3; s.camp.fuel = 25; ev(s, 'relight'); ev(s, 'toast', { text: 'The fire is lit again!' }); }
          else ev(s, 'toast', { text: 'You need 3 wood to light the fire.' });
        } else if (p.inv.wood > 0) {
          var mx = EH.fuelMax(s);
          if (s.camp.fuel >= mx - 1) { ev(s, 'toast', { text: 'The fire is full!' }); }
          else { s.flags.fed = 1; p.inv.wood--; s.camp.fuel = Math.min(mx, s.camp.fuel + C.FUEL_PER_WOOD); ev(s, 'feed'); p.atkCd = 0.22; }
        } else ev(s, 'toast', { text: 'You have no wood. Chop a tree!' });
        break;
      case 'tree':
        var tc = EH.treeClass(o);
        if ((p.tools.axe || 0) < tc + 1 && tc > 0) {
          ev(s, 'toast', { text: tc === 1 ? 'This tree is big. You need a Good Axe.' : 'This tree is giant! You need a Strong Axe.' });
          ev(s, 'deny'); p.atkCd = 0.6; break;
        }
        ev(s, 'chop', { x: o.x, z: o.z });
        o.hp -= EH.TIER_POWER.axe[p.tools.axe || 0];
        if (o.hp <= 0) {
          o.down = 2 * C.CYCLE; o.hp = EH.treeHp(o);
          var lw = EH.treeWood(o); s.stats.wood += lw;
          EH.dropItem(s, 'wood', lw, o.x + Math.sin(p.yaw) * 0.6, o.z + Math.cos(p.yaw) * 0.6);
          ev(s, 'treefall', { x: o.x, z: o.z, tree: o });
          ev(s, 'toast', { text: 'Timber! Pick up the ' + lw + ' logs.' });
        }
        break;
      case 'stick':
        if (addItem(s, 'wood', 1)) { o.taken = C.CYCLE; s.stats.wood++; }
        break;
      case 'stones':
        if (addItem(s, 'stone', 2)) o.taken = 2 * C.CYCLE;
        break;
      case 'bush':
        var got = addItem(s, 'berries', o.berries);
        if (got) { o.berries -= got; if (o.berries <= 0) o.regrow = C.CYCLE; }
        break;
      case 'mushroom':
        if (addItem(s, o.red ? 'redcap' : 'mushroom', 1)) {
          o.taken = C.CYCLE;
        }
        break;
      case 'chest':
        o.opened = true; s.stats.chests++;
        ev(s, 'chest', { x: o.x, z: o.z });
        scatter(s, rollLoot(s), o.x, o.z);
        ev(s, 'toast', { text: 'The chest is open! Pick up the treasure.', long: true });
        break;
      case 'shardchest':
        o.opened = true; s.stats.chests++;
        p.inv.shards++;
        EH.dropItem(s, 'iron', 1, o.x + 1, o.z);
        ev(s, 'shard', { x: o.x, z: o.z });
        ev(s, 'toast', { text: 'A Sun Shard! (' + p.inv.shards + ' of 5)', long: true });
        if (p.inv.shards >= 5) ev(s, 'toast', { text: 'All 5 Shards! Make the Dawn Lantern.', long: true });
        break;
      case 'stone':
        if (!o.read) { o.read = true; s.found.lore.push(o.idx); }
        ev(s, 'lore', { idx: o.idx, text: EH.LORE[o.idx] }); p.atkCd = 1.5;
        break;
      case 'drop': pickDrop(s, o); break;
      case 'bench': ev(s, 'openCraft'); break;
      case 'box': ev(s, 'openSack'); break;
      case 'trader': ev(s, 'openTrade'); break;
      case 'keepsake':
        o.found = true; s.found.keepsakes.push(o.idx);
        ev(s, 'keepsake', { idx: o.idx, name: EH.KEEPSAKES[o.idx] });
        ev(s, 'toast', { text: 'You found: ' + EH.KEEPSAKES[o.idx] + ' (' + s.found.keepsakes.length + ' of ' + EH.KEEPSAKES.length + ')', long: true });
        break;
    }
  }

  function eat(s) {
    var p = s.player, inv = p.inv;
    var order = [['cooked', 32], ['berries', 8], ['mushroom', 12], ['meat', 6]];
    for (var i = 0; i < order.length; i++) {
      var k = order[i][0];
      if (inv[k] > 0) {
        if (p.food >= 99) { ev(s, 'toast', { text: 'You are full.' }); return; }
        inv[k]--; p.food = Math.min(100, p.food + order[i][1]); s.stats.meals++;
        if (k === 'meat' && Math.random() < 0.35) { p.hp -= 6; p.sick = 6; ev(s, 'toast', { text: 'Ouch! Raw meat. Cook it next time.' }); }
        ev(s, 'eat', { item: k });
        return;
      }
    }
    if (inv.redcap > 0) {
      inv.redcap--; p.food = Math.min(100, p.food + 4); p.hp -= 15; p.sick = 10;
      ev(s, 'eat', { item: 'redcap' }); ev(s, 'toast', { text: 'Yuck! Red mushrooms make you sick.', long: true });
      return;
    }
    ev(s, 'toast', { text: 'No food. Pick berries or catch a bunny.' });
  }

  function cook(s) {
    var p = s.player;
    if (dist(p.x, p.z, 0, 0) > 4) { ev(s, 'toast', { text: 'Go to the fire to cook.' }); return; }
    if (s.camp.fuel <= 0) { ev(s, 'toast', { text: 'The fire is out. Light it first.' }); return; }
    if (p.inv.meat <= 0) { ev(s, 'toast', { text: 'No meat to cook. Catch a bunny!' }); return; }
    var n = p.inv.meat; p.inv.meat = 0; p.inv.cooked += n;
    ev(s, 'cook', { n: n }); ev(s, 'toast', { text: 'Cooked ' + n + ' meat. Yum!' });
  }

  function craft(s, id) {
    var r = null;
    for (var i = 0; i < EH.RECIPES.length; i++) if (EH.RECIPES[i].id === id) r = EH.RECIPES[i];
    if (!r) return;
    var st = EH.recipeState(s, r);
    if (st !== 'ok') {
      var why = { owned: 'You have that already.', max: 'That is all built.', needbench: 'Go to the work bench to make that.', needbetter: 'You need a better bench first.', missing: 'You need more stuff.' }[st];
      ev(s, 'toast', { text: why }); ev(s, 'deny'); return;
    }
    var v = EH.recipeView(s, r);
    for (var k in v.cost) s.player.inv[k] -= v.cost[k];
    if (r.kind === 'tier') { if (r.id === 'bench') s.camp.bench = v.next; else s.player.tools[r.id] = v.next; ev(s, 'craft', { id: r.id, level: v.next }); ev(s, 'toast', { text: 'You made: ' + v.name + '! Power ' + v.next }); return; }
    if (r.kind === 'tool') s.player.tools[r.id] = true;
    else if (r.kind === 'torch') s.player.torches++;
    else if (r.kind === 'lantern') s.player.tools.lantern = true;
    else if (r.id === 'chest') s.camp.chest = true;
    else s.camp[r.id]++;
    ev(s, 'craft', { id: r.id }); ev(s, 'toast', { text: 'You made: ' + r.name });
  }

  function storeAll(s, dir) {
    var p = s.player;
    if (!s.camp.chest || dist(p.x, p.z, 0, 0) > 8) { ev(s, 'toast', { text: 'Go to the Camp Chest at the fire.' }); return; }
    var moved = 0;
    EH.ITEM_KEYS.forEach(function (k) {
      if (k === 'shards') return;
      if (dir === 'in') { moved += p.inv[k]; s.camp.store[k] += p.inv[k]; p.inv[k] = 0; }
      else {
        var room = EH.capacity(s) - EH.carried(s);
        var n = Math.min(room, s.camp.store[k]); p.inv[k] += n; s.camp.store[k] -= n; moved += n;
      }
    });
    ev(s, 'craft'); ev(s, 'toast', { text: dir === 'in' ? 'You put away ' + moved + ' things.' : 'You took ' + moved + ' things.' });
  }

  function toggleTorch(s) {
    var p = s.player;
    if (p.torch > 0) { p.torch = 0; ev(s, 'torchoff'); return; }
    if (p.torches <= 0) { ev(s, 'toast', { text: 'No torch. Make one with Craft.' }); return; }
    p.torches--; p.torch = C.TORCH_TIME; ev(s, 'torchon');
  }

  function sling(s) {
    var p = s.player;
    if (!p.tools.sling) { ev(s, 'toast', { text: 'Make a Sling first.' }); return; }
    if (p.inv.stone <= 0) { ev(s, 'toast', { text: 'The sling needs stones.' }); return; }
    if (p.atkCd > 0) return;
    p.atkCd = 0.7; p.inv.stone--;
    // aim: nearest animal in front (60 degree cone), up to 18 m
    var best = null, bs = 1e9, fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
    function look(kind, a) {
      if (a.dead) return;
      var dx = a.x - p.x, dz = a.z - p.z, d = Math.sqrt(dx * dx + dz * dz);
      if (d > 18 || d < 0.5) return;
      var dot = (dx * fx + dz * fz) / d;
      if (dot < 0.85) return;
      var score = d * (2 - dot);
      if (score < bs) { bs = score; best = { kind: kind, a: a }; }
    }
    s.bunnies.forEach(function (a) { look('bunny', a); });
    s.wolves.forEach(function (a) { look('wolf', a); });
    var tx = p.x + fx * 14, tz = p.z + fz * 14;
    if (best) { tx = best.a.x; tz = best.a.z; }
    ev(s, 'sling', { x: p.x, z: p.z, tx: tx, tz: tz });
    if (best) hitAnimal(s, best.kind, best.a, 14);
  }

  function knockout(s, why) {
    var p = s.player;
    if (p.ko > 0) return;
    p.ko = 3.2; s.stats.kos++;
    var lost = 0;
    var spill = {};
    EH.ITEM_KEYS.forEach(function (k) { if (k === 'shards') return; var l = Math.floor(p.inv[k] / 2); p.inv[k] -= l; lost += l; if (l) spill[k] = l; });
    scatter(s, spill, p.x, p.z);   // dropped where you fell: go back and get it
    p.torch = 0;
    ev(s, 'ko', { why: why, lost: lost });
    var g = s.gloam;
    if (g.active) { g.state = 'away'; g.timer = 15; var a = Math.random() * 6.28; g.x = Math.cos(a) * 70; g.z = Math.sin(a) * 70; }
    s.wolves.forEach(function (w) { if (w.state === 'chase') { w.state = 'roam'; w.timer = 4; } });
  }

  // ---------- movement of animals ----------
  function moveToward(o, tx, tz, speed, dt) {
    var dx = tx - o.x, dz = tz - o.z, d = Math.sqrt(dx * dx + dz * dz);
    if (d < 0.05) return d;
    var st = Math.min(d, speed * dt);
    o.x += dx / d * st; o.z += dz / d * st;
    var want = Math.atan2(dx, dz), diff = want - o.yaw;
    while (diff > Math.PI) diff -= 6.2832; while (diff < -Math.PI) diff += 6.2832;
    o.yaw += diff * Math.min(1, dt * 10);
    return d;
  }
  function pushOutOfFire(s, o, extra) {
    var r = EH.safeRadius(s);
    if (r <= 0) return false;
    var d = Math.sqrt(o.x * o.x + o.z * o.z), need = r + extra;
    if (d < need) { if (d < 0.01) { o.x = need; return true; } o.x *= need / d; o.z *= need / d; return true; }
    return false;
  }

  function updateBunnies(s, dt) {
    var p = s.player;
    for (var i = 0; i < s.bunnies.length; i++) {
      var b = s.bunnies[i];
      if (b.dead > 0) { b.dead -= dt; if (b.dead <= 0) { b.dead = 0; b.hp = 6; b.x = b.hx; b.z = b.hz; b.state = 'roam'; } continue; }
      var dp = dist(b.x, b.z, p.x, p.z);
      if (dp > 70) continue;
      b.timer -= dt;
      b.hop = (b.hop + dt * (b.state === 'flee' ? 9 : 4)) % 6.2832;
      if (b.state !== 'flee' && dp < 6 && p.ko <= 0) {
        b.state = 'flee'; b.timer = 2.2;
      }
      if (b.state === 'flee') {
        var ax = b.x - p.x, az = b.z - p.z, ad = Math.max(0.1, Math.sqrt(ax * ax + az * az));
        moveToward(b, b.x + ax / ad * 3, b.z + az / ad * 3, 5.2, dt);
        if (b.timer <= 0) { b.state = 'roam'; b.timer = 1; }
      } else {
        if (b.timer <= 0) { b.tx = b.hx + (Math.random() - 0.5) * 16; b.tz = b.hz + (Math.random() - 0.5) * 16; b.timer = 2 + Math.random() * 4; }
        moveToward(b, b.tx, b.tz, 1.3, dt);
      }
      collide(s, b, 0.2);
    }
  }

  function updateWolves(s, dt) {
    var p = s.player, night = EH.isNight(s), safe = EH.safeRadius(s);
    var pInSafe = dist(p.x, p.z, 0, 0) < safe;
    for (var i = 0; i < s.wolves.length; i++) {
      var w = s.wolves[i], den = s.world.dens[w.den];
      if (w.dead > 0) { w.dead -= dt; if (w.dead <= 0) { w.dead = 0; w.hp = 40; w.x = den.x; w.z = den.z; w.state = 'roam'; } continue; }
      var dp = dist(w.x, w.z, p.x, p.z);
      w.timer -= dt; w.bite = Math.max(0, w.bite - dt);
      w.moving = 0;
      if (dp > 90) continue;
      var aggro = night ? 15 : 10;
      if (w.state === 'roam' && dp < aggro && !pInSafe && p.ko <= 0) { w.state = 'chase'; ev(s, 'growl', { x: w.x, z: w.z }); }
      if (w.state === 'chase') {
        if (pInSafe || p.ko > 0 || dist(w.x, w.z, den.x, den.z) > 42 || dp > 26) { w.state = 'return'; }
        else {
          moveToward(w, p.x, p.z, dp < 1.5 ? 0 : 4.8, dt); w.moving = 1;
          if (dp < 1.8 && w.bite <= 0) {
            w.bite = 1.3; p.hp -= 9; p.hurt = 0.5; ev(s, 'bite', { x: w.x, z: w.z });
          }
        }
      } else if (w.state === 'flee') {
        var ax = w.x - p.x, az = w.z - p.z, ad = Math.max(0.1, Math.sqrt(ax * ax + az * az));
        moveToward(w, w.x + ax / ad * 3, w.z + az / ad * 3, 5.5, dt); w.moving = 1;
        if (w.timer <= 0) w.state = 'return';
      } else if (w.state === 'return') {
        if (moveToward(w, den.x, den.z, 3.2, dt) < 6) { w.state = 'roam'; w.timer = 2; }
        w.moving = 1;
      } else {
        if (w.timer <= 0) { w.tx = den.x + (Math.random() - 0.5) * 22; w.tz = den.z + (Math.random() - 0.5) * 22; w.timer = 3 + Math.random() * 5; }
        if (moveToward(w, w.tx, w.tz, 1.6, dt) > 0.3) w.moving = 0.5;
      }
      collide(s, w, 0.45);
      pushOutOfFire(s, w, 1.2);
    }
  }

  // ---------- the Gloam ----------
  function spawnGloam(s, delay) {
    var g = s.gloam, p = s.player;
    var a = Math.atan2(p.z, p.x) + (Math.random() - 0.5) * 1.6;   // on the far side of the player from camp
    var r = Math.max(45, dist(p.x, p.z, 0, 0) + 38);
    g.x = Math.cos(a) * Math.min(r, 110); g.z = Math.sin(a) * Math.min(r, 110);
    g.active = true; g.state = 'away'; g.timer = delay; g.alpha = 0;
  }

  function updateGloam(s, dt) {
    var g = s.gloam, p = s.player;
    if (!g.active) return;
    var nightN = s.night;
    var speed = 2.2 + 0.2 * nightN;
    var safe = EH.safeRadius(s);
    var dp = dist(g.x, g.z, p.x, p.z);
    var pFire = dist(p.x, p.z, 0, 0);
    g.timer -= dt;
    g.near = 0;
    if (g.state === 'away') {
      g.alpha = Math.max(0, g.alpha - dt);
      if (g.timer <= 0) { g.state = 'stalk'; ev(s, 'gloamcall', { x: g.x, z: g.z }); }
    } else if (g.state === 'flee') {
      g.alpha = Math.max(0, g.alpha - dt * 0.35);
      var fx = g.x - p.x, fz = g.z - p.z, fd = Math.max(0.1, Math.sqrt(fx * fx + fz * fz));
      moveToward(g, g.x + fx / fd * 3, g.z + fz / fd * 3, 6, dt);
      if (g.alpha <= 0) { g.active = false; g.state = 'gone'; }
      return;
    } else {
      g.alpha = Math.min(1, g.alpha + dt * 0.5);
      if (g.state === 'stalk' || g.state === 'circle' || g.state === 'search') {
        if (p.hidden && g.state !== 'search' && dp > 3) { g.state = 'search'; g.timer = 6; ev(s, 'gloamlost'); }
        if (g.state === 'search') {
          if (!p.hidden && dp < 9) { g.state = 'stalk'; }
          else {
            if (g.timer <= 0 || !g.tx) { g.tx = p.x + (Math.random() - 0.5) * 30; g.tz = p.z + (Math.random() - 0.5) * 30; g.timer = 4 + Math.random() * 3; }
            moveToward(g, g.tx, g.tz, speed * 0.6, dt);
            if (!p.hidden && g.timer < 2) g.state = 'stalk';
          }
        } else if (p.ko > 0) {
          // wait
        } else if (pFire < safe + 0.5) {
          // player is in the firelight: circle the edge and watch
          g.state = 'circle';
          var ang = Math.atan2(g.z, g.x) + dt * 0.12;
          var ringR = safe + 3.5;
          var tx = Math.cos(ang) * ringR, tz = Math.sin(ang) * ringR;
          moveToward(g, tx, tz, speed, dt);
          g.yaw = Math.atan2(p.x - g.x, p.z - g.z);
        } else {
          g.state = 'stalk';
          var keep = p.torch > 0 ? 6.5 : (nightN <= 1 ? 9 : 0);
          if (keep > 0 && dp < keep) {
            // back away from the torch (or night 1 shyness)
            var bx = g.x - p.x, bz = g.z - p.z, bd = Math.max(0.1, Math.sqrt(bx * bx + bz * bz));
            moveToward(g, g.x + bx / bd * 2, g.z + bz / bd * 2, speed * 1.2, dt);
            g.yaw = Math.atan2(p.x - g.x, p.z - g.z);
          } else if (keep > 0 && dp < keep + 1.5) {
            g.yaw = Math.atan2(p.x - g.x, p.z - g.z);
          } else {
            moveToward(g, p.x, p.z, dp > 30 ? speed * 1.6 : speed, dt);
            if (dp < 7 && keep === 0) { g.state = 'windup'; g.timer = 1.0; ev(s, 'gloamwindup', { x: g.x, z: g.z }); }
          }
        }
      } else if (g.state === 'windup') {
        g.yaw = Math.atan2(p.x - g.x, p.z - g.z);
        if (p.torch > 0 || pFire < safe) { g.state = 'stalk'; }
        else if (g.timer <= 0) { g.state = 'lunge'; g.timer = 0.6; g.lx = Math.sin(g.yaw); g.lz = Math.cos(g.yaw); ev(s, 'gloamlunge', { x: g.x, z: g.z }); }
      } else if (g.state === 'lunge') {
        g.x += g.lx * 12 * dt; g.z += g.lz * 12 * dt;
        if (dist(g.x, g.z, p.x, p.z) < 1.5 && p.ko <= 0) { knockout(s, 'gloam'); return; }
        if (g.timer <= 0) { g.state = 'recover'; g.timer = 2.5; }
      } else if (g.state === 'recover') {
        if (g.timer <= 0) g.state = 'stalk';
      }
      if (g.state !== 'lunge') pushOutOfFire(s, g, 2.5);
      else if (pushOutOfFire(s, g, 1.5)) { g.state = 'recover'; g.timer = 2; }
      collide(s, g, 0.5);
    }
    dp = dist(g.x, g.z, p.x, p.z);
    g.near = g.alpha > 0.1 ? clamp(1 - (dp - 4) / 22, 0, 1) : 0;
  }

  // ---------- time of day ----------
  function advanceTime(s, dt) {
    var before = s.t;
    s.t += dt / C.CYCLE;
    if (before < C.DAY_END && s.t >= C.DAY_END) {
      ev(s, 'dusk', { night: s.night + 1 });
    }
    if (before < C.DUSK_END && s.t >= C.DUSK_END) {
      s.night++;
      ev(s, 'nightstart', { night: s.night });
      spawnGloam(s, s.night <= 1 ? 30 : 8);
    }
    if (before < C.NIGHT_END && s.t >= C.NIGHT_END) {
      if (s.gloam.active) { s.gloam.state = 'flee'; }
      if (s.night >= C.NIGHTS_TO_WIN) {
        s.won = true;
        s.ending = s.camp.lanternPlaced ? 'true' : 'normal';
        ev(s, 'win', { ending: s.ending });
        return;
      }
      ev(s, 'dawn', { night: s.night });
    }
    if (s.t >= 1) { s.t -= 1; s.day++; ev(s, 'newday', { day: s.day }); }
  }

  function regrow(s) {
    var w = s.world, i;
    for (i = 0; i < w.trees.length; i++) { var t = w.trees[i]; if (t.down > 0) { t.down -= 1; if (t.down <= 0) { t.down = 0; ev(s, 'treeback', { tree: t }); } } }
    for (i = 0; i < w.sticks.length; i++) if (w.sticks[i].taken > 0) w.sticks[i].taken = Math.max(0, w.sticks[i].taken - 1);
    for (i = 0; i < w.stonePiles.length; i++) if (w.stonePiles[i].taken > 0) w.stonePiles[i].taken = Math.max(0, w.stonePiles[i].taken - 1);
    for (i = 0; i < w.mushrooms.length; i++) if (w.mushrooms[i].taken > 0) w.mushrooms[i].taken = Math.max(0, w.mushrooms[i].taken - 1);
    for (i = 0; i < w.bushes.length; i++) { var b = w.bushes[i]; if (b.regrow > 0) { b.regrow -= 1; if (b.regrow <= 0) { b.regrow = 0; b.berries = 3; } } }
  }

  function reveal(s) {
    var p = s.player, N = C.MAP_N, cell = (C.WORLD_HALF * 2) / N;
    var cx = Math.floor((p.x + C.WORLD_HALF) / cell), cz = Math.floor((p.z + C.WORLD_HALF) / cell);
    var rc = Math.ceil(C.REVEAL_R / cell);
    for (var i = -rc; i <= rc; i++) for (var j = -rc; j <= rc; j++) {
      if (i * i + j * j > rc * rc) continue;
      var x = cx + i, z = cz + j;
      if (x < 0 || z < 0 || x >= N || z >= N) continue;
      s.explored[z * N + x] = 1;
    }
  }

  // ---------- main step ----------
  // intents: { mx, mz (world direction, length <= 1), sprint, action, eat, cook, torch, sling, craft: id, store: 'in'|'out' }
  EH.step = function (s, it, dt) {
    if (s.gameOver || s.won) return;
    dt = Math.min(dt, 0.1);
    it = it || {};
    var p = s.player;
    s.playTime += dt;
    advanceTime(s, dt);
    if (s.won) return;
    s._acc = (s._acc || 0) + dt;
    if (s._acc >= 1) { s._acc -= 1; regrow(s); }

    // knockout
    if (p.ko > 0) {
      p.ko -= dt;
      if (p.ko <= 0) {
        p.ko = 0; p.x = 0; p.z = 3.2; p.hp = 60; p.food = Math.max(p.food, 40); p.warm = Math.max(p.warm, 60);
        ev(s, 'respawn');
      }
    } else {
      // move
      var mx = it.mx || 0, mz = it.mz || 0, ml = Math.sqrt(mx * mx + mz * mz);
      if (ml > 1) { mx /= ml; mz /= ml; ml = 1; }
      // stamina: sprint drains it, walking or standing fills it fast
      if (p.stamina <= 0) p.tired = true;
      if (p.tired && p.stamina >= C.STAMINA_RESUME) p.tired = false;
      var canSprint = it.sprint && p.food > 5 && !p.tired && ml > 0.1;
      if (canSprint) p.stamina = Math.max(0, p.stamina - C.STAMINA_DRAIN * dt);
      else p.stamina = Math.min(100, p.stamina + C.STAMINA_FILL * dt);
      if (canSprint && p.stamina <= 0) ev(s, 'tired');
      var sp = (canSprint ? C.SPRINT : C.WALK) * ml;
      var ox = p.x, oz = p.z;
      p.x += mx * sp * dt; p.z += mz * sp * dt;
      if (ml > 0.1) {
        var want = Math.atan2(mx, mz), diff = want - p.yaw;
        while (diff > Math.PI) diff -= 6.2832; while (diff < -Math.PI) diff += 6.2832;
        p.yaw += diff * Math.min(1, dt * 12);
      }
      collide(s, p, 0.4);
      var moved = dist(ox, oz, p.x, p.z);
      p.speed = moved / dt; s.stats.dist += moved;
      p.sprinting = !!canSprint;
      if (p.sprinting) s.flags.sprinted = 1;

      // hiding in ferns
      var inFern = false;
      for (var f = 0; f < s.world.ferns.length; f++) { var fe = s.world.ferns[f]; if (dist(p.x, p.z, fe.x, fe.z) < fe.r) { inFern = true; break; } }
      p.still = (inFern && p.speed < 0.2) ? p.still + dt : 0;
      var wasHidden = p.hidden;
      p.hidden = p.still > 0.8 && p.torch <= 0;
      if (p.hidden && !wasHidden) ev(s, 'hidden');
      p.inFern = inFern;

      // actions
      p.atkCd = Math.max(0, p.atkCd - dt);
      if (it.action) doAction(s);
      if (it.eat) eat(s);
      if (it.cook) cook(s);
      if (it.torch) toggleTorch(s);
      if (it.sling) sling(s);
      if (it.craft) craft(s, it.craft);
      if (it.store) storeAll(s, it.store);
      if (it.trade) trade(s, it.trade);
      if (it.drop) dropFromSack(s, it.drop, it.dropN);
      if (it.take) takeFromBox(s, it.take);
      if (it.emote) { p.emote = it.emote === true ? p.avatar.emote : it.emote; p.emoteT = 2.4; ev(s, 'emote', { name: p.emote }); }
      if (p.emoteT > 0) { p.emoteT -= dt; if (ml > 0.1 || p.emoteT <= 0) { p.emoteT = 0; p.emote = null; } }

      // needs
      var night = EH.isNight(s), dFire = dist(p.x, p.z, 0, 0), safe = EH.safeRadius(s);
      var nearFire = s.camp.fuel > 0 && dFire < Math.max(6, safe * 0.8);
      p.food -= dt * (p.sprinting ? 0.42 : 0.26);
      if (nearFire) p.warm += dt * 6;
      else if (night) p.warm -= dt * (p.tools.cloak ? 0.55 : 1.15) * (p.torch > 0 ? 0.6 : 1);
      else if (s.t > C.DAY_END) p.warm -= dt * 0.2;
      else p.warm += dt * 1.0;
      p.food = clamp(p.food, 0, 100); p.warm = clamp(p.warm, 0, 100);
      if (p.food <= 0) p.hp -= dt * 1.2;
      if (p.warm <= 0) p.hp -= dt * 1.6;
      if (p.food > 45 && p.warm > 45) p.hp += dt * (nearFire ? 1.6 : 0.5);
      p.sick = Math.max(0, p.sick - dt); p.hurt = Math.max(0, p.hurt - dt);
      p.hp = Math.min(100, p.hp);
      if (p.torch > 0) { p.torch -= dt; if (p.torch <= 0) { p.torch = 0; ev(s, 'torchoff'); ev(s, 'toast', { text: 'Your torch went out.' }); } }
      if (p.hp <= 0) { p.hp = 0; knockout(s, p.warm <= 0 ? 'cold' : (p.food <= 0 ? 'hunger' : 'hurt')); }
      reveal(s);

      // first-time tips by place and time
    }

    // fire
    var c = s.camp;
    if (c.fuel > 0) {
      c.fuel = Math.max(0, c.fuel - dt * (EH.isNight(s) ? C.BURN_NIGHT : C.BURN_DAY));
      if (c.fuel <= 0) ev(s, 'fireout');
      if (c.fuel < 20 && c.fuel + dt * C.BURN_NIGHT >= 20) ev(s, 'firelow');
    }
    if (c.fuel <= 0 && EH.isNight(s)) {
      c.outTimer += dt;
      if (c.outTimer >= C.FIRE_OUT_GRACE) { s.gameOver = 'fire'; ev(s, 'gameover', { why: 'fire' }); return; }
    } else c.outTimer = 0;

    updateBunnies(s, dt);
    updateWolves(s, dt);
    updateGloam(s, dt);
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = EH;
})(typeof globalThis !== 'undefined' ? globalThis : this);
