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

## How to run
See each test file's header (local `wrangler dev`, fresh `--persist-to`, one suite at a time). Translation reviews:
`docs/i18n/reviews/REVIEW-<lang>.md`. Backup/restore: `docs/fort-knox/BACKUP-RESTORE.md`. Quota alerts:
`docs/fort-knox/QUOTA-ALERTS.md`.

## Deliverable
A list of findings P0–P3 with file:line and evidence, and a GO / NO GO recommendation. Report only; change nothing.
