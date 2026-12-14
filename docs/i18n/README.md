# Six languages — how it works and how to maintain it (EXOTIC International, 2026-12-13)

**One site, one source.** English is written and built exactly as before. After `astro build`, `scripts/postbuild.mjs`
runs `scripts/i18n/render.mjs`, which creates `/fr/ /de/ /zh/ /hi/ /ja/` from the built English pages:

- every visible text, title, meta description, `alt`/`title`/`aria-label` and JSON-LD text is replaced by its reviewed
  translation from `i18n/<lang>.json` (one entry per unique English sentence, keyed by a hash of the English text —
  header, footer and repeated sentences are translated once);
- internal links point to the same language; canonical is self-referencing; reciprocal `hreflang` (en, fr, de, zh-Hans,
  hi, ja) + `x-default` (English) on every page and in `sitemap.xml`; `og:locale` per language; JSON-LD keeps the single
  business entity (`#business`) and gets `inLanguage`;
- **a page is published in a language only if 100 % of its text is translated and structurally valid** (same HTML tags
  and links as English). Never a page mixing languages. A report card of a Fishing Log that is not translated yet is
  simply left out of translated listings; the English page is never affected;
- no automatic language redirect; the switcher (header + mobile menu) keeps the same page when it exists.

Client-side texts (booking flow, chat, forms) use `t()` (`src/lib/t.ts`) with the dictionary injected in each translated
page (`#efc-i18n`, from `i18n/js-strings.json`). Customer e-mails (deposit receipt, Wise instructions, payment request,
cancellation, release) are sent in the booking language (`worker/booking/i18n.ts`, `i18n/emails.json`); owner e-mails and
the owner's official confirmation stay in English. Stripe Checkout opens in fr/de/zh/ja (Hindi: Stripe "auto").

## Files
| File | Role |
|---|---|
| `i18n/GUIDE.md` | translation rules, glossary, native vocabulary, legal rules |
| `i18n/<lang>.json` | accepted translations (hash → text) |
| `i18n/legal-notices.json` | notice shown on translated legal pages (draft — lawyer validation pending) |
| `i18n/report.json` | last build: pages published per language, missing/broken segments |
| `scripts/i18n/extract.mjs` | inventory + missing words per language |
| `scripts/i18n/chunks.mjs` → `check-chunk.mjs` → `accept.mjs` | translation workflow (work files in `i18n/work/`, not deployed) |
| `scripts/i18n/emails.mjs`, `scripts/i18n/js-strings.mjs` | e-mail and JavaScript string inventories |

## New Fishing Log (weekly)
1. The English log is published exactly as today (Bing/IndexNow and Google automations unchanged).
2. Translation pass (Claude, on request or as a scheduled task once the owner authorises it): `npm run build:prod` →
   `node scripts/i18n/chunks.mjs <lang>` for each language → translate the few new segments → `check-chunk` →
   `accept` → commit. Facts, dates, species, weights and photos are never changed.
3. Until then the log exists in English only (no hreflang, absent from translated listings) — never half-translated.

## Checks
`node scripts/i18n/extract.mjs` (missing words per language) · `I18N_STRICT=1 npm run build:prod` (fails if any page is
incomplete) · `tests/i18n.mjs` (hreflang reciprocity, canonicals, lang, links, sitemap, switcher, no English left).
