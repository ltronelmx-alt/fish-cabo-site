# Agent 01 — SEO, round 2 (2026-12-01)

Branch `wt/seo` (from 3b68ba8). Same grid as `/tmp/audit/agent01-seo.md`. The scores are internal, not official.
Proofs: `/tmp/audit/fix-01-r2/`. This folder holds `proof-summary.txt`, `before.json`/`after.json` (full crawls of the production builds), `neardup.txt`, `shots/` (390 and 1440 px), the build and test logs, and the scripts (`check.py`, `neardup.py`, `gen_boats_r2.py`).
Owner rules applied: the founder's first name is not published, no amounts are given for extras, the chat is not touched, no new distance figure is added, no H1 or URL is changed, nothing is deployed and nothing is pushed.

## Deliverable 1 — Why 68 and not 95 (gap table, state at 3b68ba8)

LA POLICE gave 68 without a breakdown per criterion. The breakdown below is my reconstruction. It matches their total and their stated reasons.

| # | Criterion | Weight | Score at 68 | Lost | Exact cause (file / page / count) | Fixable now without redesign? | Real blocker if not |
|---|---|---|---|---|---|---|---|
| A | Crawl & indexability | 15 | 14 | 1 | (1) Sitemap: 73 of 93 URLs had no `<image:image>`. These are every page created after the Squarespace export: all boats except the originals, species, zones, logs, cost, about. (2) /privacy-policy and /terms-conditions are indexable but missing from the sitemap. (3) SEO-020: www→apex keeps the trailing slash (`worker/index.ts`). (4) Production HTTP codes have not been measured. | (1) and (2) yes. (3) not in my files. | (3) worker file owned by the coordinator. (4) access: no shell to production. |
| B | Architecture & internal links | 10 | 9 | 1 | 184 generic "Read More/Read more" anchors on listings. The /cabo-fishing orphan is intentional (canonical to /). /fishing-reports/older is a false positive: it is linked as `/fishing-reports?offset=…` (`worker/index.ts:227`). There is no visible breadcrumb. The 3 thinnest video pages carry no contextual links. | Video links: yes. The rest: no. | Changing the anchor text and adding a visible breadcrumb change listing design and text (design rule). |
| C | On-page | 15 | 12 | 3 | 4 titles over 60 characters: /book-now 62 (frozen and test-pinned), can-tv-fishing-show-1 63 (do-not-touch page), /cabo-san-lucas-fishing-charters 63 (agent 02 file), redsnapper log 63. 1 meta of 291 characters (Sept 28 log). The front-matter already had in-range values, but the imported `originalHead` overrode them. Typos in the marlin and roosterfish H1s. 43 empty ALTs, all decorative. Screenshot file names ("Captura de pantalla…"). | Redsnapper title and Sept 28 meta: yes. | /book-now: frozen (coordinator, test). can-tv-1: owner rule. CSL: agent 02. H1: owner decision (H1 rule). Renaming image files changes the image URLs and the media-manifest keys, which is not "safe" without a pipeline change. |
| D | Content & intent | 20 | 13 | 7 | 9 of 10 boat pages under 600 words (536–594). Boat similarity: mean 0.42, max 0.56, because 49 words of booking paragraph and 6 H2 headings were identical on all 10 pages. 3 video pages are thin (71, 93, 140 words). Species pages are under 1,500 useful words. No exact prices. | Boats and videos: yes. | Species depth and the last similarity points need new facts per boat and per species (owner: real trip observations, equipment, photo captions). Exact prices: owner rule. The original owner paragraphs are themselves templated (≈0.35 similarity). |
| E | Structured data & local | 10 | 7 | 3 | BreadcrumbList on only 10 pages (cost, about, comparison, 7 logs). No entity on the boat pages. 36 imported logs still carry the legacy Squarespace `Article` JSON-LD. Phone number not visible. | Breadcrumb and boat entity: yes. | Legacy Article: agent 02's SEO-009/entity scope. Phone: owner decision (round 1: no phone added). |
| F | E-E-A-T | 10 | 6 | 4 | The About page exists without the founder's name. The log author is the brand, not a person. Logs say "regional activity, not verified Exotic Fish Cabo catches". No third-party review count. | No. | Owner: name or Person, own catch data, reviews (off-site). |
| G | Observed visibility | 15 | 5 | 10 | Absent on generic "cabo", "cabo san lucas", marlin, price, family and private queries (WebSearch, 2026-12-01). The new pages are not indexed yet. | No (code cannot fix it). | Time to recrawl, Search Console, backlinks and reviews (off-site, no budget). |
| H | Bing / IndexNow | 5 | 2 | 3 | IndexNow key ready but never pinged. No GSC or Bing verification visible. | No. | Access: deploy, then ping (coordinator), plus GSC/Bing accounts (owner). |
| | **Total** | 100 | **68** | 32 | | | |

The 32 lost points split into three groups:
- **Fixable now (code or text): about 7 points.** Sitemap images, breadcrumbs and boat entity, 2 out-of-range report heads, boat page length and similarity, thin video pages. All of them are done below.
- **Blocked by off-site work or time: about 13 points.** G 10 and H 3.
- **Blocked by owner information or a rule: about 12 points.** F 4, species depth and exact prices in D, H1 typos and frozen titles in C, and the phone in E.

## Deliverable 2 — Fixes done in round 2

| Item | Fix | Files | Before → after (production build, `proof-summary.txt`) |
|---|---|---|---|
| Boat pages (SEO-001) | The round-1 sections were rewritten per boat: 6 distinct H2 headings per boat, built from the boat's own specs. A new section per boat ("Smallest boat of the fleet", "Six guests at the best-value level", "Four engines and a fishing-first deck"…) compares the boat with the fleet using only on-site data: capacity, public $ tier, listed amenities and engines. One more boat-specific FAQ was added. The 49-word booking paragraph that was identical on 10 pages became one short boat-specific line; the deposit, payment and weather details stay on the cost page. The R1, R2 and R4 corrections (toilets, FAQ answers) are kept. | content-edits.json (10 entries rewritten), original/fishing-boats/*.json | Words (main): 536–695 → **614–840; 10/10 ≥ 600**. Similarity (difflib): mean **0.42 → 0.31**, max **0.56 → 0.44**, min 0.26 → 0.18 |
| Thin video pages | Added a contextual H2 and paragraph, using site facts only (roosterfish season, catch-and-release, private charters from Puerto Los Cabos), with links to the species guide, calendar, boats, cost page and /book-now. can-tv-fishing-show-1 is not touched. | content-edits.json (+3), 3 original/cabo-fishing-videos/v/*.json | Words 71 / 93 / 140 → **160 / 182 / 203**; internal links +5 each; 0 heading skip |
| Imported report heads (SEO-013) | When an imported `originalHead` title is over 60 characters, or its description is outside 70–160, the in-range front-matter value already reviewed (`seoTitle` / `description`) is used for title, og: and twitter:. All other heads are unchanged. | src/pages/fishing-reports/[slug].astro | Redsnapper title 63 → **56**. Sept 28 meta 291 → **151**. Out-of-range metas 1 → **0** |
| Image sitemap | Each sitemap URL without an image entry now gets the authentic photos it shows in `<main>` (local file, non-empty ALT) plus its og:image. Every file is checked to exist. | scripts/postbuild.mjs | URLs with images: 20/93 → **95/95**; image entries 101 → **252**; missing files 0 |
| Sitemap completeness | /privacy-policy and /terms-conditions are now listed. | scripts/postbuild.mjs | Indexable pages not in the sitemap: 4 → **2** (/cabo-fishing is canonical to /; /older is listed as `?offset`) |
| BreadcrumbList (JSON-LD only) | Added to every indexable, self-canonical page that had none: Home › section › page H1. Nothing visible changes. | scripts/postbuild.mjs | Pages with a BreadcrumbList: 10 → **94**; duplicates 0 |
| Boat entity | `Service` JSON-LD on the 10 boat pages: name, serviceType, description (= meta), image (= og:image), provider `#business`, areaServed. **No price, offer or rating.** | scripts/postbuild.mjs | 0 → **10** pages; JSON-LD parse errors across 309 blocks: **0** |
| Staging parity | The JSON-LD injection ignores the global staging `noindex`, so the staging and production builds carry the same data. | scripts/postbuild.mjs | Staging build: same counts (84 / 10) |

Checked and left unchanged:
- 404: served with status 404 by the worker.
- 11 redirects: all have existing targets, and no internal link points to a redirect.
- 0 broken links, 0 duplicate titles or metas, 0 heading skips.
- 43 empty ALTs: icons, logo and avatar, all decorative.
- hreflang: not applicable (English only).

Tests:
- `npm run build:prod`: OK.
- `npm run build` (staging): OK.
- `verify-original.py`: OK.
- `check-reports`: 43 OK.
- `report-lock`: ALL PASS.
- `links-b4`: 9/9.
- `geo-entity`: ALL PASS.
- `catalogue`: 11/12. The one failure ("/book-now HTML: no dollar amount") is identical in the reference.
- Not run: tests that need port 8787 (rule).

Screenshots: `shots/boat30-*`, `boat37-*`, `video-chloe-*`. The new sections use the native section style, and the first screen is unchanged.

Note for the coordinator: `scripts/apply_content_edits.py` is not idempotent for `family-fishing-charters-san-jose-del-cabo`. Re-running it re-inserts the R2-corrected paragraph, because a later edit changed the text the idempotence check looks for. I reverted that side effect, so the file is unchanged in my commit. Re-check it after the merge.

## Re-score (same grid, honest)

| # | Criterion | Weight | Initial | Police (68) | Round 2 | Why (not higher) |
|---|---|---|---|---|---|---|
| A | Crawl & indexability | 15 | 13 | 14 | **15** | Image sitemap complete, all indexable URLs listed. SEO-020 is a cosmetic one-hop redirect (integration) |
| B | Architecture & links | 10 | 7 | 9 | **9** | Generic "Read More" anchors and no visible breadcrumb (design rule) |
| C | On-page | 15 | 9 | 12 | **13** | 3 titles over 60 are blocked (frozen /book-now, do-not-touch can-tv-1, CSL = agent 02). H1 typos (rule). Screenshot file names |
| D | Content & intent | 20 | 10 | 13 | **15** | Boat pages 10/10 ≥ 600 words but similarity 0.31, not < 0.30. Species pages under 1,500 words. No exact prices (owner) |
| E | Structured data & local | 10 | 6 | 7 | **8** | 36 legacy `Article` blocks (agent 02 scope), phone not visible (owner) |
| F | E-E-A-T | 10 | 5 | 6 | **6** | Founder unnamed, brand author, unverified-catch disclaimer, no review count (owner) |
| G | Observed visibility | 15 | 5 | 5 | **5** | Cannot be re-measured before re-indexing |
| H | Bing / IndexNow | 5 | 1 | 2 | **2** | Ping after deploy, GSC/Bing verification (access) |
| | **Total** | 100 | **56** | **68** | **73** | The remaining 27 points: G+H 13 (time and access), F 4 + parts of C, D, E ≈ 10 (owner information or rules), B/C/D ≈ 4 (design rule and owner-copy similarity) |

## Owner decisions (information only he has)
1. For each boat, real details to reach similarity under 0.30: equipment list, photo captions, typical day. For each species, own-trip observations (SEO-001 / SEO-015).
2. Whether the phone number may be shown in the footer and on /contact.
3. Correcting the H1 typos (marlin, roosterfish).
4. Whether the founder's name or a person author may be used for the logs (E-E-A-T). Currently no name, per the 2026-12-01 instruction.
5. Google Search Console and Bing Webmaster verification, needed for G and H.
