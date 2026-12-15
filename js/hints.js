/* Emberlight Hollow - hints.js
   Tutorial hints that pop up when the player first meets something.
   They only run in the tutorial stretch: the first day and first night (day 1),
   or the rest of the current day after "Show hints again" in the pause menu.
   Pure rules (no page, no Babylon), so it also runs in Node tests.
   Words: {act} {eat} {cook} {torch} {craft} {map} {walk} {run} are swapped for
   touch or keyboard words. Keep every line 12 words or less. */
(function (G) {
  'use strict';
  var EH = G.EH = G.EH || {};
  var C = EH.C;

  function near(s, list, r, test) {
    var p = s.player, best = null, bd = r;
    for (var i = 0; i < list.length; i++) {
      var o = list[i];
      if (test && !test(o)) continue;
      var d = EH.dist(p.x, p.z, o.x, o.z);
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  }
  var FIRE = { x: 0, z: 0, y: 1.2 };
  function dFire(s) { return EH.dist(s.player.x, s.player.z, 0, 0); }

  // order matters: the first one that is ready shows next
  // when(s) returns: false (not now), true (no target), or { x, z } (world target) ; ui: button to glow
  EH.HINTS = [
    { id: 'welcome', lines: ['Hi {name}! This fire keeps you safe.', 'Keep it burning for 10 nights.'], when: function (s) { return FIRE; } },
    { id: 'walk', lines: ['{walk}', 'Drag the screen to look around.'], when: function (s) { return s.playTime > 4; } },
    { id: 'sprint', ui: 'sprint', lines: ['{run} to run fast!', 'The green bar gets low. Walk to fill it.'], when: function (s) { return s.playTime > 20 && !s.flags.sprinted && s.player.speed > 1; } },
    { id: 'stick', lines: ['This is a stick.', '{act} to pick it up.'], when: function (s) { return near(s, s.world.sticks, 9, function (o) { return !o.taken; }) || false; } },
    { id: 'tree', lines: ['This is a tree.', '{act} again and again to chop wood.'], when: function (s) { return s.player.inv.wood >= 1 && near(s, s.world.trees, 5, function (o) { return !o.down; }) || false; } },
    { id: 'logs', lines: ['Logs fell on the ground!', '{act} to put them in your sack.'], when: function (s) { return near(s, s.drops, 8, function (o) { return o.item === 'wood'; }) || false; } },
    { id: 'feed', lines: ['Bring wood to the fire.', '{act} at the fire to feed it.'], when: function (s) { return s.player.inv.wood >= 3 ? FIRE : false; } },
    { id: 'ring', lines: ['See the glowing dots?', 'Inside the ring you are safe.'], when: function (s) { return s.flags.fed && dFire(s) < 10 ? FIRE : false; } },
    { id: 'berries', lines: ['Red berries! They are good food.', '{act} to pick them.'], when: function (s) { return near(s, s.world.bushes, 9, function (o) { return o.berries > 0; }) || false; } },
    { id: 'mushroom', lines: ['Brown mushrooms are good food.', 'Red mushrooms make you sick. Skip them!'], when: function (s) { return near(s, s.world.mushrooms, 7, function (o) { return !o.taken; }) || false; } },
    { id: 'stones', lines: ['A pile of stones!', 'You need stones to make tools.'], when: function (s) { return near(s, s.world.stonePiles, 9, function (o) { return !o.taken; }) || false; } },
    { id: 'bench', lines: ['This is your work bench.', '{act} here to make tools. Torches work anywhere.'], when: function (s) { return EH.dist(s.player.x, s.player.z, EH.BENCH.x, EH.BENCH.z) < 9 && s.playTime > 12 ? { x: EH.BENCH.x, z: EH.BENCH.z, y: 1.6 } : false; } },
    { id: 'craft', lines: ['You can make an axe now!', 'Go to the work bench. {act} there.'], when: function (s) { return !s.player.tools.axe && s.player.inv.wood >= 3 && s.player.inv.stone >= 2 ? { x: EH.BENCH.x, z: EH.BENCH.z, y: 1.6 } : false; } },
    { id: 'box', lines: ['This is the Camp Box.', 'Things in the box stay safe. {act} to open.'], when: function (s) { return EH.carried(s) >= 12 && EH.dist(s.player.x, s.player.z, 0, 0) < 9 ? { x: EH.BOX.x, z: EH.BOX.z, y: 1.3 } : false; } },
    { id: 'zoom', lines: ['{zoom}', 'Zoom all the way in to see with your own eyes!'], when: function (s) { return s.playTime > 45; } },
    { id: 'hungry', lines: ['Your tummy is rumbling.', '{eat} to eat some food.'], ui: 'eat', when: function (s) { return s.player.food < 55; } },
    { id: 'bunny', lines: ['A bunny! Bunnies give meat and fur.', '{run} to catch it.'], when: function (s) { return near(s, s.bunnies, 12, function (o) { return !o.dead; }) || false; } },
    { id: 'cook', lines: ['Raw meat can make you sick.', '{cook} at the fire to cook it.'], ui: 'cook', when: function (s) { return s.player.inv.meat > 0 ? FIRE : false; } },
    { id: 'wolf', lines: ['Look out, a wolf! Wolves bite.', 'A spear helps. Or run away!'], when: function (s) { return near(s, s.wolves, 18, function (o) { return !o.dead; }) || false; } },
    { id: 'trader', lines: ['This is Bramble. Bramble loves to trade!', 'Bring fur and pelts. {act} to trade.'], when: function (s) { var t = s.world.trader; return t && EH.dist(s.player.x, s.player.z, t.x, t.z) < 14 ? { x: t.x, z: t.z, y: 2.6 } : false; } },
    { id: 'chest', lines: ['A treasure chest!', 'Go open it. {act}.'], when: function (s) { return near(s, s.world.chests, 12, function (o) { return !o.opened; }) || false; } },
    { id: 'stone', lines: ['A glowing Whisper Stone.', 'Go read it. It tells a secret.'], when: function (s) { return near(s, s.world.stones, 16, function (o) { return !o.read; }) || false; } },
    { id: 'shine', lines: ['Something shiny is on the ground!', 'Go pick it up.'], when: function (s) { return near(s, s.world.keepsakes, 9, function (o) { return !o.found; }) || false; } },
    { id: 'fern', lines: ['These are ferns.', 'Stand still in them to hide at night.'], when: function (s) { return s.player.inFern; } },
    { id: 'bag', lines: ['Your sack is full!', 'Put things in the Camp Box. Or make a bigger sack.'], when: function (s) { return EH.carried(s) >= EH.capacity(s); } },
    { id: 'firelow', lines: ['The fire is getting small.', 'Feed it wood soon!'], when: function (s) { return s.camp.fuel > 0 && s.camp.fuel < 30 ? FIRE : false; } },
    { id: 'dusk', lines: ['The sun is going down.', 'Go back to the fire now!'], when: function (s) { return EH.phase(s) === 'dusk' ? FIRE : false; } },
    { id: 'night', lines: ['It is night. The Gloam is out.', 'Stay inside the fire ring.'], when: function (s) { return EH.isNight(s) ? FIRE : false; } },
    { id: 'gloam', lines: ['That is the Gloam!', 'It cannot go into firelight.'], when: function (s) { var g = s.gloam; return g.active && g.alpha > 0.5 && g.near > 0.15 ? { x: g.x, z: g.z, y: 3.2 } : false; } },
    { id: 'torch', lines: ['A torch keeps the Gloam back.', '{torch} to light one.'], ui: 'torch', when: function (s) { return EH.isNight(s) && s.player.torches > 0 && dFire(s) > 12 && s.player.torch <= 0; } },
    { id: 'cold', lines: ['Brr! You are cold.', 'Warm up by the fire.'], when: function (s) { return s.player.warm < 40 ? FIRE : false; } },
    { id: 'ko', lines: ['You got knocked out. You dropped some things.', 'Go back and pick them up!'], when: function (s) { return s.stats.kos > 0 && s.player.ko <= 0; } },
    { id: 'map', lines: ['Want to see where you went?', '{map} to open the map.'], ui: 'map', when: function (s) { return s.stats.dist > 120; } }
  ];

  var WORDS = {
    touch: { act: 'Tap ACT', eat: 'Tap Eat', cook: 'Tap Cook', torch: 'Tap Torch', craft: 'Tap Craft', map: 'Tap Map', run: 'Tap Sprint', zoom: 'Pinch, or tap + and -, to zoom.', walk: 'Use your left thumb to walk.' },
    keys: { act: 'Press E', eat: 'Press Q', cook: 'Press F', torch: 'Press T', craft: 'Press C', map: 'Press M', run: 'Hold Shift', zoom: 'Roll the mouse wheel to zoom.', walk: 'Use W A S D to walk.' }
  };
  EH.hintText = function (h, s, touch) {
    var w = WORDS[touch ? 'touch' : 'keys'];
    return h.lines.map(function (l) {
      return l.replace(/\{(\w+)\}/g, function (m, k) { return k === 'name' ? s.player.name : (w[k] || m); });
    });
  };

  // is the tutorial window open right now?
  EH.hintsActive = function (s) {
    var f = s.flags;
    if (f.hintsOff) return false;
    if (s.won || s.gameOver) return false;
    return s.day === 1 || f.hintReplayDay === s.day;
  };
  // next hint to show, or null. Marks nothing: call EH.markHint when shown.
  EH.nextHint = function (s) {
    if (!EH.hintsActive(s)) return null;
    var seen = s.flags.hintsSeen || {};
    for (var i = 0; i < EH.HINTS.length; i++) {
      var h = EH.HINTS[i];
      if (seen[h.id]) continue;
      var t = h.when(s);
      if (t) return { hint: h, target: (t && typeof t === 'object') ? t : null };
    }
    return null;
  };
  EH.markHint = function (s, id) { s.flags.hintsSeen = s.flags.hintsSeen || {}; s.flags.hintsSeen[id] = 1; };
  EH.replayHints = function (s) { s.flags.hintsSeen = {}; s.flags.hintsOff = false; s.flags.hintReplayDay = s.day; };

  if (typeof module !== 'undefined' && module.exports) module.exports = EH;
})(typeof globalThis !== 'undefined' ? globalThis : this);
