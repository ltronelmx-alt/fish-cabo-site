# Agent 01 round 2: integration requests (files I do not own)

1. **/cabo-san-lucas-fishing-charters title (63 characters)**. Owner: agent 02, `src/data/original/cabo-san-lucas-fishing-charters.json` through content-edits.
   - Shorten the `<title>`, og:title and twitter:title to 60 characters or fewer, without "departing from Cabo San Lucas" wording.
   - Proposal: `Cabo San Lucas Fishing Charters from San José del Cabo` (54 characters).
2. **SEO-020**. Owner: coordinator, `worker/index.ts` (www → apex redirect).
   - Drop the trailing slash on the target path, except for `/`, so the redirect stays a single hop to the canonical URL.
3. **Legacy `Article` JSON-LD on the 36 imported Fishing Reports** (SEO-009, agent 02 entity scope).
   - If agent 02 agrees, the report template (`src/pages/fishing-reports/[slug].astro`, mine) can drop the imported Article block and emit the same BlogPosting graph as the new logs.
   - I did not do it this round: it changes entity data on 36 pages and needs agent 02's sign-off.
4. **`scripts/apply_content_edits.py`** (coordinator).
   - The idempotence check is `replace not in text`. It re-inserts an edit when a later edit has changed part of its replacement; this happens on the family page.
   - Suggested fix: skip an edit when the text already contains the result of applying all later edits of the same page to its `replace`.
   - Until then, after any re-run, check `git diff src/data/original/family-fishing-charters-san-jose-del-cabo.json`.
5. **After deploy** (coordinator):
   - IndexNow ping: `node scripts/indexnow.mjs --since 3b68ba8`. This covers the 10 boat pages, the 3 video pages, 2 reports and the sitemap.
   - Submit the sitemap in GSC and Bing once the owner has verified the site.
