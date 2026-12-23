/* Emberlight Hollow - totown.js (v4.2: the way back to Cutesy Town)
   Only when the page is opened from the town (?from=town). Then:
     1. a glowing portal stands at the edge of camp: a stone ring with a turning violet-and-teal swirl and a few sparks.
        Walking into it asks "Back to town?" (Yes / Stay). Stay asks again only after stepping away and coming back.
     2. "Back to town" buttons show on the start screen and in Pause.
   Going saves the game the way the game already saves (main.js), then opens the town in the SAME tab with
   ?back=<door> (forest unless the town sent another), so the town puts her at the swirl she left from.
   Without ?from=town nothing here shows and nothing changes. No database, no accounts. */
(function (G) {
  'use strict';
  var EH = G.EH = G.EH || {};

  // ---------- 1. where she came from ----------
  var LIVE = 'https://dmike1379.github.io/cutesy-town/';
  function local(host) { return /^(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)$/.test(host || ''); }
  EH.townLink = function (loc) {
    var q = new URLSearchParams((loc && loc.search) || ''), b = q.get('back');
    return {
      on: q.get('from') === 'town',                                   // only this exact value counts
      back: b && /^[a-z]{1,12}$/.test(b) ? b : 'forest',              // a plain word only, so nothing else can ride along
      // on this PC or the home network the town is the folder next to this one (the test server); online, the live town
      base: loc && /^https?:$/.test(loc.protocol) && local(loc.hostname) ? new URL('../cutesy-town/', loc.href).href : LIVE
    };
  };
  var T = EH.TOWN = EH.townLink(G.location);
  T.spot = { x: 5.6, z: -5.6 };      // at the edge of camp, between the camp box and the lantern posts, facing the fire
  T.near = 1.7;                      // walk this close to be asked
  T.away = 3.2;                      // step this far away before it asks again
  EH.townUrl = function () { return T.base + '?back=' + T.back; };
  EH.goTo = function (u) { G.location.assign(u); };   // the checks swap this so they never leave the page

  // ---------- 2. the portal (drawn here; Babylon only) ----------
  EH.buildTownPortal = function (scene, seed) {
    var B = G.BABYLON, V3 = B.Vector3, C3 = B.Color3, C4 = B.Color4, s = T.spot;
    var root = new B.TransformNode('townPortal', scene);
    root.position.set(s.x, EH.heightAt(seed, s.x, s.z), s.z);
    root.rotation.y = Math.atan2(-s.x, -s.z);          // faces the fire
    function emi(name, col) {
      var m = new B.StandardMaterial(name, scene);
      m.diffuseColor = new C3(0, 0, 0); m.specularColor = new C3(0, 0, 0); m.emissiveColor = col; m.disableLighting = true; m.fogEnabled = false;
      return m;
    }
    var stoneMat = new B.StandardMaterial('tpStone', scene);
    stoneMat.diffuseColor = new C3(0.42, 0.4, 0.44); stoneMat.specularColor = new C3(0.03, 0.03, 0.03);
    stoneMat.emissiveColor = new C3(0.1, 0.07, 0.16);
    var ringMat = emi('tpRing', new C3(0.62, 0.42, 1));
    var sparkMat = emi('tpSpark', new C3(1, 0.85, 0.45));
    // two standing stones and a low step under the ring
    var base = B.MeshBuilder.CreateCylinder('tpBase', { height: 0.22, diameterTop: 2.6, diameterBottom: 2.9, tessellation: 7 }, scene);
    base.material = stoneMat; base.parent = root; base.position.y = 0.08;
    [-1, 1].forEach(function (k) {
      var st = B.MeshBuilder.CreateBox('tpStand' + (k < 0 ? 'L' : 'R'), { width: 0.42, height: 1.5, depth: 0.5 }, scene);
      st.material = stoneMat; st.parent = root; st.position.set(k * 1.25, 0.75, 0); st.rotation.z = k * -0.08;
    });
    // the ring: low-poly, glowing violet
    var ring = B.MeshBuilder.CreateTorus('tpRing', { diameter: 2.3, thickness: 0.2, tessellation: 14 }, scene);
    ring.material = ringMat; ring.parent = root; ring.position.y = 1.55; ring.rotation.x = Math.PI / 2;
    // the swirl: a disc whose colors wind around in arms (violet, teal, a warm gold middle); it turns
    var disc = B.MeshBuilder.CreateDisc('tpSwirl', { radius: 1.08, tessellation: 40, sideOrientation: B.Mesh.DOUBLESIDE }, scene);
    var pos = disc.getVerticesData(B.VertexBuffer.PositionKind), cols = [];
    for (var i = 0; i < pos.length / 3; i++) {
      var x = pos[i * 3], y = pos[i * 3 + 1], r = Math.min(1, Math.hypot(x, y) / 1.08), a = Math.atan2(y, x);
      var arm = 0.5 + 0.5 * Math.sin(a * 3 + r * 7), mid = Math.max(0, 1 - r * 2.2);
      cols.push(0.35 + 0.25 * arm + 0.6 * mid, 0.3 + 0.5 * (1 - arm) + 0.5 * mid, 0.85 + 0.15 * arm - 0.4 * mid, 1);
    }
    disc.setVerticesData(B.VertexBuffer.ColorKind, cols);
    var swirlMat = emi('tpSwirlMat', new C3(1, 1, 1)); swirlMat.backFaceCulling = false;
    disc.material = swirlMat; disc.parent = root; disc.position.y = 1.55;
    // a few sparks that float around the ring
    var sparks = [];
    for (var k = 0; k < 6; k++) {
      var sp = B.MeshBuilder.CreatePolyhedron('tpSpark' + k, { type: 1, size: 0.07 }, scene);
      sp.material = sparkMat; sp.parent = root; sparks.push(sp);
    }
    var t = 0;
    function place() {
      for (var j = 0; j < sparks.length; j++) {
        var a2 = t * 0.9 + j * Math.PI / 3, rr = 1.35 + 0.08 * Math.sin(t * 2 + j);
        sparks[j].position.set(Math.cos(a2) * rr, 1.55 + Math.sin(a2) * rr, 0.12 * Math.sin(t * 3 + j));
      }
    }
    place();
    return {
      root: root, disc: disc, ring: ring,
      update: function (dt) {
        t += dt;
        disc.rotation.z -= dt * 1.6;
        var pulse = 0.8 + 0.2 * Math.sin(t * 2.4);
        ringMat.emissiveColor = new C3(0.62 * pulse, 0.42 * pulse, 1 * pulse);
        place();
      },
      dispose: function () { root.dispose(false, true); }
    };
  };

  // ---------- 3. walking into it ----------
  // state: asking = the question shows; held = she said Stay (asks again only after stepping away)
  EH.townPortalCheck = function (p, st) {
    var d = Math.hypot(p.x - T.spot.x, p.z - T.spot.z);
    if (d > T.away) { st.held = false; return false; }
    return !st.held && !st.asking && d < T.near;
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
