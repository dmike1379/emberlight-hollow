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
  // the forest's own keys for the shared input reader (shared/ui/input.js): E/Space act, Q eat, F cook, T torch, R sling,
  // G emote, C craft, M map, J journal, B/I sack, Esc/P pause. collect() keys stay the same: the guest sends them to the room.
  var EMBER_KEYS = {
    edgeKeys: { KeyE: 'action', Space: 'action', KeyQ: 'eat', KeyF: 'cook', KeyT: 'torch', KeyR: 'sling', KeyG: 'emote' },
    fireKeys: { KeyC: 'craft', KeyM: 'map', KeyJ: 'journal', KeyB: 'sack', KeyI: 'sack', Escape: 'pause', KeyP: 'pause' },
    fireActs: ['craft', 'map', 'journal', 'pause', 'sack'],
    edges: ['eat', 'cook', 'torch', 'sling', 'emote'],
    stick: false
  };
  // v4: 'solo' (playing alone), 'host' (runs the world for everyone) or 'guest' (joined a friend's game)
  var mode = 'solo', net = null, mySlot = 0, waitShown = false;
  // the world save belongs to the host; a partner only keeps their own sack and tools
  function saveNow(key) {
    if (!state) return;
    if (mode === 'guest') { EH.savePartnerProgress(state.player); return; }
    EH.save(state, key);
  }
  // v4.2: opened from Cutesy Town (?from=town): a portal at camp and Back to town buttons (totown.js)
  var TOWN = EH.TOWN || { on: false }, portal = null, townAsk = { asking: false, held: false }, townGone = false;
  function goTown() {
    if (townGone) return; townGone = true;
    audio.play('click');
    if (playing && !ended && state) saveNow();      // the same save as "Save and quit"
    endCoop();
    ui.close(); $('fade').style.opacity = 1;
    EH.goTo(EH.townUrl());
  }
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
        renderer.setAvatar(av); rememberLook(name, av); saveNow(); favoriteLabel();
        if (mode === 'guest') queue({ look: { av: av, n: name } });
        ui.toast('Looking great, ' + name + '!');
        ui.open('pausePanel', resume);
      },
      onBack: function () { ui.open('pausePanel', resume); }
    }, p.tools);
  });
  $('howBtn').addEventListener('click', function () { ui.open('howPanel'); });
  $('howBtn2').addEventListener('click', function () { ui.open('howPanel', function () { ui.open('pausePanel', resume); }); });
  $('soundBtn').addEventListener('click', function () { audio.setMuted(!audio.isMuted()); $('soundBtn').textContent = 'Sound: ' + (audio.isMuted() ? 'off' : 'on'); });
  $('quitBtn').addEventListener('click', function () { saveNow(); toTitle(); });
  if (TOWN.on) {
    ui.show('townBtn'); ui.show('townBtn2');
    $('townBtn').addEventListener('click', function () { audio.unlock(); goTown(); });
    $('townBtn2').addEventListener('click', goTown);
    $('townGo').addEventListener('click', goTown);
  }
  $('retryBtn').addEventListener('click', function () {
    var s = EH.load(C.CHECKPOINT_KEY) || EH.load();
    ui.close(); ui.hide('overPanel');
    if (mode === 'host' && s) {
      var code = net.code; endCoop(); toTitle();
      s.camp.fuel = Math.max(s.camp.fuel, 50);
      startHost(code, s);
      return;
    }
    if (s) {
      s.camp.fuel = Math.max(s.camp.fuel, 50);   // a little help so the retry is winnable
      begin(s, false);
      ui.toast('We added wood to the fire. Keep it going!', true);
    } else toTitle();
  });
  $('overTitleBtn').addEventListener('click', function () { ui.hide('overPanel'); toTitle(); });
  $('againBtn').addEventListener('click', function () { ui.hide('winPanel'); if (mode !== 'guest') EH.clearSave(); toTitle(); });
  $('minimap').addEventListener('click', function () { openMap(); });

  // ---------- start a game ----------
  function begin(s, isNew) {
    state = s;
    finaleT = -1;
    ui.hide('title'); ui.close(); ui.resetMap(); ui.hide('winPanel'); ui.hide('overPanel'); ui.hide('koPanel');
    $('loadMsg').textContent = '';
    $('fade').style.opacity = 1;
    if (renderer) { renderer.dispose(); renderer = null; }
    portal = null; townAsk = { asking: false, held: false };
    try {
      renderer = EH.createRenderer(canvas, state, { mobile: mobile });
      if (TOWN.on) portal = EH.buildTownPortal(renderer.scene, state.seed);
    } catch (err) {
      $('errorText').textContent = 'The game cannot start on this device. (' + (err && err.message) + ')';
      ui.show('errorPanel'); console.error(err); return;
    }
    if (!input) {
      input = EH.createInput(canvas, ui, EMBER_KEYS);
      input.on('craft', function () { if (editor.isOpen()) return; if (playing && !ui.isOpen()) openCraft(); else if (ui.openName() === 'craftPanel') ui.close(); });
      input.on('map', function () { if (editor.isOpen()) return; if (playing && !ui.isOpen()) openMap(); else if (ui.openName() === 'mapPanel') ui.close(); });
      input.on('sack', function () { if (editor.isOpen()) return; if (playing && !ui.isOpen()) openSack(); else if (ui.openName() === 'sackPanel') ui.close(); });
      input.on('journal', function () { if (editor.isOpen()) return; if (playing && !ui.isOpen()) { pause(); ui.openJournal(state, resume); } else if (ui.openName() === 'journalPanel') ui.close(); });
      input.on('pause', function () {
        if (!playing || editor.isOpen()) return;
        closeOrPause();
      });
    }
    input.cam.yaw = 0; input.cam.pitch = 0.42; input.setZoom(settings.zoom || (mobile ? 9.5 : 8.5));
    renderer.setCamera(input.cam);
    if (mobile || ('ontouchstart' in G && navigator.maxTouchPoints > 0)) ui.setTouch(true);
    ui.show('hud');
    playing = true; paused = false; ended = false; koShown = false; saveTimer = 30;
    guardBack();
    input.setEnabled(true);
    setTimeout(function () { $('fade').style.opacity = 0; }, 150);
    closeHint(); hintGap = 1.5; updatePauseLabels(); favoriteLabel(); checkRotate(); applySettings();
    if (isNew) {
      saveNow();
    } else if (mode === 'guest') {
      ui.toast('You joined ' + state.players[0].name + "'s game!", true);
    } else {
      ui.toast('Welcome back, ' + state.player.name + '!', true);
    }
    updateRoomChip();
    if (portal) ui.toast('The glowing portal at camp goes back to town.', true);
    $('retryBtn').classList.toggle('hidden', mode === 'guest');
    if (mode === 'host') { pause(); showCode(); }
    engine().runRenderLoop(frame);
    G.addEventListener('resize', onResize);
  }
  function engine() { return renderer.engine; }
  function onResize() { if (renderer) renderer.resize(); }

  function toTitle() {
    endCoop();
    playing = false; paused = false;
    if (renderer) { renderer.dispose(); renderer = null; }
    portal = null;
    if (input) input.setEnabled(false);
    ui.close(); ui.hide('hud'); closeHint(); ui.hide('koPanel');
    refreshTitle(); ui.show('title');
  }

  function pause() { paused = true; if (input) input.setEnabled(false); updatePauseLabels(); }
  function resume() { paused = false; if (input) input.setEnabled(true); }
  function closeOrPause() { if (ui.isOpen()) ui.close(); else { pause(); ui.open('pausePanel', resume); } }
  // The Back button (or back swipe) closes a window, like the X. It never drops you out of the game.
  function guardBack() { try { if (!(history.state && history.state.emberlight)) history.pushState({ emberlight: 1 }, ''); } catch (e) { /* ignore */ } }
  G.addEventListener('popstate', function () {
    if (!$('signinPanel').classList.contains('hidden')) { guardBack(); $('signinBack').click(); return; }   // Back on the sign-in window = its Back button
    if (!playing && !editor.isOpen()) return;
    guardBack();
    if (editor.isOpen()) $('avBack').click();
    else if (!ended) closeOrPause();
  });
  function openCraft() {
    pause();
    ui.openCraft(state, function (id) { queue({ craft: id }); }, function (dir) { queue({ store: dir }); }, resume);
  }
  function openSack() { if (!playing || ui.isOpen()) return; pause(); ui.openSack(state, queue, resume); }
  function openTrade() { if (!playing || ui.isOpen()) return; pause(); ui.openTrade(state, function (id) { queue({ trade: id }); }, resume); }
  function openMap() { if (!playing || ui.isOpen()) return; pause(); ui.openMap(state, resume); }

  // ---------- events from the rules ----------
  var VISUAL = { treefall: 1, chest: 1, shard: 1, feed: 1, pickup: 1, craft: 1, relight: 1, lantern: 1, keepsake: 1, lore: 1 };
  function handleEvent(e) {
    // together: another player's messages are theirs (we only see the puff of smoke)
    if (e.pid !== undefined && e.pid !== mySlot) {
      if (VISUAL[e.type]) renderer.handleEvent(e, state);
      if (e.type === 'ko' && mode === 'host') ui.toast((state.players[e.pid] || {}).name + ' got knocked out! Go hold ACT next to them.', true);
      return;
    }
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
        saveNow(C.CHECKPOINT_KEY); saveNow();
        break;
      case 'nightstart':
        ui.toast('Night ' + e.night + ' of ' + C.NIGHTS_TO_WIN, true);
        if (e.night === C.NIGHTS_TO_WIN) ui.toast('The last night! Keep the fire big.', true);
        break;
      case 'dawn':
        ui.toast('Morning! You made it through night ' + e.night + '.', true);
        saveNow();
        break;
      case 'firelow': if (EH.isNight(state) || state.t > C.DAY_END) ui.toast('The fire is small. Add wood!', true); break;
      case 'fireout': ui.toast('The fire went out! Light it with 3 wood.', true); break;
      case 'ko':
        koShown = true;
        if (e.down) {
          var mate = otherName();
          $('koText').textContent = (e.why === 'gloam' ? 'The Gloam got you!' : e.why === 'cold' ? 'You got too cold!' : e.why === 'hunger' ? 'You got too hungry!' : 'You got hurt!') +
            ' Wait here. ' + mate + ' can hold ACT next to you to help you up.';
          ui.show('koPanel'); $('fade').style.opacity = 0.55;
          break;
        }
        $('koText').textContent = (e.why === 'gloam' ? 'The Gloam got you.' : e.why === 'cold' ? 'You got too cold.' : e.why === 'hunger' ? 'You got too hungry.' : 'You got hurt too much.') +
          ' You wake up by the fire. You lost ' + e.lost + ' things.';
        ui.show('koPanel'); $('fade').style.opacity = 0.85;
        break;
      case 'respawn':
        ui.hide('koPanel'); $('fade').style.opacity = 0; koShown = false;
        break;
      case 'revived':
        ui.hide('koPanel'); $('fade').style.opacity = 0; koShown = false;
        ui.toast((e.by || 'Your friend') + ' helped you up!', true);
        break;
      case 'helped': ui.toast('You helped ' + e.name + ' up!', true); break;
      case 'joined': if (e.slot !== mySlot) { ui.toast(e.name + (e.back ? ' is back!' : ' joined your game!'), true); updateRoomChip(); } break;
      case 'left': if (e.slot !== mySlot) { ui.toast(e.name + ' left the game.', true); updateRoomChip(); } break;
      case 'gameover':
        playing = false; ended = true; input.setEnabled(false);
        setTimeout(function () { ui.show('overPanel'); }, 900);
        break;
      case 'win':
        ended = true; input.setEnabled(false);
        saveNow();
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

  // ---------- playing together (v4) ----------
  var NO_NET = 'Playing together needs the internet. Ask a grown-up to check the Wi-Fi.';
  var NOT_LISTED = 'This Google account is not on the family list yet. Ask a grown-up to add it.';
  function netError(err) {
    var m = String((err && err.message) || err);
    if (m === 'nohost') return 'No game has that code. Check the letters. Or ask your friend to tap Host first.';
    if (m === 'full') return 'That game is full.';
    if (m === 'taken') return 'That code is busy. Try again.';
    if (m === 'signedout') return 'Sign in to play with friends.';
    if (/permission_denied/i.test(m) || (err && /permission_denied/i.test(String(err.code)))) return NOT_LISTED;   // the rules said no: not on the family list
    if (!navigator.onLine) return NO_NET;
    return 'Could not reach the game. Check the internet and try again.';
  }
  function otherName() {
    var list = state && state.players || [];
    for (var i = 0; i < list.length; i++) if (list[i] && list[i] !== state.player && !list[i].gone) return list[i].name;
    return 'Your friend';
  }
  function updateRoomChip() {
    var chip = $('roomChip');
    if (mode === 'solo' || !net) { chip.classList.add('hidden'); $('pauseCode').classList.add('hidden'); return; }
    var others = (state.players || []).filter(function (p) { return p && p !== state.player && !p.gone; });
    var txt = mode === 'host' ? 'Code ' + net.code + (others.length ? ' · ' + others.map(function (p) { return p.name; }).join(', ') + ' is here' : ' · waiting for a friend')
      : state.players[0].name + "'s game";
    chip.textContent = txt; chip.classList.remove('hidden');
    $('pauseCode').textContent = mode === 'host' ? 'Your game code: ' + net.code : 'Playing in ' + state.players[0].name + "'s game (" + net.code + ')';
    $('pauseCode').classList.remove('hidden');
  }
  function updateDownText() {
    var p = state.player;
    if (p.down && koShown) {
      var pct = Math.round(Math.min(1, (p.reviveT || 0) / C.REVIVE_TIME) * 100);
      if (pct > 0) $('koText').textContent = otherName() + ' is helping you up... ' + pct + '%';
    }
  }
  function showCode() {
    $('codeBig').textContent = net.code;
    $('codeWho').textContent = 'Your friend can join any time while you play.';
    ui.open('codePanel', resume);
  }
  function endCoop() {
    if (!net) return;
    var n = net; net = null;
    try { if (mode === 'host') n.close(); else { EH.savePartnerProgress(state.player); n.leave(); } } catch (e) { /* ignore */ }
    mode = 'solo'; mySlot = 0;
    $('roomChip').classList.add('hidden'); $('pauseCode').classList.add('hidden'); $('retryBtn').classList.remove('hidden');
  }
  function netWait(text) { $('netWaitText').textContent = text; ui.show('netWait'); }
  function needLook(then, back) {
    var look = lastLook(), named = false;
    try { named = !!localStorage.getItem('emberlight_name'); } catch (e) { /* ignore */ }
    if (named) { then(look.name, look.avatar); return; }
    ui.hide('title');
    editor.open(look.avatar, look.name, 'new', {
      onDone: function (av, name) { rememberLook(name, av); then(name, av); },
      onBack: function () { refreshTitle(); ui.show('title'); if (back) back(); }
    });
  }
  // Online play needs the family Google sign-in (the same one as the town). Playing alone never asks.
  // then() runs once someone is signed in; back() if they close the window instead.
  function needSignin(then, back) {
    if (!navigator.onLine) { $('loadMsg').textContent = NO_NET; back(); return; }
    netWait('One moment...');
    EH.netUser(6000).then(function (u) {
      ui.hide('netWait');
      if (u) { then(u); return; }
      signinThen = then; signinBack = back;
      $('signinMsg').textContent = ''; $('signinGo').disabled = false;
      ui.hide('title'); ui.show('signinPanel'); guardBack();
    }).catch(function (err) { ui.hide('netWait'); refreshTitle(); ui.show('title'); $('loadMsg').textContent = netError(err); console.warn('signin', err && err.message); back(); });
  }
  var signinThen = null, signinBack = null;
  $('signinGo').addEventListener('click', function () {
    audio.play('click');
    var btn = this; btn.disabled = true;
    $('signinMsg').textContent = 'Opening Google...';
    EH.netSignIn().then(function () { return EH.netUser(6000); }).then(function (u) {
      btn.disabled = false;
      if (!u) { $('signinMsg').textContent = 'Sign-in did not finish. Try again.'; return; }
      ui.hide('signinPanel'); var f = signinThen; signinThen = signinBack = null; if (f) f(u);
    }).catch(function (err) {
      btn.disabled = false;
      $('signinMsg').textContent = !navigator.onLine ? NO_NET : err && err.code === 'auth/popup-blocked' ?
        'The Google window was blocked. Ask a grown-up to allow pop-ups for this game, then try again.' : 'Sign-in did not finish. Try again.';
      console.warn('signin', err && (err.code || err.message));
    });
  });
  $('signinBack').addEventListener('click', function () {
    ui.hide('signinPanel'); refreshTitle(); ui.show('title');
    var f = signinBack; signinThen = signinBack = null; if (f) f();
  });
  function lastCode(key) { try { var o = JSON.parse(localStorage.getItem(key) || 'null'); return o && Date.now() - o.at < 30 * 60000 ? o.code : null; } catch (e) { return null; } }
  function keepCode(key, code) { try { localStorage.setItem(key, JSON.stringify({ code: code, at: Date.now() })); } catch (e) { /* ignore */ } }
  function startHost(forceCode, fromState) {
    if (!navigator.onLine) { $('loadMsg').textContent = NO_NET; return Promise.resolve(null); }
    return new Promise(function (done) {
      needSignin(function () { needLook(function (name, av) {
        netWait('Making your game...');
        EH.netLoad().then(function (db) {
          var s = fromState || EH.load(), isNew = false;
          if (!s || s.won) { s = EH.newState({ name: name, avatar: av }); isNew = true; }
          var want = forceCode || lastCode('emberlight_hostcode');
          var go = function (c) { return EH.hostRoom(db, s, { code: c, onStatus: function () { if (playing) updateRoomChip(); } }); };
          return go(want).catch(function (err) { if (want && !forceCode && String(err.message) === 'taken') return go(null); throw err; })
            .then(function (room) {
              ui.hide('netWait');
              net = room; mode = 'host'; mySlot = 0;
              keepCode('emberlight_hostcode', room.code);
              begin(s, isNew);
              done(room.code);
            });
        }).catch(function (err) { ui.hide('netWait'); refreshTitle(); ui.show('title'); $('loadMsg').textContent = netError(err); console.warn('host', err && err.message); done(null); });
      }, function () { done(null); }); }, function () { done(null); });
    });
  }
  function startJoin(code) {
    code = EH.cleanCode(code);
    if (!EH.validCode(code)) { $('joinMsg').textContent = 'Type the 4 letters.'; return Promise.resolve(null); }
    if (!navigator.onLine) { $('joinMsg').textContent = NO_NET; return Promise.resolve(null); }
    var look = lastLook(), prog = EH.loadPartnerProgress() || {};
    var prof = { id: EH.deviceId(), name: look.name || 'Explorer', avatar: look.avatar };
    // Firebase refuses undefined, so only send the things this device has
    if (prog.inv) prof.inv = prog.inv;
    if (prog.tools) prof.tools = prog.tools;
    if (typeof prog.torches === 'number') prof.torches = prog.torches;
    $('joinMsg').textContent = 'Finding the game...';
    return EH.netLoad().then(function (db) {
      return EH.netUser(6000).then(function (u) { if (!u) throw new Error('signedout'); return EH.joinRoom(db, code, prof); });
    }).then(function (room) {
      ui.hide('joinPanel'); $('joinMsg').textContent = '';
      net = room; mode = 'guest'; mySlot = room.slot;
      keepCode('emberlight_joincode', code);
      begin(room.state, false);
      return room.slot;
    }).catch(function (err) { $('joinMsg').textContent = netError(err); console.warn('join', err && err.message); return null; });
  }
  $('hostBtn').addEventListener('click', function () { audio.unlock(); audio.play('click'); startHost(); });
  $('joinBtn').addEventListener('click', function () {
    audio.unlock(); audio.play('click');
    needSignin(function () { needLook(function () {
      ui.hide('title'); ui.show('joinPanel');
      $('codeInput').value = lastCode('emberlight_joincode') || '';
      $('joinMsg').textContent = navigator.onLine ? '' : NO_NET;
      setTimeout(function () { $('codeInput').focus(); }, 50);
    }); }, function () {});
  });
  $('codeInput').addEventListener('input', function () { var v = EH.cleanCode(this.value).replace(/[0-9]/g, '').slice(0, 4); if (v !== this.value) this.value = v; });
  $('codeInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') startJoin(this.value); });
  $('joinGo').addEventListener('click', function () { audio.play('click'); startJoin($('codeInput').value); });
  $('joinBack').addEventListener('click', function () { ui.hide('joinPanel'); refreshTitle(); ui.show('title'); });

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
    var e = EH.escapeHtml;
    $('winStats').innerHTML = 'Wood: ' + e(st.wood) + ' &middot; Bunnies: ' + e(st.bunnies) + ' &middot; Wolves: ' + e(st.wolves) + ' &middot; Chests: ' + e(st.chests) +
      ' &middot; Treasures: ' + e(state.found.keepsakes.length) + '/' + EH.KEEPSAKES.length + ' &middot; Stones read: ' + e(state.found.lore.length) + '/7 &middot; Knocked out: ' + e(st.kos) +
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
    if (state && playing && mode === 'host') {
      // together: the world never stops for one player's menu; your own stick just rests
      var hi = sim ? input.collect() : {}, hadPending = !!pending;
      if (pending) { for (var hk in pending) hi[hk] = pending[hk]; pending = null; }
      var byP = net.intents(); byP[0] = hi;
      EH.step(state, { byPlayer: byP }, dt);
      if (hadPending && !sim) ui.refreshCraft(state);
    } else if (state && playing && mode === 'guest') {
      var gi = sim ? input.collect() : {};
      if (pending) { for (var gk in pending) gi[gk] = pending[gk]; pending = null; }
      var gev = net.frame(gi, dt) || [];
      for (var gj = 0; gj < gev.length; gj++) state.events.push(gev[gj]);
      if (net.gotOwn) { net.gotOwn = false; if (ui.isOpen()) ui.refreshCraft(state); updateDownText(); }
      if (net.waiting && !waitShown) { waitShown = true; ui.toast('Waiting for ' + state.players[0].name + '...', true); }
      if (!net.waiting) waitShown = false;
      if (net.ended) { var hn = state.players[0].name; toTitle(); $('loadMsg').textContent = hn + "'s game ended. Ask them to host again. Then tap Join."; return; }
    } else if (state && sim) {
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
      if (mode === 'host') net.events(evs);
      for (var i = 0; i < evs.length; i++) handleEvent(evs[i]);
    }
    if (mode === 'host' && net) { net.tick(dt); if (state.players[1] && state.players[1].down) updateRoomChip(); }
    if (finaleT >= 0 && state) {
      // sunrise sweep: time keeps moving into morning, camera rises
      finaleT += dt;
      // move the clock through dawn into morning over about 9 seconds
      if (state.t > 0.5 || state.t < 0.08) { state.t += dt * 0.012; if (state.t >= 1) state.t -= 1; }
      input.cam.yaw += dt * 0.15; input.cam.pitch = Math.min(0.75, input.cam.pitch + dt * 0.05); input.cam.want = input.cam.dist = Math.max(input.cam.dist, Math.min(18, input.cam.dist + dt * 1.5));
      state.gloam.alpha = Math.max(0, state.gloam.alpha - dt * 0.5);
      if (finaleT > 6 && $('winPanel').classList.contains('hidden')) { audio.play('win'); ui.show('winPanel'); }
    }
    if (portal) {
      portal.update(dt);
      if (sim && !ended && !state.player.down && EH.townPortalCheck(state.player, townAsk)) {
        townAsk.asking = true; pause();
        ui.open('townPanel', function () { townAsk.asking = false; townAsk.held = true; resume(); });
      }
    }
    renderer.update(state, sim || mode !== 'solo' || finaleT >= 0 ? dt : 0.0001);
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
        if (saveTimer <= 0) { saveTimer = 30; if (!(state.camp.fuel <= 0 && EH.isNight(state))) saveNow(); }
      }
    }
  }

  document.addEventListener('visibilitychange', function () {
    if (document.hidden && playing && !ended) { saveNow(); if (!ui.isOpen()) { pause(); ui.open('pausePanel', resume); } }
  });
  // save first (a partner saves only their own things), then leave the room
  G.addEventListener('beforeunload', function () { if (playing && !ended && state) saveNow(); if (net) endCoop(); });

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
      openCraft: openCraft, openMap: openMap,
      // v4: playing together
      host: function (code, fresh) { if (fresh) EH.clearSave(); return startHost(code); },
      join: function (code) { return startJoin(code); },
      signIn: function () { return EH.netLoad().then(function () { return EH.netSignIn(); }); },   // tests: the pretend account (?emu=)
      signinShown: function () { return !$('signinPanel').classList.contains('hidden'); },
      signinMsg: function () { return $('signinMsg').textContent; },
      joinMsg: function () { return $('joinMsg').textContent; },
      net: function () {
        if (!state) return null;
        return { mode: mode, slot: mySlot, code: net ? net.code : null, waiting: net ? !!net.waiting : false,
          players: (state.players || [state.player]).map(function (p) { return p ? { name: p.name, x: p.x, z: p.z, hp: p.hp, ko: p.ko, down: !!p.down, gone: !!p.gone, reviveT: p.reviveT || 0, wood: p.inv.wood, axe: p.tools.axe } : null; }),
          fuel: state.camp.fuel, store: state.camp.store, bench: state.camp.bench, drops: state.drops.length, t: state.t,
          tags: renderer ? renderer.partnerCount() : 0, chip: $('roomChip').textContent, koText: $('koText').textContent, ko: !$('koPanel').classList.contains('hidden') };
      },
      knock: function (slot) { var p = state.players[slot || 0]; p.hp = -5; },
      leave: function () { toTitle(); },
      loadMsg: function () { return $('loadMsg').textContent; },
      playing: function () { return playing; },
      town: function () { return { on: !!TOWN.on, url: TOWN.on ? EH.townUrl() : null, portal: !!portal, asking: ui.openName() === 'townPanel', held: townAsk.held, gone: townGone }; }
    };
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
