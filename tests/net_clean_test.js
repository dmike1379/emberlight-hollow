/* Run: node tests/net_clean_test.js
   Proves that numbers and names arriving from the room can't turn into code on screen. */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
var root = path.join(__dirname, '..');
var ctx = { console: console, Math: Math, JSON: JSON };
ctx.globalThis = ctx; vm.createContext(ctx);
['core.js', 'ui.js', 'net.js'].forEach(function (f) { vm.runInContext(fs.readFileSync(path.join(root, 'js', f), 'utf8'), ctx, { filename: f }); });
var EH = ctx.EH, cl = EH.netClean, BAD = '<img src=x onerror=alert(1)>', pass = 0;
function ok(name, fn) { fn(); pass++; console.log('  ok ' + name); }
function noTags(v) { assert.ok(!/[<>]/.test(JSON.stringify(v)), 'tag survived: ' + JSON.stringify(v)); }
console.log('net_clean_test');
ok('escapeHtml', function () { assert.strictEqual(EH.escapeHtml(BAD + '&"\''), '&lt;img src=x onerror=alert(1)&gt;&amp;&quot;&#39;'); assert.strictEqual(EH.escapeHtml(7), '7'); });
ok('camp (Camp Box counts)', function () {
  var c = cl.camp({ ring: BAD, posts: '2', bench: { x: 1 }, store: { wood: BAD, stone: 5, evil: BAD }, lp: BAD, out: BAD });
  assert.strictEqual(c.ring, 0); assert.strictEqual(c.posts, 2); assert.strictEqual(c.bench, 0);
  assert.strictEqual(c.store.wood, 0); assert.strictEqual(c.store.stone, 5); assert.ok(!('evil' in c.store)); noTags(c);
});
ok('game (journal + ending stats)', function () {
  var g = cl.game({ day: BAD, night: 3, un: ['gold', BAD], fk: [1, BAD], fl: [BAD], st: { wood: BAD, wolves: 4, dist: '12.5' }, over: BAD, end: 'true' });
  assert.strictEqual(g.day, 0); assert.strictEqual(g.night, 3); assert.deepStrictEqual(Array.from(g.un), ['gold']);
  assert.deepStrictEqual(Array.from(g.fk), [1, 0]); assert.strictEqual(g.st.wood, 0); assert.strictEqual(g.st.wolves, 4); assert.strictEqual(g.st.dist, 12.5);
  assert.strictEqual(g.end, 'true'); // text only; never placed in HTML
});
ok('drops (bad item dropped, count a number)', function () {
  var d = cl.drops([[1, 'wood', BAD, 10, 20], [2, BAD, 3, 0, 0], 'junk']);
  assert.strictEqual(d.length, 1); assert.strictEqual(d[0].n, 0); assert.strictEqual(d[0].x, 1); noTags(d);
  assert.strictEqual(cl.drops(BAD).length, 0);
});
ok('roster player (name is short plain text, tools numbers)', function () {
  var p = cl.player({ slot: '1', n: { toString: function () { return BAD; } }, tl: [BAD, 2, 1, 1] });
  assert.strictEqual(p.slot, 1); assert.strictEqual(p.n.length <= 14, true); assert.deepStrictEqual(Array.from(p.tl), [0, 2, 1, 1]);
  assert.strictEqual(cl.player({ slot: 2 }).n, 'Explorer');
});
ok('tools', function () { var t = cl.tools({ axe: BAD, spear: '3', pack: 0, sling: 1, evil: BAD }); assert.strictEqual(t.axe, 0); assert.strictEqual(t.spear, 3); assert.strictEqual(t.pack, 1); assert.strictEqual(t.sling, true); assert.ok(!('evil' in t)); });
ok('a name with a tag shows as text in the help prompt', function () {
  var label = 'Hold to help ' + cl.text('<svg onload=x>') + ' up';
  assert.ok(EH.escapeHtml(label).indexOf('<') < 0);
});
console.log('DONE ' + pass + ' passed');
