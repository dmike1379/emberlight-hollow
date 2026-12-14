/* Emberlight Hollow - input.js
   Keyboard, mouse and touch turned into "intents" for the rules (sim.js)
   and into camera angles for the renderer. */
(function (G) {
  'use strict';
  var EH = G.EH = G.EH || {};

  EH.createInput = function (canvas, ui) {
    var keys = {};
    var edges = {};                 // one-shot presses since last collect()
    var held = { action: false, sprint: false };
    var cam = { yaw: 0, pitch: 0.42, dist: 8.5 };
    var joy = { id: null, x0: 0, y0: 0, dx: 0, dy: 0 };
    var look = { id: null, x: 0, y: 0 };
    var mouse = { down: false, x: 0, y: 0, moved: 0, t: 0 };
    var pinch = {};
    var enabled = true;
    var listeners = {};
    var touchUsed = false;

    function on(name, fn) { listeners[name] = fn; }
    function fire(name) { if (listeners[name]) listeners[name](); }

    // ---------- keyboard ----------
    var KEYMAP = { KeyE: 'action', Space: 'action', KeyQ: 'eat', KeyF: 'cook', KeyT: 'torch', KeyR: 'sling', KeyG: 'emote' };
    G.addEventListener('keydown', function (e) {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      var c = e.code;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].indexOf(c) >= 0) e.preventDefault();
      if (e.repeat) return;
      keys[c] = true;
      if (KEYMAP[c]) { edges[KEYMAP[c]] = true; if (KEYMAP[c] === 'action') held.action = true; }
      if (c === 'KeyC') fire('craft');
      if (c === 'KeyM') fire('map');
      if (c === 'KeyJ') fire('journal');
      if (c === 'Escape' || c === 'KeyP') fire('pause');
    });
    G.addEventListener('keyup', function (e) {
      keys[e.code] = false;
      if (e.code === 'KeyE' || e.code === 'Space') held.action = !!(keys.KeyE || keys.Space);
    });
    G.addEventListener('blur', function () { keys = {}; held.action = false; held.sprint = false; joy.id = null; look.id = null; ui.joystick(false); });

    // ---------- pointer on the 3D view ----------
    canvas.style.touchAction = 'none';
    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    canvas.addEventListener('pointerdown', function (e) {
      if (!enabled) return;
      if (e.pointerType === 'touch') {
        touchUsed = true; ui.setTouch(true);
        var w = G.innerWidth;
        pinch[e.pointerId] = { x: e.clientX, y: e.clientY };
        if (e.clientX < w * 0.45 && joy.id === null) {
          joy.id = e.pointerId; joy.x0 = e.clientX; joy.y0 = e.clientY; joy.dx = 0; joy.dy = 0;
          ui.joystick(true, joy.x0, joy.y0, 0, 0);
        } else if (look.id === null) {
          look.id = e.pointerId; look.x = e.clientX; look.y = e.clientY;
        }
      } else {
        mouse.down = true; mouse.x = e.clientX; mouse.y = e.clientY; mouse.moved = 0; mouse.t = performance.now();
        mouse.button = e.button;
      }
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      e.preventDefault();
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!enabled) return;
      if (e.pointerType === 'touch') {
        var keysP = Object.keys(pinch);
        if (pinch[e.pointerId]) {
          if (keysP.length === 2 && joy.id === null) {
            var other = pinch[keysP[0] == e.pointerId ? keysP[1] : keysP[0]];
            var d0 = Math.hypot(pinch[e.pointerId].x - other.x, pinch[e.pointerId].y - other.y);
            var d1 = Math.hypot(e.clientX - other.x, e.clientY - other.y);
            cam.dist = EH.clamp(cam.dist - (d1 - d0) * 0.03, 4, 15);
          }
          pinch[e.pointerId] = { x: e.clientX, y: e.clientY };
        }
        if (e.pointerId === joy.id) {
          var dx = e.clientX - joy.x0, dy = e.clientY - joy.y0, d = Math.hypot(dx, dy), max = 55;
          if (d > max) { dx *= max / d; dy *= max / d; }
          joy.dx = dx / max; joy.dy = dy / max;
          ui.joystick(true, joy.x0, joy.y0, dx, dy);
        } else if (e.pointerId === look.id) {
          cam.yaw -= (e.clientX - look.x) * 0.008;
          cam.pitch = EH.clamp(cam.pitch + (e.clientY - look.y) * 0.006, 0.08, 1.25);
          look.x = e.clientX; look.y = e.clientY;
        }
      } else if (mouse.down) {
        var mx = e.clientX - mouse.x, my = e.clientY - mouse.y;
        mouse.moved += Math.abs(mx) + Math.abs(my);
        cam.yaw -= mx * 0.006;
        cam.pitch = EH.clamp(cam.pitch + my * 0.005, 0.08, 1.25);
        mouse.x = e.clientX; mouse.y = e.clientY;
      }
    });
    function end(e) {
      if (e.pointerType === 'touch') {
        delete pinch[e.pointerId];
        if (e.pointerId === joy.id) { joy.id = null; joy.dx = joy.dy = 0; ui.joystick(false); }
        if (e.pointerId === look.id) look.id = null;
      } else if (mouse.down) {
        mouse.down = false;
        if (mouse.moved < 6 && performance.now() - mouse.t < 350 && mouse.button === 0 && enabled) edges.action = true;
      }
    }
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('wheel', function (e) { cam.dist = EH.clamp(cam.dist + e.deltaY * 0.01, 4, 15); e.preventDefault(); }, { passive: false });

    // ---------- on-screen buttons ----------
    function bindButton(el) {
      var act = el.getAttribute('data-act');
      el.addEventListener('pointerdown', function (e) {
        e.preventDefault(); e.stopPropagation();
        if (act === 'action') { held.action = true; edges.action = true; }
        else if (act === 'sprint') { held.sprint = !held.sprint; el.classList.toggle('on', held.sprint); }
        else if (act === 'craft' || act === 'map' || act === 'journal' || act === 'pause') fire(act);
        else edges[act] = true;
        el.classList.add('pressed');
      });
      function up(e) { if (act === 'action') held.action = false; el.classList.remove('pressed'); }
      el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('pointerleave', up);
    }
    Array.prototype.forEach.call(document.querySelectorAll('[data-act]'), bindButton);

    return {
      cam: cam,
      on: on,
      setEnabled: function (v) { enabled = v; if (!v) { held.action = false; joy.id = null; joy.dx = joy.dy = 0; look.id = null; ui.joystick(false); mouse.down = false; } },
      isTouch: function () { return touchUsed; },
      // camera-relative move vector and one-shot actions
      collect: function () {
        var ix = 0, iy = 0;
        if (keys.KeyW || keys.ArrowUp) iy += 1;
        if (keys.KeyS || keys.ArrowDown) iy -= 1;
        if (keys.KeyA || keys.ArrowLeft) ix -= 1;
        if (keys.KeyD || keys.ArrowRight) ix += 1;
        if (joy.id !== null) { ix += joy.dx; iy -= joy.dy; }
        var l = Math.hypot(ix, iy); if (l > 1) { ix /= l; iy /= l; }
        if (l < 0.12) { ix = 0; iy = 0; }
        var fx = -Math.sin(cam.yaw), fz = -Math.cos(cam.yaw);   // camera forward on the ground
        var rx = fz, rz = -fx;                                   // camera right
        var it = {
          mx: fx * iy + rx * ix, mz: fz * iy + rz * ix,
          sprint: !!(keys.ShiftLeft || keys.ShiftRight || held.sprint),
          action: !!(edges.action || held.action),
          eat: !!edges.eat, cook: !!edges.cook, torch: !!edges.torch, sling: !!edges.sling, emote: !!edges.emote
        };
        edges = {};
        return it;
      }
    };
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
