# Agent 02 (GEO): audit 2026-12-01 fixes report

Branch `wt/geo` (from 7c3ff8b). Proofs: `/tmp/audit/fix-02/`. Integration requests: `agent02-integration.md` and a tested patch, `agent02-integration.patch`.
Test of my area: `npm run build && node tests/geo-entity.mjs` → **36/36 PASS** (`/tmp/audit/fix-02/geo-entity-test.txt`).

## What changed (files I own)
| File | Change |
|---|---|
| `src/data/site.ts` | Entity fields: `id`, `websiteId`, `alternateName`, `foundingDate 2014`, `address` (the one already published in the JSON-LD), `departureMarina`. Footer links: "About Exotic Fish Cabo" and "San José del Cabo vs Cabo San Lucas". |
| `src/data/entity.json` (new) | The ONE LocalBusiness + WebSite entity as literal JSON. The build and the verifier mirror emit identical bytes from it. |
| `src/lib/geo-ld.ts` (new) | `businessLd`, `websiteLd`, `entityScript`, `webPageLd`, `breadcrumbLd`, `faqPageLd` (built from the visible FAQ text), `graph`. |
| `src/pages/about-exotic-fish-cabo.astro` (new) | About page (GEO-003 / SEO-011). |
| `src/pages/san-jose-del-cabo-vs-cabo-san-lucas-fishing.astro` (new) | Direct-answer comparison page (GEO-007). |
| `src/components/Footer.astro` | Visible address in `<address>` (SEO-010). No phone or email. |
| `src/data/content-edits.json` + `scripts/apply_content_edits.py` → `cabo-fishing-faq.json`, `cabo-san-lucas-fishing-charters.json` | 7 entries: GEO-009 rewrite, 4 new FAQ Q&As, a seasons list, the Cabo San Lucas direct answer and links. Applied once; a second run changes nothing. |
| `public/llms.txt` (new) | Short factual index, no prices. |
| `tests/geo-entity.mjs` (new) | Static test: JSON-LD parses, no Review/AggregateRating, new pages' title/meta/canonical/H1/Base/footer links, FAQ answers, footer address, llms.txt. |

Both new pages are rendered with the site's own `Base.astro` + `OriginalPage.astro`, so they look identical to the original pages:
- Black hero with **only the H1**, then a sand section with cards from the H3/H4 headings, then the standard buttons.
- Each hero uses an existing authentic photo, referenced and not modified: the striped marlin on a panga, and a boat running offshore (the hero photo of /gordo-banks-fishing).
- Each page has a unique title (53 and 52 characters), a meta description (155/159), a self canonical, og/twitter tags, and an `@graph` (business + website + AboutPage or WebPage + BreadcrumbList).
- Screenshots at 1440 and 390 px: `_about-exotic-fish-cabo-*.png`, `_san-jose-del-cabo-vs-cabo-san-lucas-fishing-*.png`, `_cabo-fishing-faq-*.png`, `_cabo-san-lucas-fishing-charters-*.png`, `footer-1440-crop.png`. Horizontal overflow 0, console errors 0 (`shots.txt`).

## Measurements (before = 7c3ff8b, staging build)
| Measure | Before | wt/geo | wt/geo + integration patch |
|---|---|---|---|
| Pages | 119 | 121 | 121 |
| JSON-LD blocks / parse errors | 211 / 0 | 213 / 0 | 214 / 0 |
| Entity names in JSON-LD | LocalBusiness "Exotic Fish Cabo" ×84, WebSite "EXOTIC FISH CABO" ×84, Organization "EXOTIC FISH CABO" ×36 | + "Exotic Fish Cabo" ×2 (new pages) | **only "Exotic Fish Cabo"**: LocalBusiness ×93, WebSite ×86, 0 Organization variants |
| FAQPage | 0 | 0 | 1 (24 Q&As, 0 mismatches with the visible text) |
| Review/AggregateRating | 0 | 0 | 0 |
| Visible "Exotic Fish Cabo" | 658 | 792 | 792 (+121 header alts) |
| Visible "EXOTIC FISH-CABO" (report author lines) | 425 | 425 | 425 → integration item 7 (agent 01 content) |
| Broken internal links (dist crawl, 9,132 links) | — | **0** | 0 |
| robots.txt (`build:prod`) | `User-agent: * / Allow: /` + Sitemap | identical (not modified) | identical |

Files: `ldscan-before.json`, `ldscan-after-branch-only.json`, `ldscan-after-with-integration.json`, `faqpage-check.txt`, `links-after.txt`, `robots-prod-build.txt`.

## Other static tests (no wrangler)
- `links-b4` 9/9.
- `catalogue` 11/12 and `launch-switch` (1 FAIL): **the same failures occur on the baseline 7c3ff8b** (temporary worktree, same build), so they are pre-existing and not caused by this branch (`static-tests.txt`).
- `env-prod` was stopped: it starts `wrangler dev`, which the brief forbids. The coordinator runs it.

## Anomalies
| ID | Initial problem | Fix done | Files | Proof | Test | Status | Blocker |
|---|---|---|---|---|---|---|---|
| GEO-001 | fish-cabo.com absent from strategic searches | Free presence plan (GBP, Bing Places, Apple Business Connect, Tripadvisor/Yelp/Trustpilot claims, official tourism directories, monthly measurement). Citable pages added (About, comparison, FAQ answers, llms.txt). | `free-presence-plan.md` | — | — | PARTIAL | BLOCKED-owner: only the owner can claim listings and collect reviews; visibility can only be measured after indexing |
| GEO-002 | Captain names on 2 video pages | Already fixed by lot 1 (coordinator). Checked: no "Captain [Name]" in visible text. The only hit is "Captain Loïc" in the book-cover alt on /fishing-guide-for-newbies (owner's name, not a captain-name violation) | — | `captain-names-after.txt` | grep | FIXED (lot 1) | founder-name wording → owner decision 1 |
| GEO-003 | Founder expertise invisible (1 page) | New page **/about-exotic-fish-cabo**: in business since 2014, founder with 10+ years as a fishing guide in Baja California, boat built from a bare hull, 10 private boats (23 ft panga to 44 ft flybridge, up to 10 guests), how a trip works, policies. AboutPage + business schema. Linked in the footer on all 121 pages and from the comparison page. No founder name, no Person node (a Person without a name would be invented data). | about page, site.ts, geo-ld.ts | screenshots; test | PASS | PARTIAL | founder name / Person: owner decision 1 |
| GEO-004 | 4–5 forms of the business name | Name "Exotic Fish Cabo" in site.ts, entity.json, footer, new pages. Patch: WebSite, Article publisher/author, og:site_name, header logo alt. Remaining visible "EXOTIC FISH-CABO" in reports → integration 7. Off-site names (Trustpilot "Fish Cabo", Tripadvisor long name) → plan §0, §4, §5. | site.ts, entity.json, Footer, patch | ldscan before/after | PASS | FIXED in JSON-LD with the patch; PARTIAL in visible report text | agent 01 (reports), owner (third-party profiles) |
| GEO-005 | Trustpilot: 0 reviews, score 0.0 | Options A/B in plan §5 (free invitations to all customers, or do not link it). Nothing published by me. | plan | — | — | BLOCKED-owner | owner |
| GEO-006 | Logs: "regional" and "own trips" mixed, source unnamed | Request for a template split, "Regional conditions this week" / "On our boats this week" (the second only with real trip notes). The source stays unnamed (rule). About page states "written from our own trips and from regional fishing conditions". | integration 8 | — | — | PARTIAL | agent 01 template; naming the source = NOT-FIXED-by-rule |
| GEO-007 | No direct answer "SJD or CSL?" | New page **/san-jose-del-cabo-vs-cabo-san-lucas-fishing**: short answer first, 6 fact cards (≈30 km / 19 mi between the towns, ≈half-hour drive, Gordo Banks 10 mi / under 1 h, Iman Bank 13–15 mi / about 1 h, airport 13 km vs 48 km, 6:30 AM, 6 or 8 h), "What we do not claim" (no catch-rate comparison), last reviewed date. Linked from the FAQ, /cabo-san-lucas-fishing-charters, the About page and the footer. | new page, 2 content edits | screenshots; test | PASS | FIXED | — |
| GEO-008 | Key answers without numbers | FAQ +4 Q&As: SJD vs CSL; booking ≥24 h + deposit methods + cash balance + no ATM; bad weather (Terms §10 wording); distance to the grounds. The seasons-by-period list (copied verbatim from the calendar's "Seasons at a Glance") is added to "How does fishing change…". "Can kids come?" was already answered directly ("Yes! We welcome families, children…"), so no duplicate. | content-edits (FAQ) | test | PASS | FIXED | — |
| GEO-009 | "as required by law" (20% of tournament winnings to the crew), unsourced | No law found (web search 2026-12-01). Rewritten as: "Under our tournament arrangements, 20% of any winnings is paid to the crew; this is our own tournament policy." The owner's commercial condition is kept; only the legal claim is removed. | content-edits (FAQ) | test "no required by law" | PASS | FIXED | owner to confirm wording (decision 3) |
| GEO-010 | Production robots and Cloudflare AI settings not verifiable | `build:prod` robots.txt unchanged: `User-agent: * Allow: /` + Sitemap; no X-Robots-Tag except /admin, /book-now/*, /deploy-info.json. No public/robots.txt created (postbuild writes it). Owner checklist below. | — | `robots-prod-build.txt` | — | BLOCKED-access | Cloudflare dashboard (owner) |
| GEO-011 | /fishing-reports lastmod stale | Request: lastmod = newest log. The new pages enter the sitemap with lastmod 2026-12-01 (patch). The comparison page shows "Last reviewed". | integration 6, 11 | — | — | PARTIAL | agent 01 (postbuild) |
| GEO-012 | No FAQPage, foundingDate, GBP in sameAs, founder, Service | Patch: FAQPage (from visible text), foundingDate 2014, GBP link in sameAs. Not added: founder (no name), Service/Offer (would need prices beyond the "From" leads; low value), openingHours (not validated). | entity.json, geo-ld.ts, patch | faqpage-check | PASS | PARTIAL | founder = owner decision 1 |
| GEO-013 | No llms.txt | `public/llms.txt`: entity, key facts, 15 links, no prices. Honest note: no major engine has said it uses llms.txt; low value, zero risk. (The local test server sends it as octet-stream; Cloudflare static assets serve .txt as text/plain.) | public/llms.txt | test | PASS | FIXED | — |
| GEO-014 | Two geo values (≈25 m apart) | Entity uses site.ts 23.060275, -109.670677 (the directions link and the brief's marina GPS) | entity.json, patch | ldscan | PASS | FIXED with patch | — |
| SEO-009 | Two Article formats, WebSite without @id or with another name, #business referenced but undefined on BlogPosting pages | One entity; WebSite @id + publisher; Articles → @id; BlogPosting graph now defines #business; BreadcrumbList on the 2 new pages. Not unified: 36 legacy `Article` stay `Article` (converting to BlogPosting changes verbatim heads; agent 01's call). | patch | ldscan with patch | PASS | PARTIAL (entity FIXED) | agent 01 |
| SEO-010 | Address not visible | Footer on all 121 pages: Puerto Los Cabos Marina / Bd Tiburón, La Playa, 23403 / San José del Cabo, Baja California Sur / Mexico, in `<address>`, identical to the JSON-LD. Phone not added (rule: only where already shown). | Footer.astro, site.ts | footer-1440-crop.png; test | PASS | FIXED (address) | phone visibility = owner decision 4 |
| SEO-011 | No About page, author = brand variant | About page live. Author Person and a named source are not possible without the owner (name) or under the rules (source). | about page | test | PASS | PARTIAL | owner decision 1 |

## Cloudflare AI-crawler check (GEO-010): what the owner must look at
Dashboard → domain fish-cabo.com:
1. **Security → Bots**: note whether "Bot Fight Mode" is on, and whether **"Block AI bots"** (or "AI Scrapers and Crawlers") is on. If it is on, AI search and citation bots get a 403 even though robots.txt allows them.
2. **AI Crawl Control** (formerly "AI Audit"): the list of crawlers (GPTBot, ClaudeBot, PerplexityBot, OAI-SearchBot, Google-Extended…) and whether each is Allowed or Blocked, plus the request counts over the last 30 days.
3. **"Manage robots.txt" / "Instruct AI bot traffic with robots.txt" (managed robots.txt)**: if this is on, Cloudflare adds its own rules to the site's robots.txt. Open https://fish-cabo.com/robots.txt and compare it with the build version: `User-agent: *` / `Allow: /` / `Sitemap: https://fish-cabo.com/sitemap.xml`.
4. Take 3 screenshots and send them to the coordinator.

The recommended choice is the owner's:
- Either keep everything open (today's behaviour in the code).
- Or block only the *training* crawlers (GPTBot, ClaudeBot, CCBot, Google-Extended, Applebot-Extended) and leave the *search and citation* crawlers open (OAI-SearchBot, ChatGPT-User, PerplexityBot, Claude-SearchBot, Claude-User, Bingbot, Googlebot).

## Internal GEO score (same grid as the original audit)
| Axis | Before | wt/geo only | wt/geo + patch | Why |
|---|---|---|---|---|
| A. Crawler access & technical legibility (15) | 12 | 12 | 12 | robots and HTML unchanged; llms.txt added (no proven effect); Cloudflare still unverified |
| B. Entity data (15) | 9 | 10 | 13 | one name, WebSite→#business, foundingDate, FAQPage, unified geo; no founder/Service |
| C. Citable content (20) | 13 | 17 | 17 | comparison page with 6 numbered facts, 4 direct FAQ answers, seasons list |
| D. Expertise, authorship, freshness, provenance (15) | 7 | 10 | 10 | About page with real experience, dated comparison page; no named author; source unnamed by rule |
| E. Reputation & external mentions (20) | 5 | 5 | 5 | plan only, nothing changes before the owner acts |
| F. Observed visibility (15) | 1 | 1 | 1 | not measurable before deployment and indexing |
| **Total** | **47** | **55** | **58** | an internal score, not an official one; LA POLICE had recalculated the original to 51 |

## Genuine owner decisions (information only he has)
1. **Founder name:** may the About page say "Loïc, founder" (enables a Person/author schema and an author on the Fishing Logs)? Today it uses neutral wording. Related: the "Captain Loïc" book-cover alt on /fishing-guide-for-newbies.
2. **Profiles:** are Facebook /pechemexique, X /pechemexique, Threads, Instagram and YouTube all his and active? (They are kept in `sameAs` exactly as he published them on Squarespace.)
3. **Tournament 20% for the crew:** confirm the new wording ("our own tournament policy"), or give the legal text if one exists.
4. **Phone in the footer:** show it visibly (NAP), or keep it only in the structured data? Not added, per the brief.
5. **Cloudflare:** the 3 checks above, and the choice "everything open" vs "block training crawlers only".
6. **Trustpilot:** option A (invite all customers) or B (leave it unlinked).
