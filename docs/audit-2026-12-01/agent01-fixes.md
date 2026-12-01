# Agent 01 — SEO — audit 360 fixes (2026-12-01)

Branch `wt/seo` (worktree `/home/claude/wt-seo`), base 7c3ff8b. Proofs: `/tmp/audit/fix-01/`
(`before.txt` / `after.txt` = crawl of the production build before/after, `proof-summary.txt`, `neardup.txt`,
`apply.log`, `alt-sheets/` = photos checked for ALT, `shots/` = screenshots 1440 px and 390 px, `lh-*.json` = Lighthouse,
generator scripts `scripts/gen_boats.py`, `scripts/gen_all.py`, crawler `scripts/check.py`).

Method: every text change to `src/data/original/*.json` is an entry of `src/data/content-edits.json` tagged
`"by": "agent01 audit 2026-12-01 (<ID>)"` (268 entries) applied with `python3 scripts/apply_content_edits.py`.
Facts used: only what the site already says or the brief validates. No boat name, captain name, exact price, competitor,
review, certification or catch figure was added. No existing H1 text and no existing canonical was changed (one exception
by design: the misspelled tag URL, see SEO-006). No URL removed.

Tests (production build `npm run build:prod`, exit 0, same single pre-existing lightningcss warning as before):
- `node scripts/check-reports.mjs` → 43 articles OK.
- `node tests/links-b4.mjs` (staging build) → 9/9 PASS (entry prices From $350 ×5 / From $600 untouched, 10 BOOK THIS BOAT links).
- `node tests/catalogue.mjs` → 11/12; the failing check "/book-now HTML: no dollar amount" fails identically on the
  baseline build (PriceScale on /book-now, file not owned by agent 01) — not a regression.
- `python3 scripts/verify-original.py`: **cannot run** — it needs the Squarespace export `/home/claude/export/`, absent from
  this environment. The edits are in content-edits.json, which is exactly what the verifier accepts.
- Crawl of dist (scripts/check.py): broken internal links 0 → 0; duplicate titles 2 → 0; duplicate meta 2 → 0;
  pages without exactly one H1 0 → 0; sitemap valid XML, 0 sitemap URL missing from build, 0 noindex URL in sitemap;
  canonicals of all 119 existing URLs unchanged except the misspelled tag page.
- Lighthouse 12 (local, prod build): SEO 100 / Accessibility 100 on /fishing-charter-cost-san-jose-del-cabo,
  /fishing-boats/38ft-flybridge, /marlin-fishing-cabo. No horizontal overflow on 10 pages × (1440, 390).

## Anomalies

| ID | Initial problem | Fix done | Files | Before → after (proof) | Status / blocker |
|---|---|---|---|---|---|
| SEO-001 | 10 boat pages thin (≈200–280 words), 0 H2, 2 inbound links each | 7 H2 sections per boat built from the boat's own page, boats.json, boat-showcase.json, zone/species pages and the calendar: who it suits, group size & what is aboard (+ public $ level), zones reachable (linked), seasonal targets (linked), how to book (link `/book-now?boat=<id>` + CHECK PRICE FOR THIS BOAT), 2-question FAQ, similar boats. Links to boats added from species, zone, family, deep-sea, charters pages | content-edits.json, original/fishing-boats/*.json (+ pages listed under CRO-008) | words (main) 185–266 → 522–684; H2 0 → 7; inbound 2 → 8–14 per boat; similarity (difflib on main text) max 0.54 → 0.55, mean 0.32 → 0.42 | **PARTIAL** — word count ≥ 600 reached on 1/10 (others 522–597) and similarity < 0.30 not reached: the original text of the pages is itself 0.35–0.57 similar and the shared section headings add to it; going further needs new owner facts per boat (equipment, photos captions, FAQ) |
| CRO-007 | "Contact Exotic Fish Cabo for current pricing…" on boat pages despite online booking | Same sentence place → "See your exact price and live availability online: check price for this boat" (link `/book-now?boat=boat-0N`, supported by book-now.astro `?boat=`) on the 7 pages that had a contact-for-price line | fishing-boats/*.json | `grep "Contact Exotic Fish Cabo for current pricing"` dist: 5 → 0; "confirm availability…quotation"/"…trip details": 2 → 0 | **FIXED** |
| SEO-002 | No page for the "price / cost" intent | New page `/fishing-charter-cost-san-jose-del-cabo` (OriginalPage renderer = native look; hero = authentic boat photo; H1 only on black): direct answer From $350 / From $600, 4 price drivers, $–$$$$ table of the 10 boats (public tiers), inclusions/exclusions, deposit + Stripe 6% / Apple Pay / Google Pay / Wise / cash balance / no ATM, Terms §10 weather rule, 9-question FAQ (+FAQPage & BreadcrumbList JSON-LD), SHOW MY PRICE CTAs. No exact per-boat price. In sitemap. Linked from 28 pages | src/pages/fishing-charter-cost-san-jose-del-cabo.astro, scripts/postbuild.mjs | page absent → 200, title 59, meta 156, 28 inbound links, Lighthouse SEO 100; screenshots `shots/after-*-cost*` | **FIXED** (menu link = integration request §1) |
| SEO-003 | 13 pages with skipped heading levels, 7 commercial pages without H2 | Levels changed, never the text: H4/H3 chapters → H2 (marlin, tuna, wahoo, roosterfish, dorado, iman, puerto-los-cabos, deep-sea ×2, gordo first block, videos list, reports listing), H4 under H2 → H3 (gordo, family, what-to-bring, calendar months), calendar FAQ H3 → H2; /fishing-charters bold pseudo-headings → H3; /contact departure line → H2; imported reports: automatic "no skipped level" pass in the report template (text unchanged) | content-edits.json, original/*.json, src/pages/fishing-reports/[slug].astro | pages with skips 32 → 1; indexable pages with 0 H2 20 → 2 (privacy, terms) | **FIXED** except /cabo-san-lucas-fishing-charters (agent 02 file → integration §3) |
| SEO-004 | "deep sea" cannibalisation; /deep-sea-fishing-cabo title 90 chars, meta 206, Cabo San Lucas framing | Roles split: /deep-sea-fishing-cabo = guide ("Deep Sea Fishing in Cabo: Species, Seasons & Spots Guide", meta guide + SJD departure); /deep-sea-fishing-charters = commercial ("Private Deep Sea Fishing Charters \| San José del Cabo", meta "price shown online"); reciprocal links + booking CTA; marlin title no longer "Deep Sea Sport Fishing Charters"; empty `<h4></h4>` removed | content-edits.json | title 90 → 56, meta 206 → 151; 2 cross-links | **FIXED** (H1 "…Cabo San Lucas – Marlin Capital…" kept by rule → owner decision) |
| SEO-005 | /cabo-fishing duplicate of home (same title/meta), canonical → / | URL kept (200), canonical to the homepage kept (home is the stronger page: 0.82 similarity, all internal links point to /), own title/meta so it is no longer a duplicate; stays out of the sitemap | content-edits.json | duplicate title/meta 1 pair → 0 | **FIXED** (no 301: brief forbids breaking the URL; a 301 remains an owner option) |
| SEO-006 | 22 tags + 2 categories indexable, thin/duplicate, "Rosterfish" typo | Study (no Search Console access, so no ranking data): tags hold 1–8 posts, 49–498 words of duplicated excerpts, case/variant duplicates ("wahoo" / "wahoo fishing" / "Wahoo fishing"…), and the same 11 tags are applied to unrelated reports (a mahi report tagged Marlin, Swordfish…) → no unique value. Decision: tags `noindex, follow`, still online, out of sitemap. Categories (23 and 18 posts) are the only complete list of each series → kept indexable, own title (≤ 60) / meta / short factual intro, added to the sitemap. Typo: tag renamed "Roosterfish fishing" in the 3 reports (front-matter + tag link); the old URL still answers (same list, noindex, canonical → corrected URL) | tag/[name].astro, category/[name].astro, 3 report .md, postbuild.mjs | indexable tags 22 → 0; "Rosterfish" in pages 4 → 0 (old URL alive) | **FIXED** |
| SEO-007 | Frozen Squarespace lastmod | postbuild: lastmod = latest of (original lastmod, last git commit of the page's source files, report date; newest report for /, /fishing-reports, categories); no git → original kept, never build time | scripts/postbuild.mjs | / 2026-08-13 → 2026-12-01 (edited today), /fishing-reports 2026-10-29 → 2026-11-30 (last log) | **FIXED** (dates follow commits: after merge they follow the merge commit) |
| SEO-008 | og:latitude/longitude of New York on 36 old reports | Report template rewrites those two tags to the marina 23.060275 / -109.670677 (md files untouched) | src/pages/fishing-reports/[slug].astro | pages with 40.72: 36 → 0 | **FIXED** |
| SEO-009 | Two JSON-LD templates, WebSite name, BreadcrumbList on 7 pages | New cost page carries FAQPage + BreadcrumbList; global templates not touched | — | — | **NOT-FIXED-by-rule** (agent 02 scope: Organization/LocalBusiness/brand) |
| SEO-010 | NAP not visible | — | — | — | **NOT-FIXED-by-rule** (agent 02: footer/address) |
| SEO-011 | E-E-A-T: no About, brand author | Logs keep "regional activity" wording, no source named | — | — | **NOT-FIXED-by-rule** (agent 02: About page, author) |
| SEO-012 | `alt=""` on fish/boat content photos (303 occurrences, 46 images) | 38 images described from the picture itself (contact sheets) in alt-fixes.json, applied by the existing fixAlt(); also on the 2 hero photos of /fishing-charters and /fishing-boats (fixAlt in those pages). Pixels untouched | alt-fixes.json, fishing-boats.astro, fishing-charters.astro | empty-alt `<img>` in main 184 → 43 (remaining: 6 decorative home PNG icons/logo + author avatar on 36 reports = decorative, alt="" correct) | **FIXED** |
| SEO-013 | Titles > 60 / meta > 160 or < 70 | Rewritten: home (64 → 58), deep-sea-cabo, marlin, 31ft & 37ft boats, 3 video pages, older archive; meta: marlin, deep-sea ×2, fishing-boats, what-to-bring, 31ft/37ft, 4 video pages, categories | content-edits.json, older.astro, category page | titles out of 30–60: 20 → 9; meta out of 70–160: 9 → 1 | **PARTIAL** — left: 6 report titles 61–63 + 1 report meta 291 (content folder = typos/og only → integration §4), can-tv-fishing-show-1 (do-not-touch page), /cabo-san-lucas (agent 02), /book-now (integration §2) |
| SEO-014 | Meta/H1 quality: "marina  Book Now !", "Get quote now!", marlin "Cabo San Lucas… all year round", tuna "Best season June-Nov", typos | Metas rewritten with site facts; "Stipe" → "Stripe" (2), alt "San Jode" → "San Jose", "Request a quote" meta removed | content-edits.json | listed strings in dist: 0 | **PARTIAL** — H1 typos (marlin lowercase/double space, roosterfish double space) kept by the H1 rule → owner decision |
| SEO-015 | Species pages short, no direct answer | Each species page: "Quick answer" first paragraph (season, place, departure — site facts), H2 structure, links to suited boats, zones, cost page, booking CTA | content-edits.json | marlin/tuna/wahoo/dorado/roosterfish: 0 H2 → 4–12 H2, +1 direct answer, +6–9 internal links | **PARTIAL** — ≥ 1 500 useful words not reached (needs new owner content) |
| SEO-016 | /fishing-reports/older duplicates title/meta of page 1 | Own title "Older Cabo Fishing Reports (Page 2) \| San José del Cabo" + meta; canonical (?offset URL) unchanged | older.astro | duplicate pair 1 → 0 | **FIXED** |
| SEO-017 | No IndexNow | Key file `public/d74706d7e26ba1d352181d85c748023c.txt` + `scripts/indexnow.mjs` (manual, `--dry-run`, `--since <ref>`, explicit URLs; no network call made by agent 01) | public/, scripts/indexnow.mjs | grep indexnow: 0 → key + script | **FIXED** (ping = coordinator after deploy, integration §5) |
| SEO-018 | SERP title rewrite observed | Titles/H1 consistency improved on /fishing-charters (meta), /tuna (meta); verification needs Search Console | — | — | **BLOCKED-access** (GSC) |
| SEO-019 | 3 Unsplash stock hero photos | Replaced by authentic site photos (references only): /puerto-los-cabos-fishing → boats docked at Puerto Los Cabos Marina (26ft super panga photo); /fishing-guide-for-newbies → young anglers with a marlin on a panga; /what-to-bring-fishing-cabo → bow of the 44ft flybridge at the marina. ALT added | content-edits.json, alt-fixes.json | pages referencing unsplash 3 → 0; screenshots shots/after-*puerto* | **FIXED** |
| SEO-020 | www → apex keeps trailing slash | — | — | — | **NOT-FIXED-by-rule** (worker/ not agent 01 scope → integration §5) |
| SEO-021 | Odd legacy report slugs | Not changed (risk > gain, as recommended) | — | — | Accepted |
| CRO-008 | No booking CTA inside content (species, logs, /contact, CSL) | Block "Ready to fish San José del Cabo? … CHECK DATES & PRICE" in 5 species pages, 6 zone pages, /puerto-los-cabos-fishing, deep-sea ×2, family; /contact "Prefer to book online?" H2 + CTA; every Fishing Report/Log ends with a booking box (CHECK DATES & PRICE + COMPARE OUR BOATS, `data-booking`, bookHref) | content-edits.json, [slug].astro | in-content `/book-now` links on marlin: 0 → 1+ CTA; logs: 0 → 1 box each (43 pages) | **FIXED** except /cabo-san-lucas (agent 02 → integration §3) |

## Internal SEO score (same grid as the 2026-12-01 audit; internal, not an official score)

| # | Criterion | Weight | Before | After | Why |
|---|---|---|---|---|---|
| A | Crawl & indexability | 15 | 13 | 14 | real lastmod, tags noindex, categories + cost page in sitemap; prod HTTP codes and SEO-020 still unverified |
| B | Architecture & internal links | 10 | 7 | 9 | boats 2 → 8–14 inbound, cost page 28; /cabo-fishing still orphan (canonical to home, by design) |
| C | On-page | 15 | 9 | 13 | skips 32 → 1, 0-H2 commercial pages → 0, content ALT fixed, duplicates 0; 9 titles still > 60 (rules/other owners) |
| D | Content & intent coverage | 20 | 10 | 14 | cost page, boat pages ×2.7, deep-sea roles split, direct answers; boat similarity and species depth targets not met |
| E | Structured data & local | 10 | 6 | 7 | og geo fixed, FAQ/Breadcrumb on new page; global JSON-LD/NAP = agent 02 |
| F | E-E-A-T | 10 | 5 | 5 | unchanged (About/author = agent 02) |
| G | Observed visibility | 15 | 5 | 5 | cannot be re-measured before re-indexing |
| H | Bing / IndexNow | 5 | 1 | 3 | key + script ready; first ping and Bing WMT verification pending |
| | **Total** | 100 | **56** | **70** | |

## Owner decisions (only he can answer)
1. /deep-sea-fishing-cabo keeps its H1 "Deep Sea Fishing Cabo San Lucas – Marlin Capital of the World!" and lists Santa Maria Canyon, Golden Gate, 1150 and San Jaime (Pacific side) as spots: are these really fished from Puerto Los Cabos? May the H1 and this list be rewritten around San José del Cabo?
2. May the H1 typos be corrected (marlin H1 lowercase "fishing in cabo" + double space; roosterfish H1 double space)? (H1s are frozen by rule.)
3. Amounts for extras (fishing license, live bait, fish cleaning) to publish on the cost page (CRO-006), or keep "confirmed before the trip".
4. Approve the shortened Fishing Log titles/description listed in agent01-integration.md §4.
5. The old 31ft/37ft meta descriptions claimed "tournament rigged" and "Quad 300HP engines" (not stated on the pages; removed). Re-add only if true.
6. For SEO-001/SEO-015 to reach the audit targets, real per-boat details (equipment list, photo captions, typical day) and own-trip observations per species are needed.
