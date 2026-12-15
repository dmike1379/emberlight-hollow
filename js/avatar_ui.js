/* Emberlight Hollow - avatar_ui.js
   The "Make your explorer" screen: tabs of options, color swatches, randomize,
   emote buttons, and a live 3D preview that turns slowly (its own small Babylon scene). */
(function (G) {
  'use strict';
  var EH = G.EH = G.EH || {};
  function $(id) { return document.getElementById(id); }

  var TABS = [
    ['Body', ['skin', 'eyes', 'eyeColor', 'facePaint']],
    ['Hair', ['hair', 'hairColor']],
    ['Hat', ['hat', 'hatColor']],
    ['Outfit', ['outfit', 'outfitColor', 'pantsColor']],
    ['Gear', ['backpack', 'packColor', 'scarf', 'scarfColor', 'boots', 'bootsColor', 'glasses']],
    ['Moves', ['emote']]
  ];

  EH.createAvatarEditor = function (audio) {
    var av = null, tab = 0, cb = null, tools = null;
    var engine = null, scene = null, model = null, emote = null, emoteT = 0, rebuild = false;

    function startPreview() {
      var B = BABYLON, V3 = B.Vector3;
      var canvas = $('avatarCanvas');
      engine = new B.Engine(canvas, true, { preserveDrawingBuffer: false, stencil: true }, false);
      engine.setHardwareScalingLevel(1 / Math.min(G.devicePixelRatio || 1, 1.5));
      scene = new B.Scene(engine);
      scene.clearColor = new B.Color4(0.07, 0.05, 0.05, 1);
      var cam = new B.ArcRotateCamera('pc', Math.PI / 2, 1.3, 3.3, new V3(0, 1.0, 0), scene);
      cam.lowerRadiusLimit = 2; cam.upperRadiusLimit = 5; cam.lowerBetaLimit = 0.6; cam.upperBetaLimit = 1.6;
      cam.wheelPrecision = 60; cam.pinchPrecision = 120; cam.minZ = 0.1;
      cam.attachControl(canvas, true);
      cam.useAutoRotationBehavior = true;
      cam.autoRotationBehavior.idleRotationSpeed = 0.5; cam.autoRotationBehavior.idleRotationWaitTime = 1500;
      var hemi = new B.HemisphericLight('h', new V3(0, 1, 0), scene);
      hemi.intensity = 0.55; hemi.diffuse = new B.Color3(0.75, 0.8, 1); hemi.groundColor = new B.Color3(0.2, 0.15, 0.12);
      var sun = new B.DirectionalLight('d', new V3(-0.4, -1, -0.6), scene); sun.intensity = 0.8; sun.position = new V3(4, 8, 6);
      var fire = new B.PointLight('f', new V3(1.4, 0.4, 1.4), scene); fire.diffuse = new B.Color3(1, 0.55, 0.2); fire.intensity = 0.9; fire.range = 6;
      var gnd = B.MeshBuilder.CreateCylinder('g', { height: 0.1, diameter: 2.4, tessellation: 12 }, scene);
      var gm = new B.StandardMaterial('gm', scene); gm.diffuseColor = new B.Color3(0.18, 0.3, 0.15); gm.specularColor = new B.Color3(0, 0, 0);
      gnd.material = gm; gnd.position.y = -0.05; gnd.convertToFlatShadedMesh();
      var t0 = 0;
      engine.runRenderLoop(function () {
        var dt = Math.min(0.1, engine.getDeltaTime() / 1000 || 0.016);
        t0 += dt;
        fire.intensity = 0.8 + Math.sin(t0 * 13) * 0.08 + Math.sin(t0 * 7) * 0.06;
        if (rebuild) { rebuild = false; build(); }
        if (model) {
          emoteT = Math.max(0, emoteT - dt);
          model.animate(dt, { speed: 0, emote: emoteT > 0 ? emote : null, emoteT: emoteT });
        }
        scene.render();
      });
      G.addEventListener('resize', resize);
      build();
    }
    function resize() { if (engine) engine.resize(); }
    function stopPreview() {
      G.removeEventListener('resize', resize);
      if (model) { model.dispose(); model = null; }
      if (engine) { engine.stopRenderLoop(); scene.dispose(); engine.dispose(); engine = null; scene = null; }
    }
    function build() {
      if (!scene) return;
      if (model) model.dispose();
      model = EH.buildAvatar(scene, av);
      model.setGear(tools || {}, false);
    }

    function renderOptions() {
      var t = '';
      TABS.forEach(function (tb, i) { t += '<button class="tab' + (i === tab ? ' sel' : '') + '" data-tab="' + i + '">' + tb[0] + '</button>'; });
      $('avTabs').innerHTML = t;
      var h = '';
      TABS[tab][1].forEach(function (key) {
        var d = EH.AVATAR[key];
        h += '<div class="optgroup"><div class="lbl">' + d.label + '</div><div class="chips">';
        // colors won from Bramble (v3) show on clothes and gear
        var extra = ['hatColor', 'outfitColor', 'packColor', 'scarfColor', 'bootsColor'].indexOf(key) >= 0 ? (EH.extraColors || []) : [];
        if (d.colors) d.colors.concat(extra).forEach(function (c) { h += '<div class="csw' + (av[key] === c ? ' sel' : '') + '" style="background:' + c + '" data-k="' + key + '" data-v="' + c + '"></div>'; });
        else d.options.forEach(function (o) { h += '<button class="opt' + (av[key] === o.id ? ' sel' : '') + '" data-k="' + key + '" data-v="' + o.id + '">' + o.name + '</button>'; });
        h += '</div></div>';
      });
      $('avOptions').innerHTML = h;
      var e = '';
      EH.AVATAR.emote.options.forEach(function (o) { e += '<button class="opt" data-emote="' + o.id + '">' + o.name + '</button>'; });
      $('emoteRow').innerHTML = e;
    }
    // one click handler for everything inside the panel
    $('avatarPanel').addEventListener('click', function (ev) {
      var el = ev.target.closest('[data-tab],[data-k],[data-emote]');
      if (!el) return;
      if (el.hasAttribute('data-tab')) { tab = +el.getAttribute('data-tab'); renderOptions(); }
      else if (el.hasAttribute('data-k')) {
        av[el.getAttribute('data-k')] = el.getAttribute('data-v'); rebuild = true; renderOptions();
        if (el.getAttribute('data-k') === 'emote') { emote = av.emote; emoteT = 2.4; }
      } else { emote = el.getAttribute('data-emote'); emoteT = 2.4; }
      if (audio) audio.play('click');
    });
    $('avRandom').addEventListener('click', function () {
      av = EH.randomAvatar(); rebuild = true; renderOptions(); emote = 'cheer'; emoteT = 2.4;
      if (audio) audio.play('craft');
    });
    $('avBack').addEventListener('click', function () { var c = cb; close(); if (c && c.onBack) c.onBack(); });
    $('avDone').addEventListener('click', function () {
      var name = ($('nameInput').value || '').trim().slice(0, 14) || 'Explorer';
      var out = EH.normalizeAvatar(av), c = cb;
      close();
      if (c && c.onDone) c.onDone(out, name);
    });

    function close() { stopPreview(); $('avatarPanel').classList.add('hidden'); cb = null; }

    return {
      // mode: 'new' or 'edit'; callbacks: { onDone(avatar, name), onBack() }
      open: function (avatar, name, mode, callbacks, ownedTools) {
        av = EH.normalizeAvatar(avatar); cb = callbacks; tools = ownedTools || null; tab = 0;
        $('nameInput').value = name || '';
        $('avTitle').textContent = mode === 'edit' ? 'Change your look' : 'Make your explorer';
        $('avDone').textContent = mode === 'edit' ? 'Save my look' : 'Start!';
        $('avBack').textContent = mode === 'edit' ? 'Cancel' : 'Back';
        $('avatarPanel').classList.remove('hidden');
        renderOptions();
        startPreview();
      },
      isOpen: function () { return !!engine; },
      current: function () { return av; }
    };
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
