/* Emberlight Hollow - film.js (a "Film" button for Cutesy Town's My Play Video)
   Only when the page is opened from the town (?from=town). Then a Film button sits with Craft, Sack and Map. It films
   the game with her front camera in a round bubble in a corner (or side by side) and her voice, using playrec.js
   (the same recorder the town uses). Camera and microphone are asked only on her tap. Stop ends it, and the video can go
   to Photos (the phone's share sheet) or be saved as a file. It stays on this device: no uploads, no database.
   A page can only record itself, so this video is kept here, not in the town's Movie Studio.
   Without ?from=town nothing here shows and nothing changes. */
(function (G) {
  'use strict';
  var EH = G.EH = G.EH || {}, PR = G.PlayRec, doc = G.document;
  if (!PR || !doc || !EH.TOWN || !EH.TOWN.on) return;
  var S = EH.filmState = { cam: null, rec: null, lay: { mode: 'corner', corner: 'br', size: 'small' }, last: null, share: null, err: null, saved: null };
  var CSS = '#filmPanel{position:fixed;inset:0;z-index:60;background:rgba(14,10,20,.78);display:flex;align-items:center;justify-content:center;font-family:inherit}' +
    '#filmPanel.hidden{display:none}#filmPanel .card{background:#2b2230;border:1px solid rgba(255,190,110,.5);border-radius:16px;color:#f7e6cc;padding:14px;width:min(560px,94vw);max-height:92vh;overflow:auto}' +
    '#filmPanel h2{margin:0 0 8px}#filmPanel canvas{width:100%;aspect-ratio:16/9;background:#000;border-radius:12px;display:block}' +
    '#filmPanel .row{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}#filmPanel .row .btn{width:auto;flex:1 1 auto;margin:0}#filmPanel .btn.on{background:rgba(255,170,80,.55)}' +
    '@media (max-height:500px){#filmPanel canvas{max-height:38vh;width:auto;margin:0 auto}}';
  function $(id) { return doc.getElementById(id); }
  function el(tag, cls, html) { var e = doc.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function btn(cls, html, fn, id) { var b = el('button', cls, html); b.type = 'button'; if (id) b.id = id; b.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); fn(); }); return b; }
  function engine() {
    var B = G.BABYLON, list = B && B.EngineStore && B.EngineStore.Instances || [];
    for (var i = 0; i < list.length; i++) { var c = list[i].getRenderingCanvas && list[i].getRenderingCanvas(); if (c && c.id === 'game') return list[i]; }
    return null;
  }
  function toast(t) { S.last = t; var box = $('toasts'); if (!box) return; var d = el('div', 'toast', ''); d.textContent = t; box.appendChild(d); setTimeout(function () { d.remove(); }, 3500); }
  var stopPrev = null, P = null;
  function closeCam() { if (stopPrev) { stopPrev(); stopPrev = null; } PR.closeCamera(S.cam); S.cam = null; }
  function paint() {
    P.innerHTML = '';
    var c = el('div', 'card'); c.appendChild(el('h2', null, 'Film my play'));
    var cv = el('canvas'); cv.width = 640; cv.height = 360; cv.id = 'filmPreview'; c.appendChild(cv);
    var r0 = el('div', 'row');
    if (!S.cam) r0.appendChild(btn('btn primary', 'Turn on my camera', turnOn, 'filmCamOn')); else r0.appendChild(el('div', null, 'Camera and microphone are on.'));
    c.appendChild(r0);
    var r1 = el('div', 'row');
    [['corner', 'Corner bubble'], ['side', 'Side by side']].forEach(function (q) { r1.appendChild(btn('btn' + (S.lay.mode === q[0] ? ' on' : ''), q[1], function () { S.lay.mode = q[0]; paint(); }, 'filmMode_' + q[0])); });
    c.appendChild(r1);
    if (S.lay.mode === 'corner') {
      var r2 = el('div', 'row');
      [['tl', 'Top left'], ['tr', 'Top right'], ['bl', 'Bottom left'], ['br', 'Bottom right']].forEach(function (q) { r2.appendChild(btn('btn' + (S.lay.corner === q[0] ? ' on' : ''), q[1], function () { S.lay.corner = q[0]; paint(); }, 'filmCorner_' + q[0])); });
      [['small', 'Small'], ['big', 'Big']].forEach(function (q) { r2.appendChild(btn('btn' + (S.lay.size === q[0] ? ' on' : ''), q[1], function () { S.lay.size = q[0]; paint(); }, 'filmSize_' + q[0])); });
      c.appendChild(r2);
    }
    var r3 = el('div', 'row');
    var go = btn('btn primary', 'Start filming!', start, 'filmGo'); if (!S.cam) go.disabled = true;
    r3.appendChild(go); r3.appendChild(btn('btn', 'Close', function () { closeCam(); P.classList.add('hidden'); }, 'filmClose'));
    c.appendChild(r3); P.appendChild(c);
    if (stopPrev) stopPrev();
    stopPrev = PR.preview(cv, $('game'), S.cam && S.cam.video, function () { return S.lay; });
  }
  function turnOn() {
    PR.openCamera().then(function (c) { S.cam = c; paint(); }).catch(function (e) { S.err = String(e && e.name || e); toast('The camera did not turn on. A grown-up can allow the camera in the browser settings.'); });
  }
  function open() {
    if (S.rec) return;
    if (!PR.canRecord($('game'))) { toast('This device cannot film the game.'); return; }
    P.classList.remove('hidden'); paint();
  }
  function start() {
    if (!S.cam) return;
    if (stopPrev) { stopPrev(); stopPrev = null; }
    P.classList.add('hidden');
    var cam = S.cam;
    PR.countdown(3, function () {
      var r;
      try { r = S.rec = PR.create({ canvas: $('game'), engine: engine(), cam: cam, layout: S.lay }); r.start(); }
      catch (e) { S.err = String(e); S.rec = null; closeCam(); toast('Filming did not start on this device.'); return; }
      r.onAutoStop = stop;
      S.bar = PR.recBar(function () { return r.time(); }, stop);
    });
  }
  function stop() {
    var r = S.rec; if (!r || r.state !== 'rec') return;
    if (S.bar) { S.bar(); S.bar = null; }
    r.stop().then(function (blob) {
      S.rec = null; closeCam();
      S.saved = { size: blob ? blob.size : 0, type: blob ? blob.type : '', t: r.t, w: r.w, h: r.h };
      if (!blob || !blob.size || r.t < 1) { toast('That video was too short. Try again!'); return; }
      var d = el('div', null, ''); d.id = 'filmDone'; d.style.cssText = 'position:fixed;inset:0;z-index:61;display:flex;align-items:center;justify-content:center;background:rgba(14,10,20,.6)';
      var c = el('div', 'card', '<h2>Your play video is ready!</h2><p>Save it to Photos to keep it.</p>'); c.style.cssText = 'background:#2b2230;color:#f7e6cc;border-radius:16px;padding:14px;max-width:460px';
      var row = el('div', 'row'); row.style.cssText = 'display:flex;gap:6px';
      row.appendChild(btn('btn primary', 'Save to Photos', function () { PR.saveToPhotos(blob, PR.fileName(blob.type, Date.now())).then(function (how) { S.share = how; toast(how === 'shared' ? 'Pick Photos to keep it!' : how === 'cancelled' ? 'Okay, not now.' : 'Saved as a file. Look in Downloads.'); }); }, 'filmSave'));
      row.appendChild(btn('btn', 'Done', function () { d.remove(); }, 'filmDoneBtn'));
      c.appendChild(row); d.appendChild(c); doc.body.appendChild(d);
    });
  }
  EH.filmOpen = open; EH.filmStop = stop;
  function setup() {
    var st = el('style'); st.textContent = CSS; doc.head.appendChild(st);
    P = el('div', 'hidden'); P.id = 'filmPanel'; doc.body.appendChild(P);
    var row = $('menuRow'); if (!row) return;
    var b = btn('mini', 'Film', open, 'filmBtn'); b.title = 'Film my play'; row.insertBefore(b, row.firstChild);
  }
  if (doc.body && $('menuRow')) setup(); else doc.addEventListener('DOMContentLoaded', setup);
})(typeof globalThis !== 'undefined' ? globalThis : this);
