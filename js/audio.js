/* Emberlight Hollow - audio.js
   Every sound is made in code with WebAudio (no sound files). */
(function (G) {
  'use strict';
  var EH = G.EH = G.EH || {};

  EH.createAudio = function () {
    var AC = (G.FamilySound && G.FamilySound.Shared) || G.AudioContext || G.webkitAudioContext;   // the one shared player (family-shared ui/sound.js)
    var ctx = null, master = null, muted = false, noiseBuf = null;
    var amb = {};
    var beatT = 0, crackleT = 0, birdT = 4, cricketT = 1, howlT = 30;

    function init() {
      if (ctx || !AC) return;
      try { ctx = new AC(); } catch (e) { ctx = null; return; }
      master = ctx.createGain(); master.gain.value = muted ? 0 : 0.8; master.connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      var d = noiseBuf.getChannelData(0);
      for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      // wind: looping filtered noise
      amb.wind = loopNoise('lowpass', 380, 0.0);
      // gloam drone: low detuned saws through a lowpass
      var dg = ctx.createGain(); dg.gain.value = 0; var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 220;
      [55, 58.3, 41].forEach(function (f) { var o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(lp); o.start(); });
      lp.connect(dg); dg.connect(master); amb.drone = dg;
    }
    function loopNoise(type, freq, vol) {
      var src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
      var f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq;
      var g = ctx.createGain(); g.gain.value = vol;
      src.connect(f); f.connect(g); g.connect(master); src.start();
      return { g: g, f: f };
    }
    function env(g, t, a, peak, dcy) {
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(peak, t + a);
      g.gain.exponentialRampToValueAtTime(0.0001, t + a + dcy);
    }
    function tone(freq, dur, type, vol, slideTo, delay) {
      if (!ctx) return;
      var t = ctx.currentTime + (delay || 0);
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
      env(g, t, 0.01, vol || 0.2, dur);
      o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
    }
    function noise(dur, type, freq, vol, delay, q) {
      if (!ctx) return;
      var t = ctx.currentTime + (delay || 0);
      var s = ctx.createBufferSource(); s.buffer = noiseBuf;
      var f = ctx.createBiquadFilter(); f.type = type || 'bandpass'; f.frequency.value = freq || 1000; if (q) f.Q.value = q;
      var g = ctx.createGain(); env(g, t, 0.005, vol || 0.2, dur);
      s.connect(f); f.connect(g); g.connect(master);
      s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
    }

    var SFX = {
      swing: function () { noise(0.12, 'bandpass', 1800, 0.08, 0, 1); },
      chop: function () { noise(0.08, 'lowpass', 600, 0.5); tone(140, 0.12, 'triangle', 0.25, 80); },
      treefall: function () { noise(0.9, 'lowpass', 300, 0.45); tone(90, 0.8, 'triangle', 0.25, 40); },
      hit: function () { noise(0.1, 'bandpass', 900, 0.35); tone(220, 0.1, 'square', 0.08, 120); },
      pickup: function () { tone(660, 0.08, 'sine', 0.15); tone(990, 0.1, 'sine', 0.12, null, 0.06); },
      eat: function () { noise(0.06, 'bandpass', 1400, 0.2); noise(0.06, 'bandpass', 1200, 0.2, 0.12); noise(0.06, 'bandpass', 1500, 0.2, 0.24); },
      craft: function () { [523, 659, 784].forEach(function (f, i) { tone(f, 0.18, 'triangle', 0.15, null, i * 0.07); }); },
      deny: function () { tone(200, 0.15, 'square', 0.08, 150); },
      feed: function () { noise(0.35, 'lowpass', 900, 0.3); tone(110, 0.2, 'sine', 0.15, 60); },
      relight: function () { noise(0.8, 'highpass', 1500, 0.25); },
      cook: function () { noise(1.0, 'highpass', 3000, 0.18); },
      chest: function () { tone(180, 0.18, 'square', 0.06, 120); [784, 988, 1175, 1568].forEach(function (f, i) { tone(f, 0.25, 'sine', 0.12, null, 0.15 + i * 0.08); }); },
      shard: function () { [523, 659, 784, 1047, 1319].forEach(function (f, i) { tone(f, 0.5, 'sine', 0.14, null, i * 0.1); tone(f * 2, 0.4, 'sine', 0.04, null, i * 0.1 + 0.02); }); },
      keepsake: function () { [880, 1109, 1319].forEach(function (f, i) { tone(f, 0.3, 'sine', 0.12, null, i * 0.09); }); },
      lore: function () { tone(220, 1.4, 'sine', 0.12, 330); tone(330, 1.4, 'sine', 0.08, 440, 0.2); },
      bite: function () { noise(0.15, 'bandpass', 700, 0.45); tone(300, 0.15, 'sawtooth', 0.1, 150); },
      growl: function () { tone(85, 0.7, 'sawtooth', 0.12, 70); noise(0.6, 'lowpass', 250, 0.15); },
      wolfdie: function () { tone(500, 0.6, 'sine', 0.12, 250); },
      howl: function () { tone(380, 1.8, 'sine', 0.06, 520); tone(520, 1.0, 'sine', 0.05, 340, 1.6); },
      torchon: function () { noise(0.4, 'highpass', 2000, 0.2); tone(300, 0.3, 'sine', 0.06, 500); },
      torchoff: function () { noise(0.3, 'highpass', 3000, 0.12); },
      sling: function () { noise(0.2, 'bandpass', 2500, 0.15, 0, 2); },
      ko: function () { tone(300, 1.2, 'sine', 0.2, 60); noise(1.0, 'lowpass', 400, 0.3); },
      respawn: function () { [392, 523, 659].forEach(function (f, i) { tone(f, 0.4, 'sine', 0.1, null, i * 0.12); }); },
      dusk: function () { tone(110, 2.4, 'triangle', 0.16, 98); tone(165, 2.4, 'sine', 0.08, 147, 0.1); },
      nightstart: function () { tone(73, 3, 'sawtooth', 0.06, 65); tone(110, 3, 'sine', 0.12, 98); },
      dawn: function () { [392, 494, 587, 784].forEach(function (f, i) { tone(f, 0.8, 'sine', 0.1, null, i * 0.18); }); },
      gloamcall: function () { tone(130, 2.5, 'sine', 0.07, 95); noise(2.2, 'bandpass', 400, 0.08, 0, 3); },
      gloamwindup: function () { tone(70, 1.0, 'sawtooth', 0.2, 50); noise(1.0, 'lowpass', 300, 0.3); },
      gloamlunge: function () { noise(0.5, 'bandpass', 800, 0.35, 0, 0.8); tone(240, 0.5, 'sawtooth', 0.08, 90); },
      gloamlost: function () { tone(160, 1.2, 'sine', 0.05, 120); },
      hidden: function () { tone(440, 0.3, 'sine', 0.05, 380); },
      fireout: function () { noise(1.2, 'lowpass', 500, 0.25); tone(200, 1.0, 'sine', 0.08, 80); },
      firelow: function () { tone(300, 0.2, 'triangle', 0.1); tone(250, 0.25, 'triangle', 0.1, null, 0.25); },
      lantern: function () { [523, 784, 1047, 1568].forEach(function (f, i) { tone(f, 1.2, 'sine', 0.1, null, i * 0.15); }); },
      win: function () { [523, 659, 784, 1047, 784, 1047, 1319, 1568].forEach(function (f, i) { tone(f, 0.6, 'triangle', 0.13, null, i * 0.2); }); },
      gameover: function () { [392, 330, 262, 196].forEach(function (f, i) { tone(f, 0.7, 'triangle', 0.12, null, i * 0.3); }); },
      click: function () { tone(800, 0.05, 'sine', 0.08); }
    };

    return {
      unlock: function () { init(); if (ctx && ctx.state === 'suspended') ctx.resume(); },
      setMuted: function (m) { muted = m; if (master) master.gain.value = m ? 0 : 0.8; },
      isMuted: function () { return muted; },
      ctxState: function () { return ctx ? ctx.state : 'none'; },
      play: function (name) { if (ctx && SFX[name] && !muted) { try { SFX[name](); } catch (e) { /* ignore */ } } },
      event: function (e) { if (SFX[e.type]) this.play(e.type); },
      // ambient sounds that depend on where you are and the time
      update: function (s, dt, paused) {
        if (!ctx) return;
        var p = s.player, night = EH.isNight(s), t = ctx.currentTime;
        var dFire = Math.hypot(p.x, p.z);
        amb.wind.g.gain.setTargetAtTime(paused ? 0 : (night ? 0.07 : 0.04), t, 0.5);
        amb.wind.f.frequency.setTargetAtTime(300 + Math.sin(t * 0.2) * 120, t, 1);
        var g = s.gloam, near = (g.active && g.near) || 0;
        amb.drone.gain.setTargetAtTime(paused ? 0 : near * 0.07, t, 0.4);
        if (paused || muted) return;
        // fire crackle louder close to the fire
        crackleT -= dt;
        if (s.camp.fuel > 0 && crackleT <= 0 && dFire < 28) {
          crackleT = 0.05 + Math.random() * 0.25;
          var v = Math.max(0, 1 - dFire / 28) * 0.22 * (0.4 + Math.random());
          noise(0.02 + Math.random() * 0.04, 'highpass', 1500 + Math.random() * 3000, v);
        }
        // heartbeat when the Gloam is near
        if (near > 0.25 && p.ko <= 0) {
          beatT -= dt;
          if (beatT <= 0) {
            beatT = 1.1 - near * 0.55;
            tone(60, 0.12, 'sine', 0.3 * near); tone(55, 0.12, 'sine', 0.22 * near, null, 0.16);
          }
        }
        // birds in the day, crickets at night
        if (!night && s.t < 0.58) {
          birdT -= dt;
          if (birdT <= 0) { birdT = 3 + Math.random() * 7; var f = 1800 + Math.random() * 1400; for (var i = 0; i < 2 + Math.floor(Math.random() * 3); i++) tone(f, 0.09, 'sine', 0.035, f * 1.3, i * 0.13); }
        } else if (night) {
          cricketT -= dt;
          if (cricketT <= 0) { cricketT = 0.6 + Math.random() * 1.4; for (var j = 0; j < 3; j++) tone(4200, 0.03, 'sine', 0.02, null, j * 0.06); }
          howlT -= dt;
          if (howlT <= 0) { howlT = 40 + Math.random() * 50; SFX.howl(); }
        }
      }
    };
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
