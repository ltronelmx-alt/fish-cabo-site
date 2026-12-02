# SEO parity pass: the competitor vs fish-cabo.com (2026-12-02)

Scope: a fast pass. The previous audit is reused from `docs/audit-2026-12-01/agent01-*.md`. "The competitor" means the San José del Cabo charter site named in the internal brief. Its name and domain are kept out of every site file on purpose.

## 1. Facts about the competitor (source: its pages, fetched 2026-12-02)

Source A is the competitor homepage. Source B is the competitor's "deep sea fishing San José del Cabo" page. The sitemap and the other URLs were blocked by the fetch allowlist, and a site search returned only marketplace pages. The counts below therefore come from the links on A, not from the sitemap.

| # | Fact | Source |
|---|------|--------|
| 1 | Homepage title pattern: exact-match keyword "Fishing Charters San Jose del Cabo", then the brand. The meta description gives the boat count, the marina, a lead price with its duration, and a Tripadvisor rating. | A |
| 2 | The homepage has 18 H2s: awards, fleet comparison, inclusions/extras, "what's biting now", reviews, captains, FAQ, how it works, species, guides. | A |
| 3 | Captain profiles are one of its topics. This does not apply to us: the owner's choice is no individual profiles (Bible rule). | A |
| 4 | It has about 75 internal URLs linked from the homepage nav, footer and body. | A |
| 5 | Topic clusters on its site that we do not have as pages: half-day/PM trips, inshore fishing, shore fishing, fly fishing, deep sea vs inshore, shared vs private, fishing license, vacuum-sealed fish / catch & cook / keep your catch, best fish to eat, bait guide, how captains find fish, fishing techniques, fishing spots (top spots, Punta Gorda, near hotels), best time to fish, weather forecast, safety on board, "is it safe to book online", cancellation policy page, whale watching, yacht charter, private transportation, Spanish page, blog. | A |
| 6 | Species split into separate pages: blue marlin, striped marlin, sailfish, plus marlin, tuna, mahi-mahi, roosterfish and wahoo. Each one includes "san jose del cabo" in its URL. | A |
| 7 | It has one URL per boat, with the boat name, length and "fishing-charter-san-jose-del-cabo" in the slug (7 linked). | A |
| 8 | It posts a dated fish report every 5–6 days (4 in Nov 13–29, 2026). | A |
| 9 | Its "deep sea fishing" page has the title "Deep Sea Fishing San José del Cabo \| Marlin, Tuna & More" and about 900–1,100 words of body text. It has a FAQ block and a "More guides" block of 6 contextual links (species, Gordo Banks, fleet, prices, deep sea vs inshore). | B |
| 10 | The boat booking buttons on its deep sea page go to an external booking domain. | B |

## 2. Our side (dist after `npm run build`, src/data/original)

- dist/sitemap.xml lists 97 URLs: about 47 site pages, plus 45 fishing reports and 6 video pages.
- We already cover these topics: species (marlin, tuna, dorado, wahoo, roosterfish), spots (Gordo Banks, Iman Bank, La Fortuna, El 25, Vinorama, San Luis), Puerto Los Cabos Marina, family charters, beginners guide, what to bring, cost, SJD vs CSL, FAQ, calendar, tournaments, 10 boat pages, and weekly logs.
- Before this pass, these pages had weak internal links from page bodies (`<main>` links from other pages): /cabo-fishing-tournaments 0, /fishing-guide-for-newbies 1 (and 0 outgoing), /san-jose-del-cabo-vs-cabo-san-lucas-fishing 3, /what-to-bring-fishing-cabo 5, /puerto-los-cabos-fishing 5.
- Weak heads: privacy ("Learn More & Protect Your Data") and terms ("Learn, Agree, Dive Today") had placeholder titles. The wahoo title had no location. The homepage meta description was promotional ("premier", no marina, no boat count). Six boat-page metas were hype ("Indulge in luxury", "epic battles", "Book now!") and did not state the departure facts.

## 3. Applied (src/data/content-edits.json → scripts/apply_content_edits.py, idempotent: verified by running twice)

There are 23 new edits on 18 existing pages:
- 3 titles: privacy, terms, wahoo (≤60 chars).
- 9 meta descriptions (≤160 chars, also applied to the og/twitter/itemprop copies): home, privacy, terms, and the 23ft, 29ft, 30ft, 35ft, 38ft and 44ft boat pages. They use only facts already on the site: Puerto Los Cabos Marina, 6:30 AM, 10 boats 23–44 ft, 6/8 h, guest counts from each boat page, and "From $350" unchanged.
- 11 contextual internal links inside existing sentences (no new text):
  - 3 to tournaments (FAQ, calendar, deep sea charters)
  - 2 to the beginners guide (FAQ, fishing reports)
  - 2 to what to bring (beginners guide, Gordo Banks)
  - 2 to Puerto Los Cabos Marina (beginners guide, Gordo Banks)
  - 1 to fish species (beginners guide)
  - 1 to SJD vs CSL (Cabo San Lucas charters)
- Not touched: H1s, canonicals, URLs, JSON-LD, prices, booking, design, homepage hero, /book-now (frozen title).

## 4. Gaps not closed here (another agent's scope, or blocked)

- New topic pages from fact 5 (inshore, half-day, fishing license, catch & cook / keep your fish, best time, safety, cancellation policy): these go to GEO MASTER, and only for topics where we have owner-confirmed facts.
- Separate pages for blue marlin, striped marlin and sailfish (fact 6): new pages, so not in this scope.
- Fish report cadence (fact 8): the logs are already weekly, so this is at parity.
- Authority and backlinks: these cannot be fixed in code. The owner's free actions are listed in the final report.
