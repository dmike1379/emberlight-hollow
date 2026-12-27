/* family-shared - ui/input.js (the ONE input reader for the 3D games; step 12, from the town's and Emberlight's copies)
   Keyboard, mouse and touch turned into "intents" (walk, run, act ...) and into camera angles.
   Left side of a touch screen = joystick, right side = drag to look, two fingers = zoom.
   Who calls it: Cutesy Town (app.js) and Emberlight Hollow (main.js), each once, after core.js (EH.clamp, EH.C):
       EH.createInput(canvas, ui, game)
   ui   = { joystick(on, x, y, dx, dy), setTouch(on) }: draws the on-screen stick and shows the touch buttons.
   game = what belongs to the game itself; the walking, looking, zoom and pinch rules are the same everywhere:
     edgeKeys   { code: name }   a key that makes a one-shot press, read by collect() as it[name]
                                 ('action' also counts as held while the key is down: E and Space)
     fireKeys   { code: name }   a key that calls the listener set with on(name, fn) (open the map, the menu ...)
     fireActs   [name, ...]      an on-screen [data-act] button that calls a listener instead of making a press
     edges      [name, ...]      the one-shot presses collect() returns, in this order, after mx mz sprint action tap hold
     stick      true/false       collect() also returns ix, iy: the stick itself (the town's driving, vehicles.js)
   A game's collect() result has exactly the keys it had before this file was shared (Emberlight sends it to the room). */
(function (G) {
  'use strict';
  var EH = G.EH = G.EH || {};   // EH.clamp and EH.C come from core.js

  EH.createInput = function (canvas, ui, game) {
    if (!game || !game.edgeKeys || !game.fireKeys || !game.fireActs || !game.edges) throw new Error('createInput: the game must pass its keys');
    var KEYMAP = game.edgeKeys, FIREKEYS = game.fireKeys, FIREACTS = game.fireActs, EDGES = game.edges, STICK = !!game.stick;
    var C = EH.C;
    var keys = {};
    var edges = {};                 // one-shot presses since last collect()
    var held = { action: false, sprint: false };
    var cam = { yaw: 0, pitch: 0.42, dist: 8.5 };
    // v3: dragging right turns the view right (like Roblox mobile and most PC games).
    // yaw grows = view turns right, so a right drag adds to yaw. "Invert look" flips left/right only.
    var lookSign = 1;
    var joy = { id: null, x0: 0, y0: 0, dx: 0, dy: 0 };
    var look = { id: null, x: 0, y: 0 };
    var mouse = { down: false, x: 0, y: 0, moved: 0, t: 0 };
    var enabled = true;
    var listeners = {};
    var touchUsed = false;

    function on(name, fn) { listeners[name] = fn; }
    function fire(name) { if (listeners[name]) listeners[name](); }

    // ---------- keyboard ----------
    G.addEventListener('keydown', function (e) {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      var c = e.code;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].indexOf(c) >= 0) e.preventDefault();
      if (e.repeat) return;
      keys[c] = true;
      if (Object.prototype.hasOwnProperty.call(KEYMAP, c)) { edges[KEYMAP[c]] = true; if (KEYMAP[c] === 'action') held.action = true; }
      if (Object.prototype.hasOwnProperty.call(FIREKEYS, c)) fire(FIREKEYS[c]);
      if (c === 'Equal' || c === 'NumpadAdd') zoomBy(0.7);
      if (c === 'Minus' || c === 'NumpadSubtract') zoomBy(1 / 0.7);
    });
    G.addEventListener('keyup', function (e) {
      keys[e.code] = false;
      if (e.code === 'KeyE' || e.code === 'Space') held.action = !!(keys.KeyE || keys.Space);
    });
    G.addEventListener('blur', function () { keys = {}; held.action = false; held.sprint = false; joy.id = null; look.id = null; touches = {}; pin.a = pin.b = null; ui.joystick(false); });

    // ---------- pointer on the 3D view ----------
    canvas.style.touchAction = 'none';
    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    // ---------- zoom (v3) ----------
    // cam.want is where the zoom is going; the renderer eases cam.dist toward it.
    // 0.6 to 1.0 = first person (camera at the head), about 8 = behind you, 30 = high overhead.
    cam.want = cam.dist;
    function zoomBy(f) { cam.want = EH.clamp(cam.want * f, C.ZOOM_MIN, C.ZOOM_MAX); }
    // Pinch rules, so pinch never fights the joystick or look-drag:
    // 1. two fingers that land within 300 ms of each other (before the first one moved) are a pinch;
    // 2. a second finger on the right side while looking turns the look-drag into a pinch.
    var touches = {};
    var pin = { a: null, b: null, d: 0 };
    function startPinch(a, b) {
      if (joy.id === a || joy.id === b) { joy.id = null; joy.dx = joy.dy = 0; ui.joystick(false); }
      if (look.id === a || look.id === b) look.id = null;
      pin.a = a; pin.b = b; pin.d = Math.hypot(touches[a].x - touches[b].x, touches[a].y - touches[b].y);
    }
    canvas.addEventListener('pointerdown', function (e) {
      if (!enabled) return;
      if (e.pointerType === 'touch') {
        touchUsed = true; ui.setTouch(true);
        var w = G.innerWidth, now = performance.now();
        // other fingers that are not walking (the joystick finger never joins a pinch once it has moved)
        var others = Object.keys(touches).filter(function (k) { var t = touches[k]; return +k !== joy.id || (now - t.t0 < 300 && Math.hypot(t.x - t.x0, t.y - t.y0) < 12); });
        touches[e.pointerId] = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: now };
        if (pin.a === null && others.length === 1) {
          var o = touches[others[0]], oid = +others[0];
          var fresh = now - o.t0 < 300 && Math.hypot(o.x - o.x0, o.y - o.y0) < 12;
          if (fresh || (oid === look.id && e.clientX >= w * 0.45)) { startPinch(oid, e.pointerId); }
        }
        if (pin.a === null || (pin.a !== e.pointerId && pin.b !== e.pointerId)) {
          if (e.clientX < w * 0.45 && joy.id === null) {
            joy.id = e.pointerId; joy.x0 = e.clientX; joy.y0 = e.clientY; joy.dx = 0; joy.dy = 0;
            ui.joystick(true, joy.x0, joy.y0, 0, 0);
          } else if (look.id === null && e.clientX >= w * 0.45) {
            look.id = e.pointerId; look.x = e.clientX; look.y = e.clientY;
          }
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
        var t = touches[e.pointerId];
        if (t) { t.x = e.clientX; t.y = e.clientY; }
        if (pin.a !== null && (e.pointerId === pin.a || e.pointerId === pin.b) && touches[pin.a] && touches[pin.b]) {
          var d1 = Math.hypot(touches[pin.a].x - touches[pin.b].x, touches[pin.a].y - touches[pin.b].y);
          if (d1 > 10 && pin.d > 10) zoomBy(pin.d / d1);   // fingers apart = zoom in
          pin.d = d1;
          return;
        }
        if (e.pointerId === joy.id) {
          var dx = e.clientX - joy.x0, dy = e.clientY - joy.y0, d = Math.hypot(dx, dy), max = 55;
          if (d > max) { dx *= max / d; dy *= max / d; }
          joy.dx = dx / max; joy.dy = dy / max;
          ui.joystick(true, joy.x0, joy.y0, dx, dy);
        } else if (e.pointerId === look.id) {
          cam.yaw += lookSign * (e.clientX - look.x) * 0.008;
          cam.pitch = EH.clamp(cam.pitch + (e.clientY - look.y) * 0.006, 0.08, 1.25);
          look.x = e.clientX; look.y = e.clientY;
        }
      } else if (mouse.down) {
        var mx = e.clientX - mouse.x, my = e.clientY - mouse.y;
        mouse.moved += Math.abs(mx) + Math.abs(my);
        cam.yaw += lookSign * mx * 0.006;
        cam.pitch = EH.clamp(cam.pitch + my * 0.005, 0.08, 1.25);
        mouse.x = e.clientX; mouse.y = e.clientY;
      }
    });
    function end(e) {
      if (e.pointerType === 'touch') {
        delete touches[e.pointerId];
        if (e.pointerId === pin.a || e.pointerId === pin.b) { pin.a = pin.b = null; }
        if (e.pointerId === joy.id) { joy.id = null; joy.dx = joy.dy = 0; ui.joystick(false); }
        if (e.pointerId === look.id) look.id = null;
      } else if (mouse.down) {
        mouse.down = false;
        if (mouse.moved < 6 && performance.now() - mouse.t < 350 && mouse.button === 0 && enabled) edges.action = true;
      }
    }
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('wheel', function (e) { zoomBy(Math.exp(EH.clamp(e.deltaY, -200, 200) * 0.0015)); e.preventDefault(); }, { passive: false });

    // ---------- on-screen buttons ----------
    function bindButton(el) {
      var act = el.getAttribute('data-act');
      el.addEventListener('pointerdown', function (e) {
        e.preventDefault(); e.stopPropagation();
        if (act === 'action') { held.action = true; edges.action = true; }
        else if (act === 'sprint') { held.sprint = !held.sprint; el.classList.toggle('on', held.sprint); }
        else if (act === 'zoomIn') zoomBy(0.7);
        else if (act === 'zoomOut') zoomBy(1 / 0.7);
        else if (FIREACTS.indexOf(act) >= 0) fire(act);
        else edges[act] = true;
        el.classList.add('pressed');
      });
      function up(e) { if (act === 'action') held.action = false; el.classList.remove('pressed'); }
      el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('pointerleave', up);
    }
    Array.prototype.forEach.call(document.querySelectorAll('[data-act]'), bindButton);

    return {
      cam: cam,
      setInvert: function (v) { lookSign = v ? -1 : 1; },
      setZoom: function (d) { cam.want = cam.dist = EH.clamp(d, C.ZOOM_MIN, C.ZOOM_MAX); },
      zoomBy: zoomBy,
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
          tap: !!edges.action, hold: !!held.action
        };
        for (var ei = 0; ei < EDGES.length; ei++) it[EDGES[ei]] = !!edges[EDGES[ei]];
        if (STICK) { it.ix = ix; it.iy = iy; }   // the stick itself (forward/back, steer), for driving (vehicles.js)
        edges = {};
        return it;
      }
    };
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
