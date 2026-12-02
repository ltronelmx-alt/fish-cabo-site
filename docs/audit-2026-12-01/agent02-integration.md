# Agent 02 (GEO) — integration requests for files I do not own

Branch `wt/geo`. Every code request below is in ONE tested patch:
`docs/audit-2026-12-01/agent02-integration.patch` (7 files, +32 −4). `git apply --check` passes on `wt/geo`.
Apply it **after** merging `wt/geo`, because it imports `src/lib/geo-ld.ts` and `src/data/entity.json`, which are new files on my branch.

How I tested it: I applied the patch, ran `npm run build` (OK), `node /tmp/audit/fix-02/scripts/ldscan.mjs dist`, `node tests/geo-entity.mjs` (ALL PASS) and the dist link crawl (0 broken), then reverted the patch.
Proof: `/tmp/audit/fix-02/ldscan-after-with-integration.json`, `/tmp/audit/fix-02/faqpage-check.txt`.

| JSON-LD (whole build) | before (7c3ff8b) | wt/geo only | wt/geo + patch |
|---|---|---|---|
| parse errors | 0 | 0 | 0 |
| WebSite names | "EXOTIC FISH CABO" ×84 | "EXOTIC FISH CABO" ×84, "Exotic Fish Cabo" ×2 | **"Exotic Fish Cabo" ×86** |
| LocalBusiness names | "Exotic Fish Cabo" ×84 | ×86 | **×93** (now also defined on the 7 BlogPosting pages that referenced it) |
| Organization "EXOTIC FISH CABO" (Article publisher) | ×36 | ×36 | **0** (publisher and author = `{"@id":"…/#business"}`) |
| FAQPage | 0 | 0 | **1** (24 questions, all of them match the visible text) |
| Review / AggregateRating | 0 | 0 | 0 |

## Requests to agent 01 (SEO): `src/lib/seo-fixes.ts`, `scripts/seo_fixes.py`, `src/pages/[...slug].astro`, `src/pages/fishing-reports/[slug].astro`, `src/content.config.ts`, `scripts/postbuild.mjs`

1. **`src/lib/seo-fixes.ts` › `fixHead()` › at the top of `.map((t) => {`, new rule F14 (GEO-004 / SEO-009 / GEO-014):**
   - Replace the original LocalBusiness block (it has `"@id":"https://fish-cabo.com/#business"` and no `@graph`) with `entityScript('business')`.
   - Replace the WebSite block with `entityScript('website')`. It gets `@id #website`, `name "Exotic Fish Cabo"` and `publisher → #business`.
   - In the 36 imported `Article` blocks, `"author":"EXOTIC FISH-CABO"` and `publisher {Organization "EXOTIC FISH CABO"}` become `{"@id":"https://fish-cabo.com/#business"}`.
   - `og:site_name` "EXOTIC FISH CABO" → "Exotic Fish Cabo".
   - Effects: geo is unified to 23.060275, -109.670677 (GEO-014), `foundingDate 2014` is added, and the Google Business Profile link that every footer already shows is added to `sameAs`. The `image` changes to an authentic photo with no boat name in its file name.
   - Add `import { entityScript } from './geo-ld';`.
   - The `!/"@graph"/` guard is required. Without it, the rule overwrites the BlogPosting graph, which now contains the business node (I caught this during testing).
2. **`scripts/seo_fixes.py` › `fix_head_tag()`: mirror of F14** so `verify-original.py` accepts it. It reads the same literal `src/data/entity.json` and uses `json.dumps(..., ensure_ascii=False, separators=(',', ':'))`, which gives the same bytes as `JSON.stringify`. Not run here, because the Squarespace export (`/home/claude/export`) is not in this environment. Coordinator: please run `python3 scripts/verify-original.py -q`.
3. **`src/pages/[...slug].astro`: FAQPage** on `/cabo-fishing-faq`, built at build time from the visible FAQ HTML (`faqPageLd()` in `src/lib/geo-ld.ts`: H4 = question, the text up to the next H3/H4 = answer). It is injected through Base's existing `head` slot. No change to Base.astro.
4. **`src/pages/fishing-reports/[slug].astro`:**
   - Add `businessLd()` as the first node of the BlogPosting `@graph`. Today the 7 new logs reference `#business` without defining it (SEO-009).
   - `og:site_name` → `${SITE.name}`.
5. **`src/content.config.ts:17`:** `author: z.string().default('EXOTIC FISH-CABO')` → `'Exotic Fish Cabo'` (the default for future logs only).
6. **`scripts/postbuild.mjs`:** add the 2 new pages to `sitemap.xml` with lastmod 2026-12-01, and add `existsSync` to the `node:fs` import. Verified: both URLs are in `dist/sitemap.xml` with the patch.
7. **Name, visible text, Fishing Reports (not in the patch: verbatim content, your call on the mechanism).**
   - `EXOTIC FISH-CABO` appears 261 times in 81 `src/content/fishing-reports/*.md` files. In the build it shows as `>EXOTIC FISH-CABO<` ×389 (the "Written by …" line and the author block of 43 reports).
   - Requested replacement: `Exotic Fish Cabo`, in both visible text and front-matter `author:`.
   - Leave the Squarespace author URL `?author=69113037595a20384a76acde` as it is.
   - The 36 imported reports also have `<meta content="EXOTIC FISH CABO" itemprop="publisher"/>` → `Exotic Fish Cabo` (an F14 extension, if you want it).
8. **GEO-006 (Fishing Logs, template only, no source named):** in the weekly log template (`scripts/build-reports.py` / the .md body pattern), split the body under two H2s: **"Regional conditions this week"** (the current regional observations, which keep the existing disclaimer) and **"On our boats this week"**. Fill the second section only when the owner provides real trip notes; otherwise leave it out. Never name or link the regional source. No change to existing published logs without the owner.
9. **Observation, `/gordo-banks-fishing` (your JSON):**
   - The page says San José del Cabo is "just 10 miles from the airport".
   - Frommer's gives 13 km (8 miles) from the airport to San José.
   - It also says "21 miles from the center of Cabo San Lucas"; the Los Cabos Corridor is about 30 km (19 miles).
   - My new pages use ≈30 km (19 miles) and 13 km. Consider aligning the wording ("about 8 miles" / "about 20 miles"), or leave it to the owner.

11. **GEO-011, `scripts/postbuild.mjs` (not in the patch):** the sitemap `<lastmod>` of `/fishing-reports` is still 2026-10-29 (from the original Squarespace sitemap), while the latest log is dated 2026-11-30. Set it to the newest report `date:` among `src/content/fishing-reports/*.md` (the same regex already used at line ~102).
12. **Founder's name, `/fishing-guide-for-newbies` (image alt, from `src/data/alt-fixes.json` or the original):** "practical tips from Captain Loïc" describes the cover of the owner's own book. It is not a captain-name violation, but the owner prefers neutral wording. Leave it until he decides (owner decision 1).

## Request to agent 03 (PERF/UX): `src/components/Header.astro`
10. **`src/components/Header.astro:15`:** `alt="EXOTIC FISH CABO"` → `alt={SITE.name}` (this renders "Exotic Fish Cabo" on all 121 pages). `SITE` is already imported. Included in the patch.

## Not requested (deliberately left)
- **"EXOTIC FISH CABO" in upper case in the Terms & Conditions** (5 legal sentences) and in the "CONTACT EXOTIC FISH CABO" call-to-action buttons (×3): it is the same name in capitals, not a variant. Legal text should not be edited without the owner.
- **`alternateName ["Fish Cabo", "Fish-Cabo"]`** stays in the entity. These are the forms used by Trustpilot and old listings, and keeping them helps match the entity.
