/* ui/message.js - short on-screen messages ("toasts") that stack and fade, the same way on every site.

   Who calls it: the town (app.js toast), Emberlight (ui.js toast and film.js). Load it with a plain
   <script src="shared/ui/message.js"> before them. Each site keeps its own look in its own style.css
   (.toast and .toast.out) and its own timings; only the stacking and fading live here.

   FamilyMessage.show(box, text, opts) puts one message at the bottom of `box` (a flex column, so two messages at
   once sit one above the other and never overlap) and returns its element. opts:
     outMs  when the fade starts (default 2000)    goneMs  when it is removed (default outMs + 600)
     max    most messages kept on screen; the oldest go first (default 4)
     fill   function (el, close) that fills the element instead of plain text (the town adds its X button this way)
   Text is always set as text, never as HTML, so a name or a message from another player cannot become code.
*/
(function (G) {
  'use strict';
  if (G.FamilyMessage) return;

  function show(box, text, opts) {
    if (!box || !box.ownerDocument) return null;
    var o = opts || {}, doc = box.ownerDocument;
    var outMs = typeof o.outMs === 'number' ? o.outMs : 2000;
    var goneMs = typeof o.goneMs === 'number' ? o.goneMs : outMs + 600;
    var max = typeof o.max === 'number' && o.max > 0 ? o.max : 4;
    var d = doc.createElement('div'); d.className = 'toast';
    function close() { if (d.parentNode) d.parentNode.removeChild(d); }
    if (typeof o.fill === 'function') o.fill(d, close); else d.textContent = text == null ? '' : String(text);
    box.appendChild(d);
    while (box.children.length > max) box.removeChild(box.firstChild);
    setTimeout(function () { d.classList.add('out'); }, outMs);
    setTimeout(close, goneMs);
    return d;
  }

  G.FamilyMessage = Object.freeze({ show: show });
})(typeof window !== 'undefined' ? window : globalThis);
