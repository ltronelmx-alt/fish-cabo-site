/* Exotic Fish Cabo — chat loader (performance 2026-12-14, "facade" pattern recommended for chat widgets).
   The chat bubble and window are already in the page; the chat script itself (/js/efc-chat.js, ~76 KB) is fetched and run
   on the visitor's first interaction (pointer, touch, key, wheel, scroll, focus) or once the page has been idle a few
   seconds — not during page load. Pages whose layout needs it at once (fishing calendar and species: two-column layout)
   load it immediately. A click on the bubble or on any CHAT WITH US button before the script is there is replayed
   after it starts, so nothing a visitor does is lost. */
(function () {
  'use strict';
  var me = document.currentScript;
  var src = me && me.getAttribute('data-src');
  if (!src) return;
  var state = 0; // 0 waiting, 1 loading, 2 ready
  var pending = null;
  var EVENTS = ['pointerdown', 'pointermove', 'touchstart', 'keydown', 'wheel', 'scroll', 'focusin'];
  function off() { EVENTS.forEach(function (e) { removeEventListener(e, soon, true); }); }
  function load() {
    if (state) return;
    state = 1; off();
    var s = document.createElement('script');
    s.src = src;
    s.onload = function () {
      state = 2;
      if (pending) { var el = pending; pending = null; setTimeout(function () { el.click(); }, 0); }
    };
    // if the chat cannot load, a kept click still goes where its link points (CHAT WITH US → /contact)
    s.onerror = function () { state = 2; if (pending) { var h = pending.getAttribute('href'); pending = null; if (h) location.href = h; } };
    document.head.appendChild(s);
  }
  function soon() { off(); if ('requestIdleCallback' in window) requestIdleCallback(load, { timeout: 1200 }); else setTimeout(load, 200); }
  // a click before the script is ready: keep it and replay it once the chat has started
  document.addEventListener('click', function (e) {
    if (state === 2) return;
    var t = e.target && e.target.closest ? e.target.closest('#efc-chat-bubble, [data-efc-chat-open]') : null;
    if (!t || e.button > 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault(); e.stopPropagation();
    pending = t; load();
  }, true);
  document.addEventListener('keydown', function (e) {
    if (state === 2 || (e.key !== 'Enter' && e.key !== ' ')) return;
    if (e.target && e.target.id === 'efc-chat-bubble') { e.preventDefault(); pending = e.target; load(); }
  }, true);
  var path = location.pathname.replace(/^\/(fr|de|zh|hi|ja)(?=\/)/, '');
  if (/^\/(fishing-calendar|fish-species)\/?$/.test(path)) { load(); return; }
  EVENTS.forEach(function (e) { addEventListener(e, soon, { capture: true, passive: true }); });
  var idle = function () { setTimeout(function () { if (!state) soon(); }, 6000); };
  if (document.readyState === 'complete') idle(); else addEventListener('load', idle, { once: true });
})();
