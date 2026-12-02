# Performance & UX vs the competitor — 2026-12-02 (fast mode)

Branch `perf-daliken` (from main 068247f). Previous audit reused: `docs/audit-2026-12-01/agent03-fixes.md`, `agent03-integration.md`.

## 1. The competitor (San José del Cabo sport-fishing charter site, WordPress)

**Performance: not measurable from here.** The sandbox cannot run Lighthouse or PageSpeed against an external site, and the
WebFetch tool only returns a text extract (no DOM, no scripts, no network waterfall). No score is given for the competitor.

What could be read from its homepage text extract (source: the competitor's homepage, fetched 2026-12-02). Facts only:

- Platform: WordPress with the WP Rocket optimisation plugin (generator tag); images mostly WebP, some through the Jetpack
  image CDN (`i0.wp.com/...?w=760&quality=70`), hero in 1000w and 1448w variants.
- Prices on the homepage: "From $250" in the hero; a boat comparison with 4/6/8-hour prices and a duration toggle
  ("Tap to see prices"); a per-person estimate on each boat card.
- Booking: boat cards link to an external payment platform (deposit "from $100"); "How it works" in 4 numbered steps.
- Contact: `tel:` and `sms:` links (tap to call / text on phones), WhatsApp links with a pre-filled date/guests message,
  a probable floating "Book Online / WhatsApp us / back to top" bar (not confirmed: CSS not visible).
- Navigation: skip link, visible breadcrumbs, a "MORE" menu with ~20 guide links, back-to-top link in the footer.
- Trust: rating summaries for 3 review platforms, review cards with dates, award badges.
- Meeting point: a static map image that opens Google Maps or Apple Maps (no heavy map embed).
- Weaknesses seen in the extract: some images with empty alt, one boat sends to WhatsApp instead of the booking platform
  (inconsistent path), booking leaves the site.

## 2. Our site — local Lighthouse (lab)

Method: `npm run build` (staging mode), `dist` served by the gzip static server of the previous audit (`gz2.mjs`, port 9101),
Lighthouse 12.8 + Chromium 1243, default mobile and `--preset=desktop`, **3 runs per page and mode, medians**.
SEO 69 = staging `noindex` (expected, not a defect). Proof: `/tmp/dkperf/lh-before/*.json`, `/tmp/dkperf/lh-before-summary.txt`.

| Page | Mode | Perf median [runs] | LCP | FCP | TBT | CLS | Weight | A11y | BP |
|---|---|---|---|---|---|---|---|---|---|
| / | mobile | 76 [93, 75, 76] | 3.15 s | 1.17 s | 435 ms | 0.000 | 1804 KiB | 100 | 100 |
| / | desktop | 100 [100,100,100] | 0.76 s | 0.35 s | 0 ms | 0.001 | 1952 KiB | 100 | 100 |
| /fishing-charters | mobile | 99 [99,99,99] | 1.95 s | 1.13 s | 21 ms | 0.000 | 155 KiB | 100 | 100 |
| /fishing-charters | desktop | 100 | 0.64 s | 0.35 s | 0 ms | 0.002 | 303 KiB | 100 | 100 |
| /fishing-boats | mobile | 98 [98,98,98] | 2.23 s | 1.13 s | 94 ms | 0.000 | 185 KiB | 100 | 100 |
| /fishing-boats | desktop | 100 | 0.59 s | 0.37 s | 1 ms | 0.002 | 330 KiB | 100 | 100 |

Homepage mobile: the spread (93 vs 75/76) comes from TBT (103 ms in run 1, 435 ms in run 2) while other agents shared
the CPU; the previous audit measured a median of 88 with the same code. LCP is stable at 3.15 s.

## 3. What is left and why nothing was changed

Every flagged item was checked; none is both justified and inside this scope:

| Lighthouse item | Cause | Decision |
|---|---|---|
| Home LCP 3.15 s, `image-delivery` 104 KiB | `hero-marlin-mobile.webp` (126 KB, 1200×849, shown at 526×372 CSS px) | Owner's file, served byte for byte by decision (commit a438840). A ~900 px copy would be the main gain: **owner decision**. |
| `image-delivery` on glossy logo / swoosh / laurel / header logo (~60 KiB) | compression / size of design assets | Re-encoding changes design files: out of scope. |
| `uses-responsive-images` on `.efd-fl-swoosh` | same file as the hero swoosh, already downloaded | `loading="lazy"` would save 0 bytes: not done. |
| `unminified-javascript` 4 KiB | `public/js/efc-chat.js` | Chatbot: out of scope. |
| Chat header `<img src="/favicon.ico">` without `loading` | chatbot markup | Out of scope. |
| `cache-insight` / `uses-long-cache-ttl` | local test server sends 1 h; production `_headers` already has `immutable` for `/_astro`, `/fonts`, `/css`, `/media`, `/og` (PERF-003 is merged) | Nothing to do. `/js/*` stays 1 day because `/js/efc-turnstile.js` (booking/contact) and `/js/lenis.min.js` are requested without `?v=`. |
| `forced-reflow`, main thread 2.9 s | first layout of a 1245-element page; header + carousel scripts already deferred (PERF-005) | Further gains need layout/design work: out of scope. |
| Accessibility | 100 on all 3 pages, mobile and desktop | Nothing to fix. |

**Result: no code change in this pass.** Before = after (same build), so no "after" Lighthouse run was needed.

## 4. Parity / superiority assessment

- Measured on our side: desktop 100 on the 3 pages; mobile 98–99 on the inner pages; accessibility 100 everywhere;
  booking stays on-site. Competitor: not measurable from here, so no claim of superiority on scores.
- UX features the competitor has that we do not (on /, /fishing-charters, /fishing-boats): `tel:`/`sms:` tap-to-call links
  (0 on our 3 pages), visible breadcrumbs, a map link to Google/Apple Maps for the meeting point, a "From $X" price in the
  hero, a per-person estimate. All are content/design changes, outside this pass: **owner decisions**.
- Owner actions: (1) decide on a lighter phone copy of the hero photo (main remaining LCP lever);
  (2) run PageSpeed Insights on fish-cabo.com AND on the competitor from a normal browser, same day, to get comparable
  real numbers; (3) decide on the UX items above.
