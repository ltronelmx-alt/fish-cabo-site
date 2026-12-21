// Turnstile site key by hostname (loaded BEFORE Cloudflare's api.js, both deferred, so this runs first).
// fish-cabo.com keeps the real site key written in the HTML. Any other host (localhost, *.workers.dev previews) uses
// Cloudflare's public TEST site key, which works on every hostname — the real key there causes error 110200
// ("domain not authorized"). The Worker pairs it with the matching test secret off-production only.
// Repeated failures (2026-12-21, Cloudflare error families 300*** and 600***: retry, then another way): every widget gets an
// error callback that retries it twice, 2.5 s apart. Without a callback Turnstile threw an uncaught exception. After two
// retries the form's own message ("Verification failed. Please try again.") and the chat on the page stay available.
window.efcTsError = function () {
  var n = (window.efcTsFails = (window.efcTsFails || 0) + 1);
  if (n <= 2 && window.turnstile) setTimeout(function () { var w = document.querySelectorAll('.cf-turnstile'); for (var i = 0; i < w.length; i++) { try { window.turnstile.reset(w[i]); } catch (e) {} } }, 2500);
  return true; // handled: no uncaught exception
};
(function () {
  var all = document.querySelectorAll('.cf-turnstile');
  for (var j = 0; j < all.length; j++) if (!all[j].getAttribute('data-error-callback')) all[j].setAttribute('data-error-callback', 'efcTsError');
  var h = location.hostname;
  if (h === 'fish-cabo.com' || h === 'www.fish-cabo.com') return;
  var els = document.querySelectorAll('.cf-turnstile');
  for (var i = 0; i < els.length; i++) els[i].setAttribute('data-sitekey', '1x00000000000000000000AA');
})();
