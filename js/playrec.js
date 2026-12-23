/* playrec.js - the "My Play Video" recorder (the same file is used by Cutesy Town and Emberlight Hollow)
   What it holds:
     1. the math, as DATA (loads in Node for the checks): the picture size to record (720p at most, 480p on slow devices),
        where the game and the camera go (a round camera bubble in a corner, small or big, or the game and the camera
        side by side), the video type to record (MP4 first where the browser can make it, else WebM) and its file name.
     2. on the page: the front camera and the microphone (asked only from her own tap), a recorder that draws the game
        canvas and the camera into ONE picture right after each game frame (so the camera bubble is in the video file,
        not just on the screen), a 3-2-1 count, the red REC dot with a timer and a Stop button, and "Save to Photos"
        (the phone's share sheet with the file, so the phone offers its photos app; else a download).
   Everything stays on this device. Nothing is uploaded, nothing goes to a database, no outside addresses. */
(function (G) {
  'use strict';
  var PR = G.PlayRec = G.PlayRec || {};

  // ---------- 1. math ----------
  PR.MAX_SEC = 300;                          // 5 minutes a video at most (files stay a sensible size on a phone)
  PR.SIZES = { hi: 1280, lo: 854, hiS: 720, loS: 480 };   // long side and short side: 720p, or 480p on a slow device
  PR.BUBBLE = { small: 0.28, big: 0.42 };    // the bubble's size, as a part of the picture's height
  PR.SIDE_GAME = 0.62;                       // side by side: the game's part of the width
  PR.CORNERS = ['tl', 'tr', 'bl', 'br'];
  function even(n) { n = Math.round(n); return n % 2 ? n - 1 : n; }
  // a slow device: few cores or little memory (the browser's own numbers; missing numbers count as fine)
  PR.isSlow = function (nav) {
    nav = nav || {};
    return (nav.hardwareConcurrency > 0 && nav.hardwareConcurrency <= 4) || (nav.deviceMemory > 0 && nav.deviceMemory <= 2);
  };
  // the picture to record. Corner bubble: the game's own shape. Side by side: always 16:9.
  PR.pickSize = function (gw, gh, slow, mode) {
    var L = slow ? PR.SIZES.lo : PR.SIZES.hi;
    if (mode === 'side' || !(gw > 0) || !(gh > 0)) return { w: even(L), h: even(L * 9 / 16) };
    var k = Math.min(1, L / Math.max(gw, gh), (slow ? PR.SIZES.loS : PR.SIZES.hiS) / Math.min(gw, gh));
    return { w: Math.max(2, even(gw * k)), h: Math.max(2, even(gh * k)) };
  };
  // a box of shape sw x sh placed in box b: 'cover' fills it (cropping), 'fit' shows it all
  PR.place = function (sw, sh, b, how) {
    if (!(sw > 0) || !(sh > 0)) return { x: b.x, y: b.y, w: b.w, h: b.h };
    var k = how === 'fit' ? Math.min(b.w / sw, b.h / sh) : Math.max(b.w / sw, b.h / sh);
    var w = sw * k, h = sh * k;
    return { x: b.x + (b.w - w) / 2, y: b.y + (b.h - h) / 2, w: w, h: h };
  };
  // where everything goes in a W x H picture. o = { mode: 'corner' | 'side', corner: 'tl'|'tr'|'bl'|'br', size: 'small'|'big' }
  PR.layout = function (W, H, o) {
    o = o || {};
    if (o.mode === 'side') {
      var gw = Math.round(W * PR.SIDE_GAME);
      return { mode: 'side', game: { x: 0, y: 0, w: gw, h: H }, cam: { x: gw, y: 0, w: W - gw, h: H, round: false } };
    }
    var corner = PR.CORNERS.indexOf(o.corner) >= 0 ? o.corner : 'br';
    var d = Math.round(H * (PR.BUBBLE[o.size] || PR.BUBBLE.small)), m = Math.round(H * 0.035);
    var x = corner[1] === 'l' ? m : W - m - d, y = corner[0] === 't' ? m : H - m - d;
    return { mode: 'corner', game: { x: 0, y: 0, w: W, h: H }, cam: { x: x, y: y, w: d, h: d, round: true } };
  };
  // the video type: MP4 (H.264 + AAC) where this browser can record it, else WebM
  PR.MIMES = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a', 'video/mp4',
    'video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus', 'video/webm'];
  PR.pickMime = function (isOk) {
    for (var i = 0; i < PR.MIMES.length; i++) { try { if (isOk(PR.MIMES[i])) return PR.MIMES[i]; } catch (e) { /* next */ } }
    return '';
  };
  PR.ext = function (mime) { return /mp4/.test(mime || '') ? 'mp4' : 'webm'; };
  PR.fileName = function (mime, when) {
    var d = new Date(when || Date.now()), p = function (n) { return ('0' + n).slice(-2); };
    return 'play-video-' + d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + '.' + PR.ext(mime);
  };
  PR.bitrate = function (w, h) { return w * h >= 1280 * 700 ? 2200000 : 1100000; };
  PR.fmt = function (t) { t = Math.max(0, t || 0); return Math.floor(t / 60) + ':' + ('0' + Math.floor(t % 60)).slice(-2); };

  // ---------- 2. on the page ----------
  var doc = typeof document !== 'undefined' ? document : null;
  if (!doc) { if (typeof module !== 'undefined' && module.exports) module.exports = PR; return; }

  PR.canRecord = function (canvas) { return !!(G.MediaRecorder && canvas && canvas.captureStream && doc.createElement('canvas').captureStream); };
  // the front camera and the microphone, only from her tap. Resolves { stream, video } or rejects.
  PR.openCamera = function () {
    var md = G.navigator && G.navigator.mediaDevices;
    if (!md || !md.getUserMedia) return Promise.reject(new Error('no camera here'));
    return md.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24, max: 30 } },
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }).then(function (stream) {
      var v = doc.createElement('video'); v.muted = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.autoplay = true;
      v.srcObject = stream;
      var p = v.play && v.play(); if (p && p.catch) p.catch(function () { /* starts on the next tap */ });
      return { stream: stream, video: v };
    });
  };
  PR.closeCamera = function (cam) { if (cam && cam.stream) try { cam.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { /* done */ } };

  // draw the camera into box b (round bubble with a white ring, or a full panel), mirrored like a mirror
  PR.drawCam = function (g, v, b) {
    var vw = (v && v.videoWidth) || 0, vh = (v && v.videoHeight) || 0;
    g.save();
    if (b.round) { g.beginPath(); g.arc(b.x + b.w / 2, b.y + b.h / 2, b.w / 2, 0, Math.PI * 2); g.closePath(); g.clip(); }
    else { g.beginPath(); g.rect(b.x, b.y, b.w, b.h); g.clip(); }
    g.fillStyle = '#2a2140'; g.fillRect(b.x, b.y, b.w, b.h);
    if (vw && vh) {
      var r = PR.place(vw, vh, b, 'cover');
      g.translate(b.x * 2 + b.w, 0); g.scale(-1, 1);                    // mirror inside the box
      try { g.drawImage(v, r.x, r.y, r.w, r.h); } catch (e) { /* not ready yet */ }
    }
    g.restore();
    if (b.round) { g.beginPath(); g.lineWidth = Math.max(3, b.w * 0.035); g.strokeStyle = '#ffffff'; g.arc(b.x + b.w / 2, b.y + b.h / 2, b.w / 2 - g.lineWidth / 2, 0, Math.PI * 2); g.stroke(); }
  };
  PR.drawGame = function (g, src, b, mode) {
    var r = PR.place(src.width, src.height, b, mode === 'side' ? 'cover' : 'fit');
    g.save(); g.beginPath(); g.rect(b.x, b.y, b.w, b.h); g.clip();
    try { g.drawImage(src, r.x, r.y, r.w, r.h); } catch (e) { /* not ready */ }
    g.restore();
  };
  // a live preview of the layout (game picture + camera) on any canvas
  PR.preview = function (cv, src, camVideo, o) {
    var g = cv.getContext('2d'), raf = 0, on = true;
    function draw() {
      if (!on) return; raf = G.requestAnimationFrame(draw);
      var L = PR.layout(cv.width, cv.height, o());
      g.fillStyle = '#5a7f54'; g.fillRect(0, 0, cv.width, cv.height);
      if (src && src.width) PR.drawGame(g, src, L.game, L.mode);
      else { g.fillStyle = '#88b36f'; g.fillRect(L.game.x, L.game.y, L.game.w, L.game.h); }
      g.fillStyle = 'rgba(255,255,255,.85)'; g.font = 'bold ' + Math.round(cv.height * 0.08) + 'px "Trebuchet MS",sans-serif'; g.textAlign = 'center';
      if (!src || !src.width) g.fillText('the game', L.game.x + L.game.w / 2, L.game.y + L.game.h / 2);
      PR.drawCam(g, camVideo, L.cam);
    }
    draw();
    return function () { on = false; G.cancelAnimationFrame(raf); };
  };

  // the recorder. o = { canvas (the game), engine (Babylon, optional), cam ({stream, video}), layout ({mode, corner, size}), slow }
  PR.create = function (o) {
    var src = o.canvas, lay = o.layout || {}, slow = o.slow == null ? PR.isSlow(G.navigator) : !!o.slow;
    var sz = PR.pickSize(src.width, src.height, slow, lay.mode), L = PR.layout(sz.w, sz.h, lay);
    var comp = doc.createElement('canvas'); comp.width = sz.w; comp.height = sz.h;
    var g = comp.getContext('2d');
    var fps = slow ? 24 : 30, step = 1000 / fps, last = 0, lastGame = 0, cost = 0, frames = 0, obs = null, timer = 0, raf = 0;
    var mime = G.MediaRecorder && G.MediaRecorder.isTypeSupported ? PR.pickMime(function (t) { return G.MediaRecorder.isTypeSupported(t); }) : '';
    var R = { w: sz.w, h: sz.h, fps: fps, mime: mime, layout: L, frames: 0, t: 0, rec: null, state: 'new', comp: comp, slowDown: false };
    function now() { return (G.performance && G.performance.now) ? G.performance.now() : Date.now(); }
    g.fillStyle = '#000'; g.fillRect(0, 0, sz.w, sz.h);
    function paint(withGame) {
      var t0 = now();
      if (withGame) { if (L.mode === 'corner') { g.fillStyle = '#000'; g.fillRect(0, 0, sz.w, sz.h); } PR.drawGame(g, src, L.game, L.mode); lastGame = t0; }
      PR.drawCam(g, o.cam && o.cam.video, L.cam);
      R.frames++; frames++; cost += now() - t0;
      if (frames >= 60) {                 // a phone that takes too long to draw: draw fewer pictures (the size stays, so the file stays good)
        if (cost / frames > 22 && step < 1000 / 18) { step = 1000 / 18; R.slowDown = true; }
        frames = 0; cost = 0;
      }
    }
    // right after the game draws (the game picture is only readable in the same frame), at most fps a second
    function afterFrame() { var t = now(); if (t - last < step - 2) return; last = t; paint(true); }
    function hook() {
      if (o.engine && o.engine.onEndFrameObservable) obs = o.engine.onEndFrameObservable.add(afterFrame);
      else { (function loop() { raf = G.requestAnimationFrame(loop); afterFrame(); })(); }
      // the game may rest (a window open): keep the camera moving on the last game picture
      timer = setInterval(function () { var t = now(); if (t - lastGame > 300 && t - last >= step - 2) { last = t; paint(false); } }, Math.round(step));
    }
    function unhook() {
      if (obs && o.engine && o.engine.onEndFrameObservable) o.engine.onEndFrameObservable.remove(obs);
      obs = null; clearInterval(timer); if (raf) G.cancelAnimationFrame(raf);
    }
    var chunks = [], t0 = 0, done = null, maxT = 0;
    R.start = function () {
      if (R.state !== 'new') return false;
      var stream = comp.captureStream(fps);
      if (o.cam && o.cam.stream) o.cam.stream.getAudioTracks().forEach(function (tr) { stream.addTrack(tr); });
      var opt = { videoBitsPerSecond: PR.bitrate(sz.w, sz.h), audioBitsPerSecond: 96000 }; if (mime) opt.mimeType = mime;
      var rec = R.rec = new G.MediaRecorder(stream, opt);
      R.mime = rec.mimeType || mime || 'video/webm';
      rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      rec.onstop = function () {
        unhook(); clearInterval(maxT);
        stream.getVideoTracks().forEach(function (tr) { tr.stop(); });
        R.state = 'done';
        var blob = new Blob(chunks, { type: (R.mime || 'video/webm').split(';')[0] });
        if (done) done(blob);
      };
      hook(); paint(true);
      rec.start(1000); t0 = Date.now(); R.state = 'rec';
      maxT = setInterval(function () { R.t = (Date.now() - t0) / 1000; if (R.t >= PR.MAX_SEC) { if (R.onAutoStop) R.onAutoStop(); else R.stop(); } }, 250);
      return true;
    };
    R.time = function () { return R.state === 'rec' ? (Date.now() - t0) / 1000 : R.t; };
    R.stop = function () {
      return new Promise(function (ok) {
        if (R.state !== 'rec') { ok(null); return; }
        R.t = (Date.now() - t0) / 1000; done = ok; R.state = 'stopping';
        try { R.rec.stop(); } catch (e) { unhook(); R.state = 'done'; ok(null); }
      });
    };
    R.cancel = function () { done = null; if (R.state === 'rec') try { R.rec.stop(); } catch (e) { /* done */ } unhook(); };
    return R;
  };

  // ---- the little on-screen parts: 3-2-1, the REC bar, a message ----
  var CSS = '.prcount{position:fixed;inset:0;z-index:40;display:flex;align-items:center;justify-content:center;font:bold 40vmin "Trebuchet MS",sans-serif;color:#ffe28a;background:rgba(10,6,20,.55);pointer-events:none;text-shadow:0 6px 18px #000}' +
    '.prbar{position:fixed;z-index:40;top:calc(8px + env(safe-area-inset-top,0px));left:50%;transform:translateX(-50%);display:flex;gap:10px;align-items:center;background:rgba(20,10,40,.82);border-radius:22px;padding:6px 8px 6px 14px;color:#fff;font:bold 20px "Trebuchet MS",sans-serif}' +
    '.prbar .dot{width:16px;height:16px;border-radius:50%;background:#ff3b3b;animation:prblink 1s infinite}@keyframes prblink{50%{opacity:.25}}' +
    '.prbar button{min-height:52px;min-width:52px;border:3px solid #fff;border-radius:16px;background:#e2453c;color:#fff;font:bold 18px "Trebuchet MS",sans-serif;padding:2px 14px;cursor:pointer}' +
    '@media (max-height:500px){.prbar{font-size:16px}.prbar button{min-height:44px;font-size:15px}}';
  var styled = false;
  function style() { if (styled) return; styled = true; var s = doc.createElement('style'); s.textContent = CSS; doc.head.appendChild(s); }
  PR.countdown = function (n, then) {
    style();
    var d = doc.createElement('div'); d.className = 'prcount'; d.id = 'prCount'; doc.body.appendChild(d);
    var k = n;
    (function tick() { if (k <= 0) { d.remove(); then(); return; } d.textContent = String(k); k--; setTimeout(tick, PR.COUNT_MS == null ? 900 : PR.COUNT_MS); })();
    return d;
  };
  PR.recBar = function (getT, onStop) {
    style();
    var b = doc.createElement('div'); b.className = 'prbar'; b.id = 'prBar';
    b.innerHTML = '<span class="dot"></span><span>REC <b id="prT">0:00</b></span>';
    var s = doc.createElement('button'); s.type = 'button'; s.id = 'prStop'; s.innerHTML = '&#9632; Stop';
    s.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); onStop(); });
    b.appendChild(s); doc.body.appendChild(b);
    var iv = setInterval(function () { var e = doc.getElementById('prT'); if (e) e.textContent = PR.fmt(getT()); }, 250);
    return function () { clearInterval(iv); b.remove(); };
  };

  // Save to Photos: the phone's share sheet with the file (the phone offers its photos app), else a download.
  // Must be called from her tap. Resolves 'shared', 'cancelled' or 'downloaded'.
  PR.saveToPhotos = function (blob, name) {
    var nav = G.navigator || {}, type = (blob.type || 'video/webm').split(';')[0], f = null;
    try { f = new G.File([blob], name, { type: type }); } catch (e) { f = null; }
    if (f && nav.share && nav.canShare) {
      var ok = false; try { ok = nav.canShare({ files: [f] }); } catch (e) { ok = false; }
      if (ok) return nav.share({ files: [f], title: 'My Play Video' }).then(function () { return 'shared'; }, function (e) {
        if (e && e.name === 'AbortError') return 'cancelled';
        return PR.download(blob, name);
      });
    }
    return Promise.resolve(PR.download(blob, name));
  };
  PR.download = function (blob, name) {
    var u = URL.createObjectURL(blob), a = doc.createElement('a'); a.href = u; a.download = name;
    doc.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 60000);
    return 'downloaded';
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = PR;
})(typeof globalThis !== 'undefined' ? globalThis : this);
