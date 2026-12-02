# Agent 03 — performance, UX and accessibility fixes (audit of 2026-12-01)

Branch `wt/perf` (worktree `/home/claude/wt-perf`), starting from 7c3ff8b. Proof files are in `/tmp/audit/fix-03/`. Scripts are in `/tmp/audit/fix-03/scripts/`.

## How the work was checked

- Build: `npm run build:prod` (production mode). Copy of the starting build: `/tmp/audit/fix-03/dist-before`.
- Servers: `scripts/gz2.mjs`, a copy of `/tmp/gz.mjs` with one fix: the original returned 404 on `/book-now`, `/fishing-boats` and `/fishing-reports`, because a folder of the same name exists. The "after" build is served on port 8903 and the "before" build on 8933, both with gzip.
- Lighthouse 12.8 with Chromium 1243, default mobile and `--preset=desktop` profiles:
  - Before: 5 runs per page, mobile and desktop (`lh-before/`, `lh-before-summary.txt`).
  - After: 5 runs on the homepage mobile, 3 runs everywhere else (the owner asked for fewer runs) (`lh-after/`, `lh-after-summary.txt`).
- Playwright (Chromium) with the booking API mocked by `page.route`. Nothing was reserved or sent:
  - `measure.cjs`: /book-now first screen, chat bubble vs BOOK buttons and horizontal overflow, on 6 pages × 11 screen sizes.
  - `a11y.cjs`: axe WCAG 2.0/2.1/2.2 A+AA in several states (calendar, chat open with answers, empty or invalid forms), plus a keyboard test of the chat.
  - `shots.cjs`: before/after screenshots with a pixel diff on 7 pages × 9 widths (320, 375, 390, 430, 768, 1024, 1366, 1440, 1920), plus full-page homepage at 390 and 1366.
- Firefox and WebKit: NOT tested, because only Chromium is installed in `/opt/pw-browsers`. Real phones and screen readers (VoiceOver, NVDA) were not tested either.
- Measurement noise: the sandbox VM was suspended and restarted several times during the work, and other agents shared the CPU. One mobile run in five is often 10–20 points low, because of TBT spikes caused by the machine.

## Lighthouse — medians, local lab (simulated throttling, gzip server)

| Page | Mobile before → after | LCP mobile before → after | Desktop before → after | A11y before → after |
|---|---|---|---|---|
| Home | 85 → 88 (runs 87,91,88,80,89) | 3.62 s → 3.15 s | 98 → 100 | 96 → 100 |
| /book-now | 99 → 99 | 1.86 → 1.95 s | 100 → 100 | 100 → 100 |
| /fishing-boats | 99 → 99 | 2.14 → 2.11 s | 100 → 100 | 96 → 100 |
| /fishing-boats/44ft-premium-flybridge | 99 → 97 | 2.05 → 2.18 s | 100 → 100 | 100 → 100 |
| /fishing-charters | 99 → 99 | 1.96 → 1.96 s | 100 → 100 | 100 → 100 |
| /contact | 99 → 98 | 1.96 → 2.13 s | 100 → 100 | 100 → 100 |
| /fishing-reports | 99 → 99 | 2.11 → 2.11 s | 100 → 100 | 98 → 98 (heading order, A11Y-006: owner) |
| /marlin-fishing-cabo | 99 → 99 | 1.85 → 1.83 s | 100 → 100 | 98 → 98 |

- CLS is ≤ 0.03 everywhere. /book-now with the static server shows 0.020 on mobile and 0.030 on desktop. It comes from the "Online booking is not available" line that appears when the API is missing, and it was already non-zero before: 0.006 / 0.014.
- On the 7 pages other than the homepage, the small differences (±2 points, ±0.2 s) are machine noise: those pages were not changed, except for the chat colours, the header script and the dots.

**The homepage mobile goal (95–100, LCP < 2.5 s) is NOT reached in this lab: median 88, LCP 3.15 s.**

The measured cause is in `exp-*.json`. I tested copies of the page with parts removed:
- without the hero logos and icons, LCP is 3.2 s;
- without the scripts, LCP is 3.1 s;
- without any web font, LCP is 2.6 s;
- removing all sections under the hero (DOM size) changes nothing (3.4 s).

What is left before the first paint is the hero photo (126 KB, served byte for byte by the owner's decision of 2026-11-29) and the 3 Barlow Condensed faces the first screen really shows (70 KB). Under Lighthouse's slow-4G simulation, those bytes alone keep LCP around 3 s. Going further needs one of the owner decisions below: a smaller copy of the hero for phones, or fewer font faces in the hero. Production PageSpeed was 89 / LCP 3.3 s on 2026-12-01; the owner should re-test there after deployment.

## Anomalies

### PERF-001 — homepage mobile LCP — **PARTIAL**

- **Problem:** LCP 3.5 s in the lab, 3.3 s in production. Causes: 7 fonts, competing images, inline CSS, DOM size.
- **Fixes:**
  1. Font preloads on the homepage are now only the 3 faces visible on its first screen: Barlow Condensed 600, 700 and 800 italic. Before, Syne, Syne Mono, Barlow 700 italic and Montserrat 900 italic were preloaded, and 2 of those are not on the first screen.
  2. The faces not used on the first screen (Syne, Syne Mono, Montserrat, Poppins) are added to the homepage only after the hero has been painted. They live in a single file, `src/styles/fonts-late.css`. Every other page gets them inline in `<head>` exactly as before. Without JavaScript they load through a `<noscript>`.
  3. The species strip and carousel pictures (about 1.5 MB, files unchanged) are requested only after the hero paint (PerformanceObserver on LCP, or load + one frame). Before, part of them started before the paint. This also fixes a latent issue: the carousel's loop copies now always get their pictures.
  4. The homepage's decorative PNGs (5 labels, strokes, swoosh, 4 icons) are served as **lossless** WebP copies made from them: same pixels and same transparency. `scripts/images.mjs` checks this byte for byte and stops the build if a copy differs. The PNGs are kept. Gain: 197 KB, 556 → 359 KB.
  5. Screen-reader-only text uses the system font, so it does not trigger a web font download.
  6. PERF-005: forced reflows at start-up were reduced (header, reviews).
- **Files:** `src/layouts/Base.astro`, `src/pages/index.astro`, `src/components/HomeHeroDesign.astro`, `src/styles/global.css`, `src/styles/efd-home.css`, `src/styles/fonts-late.css` (new), `scripts/images.mjs`, `public/media/efd/*.webp` (11 new lossless copies).
- **Proof:** `lh-before/home-*`, `lh-after/home-*`, `ab/`, `exp-*.json`, `trace-after/`.
- **Before → after:**
  - homepage mobile median: 85 → 88;
  - LCP: 3.62 → 3.15 s;
  - FCP: 1.51 → 1.18 s;
  - weight: 1964 → 1802 KiB;
  - homepage desktop: 98 → 100, LCP 1.12 → 0.77 s.
- **Visual:**
  - the homepage is pixel-identical (0 % diff) at 320, 375, 390, 430, 768, 1024 and 1440;
  - at 1366 (0.75 %) and 1920 (0.41 %) the only difference is the chat bubble moving up (UX-002);
  - full-page homepage: 0 % at 390, 0.35 % at 1366 (bubble).
  - Proof: `shots/`, `shots-diff.json`.
- **Tried and dropped:**
  - `content-visibility:auto` on the sections under the hero. No measurable gain, and it left sections blank in full-page captures, so it was removed.
  - Loading the chat script after the page load (about −0.15 s). Risky for the coordinator's chat tests, which interact right after load, so it was not done.
- **Not done (owner's choice):** hero resize; `inlineStylesheets` in `astro.config.mjs` (not my file; the experiment shows CSS/DOM size is not the cause).
- **Blocker:** reaching LCP < 2.5 s needs owner decisions D1/D2.

### PERF-002 — homepage species photos — **PARTIAL (owner)**

- Photos unchanged (rule 6). They now load after the hero paint, see PERF-001 #3.
- The page weight is still 1.8 MB, because the photos are 1540–2734 px wide.
- Resizing them is the owner's decision.

### PERF-003 — `/css/*` cache header — **BLOCKED-access**

- `scripts/postbuild.mjs` belongs to agent 01. The exact change is in `agent03-integration.md` §1.

### PERF-004 — fishing log LCP image `fetchpriority` — **BLOCKED-access**

- `src/pages/fishing-reports/[slug].astro` is not my file. The change is in `agent03-integration.md` §2.

### PERF-005 — forced reflows — **PARTIAL**

- `Header.astro`: the first scroll-state check now runs after the first frame (`requestAnimationFrame`).
- `public/js/efc-reviews.js`: the carousels are measured at `load`, not during start-up.
- **Proof:** Lighthouse `forced-reflow-insight` on the homepage, mobile. Header script: 173 ms before → 83–101 ms after (`lh-before/home-mobile-1.json`, `lh-after/home-mobile-{1,3}.json`). The insight is still flagged. The remaining reflow is the page's first layout, triggered by the header's scroll listener in the first frame, so it is not extra layout work.

### PERF-006 — no real-user data — **BLOCKED-access**

- PageSpeed and CrUX are not reachable from this sandbox. The owner must re-run PageSpeed on fish-cabo.com after deployment.

### UX-001 — /book-now step 1 not visible on arrival — **PARTIAL**

- **Fix:** layout only, same texts.
  - Less empty space under the fixed header and between the intro and the form.
  - From 1024 px up, the 4 booking facts sit beside the title, in the empty right-hand space, instead of below it.
  - Facts are 14.5 px on phones.
- **File:** `src/pages/book-now.astro` (CSS only).
- **Proof:** `measure-before.json` / `measure-after.json`. Step-1 heading position, before → after:

| Screen | Before | After |
|---|---|---|
| 1366×768 | 774 px, hidden | 549 px, visible + boat cards start |
| 1024×768 | 637 px | 483 px, visible + cards |
| 1440×900 | 784 px | 564 px, + cards |
| 1920×1080 | 785 px | 570 px, + first card fully visible |
| 768×1024 | 587 px | 549 px, + cards |
| 390×844 | 788 px, hidden | 706 px, visible |
| 430×932 | — | visible |

- **Still hidden:**
  - small phones: 320×640 (841 px vs 565 px of visible height), 375×667 (738 vs 592);
  - landscape phones: 667×375 and 844×390. Only about 230 px are visible between the header and the phone bar.
- On those screens the H1, the lead and the 4 facts are taller than the screen. Showing step 1 there means moving or folding the 4 facts, which is a text/layout decision for the owner (D3).
- Screenshots: `shots/before_book-now-*.png` / `after_book-now-*.png`, `cmp_book-now-1366x768.png`, `cmp_book-now-390x844.png`.
- Also see integration §3: where agent 04's reassurance block goes.

### UX-002 — chat bubble over BOOK NOW — **FIXED**

- The bubble keeps its look and its corner. It now moves up just enough (12 px gap) while a BOOK / main action button would be under it, then goes back. It is placed again on scroll, resize, after fonts load, and 1.5 s after load (the hero button has an entrance animation).
- **Files:** `public/js/efc-chat.js` (`placeBubble`), `src/styles/chat.css` (`translate` var).
- **Proof:** `measure-after.json`. Overlaps between the bubble and any visible BOOK button went from 2 to 0, checked on 6 pages × 11 sizes × 5 scroll positions. Before: 1366×768 39×52 px, 1920×1080 21×60 px.
- **Behaviour:** the bot's answers and behaviour are unchanged; only its position (UX-002) and the focus handling (A11Y-004) change.

### UX-003 — "WhatsApp" opens the bot — **NOT-FIXED-by-rule (owner)**

- Owner choice dated 2026-11-11. I did not change it.

### UX-004 — PayPal shown but inactive — **NOT-FIXED-by-rule (owner)**

- This is booking copy, and agent 04 is in charge of it.

### UX-005 / A11Y-008 — generic form errors — **FIXED**

- **Contact form:** every invalid field gets its own message under it, with `aria-invalid="true"` and `aria-describedby`.
  - Examples: "Please enter your first name.", "Please enter a valid email address, for example name@example.com.", "Please choose an option for “Boats”."
  - The summary names the fields: "Please complete the required fields highlighted below: …".
  - The first invalid field gets the focus.
  - A message disappears as soon as its field is valid.
- **/book-now details step:** same pattern (`.bk-err`). The validation rules (the browser's `required` / `type=email` checks), the order of the steps and every API call are unchanged.
- **Files:** `src/components/ContactForm.astro`, `src/pages/book-now.astro`.
- **Proof:** `a11y-after.txt`. Empty submit gives 9 fields with a specific message. An invalid email gives the email-specific message. Before: one generic message and 0 `aria-invalid`.
- **Test:** `tests/qa.mjs` still matches `/required/i`.

### UX-006 — long homepage — **NOT-FIXED-by-rule (owner)**

### UX-007 — 11 px slideshow dots — **FIXED**

- Each dot is now a 24×24 px target. The visible dot is the same 11 px ring; dots are 24 px apart instead of 17 px.
- **File:** `src/components/BoatShowcase.astro`.
- **Proof:** axe `target-size` on /fishing-boats went from 46 → 0 (390 and 1366). Lighthouse a11y on /fishing-boats: 96 → 100.
- `tests/boat-showcase.mjs`: 39/40 before and after. The one failure is the same before and after: preselection needs the booking API.

### A11Y-001 — TripAdvisor link contrast — **FIXED**

- `#00804f` → `#00754a`, 4.2:1 → 4.85:1 on the sand background.
- **File:** `src/components/Reviews.astro`.
- **Proof:** axe home 390/1366: 1 → 0. Lighthouse a11y home: 96 → 100.

### A11Y-002 — unavailable calendar days — **FIXED**

- `#888` → `#6b6b6b`, 3.2:1 → 4.8:1. Line-through and grey look kept.
- **File:** `src/pages/book-now.astro`.
- **Proof:** axe calendar: 7 → 0.

### A11Y-003 — chat contrast — **NOT APPLIED (owner decision 2026-12-01: keep the chatbot green #25D366; the coordinator reverted the button colour change in 6cb6b54)**

- **Colour changes:**
  - Quick-reply text and the active language: `#128C7E` → `#0F7D70` (5.0:1).
  - Filled buttons and the visitor's bubbles: white on `#25D366` (2.0:1) → white on `#0F7D70` (5.0:1). This is the chat's own teal, one step darker.
  - Timestamps: `#aaa` → `#737373`; on the visitor's bubble, `#999` → `#eef7f6`.
- **Files:** `src/styles/chat.css`.
- **Proof:** axe on the open chat: 390: 10 → 0, 1366: 7 → 0. Screenshots: `chat-before-*.png`.
- **Behaviour:** text and answers are unchanged.
- **Residual (owner D4):** the green header gradient (white text on `#25D366`→`#128C7E`) is "incomplete" for axe (gradient). At its light end it is below 4.5:1, and it was kept as the bot's identity.

### A11Y-004 — chat focus — **FIXED**

- **Changes:**
  - While the chat fills the screen (≤480 px), Tab and Shift+Tab stay inside it, and it has `aria-modal="true"`.
  - Escape closes it, as before.
  - The focus goes back to the button that opened it (on phones, the WhatsApp button of the phone bar), and to the bubble otherwise.
  - Visible focus rings were added.
  - On desktop, the chat stays a non-modal floating window, so there is no trap there, on purpose.
- **Files:** `public/js/efc-chat.js`, `src/styles/chat.css`.
- **Proof:** `a11y-after.txt`, 390 px. Before: 39/40 Tab stops left the chat and the focus was lost after Escape. After: 0/40 stops leave it, and the focus returns to `.efd-wa`.

### A11Y-005 — `<a role="listitem">` in the SVG strip — **FIXED**

- Each link is now wrapped in `<g role="listitem">`.
- **File:** `HomeHeroDesign.astro`.
- **Proof:** Lighthouse a11y home desktop: 96 → 100.

### A11Y-006 / A11Y-007 — heading order and "READ MORE" on fishing logs — **NOT-FIXED-by-rule (owner)**

- Not my files. Lighthouse SEO 92 on /fishing-reports is unchanged.

## Regression checks

- **Horizontal overflow:** 0 on 6 pages × 11 sizes (320 → 1920, plus landscape 667×375 and 844×390).
- **Visual:** 0 % pixel difference on /fishing-boats, /fishing-charters, /contact, /marlin-fishing-cabo and the 44 ft boat page at all 9 widths. The dots only show after scrolling to a slideshow, so they are not in these first-screen captures. The homepage shows only the bubble change. /book-now changes on purpose (UX-001).
- **Static tests, before → after (identical):**
  - `tests/design.mjs`: 348/352 → 348/352. The 4 known masonry issues on /fish-species and /fishing-calendar were already there.
  - `tests/catalogue.mjs`: 11/12 → 11/12. The one failure is pre-existing: "$800" from the PriceScale in the /book-now HTML.
  - `tests/boat-showcase.mjs`: 39/40 → 39/40. The failure needs the API.
  - `tests/reviews.mjs`: 48/56 → 48/56. The failures need the demo-reviews fixture build.
- **Not run (they need wrangler / 8787):** listed in `agent03-integration.md` §4.

## Internal scores (same grids as the audit report §4)

**Performance (90 points evaluable): 70/90 = 78 → 75/90 = 83/100**

| Item | Before | After |
|---|---|---|
| Homepage mobile LCP | 3.5 s → 12/25 | 3.15 s → 12/25 |
| Other pages | 15 | 15 |
| Desktop | 15 | 15 |
| Stability | 10 | 10 |
| Weight | 7 | 8 (homepage 1.8 MB, decorative images −197 KB) |
| Cache | 9 | 9 (PERF-003 pending integration) |
| Fonts | 2 | 5 (3 critical faces, 3 preloads) |
| **Total** | 70/90 | 75/90 |

**UX/UI: 75 → 83/100**

| Item | Before | After |
|---|---|---|
| Booking flow | 16 | 20 (step 1 visible on desktop and tablet; field errors) |
| Contact | 9 | 10 |
| Chat | 6 | 7 (focus; the label stays an owner decision) |
| Overlaps | 7 | 10 |
| Touch targets | 5 | 8 (dots 24 px; arrows 40 px and pause 34 px unchanged) |
| Other items | unchanged | unchanged |

**Accessibility: 72 → 92/100**

| Item | Before | After |
|---|---|---|
| Automated violations | 13 | 28 (0 contrast, 0 target, 0 ARIA in the tested states; heading order on logs still open) |
| Keyboard | 16 | 20 |
| Forms | 12 | 15 |
| Semantics | 13 | 14 (`aria-modal`) |
| Motion | 10 | 10 |
| Text | 8 | 8 (11 px chat language buttons) |

## Owner decisions

- **D1:** Allow an 800 px copy of the hero photo for phones with a lower pixel density (browser `srcset`). It is the same photo resized; phones with 3× screens would keep the current file. Expected lab gain: about −0.2 s LCP.
- **D2:** The hero first screen uses 3 weights of Barlow Condensed (600, 700, 800 italic, 70 KB). Using one or two would bring the lab mobile score closer to 95, but it changes the look a little. Without D1 or D2, the 95 / 2.5 s target is not reachable in Lighthouse's simulation.
- **D3:** /book-now on small phones (≤375×667) and landscape phones: show the 4 booking facts after step 1, or fold them under a short heading, so that step 1 is visible on arrival there too.
- **D4:** The chat header gradient: keep the bright WhatsApp green (white text is below 4.5:1 at its light end), or darken its start colour.
- **PERF-002:** Allow resized copies of the 5 species photos (377 / 191 / 157 KB, shown at 130–280 px wide).
