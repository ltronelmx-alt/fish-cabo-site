# Agent 02 (GEO), round 2: integration requests for files I do not own

Branch `wt/geo`, based on 3b68ba8. Each request below is exact. Request 1 is in a tested patch; requests 2 to 5 are `content-edits.json` entries or one-line edits.
Proofs are in `/tmp/audit/fix-02-r2/`.

## 1. Agent 01: Fishing Log template (GEO-006) and the publisher name in the imported heads (GEO-004)
Patch: `docs/audit-2026-12-01/agent02-r2-integration.patch`. It touches 2 files: `src/content.config.ts` and `src/pages/fishing-reports/[slug].astro`. `git apply --check` passes on `wt/geo`.

What the patch does:
- **`fixPub`** (in `[slug].astro`): in the 36 imported report heads, `<meta content="EXOTIC FISH CABO" itemprop="publisher"/>` becomes `content="Exotic Fish Cabo"` (`SITE.name`). Measured with the patch: 36 → **0**.
- **Scope line** on every Markdown weekly Fishing Log (category "San Jose del Cabo Fishing Log"). It sits above the body, as a plain paragraph in the existing style:
  `Regional conditions this week. This log is written from regional fishing conditions around San José del Cabo.`
  - The source is never named.
  - No published fact changes, and the existing disclaimer stays.
- **Optional front-matter `ourTrips`** (plain text, paragraphs separated by a blank line). When the owner writes trip notes, an `<h2>On our boats this week</h2>` section follows the body, and the scope line adds "and from our own trips". When the field is empty, nothing is shown, so nothing is invented.
- Not covered: the 14 imported HTML-format logs. Their "Written by" line is inside the verbatim HTML.

How I tested it:
1. Applied the patch and built.
2. The scope line appears on the Markdown logs. Publisher variants: 0.
3. I added a temporary `ourTrips` note to the 23–29 November log and built again. The H2 and paragraphs rendered, and `&` and `<` were escaped.
4. I restored the log and reverted the patch (see `build-patch.log`).

## 2. Agent 01: `/gordo-banks-fishing` heading in another form of the name (GEO-004). Append to `src/data/content-edits.json`
```json
{"page": "gordo-banks-fishing", "find": "<h2><strong>Why Choose EXOTIC FISH CABO</strong></h2>", "replace": "<h2><strong>Why Choose Exotic Fish Cabo</strong></h2>", "note": "2026-12-01 GEO round 2 (agent 02): official name; headings are CSS-uppercase, so there is no visual change"}
```
The anchor is unique (1 match). `h1–h4` have `text-transform: uppercase` (`src/styles/global.css:60`), so the page looks the same.

## 3. Agent 01: `/fishing-calendar` short answer first and review date (GEO-008, GEO-011). Append to `src/data/content-edits.json`
The text below only repeats the page's own "Seasons at a Glance" table and the FAQ sentence "Fishing opportunities are available throughout the year".
```json
{"page": "fishing-calendar", "find": "<h2>San José del Cabo Fishing Seasons at a Glance</h2>", "replace": "<p><strong>Short answer: fishing is possible all year in San José del Cabo, and the best time depends on the species. Typical patterns: striped marlin, yellowfin tuna, snapper and grouper from January to March; roosterfish, marlin, dorado and wahoo from April to June; blue and black marlin, yellowfin tuna and dorado from July to September; yellowfin tuna, marlin, wahoo and dorado from October to December. No catch is guaranteed.</strong></p><h2>San José del Cabo Fishing Seasons at a Glance</h2>", "note": "2026-12-01 GEO round 2 (agent 02): answer-first summary from the page's own seasons table"},
{"page": "fishing-calendar", "find": "<p>Fishing opportunities vary with seasonal conditions, water temperature, bait availability, and weather. This calendar is a general guide, not a guarantee of catches.</p>", "replace": "<p>Fishing opportunities vary with seasonal conditions, water temperature, bait availability, and weather. This calendar is a general guide, not a guarantee of catches.</p><p><em>Last reviewed: <time datetime=\"2026-12-01\">December 1, 2026</time>.</em></p>", "note": "2026-12-01 GEO round 2 (agent 02): visible review date"}
```
Both anchors are unique (1 match each).

## 4. Agent 01: `/fishing-charter-cost-san-jose-del-cabo` review date (GEO-011)
`src/pages/fishing-charter-cost-san-jose-del-cabo.astro`, the last line of `body`:
- anchor (1 match): ``<p><a href="${book}">SHOW MY PRICE</a></p>`;``
- replacement: ``<p><a href="${book}">SHOW MY PRICE</a></p>\n<p><em>Last reviewed: <time datetime="2026-12-01">December 1, 2026</time>.</em></p>`;``

The page already opens with "Short answer:". Nothing else is needed for answer-first.

## 5. Coordinator: `scripts/apply_content_edits.py` is not idempotent at 3b68ba8 (warning)
I ran `python3 scripts/apply_content_edits.py` on `wt/geo` at 3b68ba8, before my entries were added. It **re-applied 3 older entries on top of text that a later entry had already changed**, which duplicated content:
- `family-fishing-charters-san-jose-del-cabo.json`: the paragraph "Boats often chosen by families…" was inserted a second time, with the old "onboard toilet" wording.
- `fishing-boats/23ft-panga.json`: all the round-1 sections were inserted a second time.
- `fishing-boats/26ft-super-panga.json`: same.

Cause: the idempotency guard (`replace not in o`) fails once a later edit rewrites part of an earlier `replace`.

I reverted those 3 files with `git checkout`. My commit changes only `cabo-fishing-faq.json` and `cabo-san-lucas-fishing-charters.json`, and I checked with a character diff that only my 3 insertions changed. When you apply the merged edits, check `git diff --stat src/data/original` for unexpected files.

## Not requested (on purpose)
- **"CONTACT EXOTIC FISH CABO"** ×3 (FAQ, home, /cabo-fishing): these are link labels in bold capitals next to "EXPLORE OUR FISHING BOATS". The capitals are typed into the text, not set by CSS, so lowercasing them would change how they look (visual identity). It is the same name in capitals, not another form of it.
- **"EXOTIC FISH CABO" in the Terms & Conditions and the Privacy Policy** (40 occurrences: Terms 34, Privacy 6): legal text is not edited without the owner.
