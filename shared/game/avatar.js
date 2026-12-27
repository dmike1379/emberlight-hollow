/* family-shared - game/avatar.js (the ONE character builder; step 12, from the town's copy)
   Builds a player's 3D character (Babylon.js) from the avatar object: plain option ids and hex colours.
   Used by: Cutesy Town (render.js, the look editor) and Emberlight Hollow (render.js, the "Make your explorer" preview).
   Each site keeps its own option lists and EH.normalizeAvatar in its own core.js, so a site only ever draws the looks it allows.
   Also draws crafted gear (pelt cloak, fur pack, tools, Dawn Lantern), the town's gift pieces (elf hat, elf collar) and the
   robber's stripes (o.stripe), and plays emotes. A piece a site never allows is simply never asked for there. */
(function (G) {
  'use strict';
  var EH = G.EH = G.EH || {};

  function rgb(h) {
    var n = parseInt(String(h || '#888888').replace('#', ''), 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }
  function shade(c, f) { return [Math.min(1, c[0] * f), Math.min(1, c[1] * f), Math.min(1, c[2] * f)]; }
  function mix(a, b, f) { return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]; }

  EH.buildAvatar = function (scene, av, o) {
    o = o || {};
    var B = BABYLON, V3 = B.Vector3, C3 = B.Color3;
    av = EH.normalizeAvatar(av);
    var mat = o.material;
    if (!mat) {
      mat = new B.StandardMaterial('avmat', scene);
      mat.diffuseColor = new C3(1, 1, 1); mat.specularColor = new C3(0.05, 0.05, 0.05); mat.maxSimultaneousLights = 6;
    }
    var glowMat = new B.StandardMaterial('avglow', scene);
    glowMat.emissiveColor = new C3(1, 0.85, 0.45); glowMat.disableLighting = true; glowMat.diffuseColor = new C3(0, 0, 0);
    var meshes = [];
    var seedN = 1;
    function rnd() { seedN = (seedN * 16807) % 2147483647; return seedN / 2147483647; }

    function paint(m, col, jit) {
      var n = m.getTotalVertices(), cols = new Float32Array(n * 4);
      jit = jit == null ? 0.05 : jit;
      for (var i = 0; i < n; i += 3) {
        var j = 1 + (rnd() - 0.5) * 2 * jit;
        for (var k = 0; k < 3 && i + k < n; k++) {
          cols[(i + k) * 4] = Math.min(1, col[0] * j); cols[(i + k) * 4 + 1] = Math.min(1, col[1] * j); cols[(i + k) * 4 + 2] = Math.min(1, col[2] * j); cols[(i + k) * 4 + 3] = 1;
        }
      }
      m.setVerticesData(B.VertexBuffer.ColorKind, cols);
    }
    function prim(kind, opt, col, pos, rot, scl, jit) {
      var m = B.MeshBuilder[kind]('ap', opt, scene);
      if (scl) m.scaling = new V3(scl[0], scl[1], scl[2]);
      if (rot) m.rotation = new V3(rot[0], rot[1], rot[2]);
      if (pos) m.position = new V3(pos[0], pos[1], pos[2]);
      m.bakeCurrentTransformIntoVertices();
      m.convertToFlatShadedMesh();
      paint(m, col, jit);
      return m;
    }
    function cyl(h, dt, db, tess, col, pos, rot, scl) { return prim('CreateCylinder', { height: h, diameterTop: dt, diameterBottom: db, tessellation: tess || 8 }, col, pos, rot, scl); }
    function ball(d, col, pos, scl, sub) { return prim('CreateIcoSphere', { radius: d / 2, subdivisions: sub || 2 }, col, pos, null, scl); }
    function box(w, h, d, col, pos, rot) { return prim('CreateBox', { width: w, height: h, depth: d }, col, pos, rot); }
    function torus(d, t, col, pos, rot, scl) { return prim('CreateTorus', { diameter: d, thickness: t, tessellation: 12 }, col, pos, rot, scl); }
    function cone(h, d, tess, col, pos, rot, scl) { return prim('CreateCylinder', { height: h, diameterTop: 0, diameterBottom: d, tessellation: tess || 4 }, col, pos, rot, scl); }
    function group(parts, parent, name) {
      parts = parts.filter(Boolean);
      if (!parts.length) return null;
      var m = B.Mesh.MergeMeshes(parts, true, true, undefined, false, false);
      m.name = name || 'av'; m.material = mat; m.parent = parent; m.isPickable = false;
      meshes.push(m);
      return m;
    }

    var skin = rgb(av.skin), hairC = rgb(av.hairColor), hatC = rgb(av.hatColor), outC = rgb(av.outfitColor);
    var pantsC = rgb(av.pantsColor), packC = rgb(av.packColor), scarfC = rgb(av.scarfColor), bootC = rgb(av.bootsColor), eyeC = rgb(av.eyeColor);
    var WHITE = [0.97, 0.96, 0.92], DARK = [0.08, 0.07, 0.07], LEATHER = [0.42, 0.27, 0.15];
    var shirtC = mix(outC, WHITE, 0.7);

    var root = new B.TransformNode('avatar', scene);
    var body = new B.TransformNode('avbody', scene); body.parent = root;      // bobs while walking
    var headPv = new B.TransformNode('avhead', scene); headPv.parent = body; headPv.position = new V3(0, 1.42, 0);
    // all head parts are built around (0, 1.6, 0), then shifted into the head pivot
    function H(y) { return y - 1.42; }

    // ---- torso by outfit
    var tp = [], armCol = outC;
    var o2 = av.outfit;
    if (o2 === 'parka') {
      tp.push(cyl(0.78, 0.5, 0.7, 9, outC, [0, 1.0, 0]));
      tp.push(torus(0.62, 0.1, WHITE, [0, 0.64, 0], null, [1.05, 1, 1.05]));
      tp.push(torus(0.4, 0.12, WHITE, [0, 1.38, -0.02]));
      tp.push(ball(0.42, shade(outC, 0.85), [0, 1.4, -0.2], [1, 0.5, 0.6], 1));
      tp.push(box(0.04, 0.6, 0.04, shade(outC, 0.7), [0, 1.0, 0.31], [0.25, 0, 0]));
    } else if (o2 === 'flannel') {
      for (var b2 = 0; b2 < 5; b2++) tp.push(cyl(0.16, 0.44 + b2 * 0.04, 0.48 + b2 * 0.04, 8, b2 % 2 ? (o.stripe ? rgb(o.stripe) : shade(outC, 0.55)) : outC, [0, 1.3 - b2 * 0.15, 0]));   // o.stripe: the town's robber (black and white)
      tp.push(cone(0.14, 0.3, 3, shade(outC, 0.5), [0, 1.33, 0.13], [Math.PI, 0, 0]));
    } else if (o2 === 'vest') {
      tp.push(cyl(0.75, 0.42, 0.6, 8, shirtC, [0, 1.0, 0]));
      tp.push(box(0.2, 0.6, 0.06, outC, [0.13, 1.02, 0.24], [-0.12, 0, 0]));
      tp.push(box(0.2, 0.6, 0.06, outC, [-0.13, 1.02, 0.24], [-0.12, 0, 0]));
      tp.push(box(0.5, 0.62, 0.08, outC, [0, 1.02, -0.25], [0.12, 0, 0]));
      tp.push(box(0.12, 0.1, 0.03, shade(outC, 0.7), [0.13, 0.92, 0.29]));
      tp.push(box(0.12, 0.1, 0.03, shade(outC, 0.7), [-0.13, 0.92, 0.29]));
      armCol = shirtC;
    } else if (o2 === 'raincoat') {
      tp.push(cyl(1.05, 0.44, 0.78, 9, outC, [0, 0.88, 0]));
      tp.push(ball(0.06, [1, 0.85, 0.2], [0, 1.18, 0.25], null, 1));
      tp.push(ball(0.06, [1, 0.85, 0.2], [0, 0.98, 0.3], null, 1));
      tp.push(ball(0.06, [1, 0.85, 0.2], [0, 0.78, 0.35], null, 1));
      tp.push(ball(0.44, shade(outC, 0.85), [0, 1.42, -0.2], [1, 0.5, 0.6], 1));
    } else if (o2 === 'overalls') {
      tp.push(cyl(0.75, 0.42, 0.6, 8, shirtC, [0, 1.0, 0]));
      tp.push(box(0.34, 0.36, 0.08, outC, [0, 0.96, 0.25], [-0.1, 0, 0]));
      tp.push(box(0.06, 0.4, 0.06, outC, [0.14, 1.18, 0.2], [-0.25, 0, 0]));
      tp.push(box(0.06, 0.4, 0.06, outC, [-0.14, 1.18, 0.2], [-0.25, 0, 0]));
      tp.push(cyl(0.2, 0.6, 0.62, 8, outC, [0, 0.72, 0]));
      tp.push(ball(0.05, [0.85, 0.75, 0.3], [0.14, 1.06, 0.29], null, 1));
      tp.push(ball(0.05, [0.85, 0.75, 0.3], [-0.14, 1.06, 0.29], null, 1));
      armCol = shirtC;
    } else { // tunic
      tp.push(cyl(0.9, 0.42, 0.7, 7, outC, [0, 0.95, 0]));
      tp.push(torus(0.6, 0.06, LEATHER, [0, 0.82, 0]));
      tp.push(box(0.1, 0.1, 0.04, [0.85, 0.72, 0.3], [0, 0.82, 0.31]));
      tp.push(cone(0.2, 0.36, 3, shade(outC, 0.7), [0, 1.3, 0.12], [Math.PI, 0, 0]));
    }
    tp.push(cyl(0.16, 0.5, 0.5, 8, pantsC, [0, 0.64, 0]));        // hips
    tp.push(cyl(0.12, 0.16, 0.18, 6, skin, [0, 1.4, 0]));         // neck
    group(tp, body, 'torso');

    // ---- head and face
    var hp = [];
    hp.push(ball(0.42, skin, [0, 1.62, 0], [1, 1.06, 1]));
    hp.push(ball(0.07, skin, [0.2, 1.6, 0], [0.6, 1, 1], 1), ball(0.07, skin, [-0.2, 1.6, 0], [0.6, 1, 1], 1)); // ears
    hp.push(box(0.09, 0.025, 0.02, [0.55, 0.25, 0.22], [0, 1.5, 0.2]));                                       // mouth
    var ey = 1.65, ez = 0.185;
    function eye(x, kind) {
      if (kind === 'dots') return [ball(0.065, DARK, [x, ey, ez], [1, 1.2, 0.6], 1)];
      if (kind === 'big') return [ball(0.11, WHITE, [x, ey, ez - 0.01], [1, 1.1, 0.5], 1), ball(0.065, eyeC, [x, ey, ez + 0.02], [1, 1.1, 0.5], 1), ball(0.03, DARK, [x, ey, ez + 0.035], [1, 1, 0.5], 1)];
      if (kind === 'happy') return [box(0.07, 0.02, 0.02, DARK, [x - 0.02, ey, ez + 0.01], [0, 0, 0.5]), box(0.07, 0.02, 0.02, DARK, [x + 0.02, ey, ez + 0.01], [0, 0, -0.5])];
      if (kind === 'sleepy') return [box(0.08, 0.02, 0.02, DARK, [x, ey - 0.01, ez + 0.01])];
      if (kind === 'sparkle') return [ball(0.1, eyeC, [x, ey, ez], [1, 1.2, 0.5], 1), ball(0.035, WHITE, [x + 0.02, ey + 0.025, ez + 0.03], null, 1)];
      return [ball(0.08, eyeC, [x, ey, ez], [1, 1.2, 0.5], 1)];
    }
    var eyeKind = av.eyes;
    hp = hp.concat(eye(0.08, eyeKind === 'wink' ? 'dots' : eyeKind));
    hp = hp.concat(eye(-0.08, eyeKind === 'wink' ? 'happy' : eyeKind));
    // face paint
    var fp = av.facePaint, cx = 0.13, cy = 1.56, cz = 0.165;
    if (fp === 'freckles') for (var f = 0; f < 6; f++) hp.push(ball(0.018, [0.6, 0.35, 0.2], [(f < 3 ? 1 : -1) * (0.1 + (f % 3) * 0.03), cy + (f % 2) * 0.02, cz + 0.02], null, 1));
    if (fp === 'blush') { hp.push(ball(0.07, [1, 0.55, 0.6], [cx, cy, cz], [1, 0.6, 0.3], 1)); hp.push(ball(0.07, [1, 0.55, 0.6], [-cx, cy, cz], [1, 0.6, 0.3], 1)); }
    if (fp === 'whiskers') for (var wi = 0; wi < 6; wi++) hp.push(box(0.1, 0.008, 0.01, DARK, [(wi < 3 ? 1 : -1) * 0.13, cy - 0.01 + (wi % 3 - 1) * 0.025, cz + 0.015], [0, 0, (wi % 3 - 1) * 0.2]));
    if (fp === 'stripes') for (var si = 0; si < 4; si++) hp.push(box(0.09, 0.02, 0.01, [0.2, 0.5, 0.9], [(si < 2 ? 1 : -1) * 0.13, cy + (si % 2) * 0.04, cz + 0.015]));
    if (fp === 'star') hp.push(cyl(0.01, 0.07, 0.07, 5, [1, 0.82, 0.2], [cx, cy, cz + 0.01], [Math.PI / 2, 0, 0]));
    if (fp === 'leaf') hp.push(cone(0.1, 0.05, 3, [0.3, 0.7, 0.3], [-cx, cy + 0.02, cz + 0.01], [0, 0, 0.8], [1, 1, 0.3]));
    // hair
    var hs = av.hair, hairParts = [];
    if (hs !== 'none') {
      var cap = hs === 'buzz' ? [0.43, [1, 0.95, 1], 1.65, -0.01] : [0.46, [1.05, 0.85, 1.05], 1.7, -0.03];
      hairParts.push(ball(cap[0], hairC, [0, cap[2], cap[3]], cap[1]));
      if (hs !== 'buzz') hairParts.push(box(0.3, 0.06, 0.1, hairC, [0, 1.8, 0.14], [0.4, 0, 0]));     // fringe
      if (hs === 'long') hairParts.push(box(0.42, 0.5, 0.14, hairC, [0, 1.45, -0.14]));
      if (hs === 'ponytail') { hairParts.push(ball(0.08, shade(hatC, 1), [0, 1.66, -0.22], null, 1)); hairParts.push(cyl(0.4, 0.06, 0.14, 6, hairC, [0, 1.5, -0.3], [0.5, 0, 0])); }
      if (hs === 'braids') for (var bs = -1; bs <= 1; bs += 2) for (var bk = 0; bk < 4; bk++) hairParts.push(ball(0.09 - bk * 0.008, hairC, [bs * 0.2, 1.52 - bk * 0.09, -0.02], null, 1));
      if (hs === 'bun') hairParts.push(ball(0.2, hairC, [0, 1.85, -0.12]));
      if (hs === 'curly') for (var ci = 0; ci < 10; ci++) { var a = ci / 10 * 6.28; hairParts.push(ball(0.13, hairC, [Math.cos(a) * 0.19, 1.72 + Math.sin(ci * 1.7) * 0.05, Math.sin(a) * 0.19 - 0.02], null, 1)); }
      if (hs === 'pigtails') { hairParts.push(ball(0.15, hairC, [0.24, 1.6, -0.05], [0.8, 1.3, 0.8])); hairParts.push(ball(0.15, hairC, [-0.24, 1.6, -0.05], [0.8, 1.3, 0.8])); }
    }
    // hats
    var hat = av.hat, ht = [];
    if (hat === 'beanie') { ht.push(ball(0.5, hatC, [0, 1.74, -0.02], [1, 0.75, 1])); ht.push(torus(0.44, 0.07, shade(hatC, 0.75), [0, 1.71, -0.02])); ht.push(ball(0.12, WHITE, [0, 1.95, -0.02], null, 1)); }
    if (hat === 'ranger') { ht.push(cyl(0.03, 0.78, 0.78, 14, hatC, [0, 1.76, 0])); ht.push(cyl(0.2, 0.32, 0.4, 10, hatC, [0, 1.87, 0])); ht.push(cyl(0.05, 0.41, 0.41, 10, shade(hatC, 0.5), [0, 1.8, 0])); }
    if (hat === 'foxhood' || hat === 'bearhood') {
      ht.push(ball(0.54, hatC, [0, 1.66, -0.05], [1, 1.02, 1]));
      ht.push(torus(0.42, 0.08, WHITE, [0, 1.63, 0.13], [Math.PI / 2 - 0.15, 0, 0], [1, 1, 1.15]));
      if (hat === 'foxhood') {
        for (var fe = -1; fe <= 1; fe += 2) { ht.push(cone(0.22, 0.17, 4, hatC, [fe * 0.14, 1.95, -0.02], [0, 0, -fe * 0.3])); ht.push(cone(0.1, 0.08, 4, WHITE, [fe * 0.155, 1.92, 0.02], [0, 0, -fe * 0.3])); }
      } else {
        for (var be = -1; be <= 1; be += 2) { ht.push(ball(0.13, hatC, [be * 0.19, 1.88, -0.03], [1, 1, 0.6], 1)); ht.push(ball(0.07, shade(hatC, 0.6), [be * 0.19, 1.88, 0.0], [1, 1, 0.4], 1)); }
      }
    }
    if (hat === 'cap') { ht.push(ball(0.47, hatC, [0, 1.74, -0.01], [1, 0.7, 1])); ht.push(box(0.3, 0.03, 0.22, shade(hatC, 0.75), [0, 1.73, 0.26])); ht.push(ball(0.05, WHITE, [0, 1.9, -0.01], null, 1)); }
    if (hat === 'leafcrown') for (var li = 0; li < 9; li++) { var la = li / 9 * 6.28; ht.push(cone(0.16, 0.08, 3, li % 2 ? [0.3, 0.6, 0.25] : shade(hatC, 1), [Math.cos(la) * 0.2, 1.84, Math.sin(la) * 0.2], [0, -la, Math.sin(la) * 0.3], [1, 1, 0.4])); }
    if (hat === 'mushroom') { ht.push(ball(0.66, hatC, [0, 1.82, 0], [1, 0.55, 1])); for (var md = 0; md < 6; md++) { var ma = md * 1.05; ht.push(ball(0.08, WHITE, [Math.cos(ma) * 0.22, 1.9 + (md % 2) * 0.03, Math.sin(ma) * 0.22], [1, 0.5, 1], 1)); } }
    if (hat === 'elfhat') {   // the elf suit's hat (a Christmas present): a soft pointed hat, a white band, a pompom
      ht.push(torus(0.44, 0.08, WHITE, [0, 1.75, -0.02])); ht.push(cone(0.56, 0.44, 10, hatC, [0, 2.02, -0.06], [-0.25, 0, 0]));
      ht.push(ball(0.12, WHITE, [0, 2.29, -0.13], null, 1));
    }
    if (hat === 'feather') { ht.push(torus(0.43, 0.05, hatC, [0, 1.73, 0])); ht.push(cone(0.35, 0.08, 4, mix(hatC, WHITE, 0.4), [-0.16, 1.88, -0.12], [0.2, 0, 0.35], [1, 1, 0.3])); }
    if (hat !== 'none' && hat !== 'leafcrown' && hat !== 'feather') {
      // keep long styles visible below hats, but drop the parts a hat would hide
      hairParts = hairParts.filter(function (m, i) { if (i < 2) { m.dispose(); return false; } return true; });
    }
    // glasses
    var gl = av.glasses, gp = [], gy = 1.65, gz = 0.2;
    if (gl === 'round') { gp.push(torus(0.12, 0.02, [0.15, 0.12, 0.1], [0.08, gy, gz], [Math.PI / 2, 0, 0]), torus(0.12, 0.02, [0.15, 0.12, 0.1], [-0.08, gy, gz], [Math.PI / 2, 0, 0]), box(0.05, 0.015, 0.015, [0.15, 0.12, 0.1], [0, gy, gz])); }
    if (gl === 'star') { gp.push(cyl(0.02, 0.15, 0.15, 5, [1, 0.4, 0.7], [0.08, gy, gz], [Math.PI / 2, 0, 0]), cyl(0.02, 0.15, 0.15, 5, [1, 0.4, 0.7], [-0.08, gy, gz], [Math.PI / 2, 0, 0])); }
    if (gl === 'goggles') { gp.push(cyl(0.06, 0.13, 0.13, 10, [0.6, 0.8, 0.9], [0.08, gy, gz], [Math.PI / 2, 0, 0]), cyl(0.06, 0.13, 0.13, 10, [0.6, 0.8, 0.9], [-0.08, gy, gz], [Math.PI / 2, 0, 0]), torus(0.44, 0.03, [0.35, 0.25, 0.15], [0, gy, 0])); }
    if (gl === 'shades') { gp.push(box(0.13, 0.07, 0.02, DARK, [0.08, gy, gz]), box(0.13, 0.07, 0.02, DARK, [-0.08, gy, gz]), box(0.05, 0.02, 0.02, DARK, [0, gy + 0.02, gz])); }
    var headAll = hp.concat(hairParts, ht, gp);
    headAll.forEach(function (m) { m.position.y -= 1.42; m.bakeCurrentTransformIntoVertices(); });
    group(headAll, headPv, 'head');

    // ---- neck wear
    var np = [];
    if (av.scarf === 'scarf') { np.push(torus(0.36, 0.1, scarfC, [0, 1.38, 0])); np.push(box(0.1, 0.32, 0.05, scarfC, [0.12, 1.2, 0.24], [0.15, 0, 0.1])); np.push(box(0.1, 0.04, 0.05, shade(scarfC, 0.6), [0.12, 1.08, 0.25])); }
    if (av.scarf === 'bandana') { np.push(torus(0.34, 0.06, scarfC, [0, 1.38, 0])); np.push(cone(0.22, 0.26, 3, scarfC, [0, 1.25, 0.2], [Math.PI, 0, 0], [1, 1, 0.3])); }
    if (av.scarf === 'elfcollar') { np.push(torus(0.38, 0.06, scarfC, [0, 1.38, 0])); for (var zc = 0; zc < 8; zc++) np.push(cone(0.16, 0.13, 3, scarfC, [Math.sin(zc * 0.785) * 0.24, 1.31, Math.cos(zc * 0.785) * 0.24], [2.5, zc * 0.785, 0])); }   // the elf suit's zigzag collar
    group(np, body, 'neck');

    // ---- backpack
    var bp = [], pk = av.backpack;
    if (pk === 'daypack') { bp.push(box(0.36, 0.42, 0.18, packC, [0, 1.05, -0.33])); bp.push(box(0.26, 0.16, 0.06, shade(packC, 0.75), [0, 0.95, -0.44])); }
    if (pk === 'hiking') { bp.push(box(0.4, 0.62, 0.22, packC, [0, 1.1, -0.35])); bp.push(cyl(0.48, 0.16, 0.16, 8, mix(packC, [0.5, 0.4, 0.3], 0.6), [0, 1.48, -0.35], [0, 0, Math.PI / 2])); bp.push(box(0.3, 0.14, 0.06, shade(packC, 0.7), [0, 0.95, -0.48])); }
    if (pk === 'satchel') { bp.push(box(0.3, 0.24, 0.1, packC, [0.3, 0.8, 0.05], [0, 1.4, 0])); bp.push(box(0.05, 0.85, 0.04, shade(packC, 0.6), [0.02, 1.08, 0.12], [0, 0, 0.7])); bp.push(box(0.05, 0.85, 0.04, shade(packC, 0.6), [0.02, 1.08, -0.2], [0, 0, 0.7])); }
    if (pk === 'acorn') { bp.push(ball(0.42, packC, [0, 1.0, -0.33], [1, 1.1, 0.8])); bp.push(ball(0.44, [0.45, 0.3, 0.15], [0, 1.18, -0.33], [1, 0.5, 0.82])); bp.push(cyl(0.1, 0.03, 0.04, 5, [0.4, 0.26, 0.12], [0, 1.3, -0.33])); }
    group(bp, body, 'pack');

    // ---- limbs
    function limb(w, h, col, px, py, extra) {
      var pivot = new B.TransformNode('pv', scene); pivot.parent = body; pivot.position = new V3(px, py, 0);
      var parts = [box(w, h, w, col, [0, -h / 2, 0])].concat(extra || []);
      var m = group(parts, pivot, 'limb');
      return { pivot: pivot, mesh: m };
    }
    function bootParts() {
      var bt = av.boots;
      if (bt === 'sneakers') return [box(0.2, 0.1, 0.28, WHITE, [0, -0.6, 0.04]), box(0.21, 0.03, 0.29, bootC, [0, -0.64, 0.04])];
      if (bt === 'rain') return [box(0.21, 0.3, 0.26, bootC, [0, -0.5, 0.03]), box(0.22, 0.03, 0.27, shade(bootC, 0.6), [0, -0.37, 0.03])];
      if (bt === 'fuzzy') return [ball(0.3, bootC, [0, -0.56, 0.03], [0.9, 0.75, 1.1], 1), torus(0.2, 0.08, WHITE, [0, -0.44, 0.01])];
      return [box(0.21, 0.2, 0.28, bootC, [0, -0.55, 0.04]), box(0.22, 0.04, 0.29, DARK, [0, -0.64, 0.04]), box(0.06, 0.1, 0.02, WHITE, [0, -0.5, 0.18])];
    }
    var legL = limb(0.17, 0.62, pantsC, -0.12, 0.66, bootParts());
    var legR = limb(0.17, 0.62, pantsC, 0.12, 0.66, bootParts());
    var armL = limb(0.13, 0.56, armCol, -0.31, 1.3, [ball(0.12, skin, [0, -0.6, 0], null, 1)]);
    var armR = limb(0.13, 0.56, armCol, 0.31, 1.3, [ball(0.12, skin, [0, -0.6, 0], null, 1)]);
    var handTool = new B.TransformNode('tool', scene); handTool.parent = armR.pivot; handTool.position = new V3(0, -0.58, 0.05);

    // ---- crafted gear (shown when owned)
    var FUR = [0.5, 0.5, 0.53], FUR2 = [0.68, 0.67, 0.66];
    var cloakParts = [prim('CreateCylinder', { height: 0.95, diameterTop: 0.62, diameterBottom: 0.92, tessellation: 10, arc: 0.55, sideOrientation: B.Mesh.DOUBLESIDE }, FUR, [0, 1.0, -0.02], [0, Math.PI * 0.72, 0])];
    cloakParts.push(torus(0.46, 0.14, FUR2, [0, 1.36, -0.02]));
    for (var ct = 0; ct < 6; ct++) cloakParts.push(cone(0.18, 0.12, 3, ct % 2 ? FUR : FUR2, [-0.3 + ct * 0.12, 0.5, -0.28 + Math.abs(ct - 2.5) * 0.03], [Math.PI, 0, 0]));
    cloakParts.push(box(0.26, 0.16, 0.22, FUR, [0, 1.48, -0.3]));                            // wolf hood, down on the back
    cloakParts.push(cone(0.12, 0.09, 4, FUR, [0.08, 1.6, -0.33]), cone(0.12, 0.09, 4, FUR, [-0.08, 1.6, -0.33]));
    var cloak = group(cloakParts, body, 'cloak');
    var furPack = group([ball(0.34, [0.6, 0.5, 0.38], [0, 0.78, pk === 'none' || pk === 'satchel' ? -0.3 : -0.45], [1.2, 0.8, 0.9], 1), torus(0.3, 0.04, LEATHER, [0, 0.78, pk === 'none' || pk === 'satchel' ? -0.3 : -0.45], [0, 0, Math.PI / 2])], body, 'furpack');
    var slingPouch = group([box(0.12, 0.14, 0.06, LEATHER, [-0.3, 0.74, 0.12]), cyl(0.18, 0.02, 0.02, 4, LEATHER, [-0.3, 0.6, 0.12])], body, 'sling');
    var hipLantern = B.MeshBuilder.CreatePolyhedron('hl', { type: 2, size: 0.07 }, scene);
    hipLantern.material = glowMat; hipLantern.parent = body; hipLantern.position = new V3(0.32, 0.72, 0.1); meshes.push(hipLantern);
    // v3 tool tiers: power 1 stone grey, 2 iron blue, 3 gold; the head grows with each tier
    var TIER_COL = [null, [0.6, 0.62, 0.64], [0.45, 0.58, 0.72], [0.95, 0.75, 0.25]];
    var toolAxes = [null], toolSpears = [null];
    for (var ti = 1; ti <= 3; ti++) {
      var hs = 0.8 + ti * 0.2;
      toolAxes.push(group([cyl(0.8 + ti * 0.05, 0.05, 0.06, 5, [0.45, 0.3, 0.17], [0, 0.1, 0.15], [Math.PI / 2, 0, 0]), box(0.05 * hs, 0.22 * hs, 0.18 * hs, TIER_COL[ti], [0, 0.18, 0.48 + ti * 0.02])], handTool, 'axe' + ti));
      toolSpears.push(group([cyl(1.8, 0.05, 0.06, 5, [0.45, 0.3, 0.17], [0, 0, 0.3], [Math.PI / 2, 0, 0]), cone(0.3 * hs, 0.12 * hs, 4, TIER_COL[ti], [0, 0, 1.33 + ti * 0.04], [Math.PI / 2, 0, 0])], handTool, 'spear' + ti));
    }
    var toolAxe = toolAxes[1], toolSpear = toolSpears[1];
    var toolTorch = group([cyl(0.7, 0.06, 0.05, 5, [0.4, 0.27, 0.15], [0, 0.2, 0]), cyl(0.18, 0.12, 0.09, 6, [0.3, 0.2, 0.15], [0, 0.55, 0])], handTool, 'torch');
    toolTorch.rotation.x = -1.2;
    [cloak, furPack, slingPouch, hipLantern, toolTorch].concat(toolAxes.slice(1), toolSpears.slice(1)).forEach(function (m) { m.setEnabled(false); });
    if (o.shadowGen) meshes.forEach(function (m) { if (m !== hipLantern) o.shadowGen.addShadowCaster(m); });

    var walk = 0, swing = 0, emT = 0, emName = null, gearKey = '';
    return {
      root: root, torch: toolTorch, meshes: meshes,
      setGear: function (tools, torchOn) {
        tools = tools || {};
        var k = [tools.cloak, tools.pack, tools.sling, tools.lantern, tools.axe, tools.spear, torchOn].join();
        if (k === gearKey) return; gearKey = k;
        cloak.setEnabled(!!tools.cloak); furPack.setEnabled(!!tools.pack); slingPouch.setEnabled(!!tools.sling); hipLantern.setEnabled(!!tools.lantern);
        // the sack grows with its tier (Small, Big, Huge)
        var sk = [0, 0.75, 1.0, 1.35][Math.min(3, +tools.pack || 0)] || 0.75;
        furPack.scaling.set(sk, sk, sk);
        toolTorch.setEnabled(!!torchOn);
        for (var t = 1; t <= 3; t++) {
          toolSpears[t].setEnabled(!torchOn && +tools.spear === t);
          toolAxes[t].setEnabled(!torchOn && !tools.spear && +tools.axe === t);
        }
      },
      swing: function () { swing = 0.3; },
      emote: function (name, t) { emName = name; emT = t || 2.4; },
      // s: { speed, torch, ko, hidden, emote, emoteT }
      animate: function (dt, s) {
        var spd = s.ko ? 0 : (s.speed || 0);
        walk += dt * Math.min(spd, 7) * 2.3;
        var amp = Math.min(1, spd / 4) * 0.7;
        if (s.emote !== undefined) { emName = s.emote; emT = s.emoteT || 0; } else emT = Math.max(0, emT - dt);
        swing = Math.max(0, swing - dt);
        var t = performance.now() / 1000;
        // defaults
        legL.pivot.rotation.set(Math.sin(walk) * amp, 0, 0); legR.pivot.rotation.set(-Math.sin(walk) * amp, 0, 0);
        armL.pivot.rotation.set(-Math.sin(walk) * amp * 0.8, 0, -0.08);
        armR.pivot.rotation.set(s.torch ? -0.9 : Math.sin(walk) * amp * 0.8, 0, 0.08);
        body.position.y = Math.abs(Math.sin(walk)) * 0.06 * amp;
        body.rotation.set(0, 0, 0); headPv.rotation.set(0, 0, 0);
        if (emT > 0 && emName && spd < 0.2) {
          if (emName === 'wave') { armR.pivot.rotation.set(0, 0, 2.7 + Math.sin(t * 12) * 0.35); headPv.rotation.z = -0.12; }
          else if (emName === 'cheer') { armR.pivot.rotation.set(0, 0, 2.9); armL.pivot.rotation.set(0, 0, -2.9); body.position.y = Math.abs(Math.sin(t * 9)) * 0.22; }
          else if (emName === 'dance') {
            body.rotation.y = Math.sin(t * 6) * 0.5; body.position.y = Math.abs(Math.sin(t * 12)) * 0.1;
            armR.pivot.rotation.set(Math.sin(t * 12) * 0.6, 0, 1.4 + Math.sin(t * 6) * 0.8); armL.pivot.rotation.set(-Math.sin(t * 12) * 0.6, 0, -1.4 + Math.sin(t * 6) * 0.8);
            legL.pivot.rotation.x = Math.max(0, Math.sin(t * 12)) * -0.6; legR.pivot.rotation.x = Math.max(0, -Math.sin(t * 12)) * -0.6; headPv.rotation.z = Math.sin(t * 6) * 0.2;
          } else if (emName === 'bow') {
            var k2 = Math.sin(Math.min(1, (2.4 - emT) / 1.2) * Math.PI);
            body.rotation.x = 0.55 * k2; armR.pivot.rotation.set(-0.9 * k2, 0, 0.3); armL.pivot.rotation.set(0.5 * k2, 0, -0.2);
          }
        }
        if (swing > 0) armR.pivot.rotation.x = -2.4 * Math.sin((swing / 0.3) * Math.PI);
        root.scaling.y = s.hidden ? 0.8 : 1;
      },
      dispose: function () { root.dispose(false, true); glowMat.dispose(); if (!o.material) mat.dispose(); }
    };
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
