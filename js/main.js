/* Emberlight Hollow - main.js
   Title screen, game loop, autosave, and the glue between rules, drawing, sound and HUD. */
(function (G) {
  'use strict';
  var EH = G.EH, C = EH.C;
  function $(id) { return document.getElementById(id); }

  var ui = EH.createUI();
  var audio = EH.createAudio();
  var canvas = $('game');
  var mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && Math.min(G.screen.width, G.screen.height) < 900);
  var debug = /[?&]debug=1/.test(location.search);

  var state = null, renderer = null, input = null;
  var playing = false, paused = false, saveTimer = 30, koShown = false, ended = false;
  var pending = null;   // intents from menus (craft, store, drop, take, trade), applied next frame
  function queue(o) { pending = pending || {}; for (var k in o) pending[k] = o[k]; }

  // ---------- engine check ----------
  if (typeof BABYLON === 'undefined') {
    $('errorText').textContent = 'The game could not load. Check the internet. Then try again.';
    ui.show('errorPanel'); ui.hide('title');
    return;
  }

  // ---------- title screen ----------
  var editor = EH.createAvatarEditor(audio);
  function lastLook() {
    var name = '', av = null;
    try { name = localStorage.getItem('emberlight_name') || ''; av = JSON.parse(localStorage.getItem('emberlight_avatar') || 'null'); } catch (e) { /* ignore */ }
    return { name: name, avatar: av || EH.randomAvatar() };
  }
  function rememberLook(name, av) {
    try { localStorage.setItem('emberlight_name', name); localStorage.setItem('emberlight_avatar', JSON.stringify(av)); } catch (e) { /* ignore */ }
  }

  function refreshTitle() {
    var s = EH.load();
    if (s && !s.won) {
      ui.show('continueBox');
      var phase = EH.isNight(s) ? 'Night ' + s.night : 'Day ' + s.day;
      $('continueInfo').textContent = s.player.name + ' · ' + phase + ' · ' + s.night + ' of ' + C.NIGHTS_TO_WIN + ' nights';
      $('newBtn').textContent = 'New Game';
    } else {
      ui.hide('continueBox'); $('newBtn').textContent = 'New Game';
    }
  }
  refreshTitle();

  $('continueBtn').addEventListener('click', function () {
    audio.unlock(); audio.play('click');
    var s = EH.load();
    if (!s) { $('loadMsg').textContent = 'That save is broken. Start a new game.'; return; }
    begin(s, false);
  });
  var confirmNew = false;
  $('newBtn').addEventListener('click', function () {
    audio.unlock(); audio.play('click');
    var old = EH.load();
    if (old && !old.won && !confirmNew) {
      confirmNew = true; $('newBtn').textContent = 'Tap again to start over. ' + old.player.name + "'s game will go away.";
      setTimeout(function () { confirmNew = false; refreshTitle(); }, 4000);
      return;
    }
    confirmNew = false;
    var look = lastLook();
    ui.hide('title');
    editor.open(look.avatar, look.name, 'new', {
      onDone: function (av, name) {
        rememberLook(name, av);
        EH.clearSave();
        begin(EH.newState({ name: name, avatar: av }), true);
      },
      onBack: function () { refreshTitle(); ui.show('title'); }
    });
  });
  $('lookBtn').addEventListener('click', function () {
    EH.extraColors = state.unlocks.map(function (u) { return EH.UNLOCK_COLORS[u]; });
    ui.close(); pause();
    var p = state.player;
    editor.open(p.avatar, p.name, 'edit', {
      onDone: function (av, name) {
        p.avatar = av; p.name = name; p.color = av.outfitColor;
        renderer.setAvatar(av); rememberLook(name, av); EH.save(state); favoriteLabel();
        ui.toast('Looking great, ' + name + '!');
        ui.open('pausePanel', resume);
      },
      onBack: function () { ui.open('pausePanel', resume); }
    }, p.tools);
  });
  $('howBtn').addEventListener('click', function () { ui.open('howPanel'); });
  $('howBtn2').addEventListener('click', function () { ui.open('howPanel', function () { ui.open('pausePanel', resume); }); });
  $('soundBtn').addEventListener('click', function () { audio.setMuted(!audio.isMuted()); $('soundBtn').textContent = 'Sound: ' + (audio.isMuted() ? 'off' : 'on'); });
  $('quitBtn').addEventListener('click', function () { EH.save(state); toTitle(); });
  $('retryBtn').addEventListener('click', function () {
    var s = EH.load(C.CHECKPOINT_KEY) || EH.load();
    ui.close(); ui.hide('overPanel');
    if (s) {
      s.camp.fuel = Math.max(s.camp.fuel, 50);   // a little help so the retry is winnable
      begin(s, false);
      ui.toast('We added wood to the fire. Keep it going!', true);
    } else toTitle();
  });
  $('overTitleBtn').addEventListener('click', function () { ui.hide('overPanel'); toTitle(); });
  $('againBtn').addEventListener('click', function () { ui.hide('winPanel'); EH.clearSave(); toTitle(); });
  $('minimap').addEventListener('click', function () { openMap(); });

  // ---------- start a game ----------
  function begin(s, isNew) {
    state = s;
    finaleT = -1;
    ui.hide('title'); ui.close(); ui.resetMap(); ui.hide('winPanel'); ui.hide('overPanel'); ui.hide('koPanel');
    $('loadMsg').textContent = '';
    $('fade').style.opacity = 1;
    if (renderer) { renderer.dispose(); renderer = null; }
    try {
      renderer = EH.createRenderer(canvas, state, { mobile: mobile });
    } catch (err) {
      $('errorText').textContent = 'The game cannot start on this device. (' + (err && err.message) + ')';
      ui.show('errorPanel'); console.error(err); return;
    }
    if (!input) {
      input = EH.createInput(canvas, ui);
      input.on('craft', function () { if (editor.isOpen()) return; if (playing && !ui.isOpen()) openCraft(); else if (ui.openName() === 'craftPanel') ui.close(); });
      input.on('map', function () { if (editor.isOpen()) return; if (playing && !ui.isOpen()) openMap(); else if (ui.openName() === 'mapPanel') ui.close(); });
      input.on('sack', function () { if (editor.isOpen()) return; if (playing && !ui.isOpen()) openSack(); else if (ui.openName() === 'sackPanel') ui.close(); });
      input.on('journal', function () { if (editor.isOpen()) return; if (playing && !ui.isOpen()) { pause(); ui.openJournal(state, resume); } else if (ui.openName() === 'journalPanel') ui.close(); });
      input.on('pause', function () {
        if (!playing || editor.isOpen()) return;
        if (ui.isOpen()) ui.close(); else { pause(); ui.open('pausePanel', resume); }
      });
    }
    input.cam.yaw = 0; input.cam.pitch = 0.42; input.setZoom(settings.zoom || (mobile ? 9.5 : 8.5));
    renderer.setCamera(input.cam);
    if (mobile || ('ontouchstart' in G && navigator.maxTouchPoints > 0)) ui.setTouch(true);
    ui.show('hud');
    playing = true; paused = false; ended = false; koShown = false; saveTimer = 30;
    input.setEnabled(true);
    setTimeout(function () { $('fade').style.opacity = 0; }, 150);
    closeHint(); hintGap = 1.5; updatePauseLabels(); favoriteLabel(); checkRotate(); applySettings();
    if (isNew) {
      EH.save(state);
    } else {
      ui.toast('Welcome back, ' + state.player.name + '!', true);
    }
    engine().runRenderLoop(frame);
    G.addEventListener('resize', onResize);
  }
  function engine() { return renderer.engine; }
  function onResize() { if (renderer) renderer.resize(); }

  function toTitle() {
    playing = false; paused = false;
    if (renderer) { renderer.dispose(); renderer = null; }
    if (input) input.setEnabled(false);
    ui.close(); ui.hide('hud'); closeHint(); ui.hide('koPanel');
    refreshTitle(); ui.show('title');
  }

  function pause() { paused = true; if (input) input.setEnabled(false); updatePauseLabels(); }
  function resume() { paused = false; if (input) input.setEnabled(true); }
  function openCraft() {
    pause();
    ui.openCraft(state, function (id) { queue({ craft: id }); }, function (dir) { queue({ store: dir }); }, resume);
  }
  function openSack() { if (!playing || ui.isOpen()) return; pause(); ui.openSack(state, queue, resume); }
  function openTrade() { if (!playing || ui.isOpen()) return; pause(); ui.openTrade(state, function (id) { queue({ trade: id }); }, resume); }
  function openMap() { if (!playing || ui.isOpen()) return; pause(); ui.openMap(state, resume); }

  // ---------- events from the rules ----------
  function handleEvent(e) {
    audio.event(e);
    renderer.handleEvent(e, state);
    var p = state.player;
    switch (e.type) {
      case 'toast': ui.toast(e.text, e.long); break;
      case 'tired': ui.toast('Out of breath! Walk to rest.'); break;
      case 'lore':
        pause(); ui.openLore(e.text, e.idx, resume); break;
      case 'dusk':
        ui.toast('Sunset! Night ' + e.night + ' is coming.', true);
        EH.save(state, C.CHECKPOINT_KEY); EH.save(state);
        break;
      case 'nightstart':
        ui.toast('Night ' + e.night + ' of ' + C.NIGHTS_TO_WIN, true);
        if (e.night === C.NIGHTS_TO_WIN) ui.toast('The last night! Keep the fire big.', true);
        break;
      case 'dawn':
        ui.toast('Morning! You made it through night ' + e.night + '.', true);
        EH.save(state);
        break;
      case 'firelow': if (EH.isNight(state) || state.t > C.DAY_END) ui.toast('The fire is small. Add wood!', true); break;
      case 'fireout': ui.toast('The fire went out! Light it with 3 wood.', true); break;
      case 'ko':
        koShown = true;
        $('koText').textContent = (e.why === 'gloam' ? 'The Gloam got you.' : e.why === 'cold' ? 'You got too cold.' : e.why === 'hunger' ? 'You got too hungry.' : 'You got hurt too much.') +
          ' You wake up by the fire. You lost ' + e.lost + ' things.';
        ui.show('koPanel'); $('fade').style.opacity = 0.85;
        break;
      case 'respawn':
        ui.hide('koPanel'); $('fade').style.opacity = 0; koShown = false;
        break;
      case 'gameover':
        playing = false; ended = true; input.setEnabled(false);
        setTimeout(function () { ui.show('overPanel'); }, 900);
        break;
      case 'win':
        ended = true; input.setEnabled(false);
        EH.save(state);
        finale();
        break;
      case 'craft': ui.refreshCraft(state); if (e.id === 'pack') renderer.setAvatar(state.player.avatar); break;
      case 'openCraft': openCraft(); break;
      case 'openSack': openSack(); break;
      case 'openTrade': openTrade(); break;
      case 'trade': ui.refreshCraft(state); EH.extraColors = state.unlocks.map(function (u) { return EH.UNLOCK_COLORS[u]; }); break;
    }
    // first-time guidance
    var f = state.flags;
  }

  // ---------- finale ----------
  var finaleT = -1;
  function finale() {
    finaleT = 0;
    var trueEnd = state.ending === 'true';
    $('winTitle').textContent = trueEnd ? 'The Dawn Lantern shines!' : 'You made it 10 nights!';
    $('winText').textContent = trueEnd
      ? 'The sun comes up. The Lantern shines gold. The Gloam turns into mist and is gone. The forest is safe now. You did it, ' + state.player.name + '!'
      : 'The sun comes up. The Gloam runs far away. You kept the fire going, ' + state.player.name + '! Next time, find all 5 Sun Shards. Then the Gloam goes away for good.';
    var st = state.stats;
    $('winStats').innerHTML = 'Wood: ' + st.wood + ' &middot; Bunnies: ' + st.bunnies + ' &middot; Wolves: ' + st.wolves + ' &middot; Chests: ' + st.chests +
      ' &middot; Treasures: ' + state.found.keepsakes.length + '/' + EH.KEEPSAKES.length + ' &middot; Stones read: ' + state.found.lore.length + '/7 &middot; Knocked out: ' + st.kos +
      ' &middot; Time played: ' + Math.round(state.playTime / 60) + ' min';
  }

  // ---------- tutorial hints (first day and first night only) ----------
  var hint = null, hintT = 0, hintGap = 2;
  function isTouch() { return document.body.classList.contains('touch'); }
  function closeHint() { if (hint) { hint = null; ui.hideHint(); hintGap = 1.5; } }
  $('hintClose').addEventListener('click', function (e) { e.stopPropagation(); audio.play('click'); closeHint(); });
  $('hintClose').addEventListener('pointerdown', function (e) { e.stopPropagation(); });
  function updateHints(dt) {
    if (hint) {
      hintT += dt;
      var stillTrue = hint.hint.when(state);
      if (!EH.hintsActive(state) || hintT > 11 || (hintT > 3.5 && !stillTrue)) { closeHint(); return; }
      var t = hint.target;
      if (t && typeof t.x === 'number') ui.hintArrow(renderer.project(t.x, t.y != null ? t.y : 1.6, t.z));
      else ui.hintArrow(null);
      return;
    }
    hintGap -= dt;
    if (hintGap > 0) return;
    hintGap = 0.3;
    var n = EH.nextHint(state);
    if (!n) return;
    EH.markHint(state, n.hint.id);
    hint = n; hintT = 0;
    ui.showHint(EH.hintText(n.hint, state, isTouch()), n.hint.ui);
    audio.play('keepsake');
  }
  $('hintsBtn').addEventListener('click', function () {
    state.flags.hintsOff = !state.flags.hintsOff;
    $('hintsBtn').textContent = 'Hints: ' + (state.flags.hintsOff ? 'off' : 'on');
    if (state.flags.hintsOff) closeHint();
  });
  $('replayHintsBtn').addEventListener('click', function () {
    EH.replayHints(state); $('hintsBtn').textContent = 'Hints: on';
    ui.toast('Hints will show again today.', true);
  });
  function updatePauseLabels() { if (state) $('hintsBtn').textContent = 'Hints: ' + (state.flags.hintsOff ? 'off' : 'on'); }
  // phone held upright: suggest turning it (once per visit)
  var rotateSeen = false;
  function checkRotate() {
    var portrait = G.innerHeight > G.innerWidth;
    var show = playing && isTouch() && portrait && !rotateSeen;
    $('rotateTip').classList.toggle('hidden', !show);
  }
  $('rotateOk').addEventListener('click', function () { rotateSeen = true; checkRotate(); });
  G.addEventListener('resize', checkRotate);
  function favoriteLabel() {
    var e = state.player.avatar.emote, o = EH.AVATAR.emote.options.filter(function (x) { return x.id === e; })[0];
    var b = document.querySelector('.tbtn[data-act="emote"]'); if (b && o) b.textContent = o.name;
  }

  // ---------- device settings (v3): fire arrow on/off, flip look ----------
  // Kept on this device (not in the game save), like the sound setting.
  var SETTINGS_KEY = 'emberlight_settings';
  var settings = (function () {
    try { var o = JSON.parse((EH.storage() || { getItem: function () { return null; } }).getItem(SETTINGS_KEY) || '{}'); return { beacon: o.beacon !== false, invert: !!o.invert, zoom: typeof o.zoom === 'number' ? o.zoom : null }; }
    catch (e) { return { beacon: true, invert: false, zoom: null }; }
  })();
  function saveSettings() { var ls = EH.storage(); if (ls) try { ls.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (e) { /* full */ } }
  function applySettings() {
    if (renderer) renderer.setBeacon(settings.beacon);
    if (input) input.setInvert(settings.invert);
    $('beaconBtn').textContent = 'Fire arrow: ' + (settings.beacon ? 'on' : 'off');
    $('invertBtn').textContent = 'Flip look: ' + (settings.invert ? 'on' : 'off');
    if (!settings.beacon) ui.fireArrow(null);
  }
  $('beaconBtn').addEventListener('click', function () { settings.beacon = !settings.beacon; saveSettings(); applySettings(); });
  $('invertBtn').addEventListener('click', function () { settings.invert = !settings.invert; saveSettings(); applySettings(); });
  // remember the zoom on this device (written at most once a second, only when it changed)
  var zoomSaveT = 0;
  function rememberZoom(dt) {
    zoomSaveT -= dt;
    if (zoomSaveT > 0 || !input) return;
    zoomSaveT = 1;
    var z = Math.round(input.cam.want * 10) / 10;
    if (z !== settings.zoom) { settings.zoom = z; saveSettings(); }
  }
  function updateFireArrow() {
    if (!settings.beacon || !renderer) { ui.fireArrow(null); return; }
    ui.fireArrow(renderer.project(0, 8, 0));   // a point on the beacon, 8 m above the fire
  }

  // ---------- loop ----------
  var lastAuto = 0;
  function frame() {
    if (!renderer) return;
    var dt = Math.min(0.1, engine().getDeltaTime() / 1000 || 0.016);
    var sim = playing && !paused && !ui.isOpen();
    if (state && sim) {
      var it = input.collect();
      if (pending) { for (var pk in pending) it[pk] = pending[pk]; pending = null; }
      EH.step(state, it, dt);
    } else if (state && pending) {
      // menu actions happen while a panel is open (time is paused)
      var pi = pending; pending = null;
      EH.step(state, pi, 0.0001);
      ui.refreshCraft(state);
    }
    if (state && state.events.length) {
      var evs = state.events.splice(0, state.events.length);
      for (var i = 0; i < evs.length; i++) handleEvent(evs[i]);
    }
    if (finaleT >= 0 && state) {
      // sunrise sweep: time keeps moving into morning, camera rises
      finaleT += dt;
      // move the clock through dawn into morning over about 9 seconds
      if (state.t > 0.5 || state.t < 0.08) { state.t += dt * 0.012; if (state.t >= 1) state.t -= 1; }
      input.cam.yaw += dt * 0.15; input.cam.pitch = Math.min(0.75, input.cam.pitch + dt * 0.05); input.cam.want = input.cam.dist = Math.max(input.cam.dist, Math.min(18, input.cam.dist + dt * 1.5));
      state.gloam.alpha = Math.max(0, state.gloam.alpha - dt * 0.5);
      if (finaleT > 6 && $('winPanel').classList.contains('hidden')) { audio.play('win'); ui.show('winPanel'); }
    }
    renderer.update(state, sim || finaleT >= 0 ? dt : 0.0001);
    renderer.scene.render();
    if (playing && (!ended || finaleT >= 0)) {
      ui.update(state, dt);
      audio.update(state, dt, !sim);
      if (sim) {
        updateHints(dt);
        updateFireArrow();
        rememberZoom(dt);
        saveTimer -= dt;
        // skip autosave while the fire is out at night, so Continue never loads into a lost night
        if (saveTimer <= 0) { saveTimer = 30; if (!(state.camp.fuel <= 0 && EH.isNight(state))) EH.save(state); }
      }
    }
  }

  document.addEventListener('visibilitychange', function () {
    if (document.hidden && playing && !ended) { EH.save(state); if (!ui.isOpen()) { pause(); ui.open('pausePanel', resume); } }
  });
  G.addEventListener('beforeunload', function () { if (playing && !ended && state) EH.save(state); });

  // ---------- debug hooks for automated checks (?debug=1) ----------
  if (debug) {
    G.EH_DEBUG = {
      state: function () { return state; },
      newGame: function (name) { EH.clearSave(); begin(EH.newState({ name: name || 'Tester', avatar: EH.randomAvatar(), seed: 4242 }), true); },
      editorOpen: function () { return editor.isOpen(); },
      beacon: function () { return renderer.beaconInfo(); },
      project: function (x, y, z) { return renderer.project(x, y, z); },
      fireEdge: function () { var a = $('fireEdge'); return a.classList.contains('hidden') ? null : { x: parseFloat(a.style.left), y: parseFloat(a.style.top) }; },
      settings: function () { return settings; },
      faceFire: function (toward) { var p = state.player; input.cam.yaw = Math.atan2(p.x, p.z) + (toward ? 0 : Math.PI); input.cam.pitch = 0.3; },
      hint: function () { return hint ? { id: hint.hint.id, lines: EH.hintText(hint.hint, state, isTouch()) } : null; },
      setDay: function (d) { state.day = d; },
      giveGear: function (lvl) { var t = state.player.tools; t.cloak = t.sling = true; t.axe = t.pack = lvl || 2; },
      setTools: function (o) { for (var k in o) state.player.tools[k] = o[k]; if (o.bench) state.camp.bench = o.bench; },
      camFront: function () { input.cam.yaw = state.player.yaw; input.cam.pitch = 0.25; input.setZoom(4); },
      camBack: function () { input.cam.yaw = state.player.yaw + Math.PI; input.cam.pitch = 0.3; input.setZoom(4); },
      setT: function (t) { state.t = t; },
      toNight: function (n) { state.night = (n || 2) - 1; state.t = C.DUSK_END - 0.0002; },
      give: function () { ['wood', 'stone', 'fur', 'pelt'].forEach(function (k) { state.player.inv[k] = 10; }); },
      gloamNear: function () { var g = state.gloam, p = state.player; g.active = true; g.state = 'stalk'; g.alpha = 1; var y = input.cam.yaw; g.x = p.x - Math.sin(y) * 7; g.z = p.z - Math.cos(y) * 7; g.timer = 0; },
      move: function (x, z) { state.player.x = x; state.player.z = z; },
      faceTo: function (x, z) { var p = state.player; input.cam.yaw = Math.atan2(p.x - x, p.z - z); input.cam.pitch = 0.3; },
      fps: function () { return renderer ? renderer.engine.getFps() : 0; },
      cam: function () { return input ? { yaw: input.cam.yaw, pitch: input.cam.pitch, dist: input.cam.dist, want: input.cam.want, fp: renderer.firstPerson() } : null; },
      zoom: function (d) { input.setZoom(d); },
      audioState: function () { return audio.ctxState(); },
      fireOut: function () { state.camp.fuel = 0; state.camp.outTimer = C.FIRE_OUT_GRACE - 1; },
      toFinalDawn: function () { state.night = C.NIGHTS_TO_WIN; state.t = C.NIGHT_END - 0.0003; state.camp.fuel = 80; state.player.x = 0; state.player.z = 3; },
      quietGloam: function () { state.gloam.active = false; state.gloam.alpha = 0; },
      openCraft: openCraft, openMap: openMap
    };
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
