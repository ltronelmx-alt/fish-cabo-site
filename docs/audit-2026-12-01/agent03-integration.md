# Agent 03 (performance / UX / accessibility) — integration requests

Changes needed in files agent 03 does not own. Agent 03 did NOT edit any of them. The coordinator applies them (or forwards them).

## 1. PERF-003 — cache headers for `/css/*` and `/js/*` (owner of the file: agent 01)

File: `scripts/postbuild.mjs`, in the block that writes `dist/_headers` (look for the existing `/fonts/*` rule with `max-age=31536000, immutable`).

Add, next to the existing `/fonts/*` and `/media/*` rules:

```
/css/*
  Cache-Control: public, max-age=31536000, immutable
```

Reason: `/css/efc-motion.css?v=…` is always requested with a version query (`public/js/efc-chat.js`, motion loader), but `/css/*` has no rule today, so it is served `max-age=0, must-revalidate`.

Optional, same block: `/js/*` is 1 day today. Every `/js/*.js` request in the site carries a `?v=<hash>` (Chat.astro, Reviews.astro, efc-chat.js loader), EXCEPT `/js/efc-turnstile.js` (ContactForm.astro and book-now.astro load it without `?v=`) and `/js/lenis.min.js` (loader in efc-chat.js, no `?v=`). Keep `/js/*` at 1 day unless those two also get a version query. Recommendation: leave `/js/*` as is.

Check: `curl -sI https://<staging>/css/efc-motion.css | grep -i cache-control` shows `immutable`.

## 2. PERF-004 — LCP image of a fishing log without `fetchpriority` (owner: agent 01 or 02, whoever owns `src/pages/fishing-reports/[slug].astro`)

File: `src/pages/fishing-reports/[slug].astro`. On the FIRST image of the article (the `p.art-lead` image, the first `<img>` above the fold), add the attribute `fetchpriority="high"` and make sure it does not have `loading="lazy"`. Attribute only: no change to src, alt, size or text.

Check: Lighthouse on a log page, insight `lcp-discovery-insight` passes.

## 3. Agent 04's BookingReassurance component on /book-now (coordinator)

UX-001 (step 1 visible on arrival) is measured with the current page. Please do NOT insert the reassurance block between the intro (`section.bk-top`) and step 1 ("1 Choose your boat"). If it goes there, step 1 drops below the first screen again on every size. Places that keep UX-001: after the boat grid of step 1 (next to `<BookingHelp />` in `.bk-pick`), or inside step 4/5. After inserting it, re-run `node /tmp/audit/fix-03/scripts/measure.cjs http://127.0.0.1:<port> /tmp/x.json` (static server, API mocked) and check that the `booknow:` lines still say `VISIBLE` at 390x844, 768x1024, 1024x768, 1366x768, 1440x900 and 1920x1080.

## 4. Tests that need wrangler (8787) — not run by agent 03

Not run here (they need `wrangler dev` / the booking API): `tests/booking*.mjs`, `tests/booking-scroll.mjs`, `tests/booking-ui.mjs`, `tests/booking-ux.mjs`, `tests/boat-picker.mjs`, `tests/chat.mjs`, `tests/chat-assist.mjs`, `tests/layout.mjs`, `tests/qa.mjs`, `tests/launch-switch.mjs`, `tests/paypal.mjs`, `tests/admin-*.mjs`, `tests/notify.mjs`, `tests/links-b4.mjs`.

Please run these after merging, in particular:
- `tests/qa.mjs`: the contact-form check expects `/required/i` in `.cf-msg` after an empty submit. The new message is "Please complete the required fields highlighted below: …" (contains "required").
- `tests/chat.mjs` / `tests/chat-assist.mjs`: the bot's answers did not change. What did change: the colours of the primary buttons and of the visitor's bubbles (#25D366 → #0F7D70, for contrast); the focus goes back to the button that opened the chat; Tab stays inside the chat while it fills the screen (≤480 px). The bubble moves up (CSS `translate`) only while a BOOK button would be under it.
- `tests/booking-ux.mjs` / `tests/booking-ui.mjs`: on the details step, an empty or invalid field now gets a message under the field (`.bk-err`, `aria-invalid="true"`, `aria-describedby`). The summary in `#dmsg` now lists the fields. The same checks decide whether you can continue, and the API calls are unchanged.
- `tests/reviews.mjs`: the carousels are now built on `window.load` (they were built at DOMContentLoaded), so `window.__efcReviews` exists from the load event. Run it on a build made with the demo fixture: on a plain static build, 8 checks fail BEFORE and AFTER these changes (the same 8).
