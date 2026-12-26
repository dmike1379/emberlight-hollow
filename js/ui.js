/* Emberlight Hollow - ui.js
   HUD, menus, map and journal. Reads the state; asks main.js to send intents. */
(function (G) {
  'use strict';
  var EH = G.EH = G.EH || {};
  var C = EH.C;

  function $(id) { return document.getElementById(id); }
  var ITEM_COL = { wood: '#a0703f', stone: '#9a9a9a', berries: '#c8284a', mushroom: '#b08a5a', redcap: '#e33', meat: '#e07a7a', cooked: '#b5651d', fur: '#d9c7a6', pelt: '#7a7a80', iron: '#6f8fa8', shards: '#ffd54a' };
  var TOOL_NAMES = { axe: 'Axe', spear: 'Spear', sling: 'Sling', cloak: 'Cloak', pack: 'Sack', lantern: 'Dawn Lantern' };
  // filled gold stars for the tier you have, dim ones for the rest (a hollow star looks filled at small sizes)
  // text that came from another player (names, counts) goes on screen as plain text, never as code
  function esc(v) { return String(v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  EH.escapeHtml = esc;
  function stars(n, max) { var t = ''; for (var i = 1; i <= max; i++) t += i <= n ? '\u2605' : '<span class="dim">\u2605</span>'; return t; }
  EH.stars = stars;
  EH.COLORS = ['#d9534f', '#f08a24', '#f2c12e', '#5cb85c', '#2bb3a3', '#3b82f6', '#8b5cf6', '#e75ea8'];

  EH.createUI = function () {
    var cache = {};
    function setText(id, txt) { if (cache[id] !== txt) { cache[id] = txt; $(id).textContent = txt; } }
    function setHTML(id, html) { if (cache[id] !== html) { cache[id] = html; $(id).innerHTML = html; } }
    var openPanel = null;
    var touch = false;

    // ---------- panels ----------
    function show(id) { $(id).classList.remove('hidden'); }
    function hide(id) { $(id).classList.add('hidden'); }
    var onClose = null;
    var openedAt = 0;
    function open(id, closeFn) {
      if (openPanel) hide(openPanel);
      openPanel = id; onClose = closeFn || null; show(id);
      openedAt = performance.now();
    }
    // A phone sends a "click" after the finger lifts. If a menu just opened under the finger,
    // that click would press the menu button underneath (it closed Pause on tall phones). Ignore it.
    // The X sits where the Craft button is, so on a slow device time alone is not enough (v4.1):
    // a press that began before the window opened never counts inside the window.
    var downAt = 0;
    document.addEventListener('pointerdown', function () { downAt = performance.now(); }, true);
    document.addEventListener('click', function (e) {
      var early = performance.now() - openedAt < 450 || (e.isTrusted && e.detail > 0 && downAt <= openedAt);
      if (openPanel && early && e.target.closest && e.target.closest('.panel')) { e.stopPropagation(); e.preventDefault(); }
    }, true);
    function close() {
      if (!openPanel) return;
      hide(openPanel); var f = onClose; openPanel = null; onClose = null; if (f) f();
    }
    Array.prototype.forEach.call(document.querySelectorAll('.panel .close'), function (b) {
      b.addEventListener('click', function () { close(); });
    });
    // windows with their own Back button: the X does the same thing
    Array.prototype.forEach.call(document.querySelectorAll('.xbtn[data-back]'), function (b) {
      b.addEventListener('click', function () { $(b.getAttribute('data-back')).click(); });
    });

    // ---------- toasts and tips ----------
    function toast(text, long) {
      var box = $('toasts');
      while (box.children.length > 3) box.removeChild(box.firstChild);
      var d = document.createElement('div'); d.className = 'toast'; d.textContent = text; box.appendChild(d);
      setTimeout(function () { d.classList.add('out'); }, long ? 3600 : 2000);
      setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, long ? 4200 : 2600);
    }
    var tipQueue = [], tipTimer = 0, tipShown = false;
    function tip(text) { if (tipQueue.indexOf(text) < 0) tipQueue.push(text); }
    function updateTips(dt) {
      if (tipShown) { tipTimer -= dt; if (tipTimer <= 0) { hide('tip'); tipShown = false; tipTimer = 0.6; } return; }
      tipTimer -= dt;
      if (tipTimer <= 0 && tipQueue.length) {
        var t = tipQueue.shift();
        $('tipText').textContent = t; show('tip'); tipShown = true; tipTimer = Math.max(5, t.length * 0.075);
      }
    }

    // ---------- map drawing ----------
    var baseMap = null, baseSeed = null;
    var mask = document.createElement('canvas'); mask.width = C.MAP_N; mask.height = C.MAP_N;
    var maskCtx = mask.getContext('2d'), maskData = maskCtx.createImageData(C.MAP_N, C.MAP_N), maskSum = -1;
    function buildBase(s) {
      var S = 256, cv = document.createElement('canvas'); cv.width = S; cv.height = S;
      var ctx = cv.getContext('2d'), H = C.WORLD_HALF;
      var img = ctx.createImageData(S, S);
      for (var y = 0; y < S; y++) for (var x = 0; x < S; x++) {
        var wx = x / S * 2 * H - H, wz = y / S * 2 * H - H, r = Math.hypot(wx, wz);
        var h = EH.heightAt(s.seed, wx, wz), n = EH.noise(wx / 9, wz / 9, s.seed + 3);
        var c = [46 + n * 20 + h * 4, 74 + n * 22 + h * 5, 40 + h * 3];
        if (r < 10) c = [110, 82, 50];
        if (r > 100) c = [90, 90, 85];
        var i = (y * S + x) * 4; img.data[i] = c[0]; img.data[i + 1] = c[1]; img.data[i + 2] = c[2]; img.data[i + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
      ctx.fillStyle = 'rgba(10,35,20,0.55)';
      s.world.trees.forEach(function (t) { var px = (t.x + H) / (2 * H) * S, py = (t.z + H) / (2 * H) * S; ctx.fillRect(px - 1, py - 1, 2.2, 2.2); });
      ctx.fillStyle = 'rgba(80,140,70,0.6)';
      s.world.ferns.forEach(function (f) { var px = (f.x + H) / (2 * H) * S, py = (f.z + H) / (2 * H) * S; ctx.beginPath(); ctx.arc(px, py, 2.5, 0, 6.3); ctx.fill(); });
      baseMap = cv; baseSeed = s.seed;
    }
    function updateMask(s) {
      var sum = 0, e = s.explored;
      for (var i = 0; i < e.length; i++) sum += e[i];
      if (sum === maskSum) return;
      maskSum = sum;
      for (var j = 0; j < e.length; j++) { var k = j * 4; maskData.data[k] = 6; maskData.data[k + 1] = 7; maskData.data[k + 2] = 12; maskData.data[k + 3] = e[j] ? 0 : 255; }
      maskCtx.putImageData(maskData, 0, 0);
    }
    function seen(s, x, z) {
      var N = C.MAP_N, cell = C.WORLD_HALF * 2 / N;
      var cx = Math.floor((x + C.WORLD_HALF) / cell), cz = Math.floor((z + C.WORLD_HALF) / cell);
      return s.explored[cz * N + cx] === 1;
    }
    function drawMap(ctx, s, cx, cz, viewR, size, round) {
      if (!baseMap || baseSeed !== s.seed) buildBase(s);
      updateMask(s);
      var H = C.WORLD_HALF, scale = size / (2 * viewR);
      function X(x) { return (x - cx) * scale + size / 2; }
      function Y(z) { return (z - cz) * scale + size / 2; }
      ctx.save();
      ctx.fillStyle = '#06070c'; ctx.fillRect(0, 0, size, size);
      if (round) { ctx.beginPath(); ctx.arc(size / 2, size / 2, size / 2, 0, 6.3); ctx.clip(); }
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(baseMap, X(-H), Y(-H), 2 * H * scale, 2 * H * scale);
      ctx.drawImage(mask, X(-H), Y(-H), 2 * H * scale, 2 * H * scale);
      var w = s.world, dotR = Math.max(2.5, size / 90);
      function dot(x, z, col, r, ring) {
        ctx.beginPath(); ctx.arc(X(x), Y(z), r || dotR, 0, 6.3);
        if (ring) { ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.stroke(); } else { ctx.fillStyle = col; ctx.fill(); }
      }
      // safe ring
      var sr = EH.safeRadius(s);
      if (sr > 0) { ctx.beginPath(); ctx.arc(X(0), Y(0), sr * scale, 0, 6.3); ctx.fillStyle = 'rgba(255,140,40,0.18)'; ctx.fill(); }
      w.chests.forEach(function (c) { if (seen(s, c.x, c.z)) dot(c.x, c.z, c.opened ? '#5a4a3a' : '#c48a46'); });
      w.dens.forEach(function (d) { if (seen(s, d.x, d.z)) dot(d.x, d.z, '#d64545', dotR * 1.3); });
      w.stones.forEach(function (o) { if (seen(s, o.x, o.z)) dot(o.x, o.z, o.read ? '#5cc8ff' : '#2a6a90', dotR * 1.1); });
      w.shardChests.forEach(function (c, i) {
        var hinted = s.found.lore.indexOf(i) >= 0 || s.found.lore.indexOf(6) >= 0;
        if (c.opened) { if (seen(s, c.x, c.z)) dot(c.x, c.z, '#6b5a20'); }
        else if (hinted) { dot(c.x, c.z, '#ffd54a', dotR * 1.4); dot(c.x, c.z, 'rgba(255,213,74,0.7)', dotR * 3, true); }
        else if (seen(s, c.x, c.z)) dot(c.x, c.z, '#ffd54a', dotR * 1.2);
      });
      dot(0, 0, '#ff8a2a', dotR * 1.6);
      // player arrow
      var p = s.player, px = X(p.x), py = Y(p.z), a = p.yaw;
      ctx.save(); ctx.translate(px, py); ctx.rotate(-a + Math.PI);
      var ar = Math.max(6, size / 40);
      ctx.beginPath(); ctx.moveTo(0, -ar); ctx.lineTo(ar * 0.65, ar * 0.7); ctx.lineTo(0, ar * 0.35); ctx.lineTo(-ar * 0.65, ar * 0.7); ctx.closePath();
      ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5; ctx.fill(); ctx.stroke();
      ctx.restore();
      ctx.restore();
    }

    // ---------- HUD ----------
    var bars = { hp: document.querySelector('.bar.hp'), food: document.querySelector('.bar.food'), warm: document.querySelector('.bar.warm'), stam: document.querySelector('.bar.stam'), fire: $('fireBar') };
    function setBar(name, frac, low) {
      var b = bars[name], w = Math.round(EH.clamp(frac, 0, 1) * 100) + '%';
      if (cache['bar' + name] !== w) { cache['bar' + name] = w; b.querySelector('.fill').style.width = w; }
      var l = !!low; if (cache['low' + name] !== l) { cache['low' + name] = l; b.classList.toggle('low', l); }
    }
    var lastInv = {};
    var mmTimer = 0, promptTimer = 0;
    function phaseName(s) {
      var t = s.t;
      if (t < 0.03 || t >= C.NIGHT_END) return 'Dawn';
      if (t < 0.2) return 'Morning';
      if (t < 0.4) return 'Noon';
      if (t < C.DAY_END) return 'Afternoon';
      if (t < C.DUSK_END) return 'Sunset - go home!';
      return 'Night';
    }
    function updateHUD(s, dt) {
      var p = s.player;
      setBar('hp', p.hp / 100, p.hp < 30);
      setBar('food', p.food / 100, p.food < 20);
      setBar('warm', p.warm / 100, p.warm < 20);
      setBar('stam', p.stamina / 100, p.tired);
      setBar('fire', s.camp.fuel / EH.fuelMax(s), s.camp.fuel < 20);
      var night = EH.isNight(s), ph = EH.phase(s);
      setText('nightText', night ? 'Night ' + s.night + ' of ' + C.NIGHTS_TO_WIN : 'Day ' + s.day + ' · ' + s.night + '/' + C.NIGHTS_TO_WIN + ' nights');
      setText('phaseText', phaseName(s));
      var cls = (night || ph === 'dusk') ? 'night' : '';
      if (cache.clockCls !== cls) { cache.clockCls = cls; $('clock').className = cls; }
      $('clockHand').style.transform = 'rotate(' + (s.t * 360 + 180) + 'deg)';
      // inventory chips
      var html = '', carried = EH.carried(s), cap = EH.capacity(s);
      EH.ITEM_KEYS.forEach(function (k) {
        var n = p.inv[k];
        if (n > 0) {
          var fl = lastInv[k] !== undefined && n > lastInv[k] ? ' flash' : '';
          html += '<div class="chip' + fl + '"><i style="background:' + ITEM_COL[k] + '"></i>' + EH.ITEMS[k] + ' ' + esc(n) + '</div>';
        }
      });
      if (p.torches > 0) html += '<div class="chip"><i style="background:#ff8a2a"></i>Torch ' + p.torches + '</div>';
      html += '<div class="chip cap' + (carried >= cap ? ' full' : '') + '">Bag ' + carried + '/' + cap + '</div>';
      setHTML('inv', html);
      EH.ITEM_KEYS.forEach(function (k) { lastInv[k] = p.inv[k]; });
      var tools = '';
      for (var k in TOOL_NAMES) if (p.tools[k]) tools += '<span class="tool">' + (EH.TIERS[k] ? EH.toolName(k, p.tools[k]) + ' <b class="stars">' + stars(p.tools[k], 3) + '</b>' : TOOL_NAMES[k]) + '</span>';
      if (p.torch > 0) tools += '<span class="tool lit">Torch ' + Math.ceil(p.torch) + 's</span>';
      if (p.hidden) tools += '<span class="tool lit">Hidden</span>';
      setHTML('toolsRow', tools);
      // prompt
      promptTimer -= dt;
      if (promptTimer <= 0) {
        promptTimer = 0.12;
        var tg = p.ko > 0 ? null : EH.findTarget(s), txt = '';
        var key = touch ? 'ACT' : 'E';
        if (tg) txt = '<b>' + key + '</b> ' + esc(tg.label);
        if (p.inv.meat > 0 && Math.hypot(p.x, p.z) < 4 && s.camp.fuel > 0) txt += (txt ? ' &nbsp; ' : '') + '<b>' + (touch ? 'Cook' : 'F') + '</b> Cook meat';
        if (cache.prompt !== txt) { cache.prompt = txt; $('prompt').innerHTML = txt; $('prompt').classList.toggle('hidden', !txt); }
      }
      // minimap (about 8 times a second)
      mmTimer -= dt;
      if (mmTimer <= 0) { mmTimer = 0.12; var mm = $('minimap'); drawMap(mm.getContext('2d'), s, p.x, p.z, 40, mm.width, true); }
      // overlays
      var g = s.gloam, near = g.active ? (g.near || 0) : 0;
      var nightDark = s.won ? 0 : (night ? 0.3 : (ph === 'dusk' ? 0.15 : 0));
      $('vignette').style.opacity = Math.min(0.72, nightDark + near * 0.45).toFixed(2);
      $('hurt').style.opacity = (p.hurt > 0 ? 0.8 : (p.hp < 25 ? 0.35 : 0)).toFixed(2);
      $('frost').style.opacity = (p.warm < 30 ? (30 - p.warm) / 30 : 0).toFixed(2);

    }

    // ---------- craft ----------
    var craftCb = null, storeCb = null;
    function renderCraft(s) {
      var html = '';
      EH.RECIPES.forEach(function (r0) {
        var st = EH.recipeState(s, r0), r = EH.recipeView(s, r0);
        var cost = '';
        for (var k in r.cost) {
          var have = s.player.inv[k] || 0;
          cost += '<span class="' + (have >= r.cost[k] ? 'ok' : 'no') + '">' + EH.ITEMS[k] + ' ' + esc(have) + '/' + r.cost[k] + '</span>';
        }
        var lvl = '';
        if (r.kind === 'camp' && r.max > 1) lvl = ' (' + esc(s.camp[r.id]) + '/' + r.max + ')';
        var power = '';
        if (r.kind === 'tier') {
          var shown = st === 'max' ? r.level : r.next;
          power = '<div class="power">Power ' + shown + ' <span class="stars">' + stars(shown, r.max) + '</span>' + (st === 'max' ? ' (top!)' : (r.level ? ' (you have ' + r.level + ')' : '')) + '</div>';
          if (r.next > 1 && st !== 'max') lvl = ' (upgrade)';
        }
        var label = { ok: 'Make', owned: 'Got it', max: 'Done', needbench: 'Go to bench', needbetter: 'Better bench', missing: 'Need more' }[st];
        if (r.kind === 'torch' && st === 'ok') label = 'Make (' + s.player.torches + ')';
        html += '<div class="recipe"><div class="info"><div class="name">' + r.name + lvl + '</div><div class="desc">' + r.desc + '</div>' + power + '<div class="cost">' + cost + '</div></div>' +
          '<button data-r="' + r.id + '" class="' + (st === 'ok' ? 'ready' : '') + '"' + (st === 'ok' ? '' : ' disabled') + '>' + label + '</button></div>';
      });
      $('craftList').innerHTML = html;
      Array.prototype.forEach.call($('craftList').querySelectorAll('button[data-r]'), function (b) {
        b.addEventListener('click', function () { if (craftCb) craftCb(b.getAttribute('data-r')); });
      });
      var atBench = Math.hypot(s.player.x - EH.BENCH.x, s.player.z - EH.BENCH.z) <= C.BENCH_REACH;
      $('craftWhere').textContent = atBench ? EH.toolName('bench', s.camp.bench) + ' ' + stars(s.camp.bench, 3) : 'Only torches here. Go to the work bench by the fire.';
    }

    // ---------- sack (v3): slots of 10, drop or put in the Camp Box ----------
    var sackCb = null;
    function renderSack(s) {
      var p = s.player, cap = EH.capacity(s), carried = EH.carried(s), slots = Math.ceil(cap / C.SLOT);
      var atBox = Math.hypot(p.x - EH.BOX.x, p.z - EH.BOX.z) <= C.BOX_REACH;
      $('sackTitle').innerHTML = EH.toolName('pack', p.tools.pack) + ' <span class="stars">' + stars(p.tools.pack, 3) + '</span>';
      $('sackInfo').textContent = carried + ' of ' + cap + ' full. Each slot holds ' + C.SLOT + '.';
      var html = '', used = 0;
      EH.ITEM_KEYS.forEach(function (k) {
        if (k === 'shards') return;
        var n = p.inv[k];
        while (n > 0) {
          var m = Math.min(C.SLOT, n); n -= m; used++;
          html += '<div class="slot full"><i style="background:' + ITEM_COL[k] + '"></i><div>' + EH.ITEMS[k] + '</div><b>' + m + '</b>' +
            '<button data-drop="' + k + '" data-n="' + m + '">' + (atBox ? 'To box' : 'Drop') + '</button></div>';
        }
      });
      for (var i = used; i < slots; i++) html += '<div class="slot"></div>';
      $('sackSlots').innerHTML = html;
      $('boxBox').classList.toggle('hidden', !atBox);
      var bh = '';
      EH.ITEM_KEYS.forEach(function (k) { var n = s.camp.store[k]; if (n) bh += '<div class="slot full"><i style="background:' + ITEM_COL[k] + '"></i><div>' + EH.ITEMS[k] + '</div><b>' + esc(n) + '</b><button data-take="' + k + '">Take</button></div>'; });
      $('boxSlots').innerHTML = bh || '<div class="small">The box is empty.</div>';
      Array.prototype.forEach.call($('sackPanel').querySelectorAll('button[data-drop]'), function (b) {
        b.addEventListener('click', function () { if (sackCb) sackCb({ drop: b.getAttribute('data-drop'), dropN: +b.getAttribute('data-n') }); });
      });
      Array.prototype.forEach.call($('sackPanel').querySelectorAll('button[data-take]'), function (b) {
        b.addEventListener('click', function () { if (sackCb) sackCb({ take: b.getAttribute('data-take') }); });
      });
    }
    $('storeIn').addEventListener('click', function () { if (sackCb) sackCb({ store: 'in' }); });

    // ---------- Bramble's trade cards (v3) ----------
    var tradeCb = null;
    function thing(k, n) { return n + ' ' + (k === 'torches' ? 'Torches' : k === 'unlock' ? '' : EH.ITEMS[k]); }
    function renderTrade(s) {
      var html = '';
      EH.TRADES.forEach(function (t) {
        var st = EH.canTrade(s, t), give = [], get = [], k;
        for (k in t.give) give.push('<span class="' + ((s.player.inv[k] || 0) >= t.give[k] ? 'ok' : 'no') + '">' + thing(k, t.give[k]) + '</span>');
        for (k in t.get) get.push(k === 'unlock' ? (t.get.unlock === 'gold' ? 'Gold color' : 'Moon Silver color') : thing(k, t.get[k]));
        html += '<div class="tcard"><div class="deal">' + give.join(' + ') + ' <b>&rarr;</b> ' + get.join(' + ') + '</div><div class="desc">' + t.text + '</div>' +
          '<button data-t="' + t.id + '" class="' + (st === 'ok' ? 'ready' : '') + '"' + (st === 'ok' ? '' : ' disabled') + '>' + ({ ok: 'Trade', owned: 'Got it', missing: 'Need more', far: 'Too far' }[st]) + '</button></div>';
      });
      $('tradeList').innerHTML = html;
      Array.prototype.forEach.call($('tradeList').querySelectorAll('button[data-t]'), function (b) {
        b.addEventListener('click', function () { if (tradeCb) tradeCb(b.getAttribute('data-t')); });
      });
    }

    // ---------- journal ----------
    function renderJournal(s) {
      var g = '';
      EH.KEEPSAKES.forEach(function (n, i) { var got = s.found.keepsakes.indexOf(i) >= 0; g += '<div class="keep' + (got ? ' got' : '') + '">' + (got ? n : '???') + '</div>'; });
      $('keepGrid').innerHTML = g;
      var l = '';
      for (var i = 0; i < EH.LORE.length; i++) l += '<li>' + (s.found.lore.indexOf(i) >= 0 ? EH.LORE[i] : '<span class="small">Not found yet.</span>') + '</li>';
      $('loreList').innerHTML = l;
      var st = s.stats;
      $('statsBox').innerHTML = 'Nights done: ' + esc(Math.max(0, s.night - (EH.isNight(s) ? 1 : 0))) + ' &middot; Wood: ' + esc(st.wood) + ' &middot; Bunnies: ' + esc(st.bunnies) + ' &middot; Wolves: ' + esc(st.wolves) +
        ' &middot; Chests: ' + esc(st.chests) + ' &middot; Knockouts: ' + esc(st.kos) + ' &middot; Walked: ' + Math.round(st.dist) + ' m &middot; Sun Shards: ' + EH.shardsFound(s) + '/5';
    }

    // ---------- tutorial hints (non-blocking bubble + arrow + glowing button) ----------
    var hintOn = false, glowing = [];
    function showHint(lines, uiAct) {
      $('hintText').innerHTML = lines.map(function (l) { return '<div>' + l.replace(/</g, '&lt;') + '</div>'; }).join('');
      show('hint'); hintOn = true;
      $('hint').classList.remove('pop'); void $('hint').offsetWidth; $('hint').classList.add('pop');
      glowing.forEach(function (el) { el.classList.remove('glow'); }); glowing = [];
      if (uiAct) glowing = Array.prototype.slice.call(document.querySelectorAll('[data-act="' + uiAct + '"]'));
      glowing.forEach(function (el) { el.classList.add('glow'); });
    }
    function hideHint() {
      hide('hint'); hide('hintArrow'); hintOn = false;
      glowing.forEach(function (el) { el.classList.remove('glow'); }); glowing = [];
    }
    // p: { x, y, front } in CSS pixels, or null
    function hintArrow(p) { placeArrow($('hintArrow'), p, true); }
    // fire edge arrow (v3): only when the fire is off screen
    function fireArrow(p) { placeArrow($('fireEdge'), p, false); }
    function placeArrow(a, p, overTarget) {
      if (!p) { a.classList.add('hidden'); return; }
      var W = G.innerWidth, H = G.innerHeight, m = 46;
      var onScreen = p.front && p.x > m && p.x < W - m && p.y > m && p.y < H - m;
      if (onScreen && !overTarget) { a.classList.add('hidden'); return; }
      a.classList.remove('hidden');
      if (onScreen) { a.className = 'down'; a.style.left = p.x + 'px'; a.style.top = (p.y - 34) + 'px'; a.style.transform = ''; return; }
      // off screen: sit on the edge and point toward it
      var cx = W / 2, cy = H / 2, dx = p.x - cx, dy = p.y - cy;
      if (!p.front) { dx = -dx; dy = -dy; if (Math.abs(dy) < 1) dy = H; }
      var k = Math.min((W / 2 - m) / Math.max(1, Math.abs(dx)), (H / 2 - m) / Math.max(1, Math.abs(dy)));
      a.className = 'edge';
      a.style.left = (cx + dx * k) + 'px'; a.style.top = (cy + dy * k) + 'px';
      a.style.transform = 'translate(-50%,-50%) rotate(' + (Math.atan2(dy, dx) * 180 / Math.PI + 90) + 'deg)';
    }

    var ui = {
      showHint: showHint, hideHint: hideHint, hintArrow: hintArrow, fireArrow: fireArrow, hintShown: function () { return hintOn; },
      show: show, hide: hide, open: open, close: close, toast: toast, tip: tip,
      isOpen: function () { return !!openPanel; },
      openName: function () { return openPanel; },
      setTouch: function (on) { touch = on; document.body.classList.toggle('touch', on); $('touch').classList.toggle('hidden', !on); },
      joystick: function (on, x, y, dx, dy) {
        var b = $('joyBase');
        if (!on) { b.classList.add('hidden'); return; }
        b.classList.remove('hidden'); b.style.left = x + 'px'; b.style.top = y + 'px';
        $('joyKnob').style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
      },
      update: updateHUD,
      openCraft: function (s, onCraft, onStore, onClose) { craftCb = onCraft; storeCb = onStore; renderCraft(s); open('craftPanel', onClose); },
      refreshCraft: function (s) { if (openPanel === 'craftPanel') renderCraft(s); if (openPanel === 'sackPanel') renderSack(s); if (openPanel === 'tradePanel') renderTrade(s); },
      openSack: function (s, cb, onClose) { sackCb = cb; renderSack(s); open('sackPanel', onClose); },
      openTrade: function (s, cb, onClose) { tradeCb = cb; renderTrade(s); open('tradePanel', onClose); },
      openMap: function (s, onClose) {
        open('mapPanel', onClose);
        var cv = $('bigmap'); drawMap(cv.getContext('2d'), s, 0, 0, C.WORLD_HALF, cv.width, false);
      },
      openJournal: function (s, onClose) { renderJournal(s); open('journalPanel', onClose); },
      openLore: function (text, idx, onClose) {
        $('loreText').textContent = text;
        $('loreHint').textContent = idx < 5 ? 'Look! A gold light shows a Sun Shard. Check your map.' : (idx === 6 ? 'Now every Sun Shard has a gold light.' : '');
        open('lorePanel', onClose);
      },
      resetMap: function () { baseMap = null; maskSum = -1; lastInv = {}; cache = {}; tipQueue = []; tipShown = false; hideHint(); }
    };
    return ui;
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
