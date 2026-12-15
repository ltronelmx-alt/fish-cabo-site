# Independent final audit — brief for Codex (READ-ONLY)

Scope: branch `fort-knox` working tree of `ltronelmx-alt/fish-cabo-site` (six languages + Fort Knox hardening + free-quota
standard), compared with production commit `cde96ce`. Nothing here is in production. **Read-only: do not commit, push,
deploy, call payment providers, send e-mails or change any Cloudflare/GitHub setting.**

## What to verify (each with your own evidence)
1. **Non-regression of the English site** vs `cde96ce`: build both with `npm run build:prod` and diff every page
   (titles, metas, H1–H4, canonicals, JSON-LD, internal links, alt texts, sitemap URL set). Intended English changes only:
   language switcher + hreflang; licence/live-bait wording ("not included, paid in cash at the marina") on several pages;
   founder first name removed from `/fishing-guide-for-newbies`; one crew name removed from a video page; on-board
   languages sentence on `/book-now`; `#website` JSON-LD `inLanguage` lists the six languages; `llms.txt`.
2. **Six languages** (`/fr/ /de/ /zh/ /hi/ /ja/`): 131 pages each; reciprocal hreflang + x-default; self canonical;
   localized internal links; sitemap alternates; noindex pages stay noindex; no English left in visible text; same facts as
   English (prices from $350/$600 per boat, 3:00 PM day-before deadline, 6:30 AM, Puerto Los Cabos Marina only, licence and
   live bait paid in cash at the marina, roosterfish released, marlin release encouraged not mandatory, no refunds /
   weather → reschedule or voucher). No captain/crew/founder names (only exception: `cabo-fishing-videos/v/can-tv-fishing-show-1`).
   Crews speak English and Spanish only — no page may suggest otherwise.
3. **Legal pages**: translated Terms/Privacy carry the prevalence notice (`i18n/legal-notices.json`); compare meaning with
   English (back-translation). They are not certified translations.
4. **Static serving / quotas**: `wrangler.jsonc` `run_worker_first` limited to dynamic routes; `dist/_headers` gives every page
   the security headers; `dist/_redirects` gives the old-URL 301s; `tests/quota.mjs` proves pages do not run the Worker.
   Known gaps needing the owner (free dashboard settings): www→apex Redirect Rule, Cloudflare Access on workers.dev previews.
5. **Booking and payments integrity**: `tests/booking.mjs`, `tests/fortknox.mjs`, `tests/cutoff.mjs`, `tests/paypal.mjs`
   (Stripe/PayPal mocks only). Duplicate payments never re-book; checkout only on a held slot; Origin required on POSTs.
6. **Chat assistant**: `tests/chat.mjs`, `tests/chat-assist.mjs`, `tests/chat-i18n.mjs` — 7 languages, no phone/e-mail to
   prospects, AI caps unchanged (`worker/booking/assist.ts`).
7. **Translation safety**: `scripts/i18n/lib.mjs` `sameStructure`/`safeSegment` (same tags and attributes; only aria-label,
   alt, title, placeholder may differ), JSON-LD and `#efc-i18n` escaping, phone/e-mail strings shipped only on `/xx/book-now/*`.
8. **Secrets hygiene** (public repo): no secret, token, ntfy topic, account id or competitor/marketplace name in the diff.

## Added 14 Dec 2026 (anomaly closure) — also verify
- Admin 2FA is mandatory in production: `tests/launch-switch.mjs` (36 checks) and `tests/env-prod.mjs` (9 checks, `--local`) enrol a TOTP like the owner does, never bypass it.
- `/fishing-guide-for-newbies` (6 languages + chat): no licence or live-bait amounts; only "not included, paid in cash at the marina".
- The guide's advertisement image no longer shows any first name ("PRACTICAL TIPS FROM OUR CAPTAINS"); check alt texts, JSON-LD and image metadata too.
- `_headers`: `https://www.fish-cabo.com/*` carries `X-Robots-Tag: noindex, follow` as a safety net until the owner's www→apex Redirect Rule is live; workers.dev previews are noindex.
- Performance changes (no visual change intended): review carousels and footer reveal armed by IntersectionObserver instead of at start-up; chat bubble placement measured after the frame (no forced reflow); extra image sizes `fleet-1600.webp`, `swoosh-400.webp`; desktop preload of the upright Barlow 700 face (hero badges, CLS). Confirm design and behaviour are identical.
- Translated `/xx/fishing-charters`: the two bottom buttons share a 380 px minimum width above 640 px (English unchanged).

## How to run
See each test file's header (local `wrangler dev`, fresh `--persist-to`, one suite at a time). Translation reviews:
`docs/i18n/reviews/REVIEW-<lang>.md`. Backup/restore: `docs/fort-knox/BACKUP-RESTORE.md`. Quota alerts:
`docs/fort-knox/QUOTA-ALERTS.md`.

## Deliverable
A list of findings P0–P3 with file:line and evidence, and a GO / NO GO recommendation. Report only; change nothing.
