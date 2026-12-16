/* Emberlight Hollow - render.js
   Babylon.js scene. Reads the game state and draws it. Never changes game rules.
   Every model is built here from simple shapes (no downloaded files). */
(function (G) {
  'use strict';
  var EH = G.EH = G.EH || {};
  var C = EH.C;

  EH.createRenderer = function (canvas, state, opts) {
    opts = opts || {};
    var B = BABYLON, V3 = B.Vector3, C3 = B.Color3, C4 = B.Color4, M = B.Matrix;
    var mobile = !!opts.mobile;
    var engine = new B.Engine(canvas, true, { stencil: true, preserveDrawingBuffer: false, powerPreference: 'high-performance' }, false);
    var dpr = (G.devicePixelRatio || 1);
    engine.setHardwareScalingLevel(mobile ? Math.max(1, 1 / Math.min(dpr, 1.5)) : 1 / Math.min(dpr, 1.5));
    var scene = new B.Scene(engine);
    scene.skipPointerMovePicking = true;
    // v3: our own input.js reads touches; Babylon's scene input is not needed (it warned on 2-finger pinch)
    if (scene.detachControl) scene.detachControl();
    scene.clearColor = new C4(0.6, 0.7, 0.72, 1);
    scene.ambientColor = new C3(0, 0, 0);
    scene.fogMode = B.Scene.FOGMODE_EXP2;
    scene.fogDensity = 0.012;
    scene.fogColor = new C3(0.6, 0.7, 0.72);

    var seed = state.seed;
    function hAt(x, z) { return EH.heightAt(seed, x, z); }
    var rnd = EH.rng(seed + 5);

    // ---------- camera ----------
    var camera = new B.UniversalCamera('cam', new V3(0, 5, 10), scene);
    camera.inputs.clear();
    camera.minZ = 0.1; camera.maxZ = 420; camera.fov = 0.95;
    var camPos = new V3(0, 6, 12), camLook = new V3(0, 1, 0), shake = 0;

    // ---------- lights ----------
    var hemi = new B.HemisphericLight('hemi', new V3(0, 1, 0), scene);
    var sun = new B.DirectionalLight('sun', new V3(-0.5, -1, -0.3), scene);
    sun.shadowFrustumSize = mobile ? 46 : 64;
    sun.shadowMinZ = 1; sun.shadowMaxZ = 160;
    var fireLight = new B.PointLight('fire', new V3(0, 1.4, 0), scene);
    fireLight.diffuse = new C3(1, 0.52, 0.18); fireLight.specular = new C3(0.3, 0.15, 0.05);
    var torchLight = new B.PointLight('torch', new V3(0, 2, 0), scene);
    torchLight.diffuse = new C3(1, 0.6, 0.25); torchLight.specular = new C3(0, 0, 0); torchLight.range = 16; torchLight.intensity = 0;
    var lanternLight = new B.PointLight('lantern', new V3(-1.9, 1.5, 1.4), scene);
    lanternLight.diffuse = new C3(1, 0.85, 0.45); lanternLight.specular = new C3(0, 0, 0); lanternLight.range = 14; lanternLight.intensity = 0;

    var shadowGen = new B.ShadowGenerator(mobile ? 1024 : 2048, sun);
    shadowGen.usePercentageCloserFiltering = true;
    shadowGen.filteringQuality = mobile ? B.ShadowGenerator.QUALITY_LOW : B.ShadowGenerator.QUALITY_MEDIUM;
    shadowGen.bias = 0.004; shadowGen.normalBias = 0.02;
    shadowGen.darkness = 0.25;

    var glow = new B.GlowLayer('glow', scene, { mainTextureRatio: mobile ? 0.25 : 0.5, blurKernelSize: mobile ? 16 : 32 });
    glow.intensity = 0.85;

    // ---------- materials ----------
    function vcMat(name, spec) {
      var m = new B.StandardMaterial(name, scene);
      m.diffuseColor = new C3(1, 1, 1);
      m.specularColor = new C3(spec || 0.04, spec || 0.04, spec || 0.04);
      m.maxSimultaneousLights = 6;
      return m;
    }
    var matVC = vcMat('vc');
    var matGloam = vcMat('gloam', 0.02);
    function emiMat(name, col, noFog) {
      var m = new B.StandardMaterial(name, scene);
      m.diffuseColor = new C3(0, 0, 0); m.specularColor = new C3(0, 0, 0);
      m.emissiveColor = col; m.disableLighting = true;
      if (noFog) m.fogEnabled = false;
      return m;
    }
    var matEyes = emiMat('eyes', new C3(1, 0.6, 0.12), true);
    var matWolfEyes = emiMat('wolfeyes', new C3(0.9, 0.85, 0.3), true);
    var matEmber = emiMat('ember', new C3(1, 0.45, 0.1));
    var matRune = emiMat('rune', new C3(0.3, 0.75, 1));
    var matGold = emiMat('gold', new C3(1, 0.8, 0.3));
    var matBeam = emiMat('beam', new C3(1, 0.8, 0.35), true); matBeam.alpha = 0.16;
    var matLanternGlow = emiMat('lglow', new C3(1, 0.9, 0.55));

    // ---------- mesh helpers ----------
    var tmpParts = [];
    function paint(mesh, col, jit) {
      var n = mesh.getTotalVertices(), cols = new Float32Array(n * 4);
      jit = jit == null ? 0.06 : jit;
      for (var i = 0; i < n; i += 3) {
        var j = 1 + (rnd() - 0.5) * 2 * jit;
        for (var k = 0; k < 3 && i + k < n; k++) {
          cols[(i + k) * 4] = Math.min(1, col[0] * j); cols[(i + k) * 4 + 1] = Math.min(1, col[1] * j);
          cols[(i + k) * 4 + 2] = Math.min(1, col[2] * j); cols[(i + k) * 4 + 3] = 1;
        }
      }
      mesh.setVerticesData(B.VertexBuffer.ColorKind, cols);
    }
    function prim(kind, o, col, pos, rot, scl, jit) {
      var m = B.MeshBuilder[kind]('p', o, scene);
      if (scl) m.scaling = new V3(scl[0], scl[1], scl[2]);
      if (rot) m.rotation = new V3(rot[0], rot[1], rot[2]);
      if (pos) m.position = new V3(pos[0], pos[1], pos[2]);
      m.bakeCurrentTransformIntoVertices();
      m.convertToFlatShadedMesh();
      paint(m, col, jit);
      return m;
    }
    function merge(parts, name, mat) {
      var m = B.Mesh.MergeMeshes(parts, true, true, undefined, false, false);
      m.name = name; m.material = mat || matVC;
      return m;
    }
    function cyl(h, dt, db, tess, col, pos, rot, scl) { return prim('CreateCylinder', { height: h, diameterTop: dt, diameterBottom: db, tessellation: tess || 6 }, col, pos, rot, scl); }
    function ball(d, sub, col, pos, scl, rot) { return prim('CreateIcoSphere', { radius: d / 2, subdivisions: Math.max(1, sub || 1) }, col, pos, rot, scl); }
    function box(w, h, d, col, pos, rot) { return prim('CreateBox', { width: w, height: h, depth: d }, col, pos, rot); }

    var HIDE = M.Compose(new V3(0.001, 0.001, 0.001), B.Quaternion.Identity(), new V3(0, -500, 0));
    function mat4(x, y, z, yaw, s, sy) {
      return M.Compose(new V3(s, sy || s, s), B.Quaternion.RotationYawPitchRoll(yaw || 0, 0, 0), new V3(x, y, z));
    }
    // a "thin instance set": one mesh drawn many times
    function thinSet(mesh, items, fn) {
      var buf = new Float32Array(16 * Math.max(1, items.length));
      for (var i = 0; i < items.length; i++) fn(items[i], i).copyToArray(buf, i * 16);
      if (!items.length) HIDE.copyToArray(buf, 0);
      mesh.thinInstanceSetBuffer('matrix', buf, 16, false);
      mesh.alwaysSelectAsActiveMesh = true;
      return {
        mesh: mesh, buf: buf, dirty: false,
        set: function (i, m) { m.copyToArray(this.buf, i * 16); this.dirty = true; },
        flush: function () { if (this.dirty) { this.mesh.thinInstanceBufferUpdated('matrix'); this.dirty = false; } }
      };
    }

    // ---------- particle texture ----------
    var dot = new B.DynamicTexture('dot', { width: 64, height: 64 }, scene, false);
    (function () {
      var ctx = dot.getContext(), g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,0.6)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64); dot.update(); dot.hasAlpha = true;
    })();

    // ---------- ground ----------
    var GS = C.WORLD_HALF * 2 + 40;
    var ground = B.MeshBuilder.CreateGround('ground', { width: GS, height: GS, subdivisions: mobile ? 90 : 120, updatable: false }, scene);
    (function () {
      var pos = ground.getVerticesData(B.VertexBuffer.PositionKind);
      for (var i = 0; i < pos.length; i += 3) pos[i + 1] = hAt(pos[i], pos[i + 2]);
      ground.setVerticesData(B.VertexBuffer.PositionKind, pos);
      ground.convertToFlatShadedMesh();
      pos = ground.getVerticesData(B.VertexBuffer.PositionKind);
      var n = pos.length / 3, cols = new Float32Array(n * 4);
      for (var f = 0; f < n; f += 3) {
        var cx = (pos[f * 3] + pos[f * 3 + 3] + pos[f * 3 + 6]) / 3, cz = (pos[f * 3 + 2] + pos[f * 3 + 5] + pos[f * 3 + 8]) / 3;
        var r = Math.sqrt(cx * cx + cz * cz);
        var nz = EH.noise(cx / 9, cz / 9, seed + 3), nz2 = EH.noise(cx / 3, cz / 3, seed + 4);
        var c = [0.2 + nz * 0.1, 0.33 + nz * 0.12, 0.13 + nz2 * 0.05];
        if (nz2 > 0.72) c = [0.36, 0.33, 0.16];                 // dry patches
        var dirt = 1 - EH.smoothstep(5, 11, r);
        c = [c[0] + (0.36 - c[0]) * dirt, c[1] + (0.27 - c[1]) * dirt, c[2] + (0.17 - c[2]) * dirt];
        if (r > 98) { var rock = EH.smoothstep(98, 112, r); c = [c[0] + (0.33 - c[0]) * rock, c[1] + (0.32 - c[1]) * rock, c[2] + (0.3 - c[2]) * rock]; }
        var j = 1 + (rnd() - 0.5) * 0.08;
        for (var k = 0; k < 3; k++) { var q = (f + k) * 4; cols[q] = c[0] * j; cols[q + 1] = c[1] * j; cols[q + 2] = c[2] * j; cols[q + 3] = 1; }
      }
      ground.setVerticesData(B.VertexBuffer.ColorKind, cols);
    })();
    ground.material = matVC; ground.receiveShadows = true; ground.freezeWorldMatrix();

    // ---------- trees ----------
    var BARK = [0.3, 0.2, 0.13], PINE = [0.12, 0.27, 0.16], PINE2 = [0.08, 0.2, 0.13];
    function pineMesh(dark) {
      var parts = [cyl(1.6, 0.18, 0.32, 5, BARK, [0, 0.8, 0])];
      var col = dark ? PINE2 : PINE, layers = dark ? 4 : 3, h = 1.6;
      for (var i = 0; i < layers; i++) {
        var w = (dark ? 2.6 : 3.0) - i * 0.62, lh = 1.9 - i * 0.18;
        parts.push(cyl(lh, 0, w, 7, [col[0] * (1 + i * 0.12), col[1] * (1 + i * 0.1), col[2] * (1 + i * 0.1)], [0, h + lh / 2, 0], [0, i * 0.5, 0]));
        h += lh * 0.55;
      }
      return merge(parts, dark ? 'pine2' : 'pine');
    }
    function birchMesh() {
      var parts = [cyl(3.2, 0.16, 0.26, 5, [0.82, 0.8, 0.74], [0, 1.6, 0])];
      parts.push(box(0.1, 0.05, 0.28, [0.15, 0.13, 0.12], [0.06, 1.2, 0]));
      parts.push(box(0.1, 0.05, 0.22, [0.15, 0.13, 0.12], [-0.05, 2.1, 0]));
      parts.push(ball(2.4, 1, [0.55, 0.5, 0.14], [0, 3.7, 0], [1, 0.9, 1]));
      parts.push(ball(1.6, 1, [0.62, 0.42, 0.12], [0.6, 3.2, 0.4]));
      parts.push(ball(1.5, 1, [0.5, 0.48, 0.15], [-0.6, 3.4, -0.3]));
      return merge(parts, 'birch');
    }
    var treeMeshes = [pineMesh(false), pineMesh(true), birchMesh()];
    var stumpMesh = merge([cyl(0.5, 0.42, 0.5, 6, BARK, [0, 0.25, 0]), cyl(0.04, 0.38, 0.38, 6, [0.7, 0.55, 0.35], [0, 0.51, 0])], 'stump');
    var treeLists = [[], [], []];
    state.world.trees.forEach(function (t, i) { t._ti = treeLists[t.type].length; treeLists[t.type].push(t); });
    function treeMat(t) { return mat4(t.x, hAt(t.x, t.z) - 0.1, t.z, t.yaw, t.s, t.s * (t.type === 1 ? 1.25 : 1)); }
    var treeSets = treeLists.map(function (list, ty) {
      return thinSet(treeMeshes[ty], list, function (t) { return t.down > 0 ? HIDE : treeMat(t); });
    });
    var allTrees = state.world.trees;
    var stumpSet = thinSet(stumpMesh, allTrees, function (t) { return t.down > 0 ? mat4(t.x, hAt(t.x, t.z), t.z, t.yaw, t.s) : HIDE; });
    var treeDown = allTrees.map(function (t) { return t.down > 0; });
    treeMeshes.forEach(function (m) { m.receiveShadows = true; if (!mobile) shadowGen.addShadowCaster(m); });

    // ---------- small world things ----------
    var w = state.world;
    var boulderMesh = merge([ball(2, 1, [0.42, 0.42, 0.4], [0, 0.35, 0], [1, 0.75, 0.9]), ball(1, 1, [0.36, 0.4, 0.33], [0.5, 0.75, 0.2], [1, 0.4, 1])], 'boulder');
    boulderMesh.receiveShadows = true;
    thinSet(boulderMesh, w.boulders, function (b) { return mat4(b.x, hAt(b.x, b.z) - 0.15, b.z, b.yaw, b.r); });
    if (!mobile) shadowGen.addShadowCaster(boulderMesh);

    var stickMesh = merge([cyl(1.1, 0.07, 0.09, 5, [0.4, 0.28, 0.17], [0, 0.06, 0], [Math.PI / 2, 0, 0]), cyl(0.4, 0.04, 0.05, 4, [0.4, 0.28, 0.17], [0.12, 0.06, 0.2], [Math.PI / 2, 0.8, 0])], 'stick');
    var stickSet = thinSet(stickMesh, w.sticks, function (o) { return o.taken ? HIDE : mat4(o.x, hAt(o.x, o.z), o.z, o.yaw, 1); });
    var pileMesh = merge([ball(0.45, 0, [0.55, 0.55, 0.52], [0, 0.15, 0]), ball(0.35, 0, [0.5, 0.5, 0.48], [0.3, 0.12, 0.1]), ball(0.3, 0, [0.6, 0.58, 0.55], [-0.15, 0.1, 0.28])], 'pile');
    var pileSet = thinSet(pileMesh, w.stonePiles, function (o) { return o.taken ? HIDE : mat4(o.x, hAt(o.x, o.z), o.z, o.x, 1); });
    var bushMesh = merge([ball(1.4, 1, [0.14, 0.32, 0.15], [0, 0.55, 0], [1, 0.75, 1]), ball(1.0, 1, [0.17, 0.36, 0.16], [0.45, 0.45, 0.2]), ball(0.9, 1, [0.12, 0.3, 0.14], [-0.4, 0.4, -0.25])], 'bush');
    bushMesh.receiveShadows = true;
    thinSet(bushMesh, w.bushes, function (o) { return mat4(o.x, hAt(o.x, o.z), o.z, o.x * 3, 1); });
    var berryParts = [];
    for (var bi = 0; bi < 9; bi++) { var ba = bi * 2.4; berryParts.push(ball(0.14, 0, [0.75, 0.08, 0.2], [Math.cos(ba) * 0.6, 0.5 + (bi % 3) * 0.2, Math.sin(ba) * 0.55], null)); }
    var berryMesh = merge(berryParts, 'berries');
    var berrySet = thinSet(berryMesh, w.bushes, function (o) { return o.berries > 0 ? mat4(o.x, hAt(o.x, o.z), o.z, o.x * 3, 1) : HIDE; });
    var mushMesh = merge([cyl(0.22, 0.07, 0.09, 5, [0.9, 0.86, 0.75], [0, 0.11, 0]), cyl(0.12, 0.08, 0.34, 7, [0.55, 0.38, 0.22], [0, 0.26, 0])], 'mush');
    var redMesh = merge([cyl(0.22, 0.07, 0.09, 5, [0.9, 0.86, 0.75], [0, 0.11, 0]), cyl(0.14, 0.08, 0.36, 7, [0.8, 0.1, 0.08], [0, 0.27, 0]), ball(0.06, 0, [1, 1, 1], [0.08, 0.33, 0.03]), ball(0.05, 0, [1, 1, 1], [-0.07, 0.32, -0.05])], 'redmush');
    var browns = w.mushrooms.filter(function (m) { return !m.red; }), reds = w.mushrooms.filter(function (m) { return m.red; });
    function mushM(o) { return o.taken ? HIDE : mat4(o.x, hAt(o.x, o.z), o.z, o.x, 1.2); }
    var brownSet = thinSet(mushMesh, browns, mushM), redSet = thinSet(redMesh, reds, mushM);
    var fernParts = [];
    for (var fi = 0; fi < 9; fi++) { var fa = fi * 0.7; fernParts.push(prim('CreateCylinder', { height: 1.3, diameterTop: 0, diameterBottom: 0.35, tessellation: 3 }, [0.2, 0.45, 0.18], [Math.sin(fa) * 0.45, 0.5, Math.cos(fa) * 0.45], [0.9, fa, 0], [1, 1, 0.25])); }
    var fernMesh = merge(fernParts, 'fern');
    var fernItems = [];
    w.ferns.forEach(function (f) { for (var k = 0; k < 6; k++) { var a = k * 1.05 + f.x, rr = k === 0 ? 0 : 1.4; fernItems.push({ x: f.x + Math.cos(a) * rr, z: f.z + Math.sin(a) * rr, s: 1.1 + (k % 3) * 0.2 }); } });
    thinSet(fernMesh, fernItems, function (o) { return mat4(o.x, hAt(o.x, o.z), o.z, o.x * 7, o.s); });
    // grass tufts for texture near the player area
    var tuftMesh = merge([prim('CreateCylinder', { height: 0.5, diameterTop: 0, diameterBottom: 0.12, tessellation: 3 }, [0.25, 0.42, 0.16], [0, 0.25, 0], [0.2, 0, 0]),
      prim('CreateCylinder', { height: 0.4, diameterTop: 0, diameterBottom: 0.1, tessellation: 3 }, [0.3, 0.45, 0.17], [0.1, 0.2, 0.05], [-0.25, 0, 0.2])], 'tuft');
    var tufts = [];
    for (var ti = 0; ti < (mobile ? 900 : 2200); ti++) { var ta = rnd() * 6.28, tr = 6 + Math.sqrt(rnd()) * 104; tufts.push({ x: Math.cos(ta) * tr, z: Math.sin(ta) * tr }); }
    thinSet(tuftMesh, tufts, function (o) { return mat4(o.x, hAt(o.x, o.z), o.z, o.x * 5, 0.8 + (o.z % 1 + 1) % 1 * 0.6); });

    // chests
    var chestBase = merge([box(1.0, 0.55, 0.65, [0.45, 0.28, 0.14], [0, 0.28, 0]), box(1.04, 0.08, 0.69, [0.3, 0.3, 0.32], [0, 0.45, 0]), box(0.12, 0.2, 0.08, [0.75, 0.62, 0.25], [0, 0.42, 0.34])], 'chestbase');
    var chestLid = merge([box(1.0, 0.22, 0.65, [0.5, 0.31, 0.16], [0, 0.11, 0.325]), box(1.04, 0.05, 0.69, [0.3, 0.3, 0.32], [0, 0.18, 0.325])], 'chestlid');
    var ironBase = merge([box(1.1, 0.6, 0.7, [0.2, 0.2, 0.24], [0, 0.3, 0]), box(1.14, 0.1, 0.74, [0.6, 0.5, 0.2], [0, 0.5, 0])], 'ironbase');
    var ironLid = merge([box(1.1, 0.25, 0.7, [0.22, 0.22, 0.26], [0, 0.125, 0.35]), box(0.3, 0.06, 0.3, [0.7, 0.55, 0.2], [0, 0.26, 0.35])], 'ironlid');
    chestBase.receiveShadows = true; ironBase.receiveShadows = true;
    function chestM(o, open, dy) {
      var y = hAt(o.x, o.z) + (dy || 0);
      var q = B.Quaternion.RotationYawPitchRoll(o.yaw || 0, 0, 0);
      if (open === 'lid') return M.Compose(new V3(1, 1, 1), q, new V3(o.x, y + 0.55, o.z)).multiply(M.Identity());
      return M.Compose(new V3(1, 1, 1), q, new V3(o.x, y, o.z));
    }
    function lidM(o) {
      var y = hAt(o.x, o.z) + 0.55;
      // lid hinge is at its back edge: open = rotate about x, then move hinge to the base's back edge
      return M.RotationX(o.opened ? -1.9 : 0).multiply(M.Translation(0, 0, -0.33)).multiply(M.RotationY(o.yaw || 0)).multiply(M.Translation(o.x, y, o.z));
    }
    w.shardChests.forEach(function (c) { c.yaw = Math.atan2(-c.x, -c.z); });
    thinSet(chestBase, w.chests, function (o) { return chestM(o); });
    var lidSet = thinSet(chestLid, w.chests, lidM);
    thinSet(ironBase, w.shardChests, function (o) { return chestM(o); });
    var ironLidSet = thinSet(ironLid, w.shardChests, lidM);
    if (!mobile) { shadowGen.addShadowCaster(chestBase); shadowGen.addShadowCaster(ironBase); }
    // golden beams over shard chests once their Whisper Stone is read
    var beams = w.shardChests.map(function (c) {
      var b = B.MeshBuilder.CreateCylinder('beam', { height: 60, diameterTop: 1.6, diameterBottom: 0.8, tessellation: 8 }, scene);
      b.material = matBeam; b.position = new V3(c.x, hAt(c.x, c.z) + 30, c.z); b.isPickable = false; b.setEnabled(false);
      return b;
    });
    // whisper stones
    var stoneMesh = merge([cyl(2.2, 0.55, 0.85, 5, [0.38, 0.4, 0.42], [0, 1.1, 0], null, [1, 1, 0.55]), cyl(0.3, 1.1, 1.2, 6, [0.3, 0.32, 0.3], [0, 0.1, 0])], 'wstone');
    stoneMesh.receiveShadows = true;
    thinSet(stoneMesh, w.stones, function (o) { return mat4(o.x, hAt(o.x, o.z), o.z, o.x, 1); });
    if (!mobile) shadowGen.addShadowCaster(stoneMesh);
    var runeMesh = B.Mesh.MergeMeshes([B.MeshBuilder.CreateBox('r', { width: 0.08, height: 0.5, depth: 0.05 }, scene), (function () { var r = B.MeshBuilder.CreateBox('r', { width: 0.3, height: 0.07, depth: 0.05 }, scene); r.position.y = 0.1; return r; })(),
      (function () { var r = B.MeshBuilder.CreateBox('r', { width: 0.07, height: 0.25, depth: 0.05 }, scene); r.position.set(0.12, -0.15, 0); r.rotation.z = 0.6; return r; })()], true, true);
    runeMesh.material = matRune;
    var runeSet = thinSet(runeMesh, w.stones, function (o) {
      var y = hAt(o.x, o.z); return M.RotationY(o.x).multiply(M.Translation(0, 1.3, 0.25)).multiply(M.Translation(o.x, y, o.z)).multiply(M.Identity());
    });
    // runes sit on the front face: compose properly
    w.stones.forEach(function (o, i) {
      var y = hAt(o.x, o.z);
      runeSet.set(i, M.Translation(0, 1.3, 0.24).multiply(M.RotationY(o.x)).multiply(M.Translation(o.x, y, o.z)));
    });
    runeSet.flush();
    // keepsakes: small spinning gold gems
    var gemMesh = B.MeshBuilder.CreatePolyhedron('gem', { type: 1, size: 0.16 }, scene);
    gemMesh.material = matGold;
    var gemSet = thinSet(gemMesh, w.keepsakes, function () { return HIDE; });
    // wolf dens
    var denMesh = merge([ball(5, 1, [0.32, 0.31, 0.29], [0, 0.3, 0], [1, 0.55, 0.9]), cyl(0.1, 1.6, 1.6, 8, [0.03, 0.03, 0.03], [0, 0.7, 1.9], [Math.PI / 2 - 0.2, 0, 0], [1, 1, 0.8]),
      cyl(0.6, 0.08, 0.1, 4, [0.85, 0.82, 0.72], [1.6, 0.05, 2.4], [Math.PI / 2, 0.5, 0]), cyl(0.5, 0.07, 0.09, 4, [0.85, 0.82, 0.72], [1.9, 0.05, 2.2], [Math.PI / 2, -0.4, 0])], 'den');
    thinSet(denMesh, w.dens, function (o) { return mat4(o.x, hAt(o.x, o.z) - 0.2, o.z, Math.atan2(-o.x, -o.z), 1); });

    // ---------- camp ----------
    var campStones = [];
    for (var ci = 0; ci < 22; ci++) campStones.push(ci);
    var campStoneMesh = merge([ball(0.45, 0, [0.45, 0.44, 0.42], [0, 0.12, 0], [1, 0.7, 1])], 'campstone');
    var campStoneSet = thinSet(campStoneMesh, campStones, function () { return HIDE; });
    var logs = merge([
      cyl(1.3, 0.2, 0.22, 6, [0.32, 0.2, 0.12], [0, 0.18, 0], [Math.PI / 2, 0, 0.25]),
      cyl(1.3, 0.2, 0.22, 6, [0.3, 0.19, 0.11], [0, 0.18, 0], [Math.PI / 2, 2.1, 0.25]),
      cyl(1.3, 0.2, 0.22, 6, [0.34, 0.21, 0.12], [0, 0.18, 0], [Math.PI / 2, 4.2, 0.25]),
      cyl(0.08, 1.0, 1.1, 8, [0.12, 0.1, 0.09], [0, 0.02, 0])], 'logs');
    logs.position.y = hAt(0, 0);
    var emberCore = B.MeshBuilder.CreateIcoSphere('embers', { radius: 0.35, subdivisions: 1 }, scene);
    emberCore.scaling.y = 0.35; emberCore.position.y = hAt(0, 0) + 0.12; emberCore.material = matEmber;
    // seats and lean-to
    var seats = merge([
      cyl(2.2, 0.42, 0.45, 7, [0.38, 0.25, 0.15], [3.2, 0.22, 0.6], [Math.PI / 2, 0.3, 0]),
      cyl(2.0, 0.4, 0.42, 7, [0.36, 0.24, 0.14], [-2.4, 0.21, 2.4], [Math.PI / 2, 2.2, 0]),
      cyl(0.6, 0.7, 0.8, 7, [0.38, 0.26, 0.15], [-1.2, 0.3, -3.2])], 'seats');
    seats.position.y = hAt(0, 0); seats.receiveShadows = true; shadowGen.addShadowCaster(seats);
    var leanParts = [];
    for (var li = 0; li < 7; li++) leanParts.push(cyl(3.2, 0.1, 0.12, 5, [0.35 + li * 0.01, 0.24, 0.14], [-5 + li * 0.5, 0.8, -4.6], [-1.05, 0, 0]));
    leanParts.push(cyl(4.0, 0.14, 0.14, 5, [0.3, 0.2, 0.12], [-3.5, 1.62, -5.98], [0, 0, Math.PI / 2]));
    leanParts.push(cyl(1.7, 0.12, 0.14, 5, [0.3, 0.2, 0.12], [-5.4, 0.8, -5.98]));
    leanParts.push(cyl(1.7, 0.12, 0.14, 5, [0.3, 0.2, 0.12], [-1.6, 0.8, -5.98]));
    for (var lj = 0; lj < 12; lj++) leanParts.push(box(0.9, 0.06, 1.3, [0.13 + (lj % 3) * 0.02, 0.28 + (lj % 2) * 0.04, 0.14], [-5.1 + (lj % 6) * 0.65, 0.75 + Math.floor(lj / 6) * 0.6, -4.45 - Math.floor(lj / 6) * 0.9], [0.55 + (lj % 2) * 0.1, (lj % 3) * 0.2, 0]));
    var leanTo = merge(leanParts, 'leanto'); leanTo.position.y = hAt(0, 0); leanTo.receiveShadows = true; shadowGen.addShadowCaster(leanTo);
    var postMesh = merge([cyl(2.2, 0.14, 0.18, 6, [0.32, 0.22, 0.13], [0, 1.1, 0]), box(0.5, 0.08, 0.08, [0.3, 0.2, 0.12], [0.2, 2.1, 0])], 'post');
    var postLamp = B.MeshBuilder.CreateBox('lamp', { width: 0.24, height: 0.3, depth: 0.24 }, scene); postLamp.material = matEmber;
    var postItems = [0, 1, 2, 3, 4, 5, 6, 7];
    var postSet = thinSet(postMesh, postItems, function () { return HIDE; }), lampSet = thinSet(postLamp, postItems, function () { return HIDE; });
    var campChest = merge([box(1.2, 0.6, 0.75, [0.5, 0.33, 0.17], [0, 0.3, 0]), box(1.24, 0.25, 0.79, [0.55, 0.36, 0.19], [0, 0.72, 0]), box(1.26, 0.06, 0.81, [0.65, 0.55, 0.3], [0, 0.6, 0])], 'campchest');
    campChest.position = new V3(3.2, hAt(3.2, -2.6), -2.6); campChest.rotation.y = -0.6; campChest.setEnabled(false);
    // ---------- work bench (v3): grows with its tier ----------
    var benchMeshes = [null];
    for (var bt = 1; bt <= 3; bt++) {
      var bw = 1.6 + bt * 0.3, topCol = [[0.5, 0.34, 0.18], [0.55, 0.38, 0.2], [0.62, 0.44, 0.22]][bt - 1];
      var bparts = [box(bw, 0.14, 0.8, topCol, [0, 0.82, 0]),
        box(0.12, 0.8, 0.12, [0.34, 0.22, 0.12], [-bw / 2 + 0.12, 0.4, -0.3]), box(0.12, 0.8, 0.12, [0.34, 0.22, 0.12], [bw / 2 - 0.12, 0.4, -0.3]),
        box(0.12, 0.8, 0.12, [0.34, 0.22, 0.12], [-bw / 2 + 0.12, 0.4, 0.3]), box(0.12, 0.8, 0.12, [0.34, 0.22, 0.12], [bw / 2 - 0.12, 0.4, 0.3]),
        box(0.5, 0.08, 0.06, [0.6, 0.62, 0.64], [-0.3, 0.93, 0.1], [0, 0.4, 0])];
      if (bt >= 2) bparts.push(box(bw, 0.1, 0.1, [0.45, 0.58, 0.72], [0, 0.4, -0.3]), ball(0.3, 0, [0.55, 0.55, 0.58], [bw / 2 - 0.3, 1.02, 0]));
      if (bt >= 3) bparts.push(box(0.4, 0.5, 0.5, [0.35, 0.34, 0.33], [-bw / 2 - 0.3, 0.25, 0]), box(0.3, 0.06, 0.3, [0.95, 0.75, 0.25], [0.3, 0.92, -0.1]));
      var bm = merge(bparts, 'bench' + bt);
      bm.position = new V3(EH.BENCH.x, hAt(EH.BENCH.x, EH.BENCH.z), EH.BENCH.z); bm.rotation.y = 0.9;
      bm.receiveShadows = true; shadowGen.addShadowCaster(bm); bm.setEnabled(false);
      benchMeshes.push(bm);
    }

    // ---------- things on the ground (v3): logs, lumps, bundles, meat ----------
    var DROP_SHAPE = { wood: 0, stone: 1, iron: 1, blade: 1, shards: 1, fur: 2, pelt: 2, silver: 2, strap: 2, meat: 3, cooked: 3, berries: 3, mushroom: 3, redcap: 3 };
    var dropMeshes = [
      merge([cyl(1.1, 0.24, 0.26, 6, [0.42, 0.27, 0.15], [0, 0.14, -0.15], [0, 0, Math.PI / 2]), cyl(1.0, 0.22, 0.24, 6, [0.38, 0.25, 0.14], [0, 0.14, 0.15], [0, 0, Math.PI / 2]), cyl(1.0, 0.22, 0.24, 6, [0.4, 0.26, 0.15], [0, 0.34, 0], [0, 0, Math.PI / 2])], 'droplogs'),
      merge([ball(0.32, 0, [0.55, 0.55, 0.58], [0, 0.12, 0]), ball(0.22, 0, [0.45, 0.58, 0.72], [0.2, 0.1, 0.1])], 'droplumps'),
      merge([box(0.6, 0.12, 0.45, [0.82, 0.74, 0.6], [0, 0.06, 0]), box(0.5, 0.1, 0.4, [0.55, 0.55, 0.6], [0.05, 0.16, 0.02], [0, 0.4, 0])], 'dropbundles'),
      merge([ball(0.3, 0, [0.85, 0.4, 0.4], [0, 0.12, 0], [1.3, 0.7, 1]), cyl(0.3, 0.06, 0.06, 5, [0.95, 0.92, 0.85], [0.2, 0.12, 0], [0, 0, Math.PI / 2])], 'dropmeat')
    ];
    var dropSlots = []; for (var dsi = 0; dsi < 64; dsi++) dropSlots.push(dsi);
    var dropSets = dropMeshes.map(function (m) { m.receiveShadows = true; return thinSet(m, dropSlots, function () { return HIDE; }); });
    var dropMark = B.MeshBuilder.CreateIcoSphere('dropmark', { radius: 0.09, subdivisions: 1 }, scene);
    dropMark.material = emiMat('dropmarkmat', new C3(1, 0.85, 0.4));
    var markSet = thinSet(dropMark, dropSlots, function () { return HIDE; });

    // ---------- Bramble the trader (v3): a round traveler with a moss hat, a long scarf and a pelt cart ----------
    var trader = new B.TransformNode('trader', scene);
    var traderBody = merge([
      ball(0.95, 1, [0.55, 0.42, 0.3], [0, 0.65, 0], [1, 1.05, 1]),                 // round coat
      ball(0.6, 1, [0.85, 0.68, 0.52], [0, 1.35, 0]),                                // face
      ball(0.12, 0, [0.15, 0.1, 0.08], [0.12, 1.42, 0.27]), ball(0.12, 0, [0.15, 0.1, 0.08], [-0.12, 1.42, 0.27]),
      ball(0.14, 0, [0.85, 0.45, 0.4], [0, 1.32, 0.3]),                              // nose
      cyl(0.12, 1.1, 1.15, 9, [0.3, 0.45, 0.22], [0, 1.6, 0]),                       // hat brim (moss)
      cyl(0.55, 0.05, 0.62, 7, [0.28, 0.5, 0.25], [0, 1.92, 0]),                     // pointy moss hat
      ball(0.16, 0, [0.95, 0.4, 0.6], [0.18, 1.75, 0.2]),                            // flower on the hat
      cyl(0.18, 0.66, 0.7, 9, [0.85, 0.3, 0.25], [0, 1.08, 0]),                      // scarf
      box(0.16, 0.6, 0.08, [0.85, 0.3, 0.25], [0.22, 0.8, 0.36], [0.2, 0, 0.1]),
      ball(0.3, 0, [0.35, 0.25, 0.18], [0.25, 0.1, 0.1]), ball(0.3, 0, [0.35, 0.25, 0.18], [-0.25, 0.1, 0.1])
    ], 'bramble');
    traderBody.parent = trader;
    var cart = merge([
      box(1.6, 0.5, 1.0, [0.5, 0.33, 0.17], [1.6, 0.6, 0]), box(1.7, 0.08, 1.1, [0.6, 0.42, 0.22], [1.6, 0.86, 0]),
      cyl(0.12, 0.7, 0.7, 10, [0.3, 0.2, 0.12], [1.6, 0.35, 0.58], [Math.PI / 2, 0, 0]), cyl(0.12, 0.7, 0.7, 10, [0.3, 0.2, 0.12], [1.6, 0.35, -0.58], [Math.PI / 2, 0, 0]),
      box(0.6, 0.18, 0.5, [0.82, 0.74, 0.6], [1.3, 1.0, 0]), box(0.5, 0.16, 0.45, [0.55, 0.55, 0.6], [1.9, 1.0, 0.1]), box(0.5, 0.14, 0.4, [0.8, 0.82, 0.88], [1.6, 1.15, -0.1]),
      cyl(1.6, 0.06, 0.06, 5, [0.3, 0.2, 0.12], [2.3, 1.3, 0]),
      cyl(0.08, 2.6, 2.6, 8, [0.85, 0.55, 0.3], [1.6, 2.1, 0])                       // little awning
    ], 'cart');
    cart.parent = trader;
    var cartLamp = B.MeshBuilder.CreateBox('cartlamp', { width: 0.22, height: 0.3, depth: 0.22 }, scene);
    cartLamp.material = matEmber; cartLamp.parent = trader; cartLamp.position.set(2.3, 2.15, 0);
    [traderBody, cart].forEach(function (m) { m.receiveShadows = true; shadowGen.addShadowCaster(m); });
    var traderSpot = null;

    var lanternMesh = merge([cyl(1.0, 0.15, 0.25, 6, [0.3, 0.2, 0.12], [0, 0.5, 0]), cyl(0.1, 0.5, 0.5, 6, [0.5, 0.4, 0.2], [0, 1.05, 0]), cyl(0.1, 0.4, 0.5, 6, [0.5, 0.4, 0.2], [0, 1.7, 0])], 'lantern');
    lanternMesh.position = new V3(-1.9, hAt(-1.9, 1.4), 1.4); lanternMesh.setEnabled(false);
    var lanternCore = B.MeshBuilder.CreatePolyhedron('lcore', { type: 2, size: 0.22 }, scene);
    lanternCore.material = matLanternGlow; lanternCore.parent = lanternMesh; lanternCore.position.y = 1.38;
    // safe ring markers
    var ringItems = []; for (var ri = 0; ri < 56; ri++) ringItems.push(ri);
    var ringDot = B.MeshBuilder.CreateIcoSphere('ringdot', { radius: 0.09, subdivisions: 1 }, scene);
    var matRing = emiMat('ringmat', new C3(1, 0.55, 0.2)); ringDot.material = matRing;
    var ringSet = thinSet(ringDot, ringItems, function () { return HIDE; });
    var lastRingR = -1, lastCamp = '';

    // ---------- fire particles ----------
    var flames = new B.ParticleSystem('flames', mobile ? 120 : 260, scene);
    flames.particleTexture = dot; flames.emitter = new V3(0, hAt(0, 0) + 0.25, 0);
    flames.minEmitBox = new V3(-0.3, 0, -0.3); flames.maxEmitBox = new V3(0.3, 0, 0.3);
    flames.color1 = new C4(1, 0.62, 0.2, 1); flames.color2 = new C4(1, 0.35, 0.08, 1); flames.colorDead = new C4(0.3, 0.05, 0, 0);
    flames.minSize = 0.35; flames.maxSize = 0.9; flames.minLifeTime = 0.35; flames.maxLifeTime = 0.8;
    flames.emitRate = 120; flames.blendMode = B.ParticleSystem.BLENDMODE_ADD;
    flames.gravity = new V3(0, 2.6, 0); flames.direction1 = new V3(-0.2, 1, -0.2); flames.direction2 = new V3(0.2, 1.5, 0.2);
    flames.minEmitPower = 0.5; flames.maxEmitPower = 1.2; flames.updateSpeed = 0.016;
    flames.addSizeGradient(0, 0.7); flames.addSizeGradient(0.4, 1); flames.addSizeGradient(1, 0.2);
    flames.start();
    var sparks = new B.ParticleSystem('sparks', mobile ? 40 : 90, scene);
    sparks.particleTexture = dot; sparks.emitter = flames.emitter;
    sparks.minEmitBox = new V3(-0.2, 0.3, -0.2); sparks.maxEmitBox = new V3(0.2, 0.5, 0.2);
    sparks.color1 = new C4(1, 0.8, 0.4, 1); sparks.color2 = new C4(1, 0.5, 0.1, 1); sparks.colorDead = new C4(1, 0.2, 0, 0);
    sparks.minSize = 0.04; sparks.maxSize = 0.1; sparks.minLifeTime = 1; sparks.maxLifeTime = 2.4; sparks.emitRate = 14;
    sparks.blendMode = B.ParticleSystem.BLENDMODE_ADD; sparks.gravity = new V3(0, 1.2, 0);
    sparks.direction1 = new V3(-0.6, 2, -0.6); sparks.direction2 = new V3(0.6, 3, 0.6); sparks.minEmitPower = 0.5; sparks.maxEmitPower = 1.4;
    sparks.start();
    var smoke = null;
    if (!mobile) {
      smoke = new B.ParticleSystem('smoke', 60, scene);
      smoke.particleTexture = dot; smoke.emitter = new V3(0, hAt(0, 0) + 1.6, 0);
      smoke.color1 = new C4(0.25, 0.24, 0.24, 0.18); smoke.color2 = new C4(0.2, 0.2, 0.22, 0.12); smoke.colorDead = new C4(0.1, 0.1, 0.1, 0);
      smoke.minSize = 0.8; smoke.maxSize = 2; smoke.minLifeTime = 3; smoke.maxLifeTime = 5; smoke.emitRate = 8;
      smoke.blendMode = B.ParticleSystem.BLENDMODE_STANDARD; smoke.gravity = new V3(0.15, 0.5, 0);
      smoke.direction1 = new V3(-0.1, 1, -0.1); smoke.direction2 = new V3(0.1, 1, 0.1); smoke.minEmitPower = 0.3; smoke.maxEmitPower = 0.6;
      smoke.start();
    }
    // fireflies / dust motes around the player
    var motes = new B.ParticleSystem('motes', mobile ? 60 : 140, scene);
    motes.particleTexture = dot; motes.emitter = new V3(0, 0, 0);
    motes.minEmitBox = new V3(-18, 0.3, -18); motes.maxEmitBox = new V3(18, 3, 18);
    motes.minSize = 0.06; motes.maxSize = 0.14; motes.minLifeTime = 3; motes.maxLifeTime = 6; motes.emitRate = 20;
    motes.blendMode = B.ParticleSystem.BLENDMODE_ADD; motes.gravity = new V3(0, 0.05, 0);
    motes.direction1 = new V3(-0.3, -0.1, -0.3); motes.direction2 = new V3(0.3, 0.2, 0.3); motes.minEmitPower = 0.1; motes.maxEmitPower = 0.4;
    motes.color1 = new C4(0.8, 1, 0.4, 1); motes.color2 = new C4(0.6, 0.9, 0.3, 1); motes.colorDead = new C4(0, 0, 0, 0);
    motes.start();
    // burst for hits and chops
    var burst = new B.ParticleSystem('burst', 80, scene);
    burst.particleTexture = dot; burst.emitter = new V3(0, -50, 0);
    burst.minSize = 0.08; burst.maxSize = 0.2; burst.minLifeTime = 0.3; burst.maxLifeTime = 0.7; burst.emitRate = 0;
    burst.manualEmitCount = 0; burst.gravity = new V3(0, -6, 0); burst.direction1 = new V3(-1.5, 2, -1.5); burst.direction2 = new V3(1.5, 4, 1.5);
    burst.minEmitPower = 0.5; burst.maxEmitPower = 1.5; burst.blendMode = B.ParticleSystem.BLENDMODE_STANDARD;
    burst.start();
    function puff(x, y, z, col, n) {
      burst.emitter = new V3(x, y, z);
      burst.color1 = col; burst.color2 = col; burst.colorDead = new C4(col.r, col.g, col.b, 0);
      burst.manualEmitCount = n || 14;
    }

    // ---------- sky: stars and moon ----------
    var starTex = new B.DynamicTexture('stars', { width: 1024, height: 512 }, scene, false);
    (function () {
      var ctx = starTex.getContext(); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 1024, 512);
      for (var i = 0; i < 900; i++) {
        var x = rnd() * 1024, y = rnd() * 260, r = rnd() < 0.08 ? 1.6 : 0.8, a = 0.4 + rnd() * 0.6;
        ctx.fillStyle = 'rgba(255,255,255,' + a + ')'; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.28); ctx.fill();
      }
      starTex.update(); starTex.getAlphaFromRGB = true;
    })();
    var sky = B.MeshBuilder.CreateSphere('sky', { diameter: 760, segments: 12, sideOrientation: B.Mesh.BACKSIDE }, scene);
    var matSky = new B.StandardMaterial('skym', scene);
    matSky.emissiveTexture = starTex; matSky.diffuseColor = new C3(0, 0, 0); matSky.specularColor = new C3(0, 0, 0);
    matSky.disableLighting = true; matSky.fogEnabled = false; matSky.alpha = 0; matSky.opacityTexture = starTex;
    sky.material = matSky; sky.infiniteDistance = true; sky.isPickable = false; sky.applyFog = false;
    var moonTex = new B.DynamicTexture('moont', { width: 128, height: 128 }, scene, false);
    (function () {
      var ctx = moonTex.getContext(), g = ctx.createRadialGradient(64, 64, 20, 64, 64, 64);
      g.addColorStop(0, 'rgba(240,245,255,1)'); g.addColorStop(0.45, 'rgba(220,230,255,1)'); g.addColorStop(0.5, 'rgba(180,200,255,0.35)'); g.addColorStop(1, 'rgba(120,150,255,0)');
      ctx.clearRect(0, 0, 128, 128); ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
      ctx.fillStyle = 'rgba(170,180,200,0.5)'; ctx.beginPath(); ctx.arc(52, 54, 7, 0, 6.28); ctx.arc(74, 72, 5, 0, 6.28); ctx.arc(60, 80, 4, 0, 6.28); ctx.fill();
      moonTex.update(); moonTex.hasAlpha = true;
    })();
    var moon = B.MeshBuilder.CreatePlane('moon', { size: 40 }, scene);
    var matMoon = new B.StandardMaterial('moonm', scene);
    matMoon.emissiveTexture = moonTex; matMoon.opacityTexture = moonTex; matMoon.disableLighting = true; matMoon.fogEnabled = false; matMoon.diffuseColor = new C3(0, 0, 0);
    moon.material = matMoon; moon.billboardMode = B.Mesh.BILLBOARDMODE_ALL; moon.infiniteDistance = true; moon.isPickable = false;

    // ---------- player ----------
    var player = EH.buildAvatar(scene, state.player.avatar, { material: matVC, shadowGen: shadowGen });
    var pRoot = player.root;
    // ---------- partners (v4): their own look, a name over their head, smooth movement ----------
    var others = {};
    function nameTag(o, text, bar, color) {
      var key = text + '|' + (bar < 0 ? -1 : Math.round(bar * 20)) + '|' + color;
      if (o.tagKey === key) return;
      o.tagKey = key;
      var ctx = o.tex.getContext(), W = 512, H = 128;
      ctx.clearRect(0, 0, W, H);
      ctx.font = 'bold 54px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      var tw = Math.min(W - 8, ctx.measureText(text).width + 40);
      ctx.fillStyle = 'rgba(20,16,12,0.62)';
      ctx.fillRect((W - tw) / 2, 6, tw, 70);
      ctx.fillStyle = color; ctx.fillText(text, W / 2, 43);
      if (bar >= 0) {
        ctx.fillStyle = 'rgba(20,16,12,0.7)'; ctx.fillRect(96, 88, 320, 30);
        ctx.fillStyle = '#7ee081'; ctx.fillRect(100, 92, 312 * Math.min(1, bar), 22);
      }
      o.tex.update();
    }
    function makeOther(q) {
      var o = { av: EH.buildAvatar(scene, q.avatar, { material: matVC, shadowGen: shadowGen }), look: JSON.stringify(q.avatar), x: q.x, z: q.z, yaw: q.yaw };
      o.tex = new B.DynamicTexture('tagt', { width: 512, height: 128 }, scene, false); o.tex.hasAlpha = true;
      var m = new B.StandardMaterial('tagm', scene);
      m.diffuseTexture = o.tex; m.emissiveColor = new C3(1, 1, 1); m.disableLighting = true; m.useAlphaFromDiffuseTexture = true; m.fogEnabled = false; m.backFaceCulling = false;
      o.tag = B.MeshBuilder.CreatePlane('tag', { width: 2.4, height: 0.6 }, scene);
      o.tag.material = m; o.tag.billboardMode = B.Mesh.BILLBOARDMODE_ALL; o.tag.isPickable = false; o.tag.renderingGroupId = 1;
      o.tagMat = m;
      return o;
    }
    function dropOther(i) { var o = others[i]; if (!o) return; o.av.dispose(); o.tag.dispose(); o.tagMat.dispose(); o.tex.dispose(); delete others[i]; }
    function updateOthers(s, dt) {
      var list = s.players || [], keep = {};
      for (var i = 0; i < list.length; i++) {
        var q = list[i];
        if (!q || q === s.player || q.gone) continue;
        keep[i] = 1;
        var o = others[i];
        var look = JSON.stringify(q.avatar);
        if (o && o.look !== look) { dropOther(i); o = null; }
        if (!o) o = others[i] = makeOther(q);
        // ease toward where they are (updates come about 10 times a second)
        var k = Math.min(1, dt * 14), jump = Math.abs(q.x - o.x) + Math.abs(q.z - o.z) > 8;
        o.x = jump ? q.x : o.x + (q.x - o.x) * k; o.z = jump ? q.z : o.z + (q.z - o.z) * k;
        var dy = q.yaw - o.yaw; while (dy > Math.PI) dy -= 6.2832; while (dy < -Math.PI) dy += 6.2832; o.yaw += dy * k;
        var oy = hAt(o.x, o.z);
        o.av.root.position.set(o.x, oy, o.z); o.av.root.rotation.y = o.yaw;
        o.av.setGear(q.tools, q.torch > 0);
        o.av.animate(dt, { speed: q.ko > 0 ? 0 : q.speed, torch: q.torch > 0, ko: q.ko > 0, hidden: q.hidden, emote: q.emote, emoteT: q.emoteT });
        o.av.root.rotation.x = q.ko > 0 ? Math.min(1.45, o.av.root.rotation.x + dt * 4) : 0;
        o.tag.position.set(o.x, oy + (q.ko > 0 ? 1.4 : 2.75), o.z);
        if (q.down) nameTag(o, q.name + ' needs help!', Math.min(1, (q.reviveT || 0) / C.REVIVE_TIME), '#ffd27a');
        else nameTag(o, q.name, -1, '#ffffff');
      }
      for (var j in others) if (!keep[j]) dropOther(j);
    }
    function makeTorchFire(emitter) {
      var tf = new B.ParticleSystem('tf', 60, scene);
      tf.particleTexture = dot; tf.emitter = emitter;
      tf.minEmitBox = new V3(-0.05, 0.6, -0.05); tf.maxEmitBox = new V3(0.05, 0.65, 0.05);
      tf.color1 = new C4(1, 0.65, 0.2, 1); tf.color2 = new C4(1, 0.4, 0.1, 1); tf.colorDead = new C4(0.3, 0.05, 0, 0);
      tf.minSize = 0.12; tf.maxSize = 0.3; tf.minLifeTime = 0.2; tf.maxLifeTime = 0.45; tf.emitRate = 0;
      tf.blendMode = B.ParticleSystem.BLENDMODE_ADD; tf.gravity = new V3(0, 3, 0);
      tf.direction1 = new V3(-0.1, 0.5, -0.1); tf.direction2 = new V3(0.1, 1, 0.1); tf.minEmitPower = 0.2; tf.maxEmitPower = 0.5;
      tf.start();
      return tf;
    }
    var torchFire = makeTorchFire(player.torch);

    // ---------- animals ----------
    var WOLF = [0.36, 0.36, 0.38], WOLF2 = [0.55, 0.54, 0.52];
    var wolfMesh = merge([
      box(0.5, 0.5, 1.15, WOLF, [0, 0.78, 0]), box(0.56, 0.56, 0.5, WOLF2, [0, 0.85, 0.42]),
      box(0.38, 0.38, 0.42, WOLF, [0, 1.02, 0.82]), box(0.2, 0.18, 0.3, WOLF2, [0, 0.93, 1.1]),
      box(0.06, 0.06, 0.06, [0.05, 0.05, 0.05], [0, 0.98, 1.26]),
      prim('CreateCylinder', { height: 0.22, diameterTop: 0, diameterBottom: 0.14, tessellation: 4 }, WOLF, [0.12, 1.3, 0.75]),
      prim('CreateCylinder', { height: 0.22, diameterTop: 0, diameterBottom: 0.14, tessellation: 4 }, WOLF, [-0.12, 1.3, 0.75]),
      cyl(0.7, 0.06, 0.16, 5, WOLF2, [0, 0.8, -0.85], [-1.0, 0, 0]),
      box(0.13, 0.6, 0.13, WOLF, [0.16, 0.3, 0.4]), box(0.13, 0.6, 0.13, WOLF, [-0.16, 0.3, 0.4]),
      box(0.13, 0.6, 0.13, WOLF, [0.16, 0.3, -0.4]), box(0.13, 0.6, 0.13, WOLF, [-0.16, 0.3, -0.4])], 'wolf');
    var wolfEyeMesh = B.Mesh.MergeMeshes([
      (function () { var e = B.MeshBuilder.CreateSphere('e', { diameter: 0.07, segments: 4 }, scene); e.position.set(0.1, 1.08, 1.03); return e; })(),
      (function () { var e = B.MeshBuilder.CreateSphere('e', { diameter: 0.07, segments: 4 }, scene); e.position.set(-0.1, 1.08, 1.03); return e; })()], true, true);
    wolfEyeMesh.material = matWolfEyes;
    shadowGen.addShadowCaster(wolfMesh);
    var wolves = state.wolves.map(function (o, i) {
      var m = wolfMesh.createInstance('w' + i), e = wolfEyeMesh.createInstance('we' + i); e.parent = m;
      return { m: m, e: e, phase: i };
    });
    wolfMesh.setEnabled(true); wolfMesh.position.y = -500; wolfEyeMesh.position.y = -500;
    var BUN = [0.6, 0.5, 0.42];
    var bunnyMesh = merge([
      ball(0.38, 1, BUN, [0, 0.2, 0], [0.9, 0.85, 1.2]), ball(0.24, 1, BUN, [0, 0.36, 0.2]),
      box(0.06, 0.24, 0.04, BUN, [0.05, 0.56, 0.18], [0, 0, 0.15]), box(0.06, 0.24, 0.04, BUN, [-0.05, 0.56, 0.18], [0, 0, -0.15]),
      ball(0.12, 0, [0.95, 0.95, 0.92], [0, 0.24, -0.24]), ball(0.04, 0, [0.05, 0.05, 0.05], [0.07, 0.4, 0.3]), ball(0.04, 0, [0.05, 0.05, 0.05], [-0.07, 0.4, 0.3])], 'bunny');
    shadowGen.addShadowCaster(bunnyMesh);
    var bunnies = state.bunnies.map(function (o, i) { return { m: bunnyMesh.createInstance('b' + i) }; });
    bunnyMesh.position.y = -500;

    // ---------- the Gloam ----------
    var GD = [0.06, 0.055, 0.07], GB = [0.1, 0.08, 0.07];
    var gRoot = new B.TransformNode('gloam', scene);
    var gParts = [
      cyl(1.7, 0.14, 0.2, 5, GB, [0.22, 0.85, 0], [0, 0, 0.06]), cyl(1.7, 0.14, 0.2, 5, GB, [-0.22, 0.85, 0], [0, 0, -0.06]),
      cyl(1.9, 0.55, 1.0, 7, GD, [0, 2.2, 0]),
      ball(1.0, 1, GD, [0, 3.05, -0.05], [1.2, 0.7, 0.9]),
      cyl(1.4, 0.0, 0.9, 6, GD, [0, 1.25, 0], null, [1, 1, 0.8])];
    var tr = EH.rng(seed + 11);
    for (var gt = 0; gt < 34; gt++) {
      var gy = 1.4 + tr() * 2.0, ga = tr() * 6.28, grr = 0.3 + (gy < 2.5 ? 0.2 : 0.1);
      gParts.push(prim('CreateCylinder', { height: 0.35 + tr() * 0.4, diameterTop: 0, diameterBottom: 0.08, tessellation: 3 }, GB,
        [Math.cos(ga) * grr, gy, Math.sin(ga) * grr], [Math.sin(ga) * 1.2, 0, -Math.cos(ga) * 1.2]));
    }
    var gBody = merge(gParts, 'gbody', matGloam); gBody.parent = gRoot;
    var gHeadPivot = new B.TransformNode('gh', scene); gHeadPivot.parent = gRoot; gHeadPivot.position = new V3(0, 3.25, 0.15);
    var gHead = merge([ball(0.6, 1, GD, [0, 0.2, 0.2], [0.85, 1.25, 1]), prim('CreateCylinder', { height: 0.6, diameterTop: 0, diameterBottom: 0.1, tessellation: 3 }, GB, [0.2, 0.6, 0], [0, 0, -0.5]),
      prim('CreateCylinder', { height: 0.5, diameterTop: 0, diameterBottom: 0.1, tessellation: 3 }, GB, [-0.22, 0.55, 0.05], [0, 0, 0.6])], 'ghead', matGloam);
    gHead.parent = gHeadPivot;
    var gEyes = B.Mesh.MergeMeshes([
      (function () { var e = B.MeshBuilder.CreateSphere('ge', { diameter: 0.11, segments: 6 }, scene); e.position.set(0.11, 0.28, 0.49); e.scaling.y = 0.6; return e; })(),
      (function () { var e = B.MeshBuilder.CreateSphere('ge', { diameter: 0.11, segments: 6 }, scene); e.position.set(-0.11, 0.28, 0.49); e.scaling.y = 0.6; return e; })()], true, true);
    gEyes.material = matEyes; gEyes.parent = gHeadPivot;
    function gArm(side) {
      var pv = new B.TransformNode('ga', scene); pv.parent = gRoot; pv.position = new V3(0.5 * side, 2.95, 0.1);
      var parts = [cyl(2.3, 0.08, 0.14, 5, GB, [0, -1.15, 0])];
      for (var k = 0; k < 4; k++) parts.push(prim('CreateCylinder', { height: 0.5, diameterTop: 0, diameterBottom: 0.05, tessellation: 3 }, GB, [(k - 1.5) * 0.06, -2.45, 0.05], [0.2, 0, (k - 1.5) * 0.25]));
      var m = merge(parts, 'garm', matGloam); m.parent = pv; pv.rotation.z = side * 0.18;
      return { pv: pv, m: m };
    }
    var gArmL = gArm(-1), gArmR = gArm(1);
    var gMeshes = [gBody, gHead, gArmL.m, gArmR.m, gEyes];
    shadowGen.addShadowCaster(gBody); shadowGen.addShadowCaster(gArmL.m); shadowGen.addShadowCaster(gArmR.m);
    var gSmoke = new B.ParticleSystem('gsmoke', mobile ? 50 : 120, scene);
    gSmoke.particleTexture = dot; gSmoke.emitter = new V3(0, -100, 0);
    gSmoke.minEmitBox = new V3(-0.5, 0, -0.5); gSmoke.maxEmitBox = new V3(0.5, 3, 0.5);
    gSmoke.color1 = new C4(0.03, 0.03, 0.05, 0.55); gSmoke.color2 = new C4(0.06, 0.04, 0.08, 0.4); gSmoke.colorDead = new C4(0, 0, 0, 0);
    gSmoke.minSize = 0.6; gSmoke.maxSize = 1.6; gSmoke.minLifeTime = 1; gSmoke.maxLifeTime = 2.2; gSmoke.emitRate = 0;
    gSmoke.blendMode = B.ParticleSystem.BLENDMODE_STANDARD; gSmoke.gravity = new V3(0, 0.4, 0);
    gSmoke.direction1 = new V3(-0.3, 0.2, -0.3); gSmoke.direction2 = new V3(0.3, 0.5, 0.3); gSmoke.minEmitPower = 0.1; gSmoke.maxEmitPower = 0.3;
    gSmoke.start();
    gRoot.setEnabled(false);
    var gTime = 0;

    // sling stone projectile
    var slingStone = B.MeshBuilder.CreateIcoSphere('sstone', { radius: 0.08, subdivisions: 1 }, scene);
    slingStone.material = matVC; paint(slingStone, [0.6, 0.6, 0.6], 0); slingStone.setEnabled(false);
    var shot = null;

    // ---------- time-of-day lighting ----------
    // keys: t, sun intensity, sun color, hemi intensity, hemi sky, hemi ground, fog color, fog density
    var KEYS = [
      [0.000, 0.30, [1, 0.6, 0.45], 0.35, [0.6, 0.5, 0.6], [0.2, 0.18, 0.15], [0.5, 0.42, 0.48], 0.018],
      [0.060, 1.00, [1, 0.85, 0.65], 0.50, [0.6, 0.7, 0.8], [0.25, 0.25, 0.18], [0.6, 0.68, 0.7], 0.013],
      [0.300, 1.25, [1, 0.96, 0.88], 0.60, [0.7, 0.8, 0.9], [0.3, 0.3, 0.2], [0.66, 0.74, 0.78], 0.010],
      [0.520, 1.10, [1, 0.88, 0.7], 0.55, [0.7, 0.75, 0.8], [0.28, 0.26, 0.18], [0.68, 0.68, 0.64], 0.011],
      [0.583, 0.95, [1, 0.6, 0.3], 0.40, [0.7, 0.5, 0.4], [0.25, 0.18, 0.12], [0.76, 0.5, 0.34], 0.014],
      [0.620, 0.25, [1, 0.35, 0.2], 0.22, [0.4, 0.25, 0.35], [0.1, 0.08, 0.1], [0.32, 0.18, 0.26], 0.019],
      [0.639, 0.02, [0.5, 0.6, 1], 0.12, [0.15, 0.18, 0.35], [0.04, 0.04, 0.06], [0.06, 0.07, 0.13], 0.025],
      [0.660, 0.85, [0.6, 0.7, 1], 0.45, [0.32, 0.38, 0.66], [0.08, 0.08, 0.12], [0.06, 0.07, 0.13], 0.025],
      [0.950, 0.85, [0.6, 0.7, 1], 0.45, [0.32, 0.38, 0.66], [0.08, 0.08, 0.12], [0.06, 0.07, 0.13], 0.025],
      [0.985, 0.04, [0.8, 0.6, 0.8], 0.22, [0.4, 0.32, 0.45], [0.1, 0.08, 0.1], [0.3, 0.24, 0.32], 0.022],
      [1.000, 0.30, [1, 0.6, 0.45], 0.35, [0.6, 0.5, 0.6], [0.2, 0.18, 0.15], [0.5, 0.42, 0.48], 0.018]];
    function lerp(a, b, f) { return a + (b - a) * f; }
    function lerp3(a, b, f) { return [lerp(a[0], b[0], f), lerp(a[1], b[1], f), lerp(a[2], b[2], f)]; }
    function lightAt(t) {
      for (var i = 0; i < KEYS.length - 1; i++) {
        var a = KEYS[i], b = KEYS[i + 1];
        if (t >= a[0] && t <= b[0]) {
          var f = (t - a[0]) / (b[0] - a[0]);
          return { sunI: lerp(a[1], b[1], f), sun: lerp3(a[2], b[2], f), hemiI: lerp(a[3], b[3], f), hs: lerp3(a[4], b[4], f), hg: lerp3(a[5], b[5], f), fog: lerp3(a[6], b[6], f), fd: lerp(a[7], b[7], f) };
        }
      }
      return lightAt(0);
    }
    function nightAmount(t) {
      if (t < 0.583) return 0; if (t < 0.66) return EH.smoothstep(0.583, 0.66, t);
      if (t < 0.95) return 1; return 1 - EH.smoothstep(0.95, 1.0, t);
    }

    // ---------- per-frame sync ----------
    var syncTimer = 0, time = 0, flare = 0;
    var lastTools = '';
    function syncWorld(s) {
      var i, w2 = s.world;
      for (i = 0; i < w2.trees.length; i++) {
        var t = w2.trees[i], d = t.down > 0;
        if (d !== treeDown[i]) {
          treeDown[i] = d;
          treeSets[t.type].set(t._ti, d ? HIDE : treeMat(t));
          stumpSet.set(i, d ? mat4(t.x, hAt(t.x, t.z), t.z, t.yaw, t.s) : HIDE);
        }
      }
      treeSets.forEach(function (ts) { ts.flush(); }); stumpSet.flush();
      w2.sticks.forEach(function (o, k) { stickSet.set(k, o.taken ? HIDE : mat4(o.x, hAt(o.x, o.z), o.z, o.yaw, 1)); }); stickSet.flush();
      w2.stonePiles.forEach(function (o, k) { pileSet.set(k, o.taken ? HIDE : mat4(o.x, hAt(o.x, o.z), o.z, o.x, 1)); }); pileSet.flush();
      w2.bushes.forEach(function (o, k) { berrySet.set(k, o.berries > 0 ? mat4(o.x, hAt(o.x, o.z), o.z, o.x * 3, 1) : HIDE); }); berrySet.flush();
      browns.forEach(function (o, k) { brownSet.set(k, mushM(o)); }); brownSet.flush();
      reds.forEach(function (o, k) { redSet.set(k, mushM(o)); }); redSet.flush();
      w2.chests.forEach(function (o, k) { lidSet.set(k, lidM(o)); }); lidSet.flush();
      w2.shardChests.forEach(function (o, k) { ironLidSet.set(k, lidM(o)); }); ironLidSet.flush();
      w2.shardChests.forEach(function (c, k) {
        var hinted = s.found.lore.indexOf(k) >= 0 || s.found.lore.indexOf(6) >= 0;
        beams[k].setEnabled(hinted && !c.opened);
      });
      // camp upgrades
      // things on the ground
      var dk = [0, 0, 0, 0], drops = s.drops || [];
      for (i = 0; i < drops.length && i < 64 * 4; i++) {
        var dd = drops[i], sh = DROP_SHAPE[dd.item] || 0;
        if (dk[sh] >= 64) continue;
        var dy = hAt(dd.x, dd.z), dsz = Math.min(1.5, 0.8 + dd.n * 0.05);
        dropSets[sh].set(dk[sh], mat4(dd.x, dy, dd.z, dd.id * 1.7, dsz));
        if (sh === 0) markSet.set(dk[0], HIDE);
        dk[sh]++;
      }
      for (var sh2 = 0; sh2 < 4; sh2++) { for (var z2 = dk[sh2]; z2 < 64; z2++) dropSets[sh2].set(z2, HIDE); dropSets[sh2].flush(); }
      for (i = 0; i < 64; i++) markSet.set(i, i < drops.length ? mat4(drops[i].x, hAt(drops[i].x, drops[i].z) + 0.9, drops[i].z, 0, 1) : HIDE);
      markSet.flush();
      if (!traderSpot && s.world.trader) {
        traderSpot = s.world.trader;
        trader.position.set(traderSpot.x, hAt(traderSpot.x, traderSpot.z), traderSpot.z);
        trader.rotation.y = Math.atan2(-traderSpot.x, -traderSpot.z);   // faces camp
      }
      var key = s.camp.ring + '/' + s.camp.posts + '/' + s.camp.chest + '/' + s.camp.lanternPlaced + '/' + s.camp.bench;
      if (key !== lastCamp) {
        lastCamp = key;
        var n = s.camp.ring === 0 ? 9 : (s.camp.ring === 1 ? 14 : 22);
        for (i = 0; i < 22; i++) {
          if (i >= n) { campStoneSet.set(i, HIDE); continue; }
          var outer = i >= 14, cnt = outer ? 8 : Math.min(n, 14), idx = outer ? i - 14 : i;
          var a = idx / cnt * 6.283 + (outer ? 0.2 : 0), rr = outer ? 1.45 : 1.0, sc = s.camp.ring > 0 ? 1.3 : 1;
          campStoneSet.set(i, mat4(Math.cos(a) * rr, hAt(0, 0), Math.sin(a) * rr, a, sc));
        }
        campStoneSet.flush();
        var np = s.camp.posts * 4;
        for (i = 0; i < 8; i++) {
          if (i >= np) { postSet.set(i, HIDE); lampSet.set(i, HIDE); continue; }
          var pa = i / np * 6.283 + 0.4, px = Math.cos(pa) * 6.5, pz = Math.sin(pa) * 6.5, py = hAt(px, pz);
          postSet.set(i, mat4(px, py, pz, -pa, 1));
          lampSet.set(i, M.Translation(0.4, 1.85, 0).multiply(M.RotationY(-pa)).multiply(M.Translation(px, py, pz)));
        }
        postSet.flush(); lampSet.flush();
        campChest.setEnabled(!!s.camp.chest);
        for (i = 1; i <= 3; i++) benchMeshes[i].setEnabled((s.camp.bench || 1) === i);
        lanternMesh.setEnabled(!!s.camp.lanternPlaced);
      }
    }

    // ---------- fire beacon (v3): big gold arrow over the campfire, seen from anywhere ----------
    // Drawn in rendering group 1, so it shows through trees and fog; it grows with distance so it stays readable.
    var BEACON_Y = 7.5;
    var matBeacon = emiMat('beacon', new C3(1, 0.72, 0.2), true);
    matBeacon.disableDepthWrite = false;
    var beaconHead = B.MeshBuilder.CreateCylinder('beaconHead', { diameterTop: 0, diameterBottom: 2.2, height: 1.8, tessellation: 4 }, scene);
    beaconHead.rotation.x = Math.PI; beaconHead.position.y = 0;           // point down
    var beaconShaft = B.MeshBuilder.CreateBox('beaconShaft', { width: 0.8, height: 1.6, depth: 0.8 }, scene);
    beaconShaft.position.y = 1.7;
    var beacon = B.Mesh.MergeMeshes([beaconHead, beaconShaft], true);
    beacon.name = 'fireBeacon';
    beacon.material = matBeacon;
    beacon.renderingGroupId = 1;
    beacon.isPickable = false;
    beacon.alwaysSelectAsActiveMesh = true;
    beacon.applyFog = false;
    scene.setRenderingAutoClearDepthStencil(1, true);
    var beaconOn = true;

    var api = {
      engine: engine, scene: scene,
      setBeacon: function (on) { beaconOn = !!on; beacon.setEnabled(beaconOn); },
      beaconInfo: function () { return { on: beacon.isEnabled(), y: beacon.position.y, scale: beacon.scaling.x, group: beacon.renderingGroupId, fog: matBeacon.fogEnabled }; },
      setCamera: function (c) { this.cam = c; },
      firstPerson: function () { return !pRoot.isEnabled(); },
      cam: { yaw: 0, pitch: 0.42, dist: 8 },
      update: function (s, dt) {
        time += dt;
        var p = s.player, py = hAt(p.x, p.z);
        // ---- lighting
        var L = lightAt(s.t), night = nightAmount(s.t);
        var sunDir;
        if (s.t < 0.636) {
          var u = s.t / C.DUSK_END, el = Math.sin(u * Math.PI) * 1.0 + 0.05, az = u * Math.PI;
          sunDir = new V3(-Math.cos(el) * Math.cos(az), -Math.sin(el), -Math.cos(el) * Math.sin(az) * 0.6 - 0.25);
        } else {
          var u2 = (s.t - 0.636) / (1 - 0.636), el2 = 0.6 + Math.sin(u2 * Math.PI) * 0.45, az2 = 0.4 + u2 * 2.2;
          sunDir = new V3(-Math.cos(el2) * Math.cos(az2), -Math.sin(el2), -Math.cos(el2) * Math.sin(az2));
        }
        sunDir.normalize();
        sun.direction = sunDir;
        sun.intensity = L.sunI; sun.diffuse = new C3(L.sun[0], L.sun[1], L.sun[2]); sun.specular = sun.diffuse.scale(0.2);
        sun.position = new V3(p.x - sunDir.x * 70, py - sunDir.y * 70, p.z - sunDir.z * 70);
        hemi.intensity = L.hemiI; hemi.diffuse = new C3(L.hs[0], L.hs[1], L.hs[2]); hemi.groundColor = new C3(L.hg[0], L.hg[1], L.hg[2]); hemi.specular = new C3(0, 0, 0);
        scene.fogColor = new C3(L.fog[0], L.fog[1], L.fog[2]);
        scene.fogDensity = L.fd * (mobile ? 1.15 : 1);
        scene.clearColor = new C4(L.fog[0], L.fog[1], L.fog[2], 1);
        shadowGen.darkness = 0.2 + night * 0.25;
        matSky.alpha = night * 0.9;
        moon.position = new V3(-sunDir.x * 300, -sunDir.y * 300 + 20, -sunDir.z * 300);
        moon.visibility = night;
        // ---- fire
        var fuel = s.camp.fuel, on = fuel > 0;
        var flick = 0.82 + Math.sin(time * 13) * 0.07 + Math.sin(time * 7.3 + 1) * 0.06 + Math.sin(time * 23.1) * 0.05;
        var safe = EH.safeRadius(s);
        fireLight.intensity = on ? (0.5 + 0.9 * Math.min(1, fuel / 80)) * flick * (0.7 + night * 1.6) : 0;
        fireLight.range = Math.max(8, safe * 1.7 + 6);
        flare = Math.max(0, flare - dt);
        flames.emitRate = on ? 40 + Math.min(1.5, fuel / 70) * 120 + flare * 300 : 0;
        flames.maxSize = 0.6 + Math.min(1.4, fuel / 60) * 0.6;
        sparks.emitRate = on ? 6 + fuel / 10 + flare * 80 : 0;
        if (smoke) smoke.emitRate = on ? 6 : 14;
        matEmber.emissiveColor = new C3(1 * (on ? flick : 0.4), (on ? 0.45 : 0.15) * flick, 0.1);
        lanternLight.intensity = s.camp.lanternPlaced ? (1.2 + night) * (0.95 + Math.sin(time * 2) * 0.05) : 0;
        if (s.camp.lanternPlaced) lanternCore.rotation.y += dt;
        // safe ring dots
        if (Math.abs(safe - lastRingR) > 0.05) {
          lastRingR = safe;
          for (var ri2 = 0; ri2 < ringItems.length; ri2++) {
            if (safe <= 0) { ringSet.set(ri2, HIDE); continue; }
            var ra = ri2 / ringItems.length * 6.283, rx = Math.cos(ra) * safe, rz = Math.sin(ra) * safe;
            ringSet.set(ri2, mat4(rx, hAt(rx, rz) + 0.12, rz, 0, 1));
          }
          ringSet.flush();
        }
        matRing.emissiveColor = new C3(1, 0.5, 0.18).scale(0.45 + night * 0.55 * (0.85 + Math.sin(time * 3) * 0.15));
        // ---- motes: dust in day, fireflies at night
        motes.emitter = new V3(p.x, py, p.z);
        if (night > 0.5) { motes.color1 = new C4(0.75, 1, 0.35, 1); motes.color2 = new C4(0.9, 1, 0.5, 1); motes.emitRate = mobile ? 10 : 22; }
        else { motes.color1 = new C4(1, 0.95, 0.8, 0.35); motes.color2 = new C4(1, 1, 0.9, 0.2); motes.emitRate = mobile ? 5 : 12; }
        // ---- world sync (4 times a second)
        syncTimer -= dt;
        if (syncTimer <= 0) { syncTimer = 0.25; syncWorld(s); }
        // keepsakes spin
        var wk = s.world.keepsakes;
        for (var k = 0; k < wk.length; k++) {
          var o = wk[k];
          gemSet.set(k, o.found ? HIDE : M.Compose(new V3(1, 1, 1), B.Quaternion.RotationYawPitchRoll(time * 1.5 + k, 0.4, 0), new V3(o.x, hAt(o.x, o.z) + 0.45 + Math.sin(time * 2 + k) * 0.08, o.z)));
        }
        gemSet.flush();
        matRune.emissiveColor = new C3(0.3, 0.75, 1).scale(0.6 + Math.sin(time * 2) * 0.3);

        // ---- player
        pRoot.position.set(p.x, py, p.z);
        pRoot.rotation.y = p.yaw;
        var torchOn = p.torch > 0;
        player.setGear(p.tools, torchOn);
        player.animate(dt, { speed: p.ko > 0 ? 0 : p.speed, torch: torchOn, ko: p.ko > 0, hidden: p.hidden, emote: p.emote, emoteT: p.emoteT });
        if (p.ko > 0) { pRoot.rotation.x = Math.min(1.45, pRoot.rotation.x + dt * 4); }
        else pRoot.rotation.x = 0;
        torchFire.emitRate = torchOn ? 70 : 0;
        torchLight.intensity = torchOn ? (0.9 + night * 1.4) * flick : 0;
        torchLight.position.set(p.x + Math.sin(p.yaw) * 0.4, py + 2.1, p.z + Math.cos(p.yaw) * 0.4);

        updateOthers(s, dt);

        // ---- animals
        for (var bi2 = 0; bi2 < bunnies.length; bi2++) {
          var bo = s.bunnies[bi2], bm = bunnies[bi2].m;
          if (bo.dead > 0 || Math.abs(bo.x - p.x) > 80 || Math.abs(bo.z - p.z) > 80) { bm.setEnabled(false); continue; }
          bm.setEnabled(true);
          bm.position.set(bo.x, hAt(bo.x, bo.z) + Math.abs(Math.sin(bo.hop)) * 0.25, bo.z);
          bm.rotation.y = bo.yaw;
        }
        for (var wi = 0; wi < wolves.length; wi++) {
          var wo = s.wolves[wi], wm = wolves[wi];
          if (wo.dead > 0 || Math.abs(wo.x - p.x) > 90 || Math.abs(wo.z - p.z) > 90) { wm.m.setEnabled(false); continue; }
          wm.m.setEnabled(true);
          wm.phase += dt * (wo.moving ? 10 * wo.moving : 1);
          wm.m.position.set(wo.x, hAt(wo.x, wo.z) + (wo.moving ? Math.abs(Math.sin(wm.phase)) * 0.12 : 0), wo.z);
          wm.m.rotation.y = wo.yaw;
          wm.m.rotation.x = wo.moving ? Math.sin(wm.phase) * 0.06 : 0;
          wm.e.setEnabled(night > 0.3);
        }
        // ---- Gloam
        var g = s.gloam;
        if (g.active && g.alpha > 0.01) {
          gRoot.setEnabled(true);
          gTime += dt;
          var gy2 = hAt(g.x, g.z);
          gRoot.position.set(g.x, gy2, g.z);
          gRoot.rotation.y = g.yaw;
          var lean = 0.08, crouch = 1;
          if (g.state === 'windup') { lean = 0.35; crouch = 0.86; }
          else if (g.state === 'lunge') { lean = 0.65; crouch = 0.9; }
          gRoot.rotation.x += (lean - gRoot.rotation.x) * Math.min(1, dt * 8);
          gRoot.scaling.y += (crouch - gRoot.scaling.y) * Math.min(1, dt * 8);
          gRoot.rotation.z = Math.sin(gTime * 0.9) * 0.05;
          gHeadPivot.rotation.z = Math.sin(gTime * 0.6) * 0.18;
          gHeadPivot.rotation.x = Math.sin(gTime * 0.4) * 0.1;
          gArmL.pv.rotation.x = Math.sin(gTime * 1.3) * 0.25 - (g.state === 'windup' ? 0.9 : 0);
          gArmR.pv.rotation.x = Math.sin(gTime * 1.3 + 2) * 0.25 - (g.state === 'windup' ? 0.9 : 0);
          for (var gm = 0; gm < gMeshes.length; gm++) gMeshes[gm].visibility = g.alpha;
          var eyeBright = g.state === 'windup' || g.state === 'lunge' ? 1.6 : 1;
          matEyes.emissiveColor = new C3(1, 0.6, 0.12).scale(eyeBright * (0.85 + Math.sin(gTime * 5) * 0.15));
          gSmoke.emitter = new V3(g.x, gy2, g.z);
          gSmoke.emitRate = 30 * g.alpha;
        } else {
          gRoot.setEnabled(false); gSmoke.emitRate = 0;
        }
        // ---- sling stone
        if (shot) {
          shot.t += dt / 0.28;
          if (shot.t >= 1) { slingStone.setEnabled(false); shot = null; }
          else {
            var sx = shot.x + (shot.tx - shot.x) * shot.t, sz = shot.z + (shot.tz - shot.z) * shot.t;
            slingStone.position.set(sx, hAt(sx, sz) + 1.4 + Math.sin(shot.t * Math.PI) * 1.2, sz);
          }
        }
        // ---- Bramble bobs and waves a little
        traderBody.position.y = Math.abs(Math.sin(time * 2.2)) * 0.08; traderBody.rotation.y = Math.sin(time * 0.7) * 0.25;
        cartLamp.scaling.y = 0.9 + night * 0.4;
        // ---- fire beacon: bob, spin, grow with distance, glow brighter at night
        if (beaconOn) {
          var bd = V3.Distance(camera.position, new V3(0, BEACON_Y, 0));
          var bs = Math.max(1, bd / 22);
          beacon.scaling.set(bs, bs, bs);
          beacon.position.set(0, hAt(0, 0) + BEACON_Y + Math.abs(Math.sin(time * 2.6)) * 1.1 * bs, 0);
          beacon.rotation.y = time * 0.8;
          // fade it a little when standing right at camp so it does not block the view
          beacon.visibility = bd < 10 ? 0.45 : 1;
          matBeacon.emissiveColor = new C3(1, 0.72, 0.2).scale(0.85 + night * 0.4);
        }
        // ---- camera
        var c = this.cam;
        // zoom (v3): ease toward the wanted distance; first person when very close; high and steep when far
        if (c.want != null) c.dist += (c.want - c.dist) * Math.min(1, dt * 8);
        var fp = c.dist <= C.ZOOM_FP && p.ko <= 0;
        pRoot.setEnabled(!fp);
        var tgt, want, k2 = Math.min(1, dt * 10);
        if (fp) {
          var head = new V3(p.x, py + 1.6, p.z), look = c.pitch - 0.42;
          want = head;
          tgt = head.add(new V3(-Math.sin(c.yaw) * Math.cos(look), -Math.sin(look), -Math.cos(c.yaw) * Math.cos(look)).scale(5));
          k2 = 1;
        } else {
          var over = EH.clamp((c.dist - 14) / 16, 0, 1), pit = c.pitch + (1.4 - c.pitch) * over * over * (3 - 2 * over);
          tgt = new V3(p.x, py + 1.5, p.z);
          var cp = Math.cos(pit);
          want = new V3(p.x + Math.sin(c.yaw) * cp * c.dist, py + 1.5 + Math.sin(pit) * c.dist, p.z + Math.cos(c.yaw) * cp * c.dist);
          var gh = hAt(want.x, want.z) + 0.6;
          if (want.y < gh) want.y = gh;
        }
        camPos = V3.Lerp(camPos, want, k2); camLook = fp ? tgt : V3.Lerp(camLook, tgt, Math.min(1, dt * 14));
        shake = Math.max(0, shake - dt * 2.5);
        var sh = shake * shake * 0.35;
        camera.position.set(camPos.x + (Math.random() - 0.5) * sh, camPos.y + (Math.random() - 0.5) * sh, camPos.z + (Math.random() - 0.5) * sh);
        camera.setTarget(camLook);
      },
      handleEvent: function (e, s) {
        var col;
        switch (e.type) {
          case 'swing': player.swing(); break;
          case 'chop': player.swing(); shake = Math.max(shake, 0.25); puff(e.x, hAt(e.x, e.z) + 1.2, e.z, new C4(0.75, 0.55, 0.3, 1), 12); break;
          case 'hit': player.swing(); shake = Math.max(shake, 0.3); puff(e.x, hAt(e.x, e.z) + 0.6, e.z, new C4(0.95, 0.95, 0.95, 1), 16); break;
          case 'bite': shake = Math.max(shake, 0.6); break;
          case 'gloamlunge': shake = Math.max(shake, 0.4); break;
          case 'ko': shake = 1; break;
          case 'treefall': puff(e.x, hAt(e.x, e.z) + 2, e.z, new C4(0.25, 0.45, 0.2, 1), 30); syncTimer = 0; break;
          case 'chest': puff(e.x, hAt(e.x, e.z) + 0.8, e.z, new C4(1, 0.85, 0.4, 1), 20); syncTimer = 0; break;
          case 'shard': puff(e.x, hAt(e.x, e.z) + 0.8, e.z, new C4(1, 0.9, 0.4, 1), 60); syncTimer = 0; break;
          case 'feed': flare = 0.7; break;
          case 'sling': shot = { x: e.x, z: e.z, tx: e.tx, tz: e.tz, t: 0 }; slingStone.setEnabled(true); player.swing(); break;
          case 'pickup': case 'lore': case 'keepsake': case 'craft': case 'relight': case 'lantern': syncTimer = 0; break;
        }
      },
      setAvatar: function (av) {
        player.dispose();
        player = EH.buildAvatar(scene, av, { material: matVC, shadowGen: shadowGen });
        pRoot = player.root;
        torchFire.emitter = player.torch;
      },
      // world point to CSS pixels on the page (for hint arrows)
      project: function (x, y, z) {
        var w = new V3(x, (y || 0) + hAt(x, z), z);
        var view = V3.TransformCoordinates(w, camera.getViewMatrix());
        var cw = canvas.clientWidth, ch = canvas.clientHeight;
        var pr = V3.Project(w, M.Identity(), scene.getTransformMatrix(), camera.viewport.toGlobal(cw, ch));
        return { x: pr.x, y: pr.y, front: view.z > 0 };
      },
      resize: function () { engine.resize(); },
      partnerCount: function () { return Object.keys(others).length; },
      partnerTag: function (i) { var o = others[i]; return o ? { x: o.x, z: o.z, key: o.tagKey } : null; },
      dispose: function () { engine.stopRenderLoop(); scene.dispose(); engine.dispose(); }
    };
    // first sync so a loaded game shows its state
    syncWorld(state);
    api.cam.yaw = 0; api.cam.pitch = 0.42; api.cam.dist = 8.5;
    camPos = new V3(state.player.x, hAt(state.player.x, state.player.z) + 5, state.player.z + 9);
    return api;
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
