# Agent 02 (GEO), round 2: why 58 and not 95, what I fixed, new score

- Branch `wt/geo`, based on 3b68ba8. Proofs: `/tmp/audit/fix-02-r2/`. Integration requests: `agent02-r2-integration.md` and `agent02-r2-integration.patch`.
- Owner updates of 2026-12-01 15:30 that I followed:
  - The founder's first name is not published.
  - No amounts for extras.
  - The chat button stays green, and the visual identity is unchanged (no file of mine touches them).
  - **No new distance figure.** The distance sentences already on the site are unchanged and listed in §4.
- No deploy, no push.

## 1. Gap table: why GEO was 58 and not 95 (the original grid, the round-1 score)
The 42 missing points, criterion by criterion. "Fixable now" means fixable on the site today, without redesign and without inventing facts.

| Criterion (weight) | Round 1 | Points lost | Exact cause | Fixable now? | Real blocker if not |
|---|---|---|---|---|---|
| A. Crawler access and technical legibility (15) | 12 | 3 | (a) Nobody can see what Cloudflare does to AI crawlers in production ("Block AI bots", AI Crawl Control, managed robots.txt): −2. (b) No written policy that separates training crawlers from search and citation crawlers: −1. | No | (a) **Access**: the Cloudflare dashboard. (b) **Owner decision**: which crawlers to allow. llms.txt does not change this score, because no engine has shown that it uses llms.txt. |
| B. Entity data (15) | 13 | 2 | (a) No `founder` Person: −1. (b) No `Service`/`Offer` node for the charter offer: −1. | (a) no; (b) **yes** | (a) **Owner info**: a Person node without a name would be invented data, and the first name is withheld on purpose. |
| C. Citable content (20) | 17 | 3 | (a) The town-to-town and airport distances on the comparison page, the FAQ and /cabo-san-lucas-fishing-charters are not verified (police reserve R3): −1. (b) Several key pages did not start with a short answer, and the About page had no list of key facts: −1. (c) No numbers from our own trips (catches, trip counts): −1. | (a) no; (b) **yes**; (c) no | (a) **Rule / coordinator**: road distances from the marina are being verified. (c) **Owner info** that does not exist yet (the logs are regional by rule), and it builds up over time. |
| D. Expertise, authorship, freshness, provenance (15) | 10 | 5 | (a) No named author or Person on the About page or the logs: −2. (b) The source of the logs is not named: −1. (c) The template did not separate regional conditions from our own trips: −1. (d) No visible "last updated" date on the permanent pages: −1. | (a) no; (b) no; (c) **yes, in a template I do not own**; (d) **yes** | (a) **Owner info** (first name withheld). (b) **Rule**: never name the source. |
| E. Reputation and external mentions (20) | 5 | 15 | Off the site, as measured on 2026-12-01: Trustpilot has 0 reviews; Tripadvisor and Google reviews never appeared in the results; no directory, tourism-board, press or guide mention; the business name differs on third-party profiles ("Fish Cabo"). | No | **External presence that takes time, plus owner actions**: claiming profiles, collecting real reviews, getting mentions (`free-presence-plan.md`). The site itself cannot create this. |
| F. Observed visibility (15) | 1 | 14 | fish-cabo.com was absent from all 14 strategic queries. The round-1 and round-2 pages are not deployed, so they are not indexed. | No | **Time and deployment**: production deploy, indexing, then a new dated search run. It cannot be measured before then. |
| **Total** | **58** | **42** | | **4 points were fixable now** (B-b, C-b, D-c, D-d) | **38 points** need access, owner information, external presence, time or a rule. |

**Answer to the owner.** Of the 42 missing points:
- **29 (E + F) come from the site's presence off the site and from time.** Reviews, mentions and observed citations come from other websites and from indexing, not from the site's code.
- **4 depend on an owner decision about his identity** (first name: B-a, D-a).
- **4 come from access or rules**: Cloudflare (A), the unnamed source (D-b) and the distances being verified (C-a). C-c is the 1 point of own-trip data that only time and the owner's notes can bring.
- **4 were our own on-site gaps.** Round 2 fixes them: one now on `wt/geo` (B-b), two partly (C-b, D-d), and D-c through a tested patch for agent 01.

On the three criteria the site itself controls (B, C, D = 50 points), the branch now scores **43/50**.

## 2. What I fixed now (files I own)
| Item | Change | File(s) |
|---|---|---|
| Answer first | **About:** an "In short:" opening paragraph. **FAQ:** a "Quick Answers" block before the first question (departure 6:30 AM, private 6 or 8 h, from $350 / $600, booking ≥24 h with online deposit and cash balance, no ATM, inclusions, weather policy). **/cabo-san-lucas-fishing-charters:** a "Short answer: yes…" paragraph (every trip departs from Puerto Los Cabos; transportation not included). **Comparison page:** "Short answer:". | `about-exotic-fish-cabo.astro`; `content-edits.json` → `cabo-fishing-faq.json` and `cabo-san-lucas-fishing-charters.json` (3 entries) |
| Key facts block | About: "Key Facts About Exotic Fish Cabo", 11 validated facts (name, since 2014, 10+ years as a guide in Baja California, boat built from a bare hull, Puerto Los Cabos, 6:30 AM, 10 boats from 23 to 44 ft, 6 or 8 h, from $350 / $600, payment, weather). No first name, no distance. | about page |
| Question-shaped headings | **About:** 10 H4s are now direct questions with answer-first replies ("Who runs Exotic Fish Cabo?", "Where do your trips depart from?", "How much does a private charter cost?", …). **Comparison page:** the H2 "The Short Answer" is now "Is San José del Cabo or Cabo San Lucas Better for Fishing?". The H1s are unchanged. | about page, comparison page |
| FAQPage coverage | FAQPage on About (10 Q&As, only the H4s that end with "?"). The FAQ page's FAQPage now has `dateModified` taken from the visible review date. `faqPageLd()` gained `questionsOnly` and drops the "Last reviewed" line from answers. FAQPage pages: 2 → 3; Question nodes: 33 → 43. | `src/lib/geo-ld.ts`, about page |
| Service and HowTo | **Service:** "Private sportfishing charters from Puerto Los Cabos Marina", provider `#business`. Its 2 Offers carry only `PriceSpecification.minPrice` 350 / 600 USD, with no `price` property, so no exact price. **HowTo:** 5 steps. One array renders both the visible steps and the schema, so they cannot drift apart. HowTo no longer gets a Google rich result; it is kept only because it is valid and matches the visible text. | `geo-ld.ts` (`serviceLd`, `howToLd`), about page |
| Expertise signals (E-E-A-T) on About | Only validated facts: since 2014, the founder's 10+ years as a fishing guide in Baja California, the boat built from a bare hull, 10 private boats, Puerto Los Cabos Marina. Neutral wording: "run by its founder". | about page |
| Last-updated dates | Visible `<time>` lines: About ("Last updated"), FAQ, /cabo-san-lucas-fishing-charters and the comparison page ("Last reviewed", 2026-12-01). Matching `dateModified` in the AboutPage and FAQPage schema. | about page, content edits |
| Consistent name | Checked: one name in all JSON-LD (LocalBusiness ×93 and WebSite ×86, all "Exotic Fish Cabo"). The visible variants left outside legal text are the 36 imported `itemprop="publisher"` metas and 1 heading on /gordo-banks-fishing; both are in the integration requests (files of agent 01). | integration 1, 2 |
| llms.txt | Now lists every indexable main page of the sitemap: 43 links (was 14), grouped. Key facts: 10 lines, including the public lead prices and the payment and weather policies. "Last updated" date. No first name, no distance. The test checks it against `sitemap.xml`. | `public/llms.txt` |
| GEO-006 regional vs our trips | Tested patch for agent 01's template: a scope line on the Markdown weekly logs, plus an optional `ourTrips` field → "On our boats this week" (empty = not shown). It also fixes the 36 publisher metas. | integration 1 |
| Tests | `tests/geo-entity.mjs`: 36 → **65 checks**, ALL PASS. New checks: About key facts, FAQPage/HowTo/Service match the visible text, Service has no exact price, review dates, Quick Answers placement, no first name and no extras amount on the 4 pages, no distance on About or in llms.txt, llms.txt covers the sitemap. | `tests/geo-entity.mjs` |

## 3. Proofs and tests (`/tmp/audit/fix-02-r2/`)
| Check | Result | File |
|---|---|---|
| `npm run build` | OK (124 HTML pages) | `build-after.log` |
| JSON-LD parse (whole build) | 215 blocks, **0 errors**. Types before → after: FAQPage 2 → 3, Question 33 → 43, + HowTo 1, Service 1, Offer 2. Review/AggregateRating: 0. | `ldscan-before.json`, `ldscan-after.json` |
| `node tests/geo-entity.mjs` | **65/65 PASS** | `geo-entity-test.txt` |
| `node tests/links-b4.mjs` (static) | **9/9 passed** | `links-b4.txt` |
| dist internal link crawl | 9,845 links, **0 broken** | `links-after.txt` |
| Screenshots, 1440 and 390 px (About, FAQ, /cabo-san-lucas-fishing-charters, comparison) | horizontal overflow 0, console errors 0; native look (sand cards with orange top border, black hero with the H1 only, green chat button unchanged) | `_*.png`, `*-top.jpg`, `shots.txt` |
| `/llms.txt` on :8902 | 200 | `shots.txt` session |
| Integration patch | applied → build → publisher variants 36 → 0, scope line rendered, `ourTrips` rendered and escaped → reverted | `build-patch.log` |

## 4. Distance sentences left unchanged (owner 2026-12-01: the coordinator sets verified road distances from the marina)
Full inventory: `/tmp/audit/fix-02-r2/distance-sentences.tsv` (script `scripts/distances.py`). I added **no** distance figure in round 2. The About page, llms.txt and the new Quick Answers contain none, and a test checks this.

| File | Sentence |
|---|---|
| `src/pages/san-jose-del-cabo-vs-cabo-san-lucas-fishing.astro` | "…boats leaving Puerto Los Cabos Marina in San José del Cabo are about 10 miles, or under an hour, from Gordo Banks." |
| same | "Cabo San Lucas is about 30 km (19 miles) to the west, at the tip of the peninsula." |
| same | "About 30 km (19 miles) along the coastal highway known as the Los Cabos Corridor." |
| same | "The drive takes around half an hour, depending on traffic and where you are staying." |
| same | "About 10 miles from Puerto Los Cabos Marina, reachable in under an hour." (Gordo Banks) |
| same | "About 13–15 miles from the marina, often around an hour of travel depending on sea conditions and route." (Iman Bank) |
| same | "San José del Cabo is the town closest to Los Cabos International Airport (SJD), about 13 km away." |
| same | "Cabo San Lucas is about 48 km from the airport." |
| same | "…allow about half an hour by road to Puerto Los Cabos Marina, and arrive before the 6:30 AM departure." |
| `src/data/original/cabo-fishing-faq.json` (content-edits) | "Our boats leave from Puerto Los Cabos Marina in San José del Cabo, about 10 miles from Gordo Banks." |
| same | "Cabo San Lucas is about 30 km (19 miles) to the west, around half an hour by road." |
| same | "Gordo Banks are about 10 miles from Puerto Los Cabos Marina, reachable in under an hour." |
| same | "Iman Bank is about 13–15 miles away, often around an hour of travel depending on sea conditions." |
| `src/data/original/cabo-san-lucas-fishing-charters.json` (content-edits) | "San José del Cabo is about 30 km (19 miles) from Cabo San Lucas, around half an hour by road, and our trips normally depart at 6:30 AM." |
| `src/data/original/gordo-banks-fishing.json` | "Located just 10 miles from our launch point at Puerto Los Cabos Marina in La Playita, the banks are reachable in under an hour." |
| same | "Located 21 miles from the center of Cabo San Lucas and just 10 miles from the airport, San Jose del Cabo offers an excellent alternative…" (conflicts with the ≈19 mi / ≈8 mi used elsewhere) |
| `src/data/original/iman-bank-fishing-san-jose-del-cabo.json` | "It is approximately 13–15 miles from the marina, with travel often taking around an hour…" |
| `src/data/original/fishing-boats/23ft-panga.json` | "…nearby grounds such as Gordo Banks, about 10 miles from the marina." |
| `src/data/original/fishing-boats/26ft-super-panga.json` | "The captain may consider Gordo Banks (about 10 miles from the marina) and Iman Bank (about 13–15 miles)…" |
| `src/data/original/deep-sea-fishing-charters.json` | "Proximity to fishing grounds: Fish the deep waters just hours from the marina — most offshore spots are only 15–50 miles away" |
| `src/data/original/fishing-guide-for-newbies.json` | "Ride out to the fishing grounds — anywhere from 5 minutes to an hour depending on conditions." / "…not by someone sitting behind a desk 1,500 km away." (figure of speech) |
| `src/content/fishing-reports/san-jose-del-cabo-fishing-log-july-13-19-2026.md` (+ original json) | "…activity often found approximately 25–30 miles offshore." (regional report) |
| `src/content/fishing-reports/sansan-jose-del-cabo-fishing-log-july-20-26-2026.md` (+ original json) | "…Hurricane Genevieve was located approximately 520 miles southwest of Los Cabos." / "…outings reaching approximately 30–38 miles offshore." (regional report) |

## 5. Re-score, same grid (an internal score, not an official one)
| Criterion | Round 1 | Round 2 `wt/geo` | + integration 1–4 | What changed / what still blocks |
|---|---|---|---|---|
| A (15) | 12 | 12 | 12 | complete llms.txt and dates, but Cloudflare is still unverified (access) and the crawler policy is the owner's call |
| B (15) | 13 | **14** | 14 | Service + Offer (lead prices as minimum prices), HowTo, FAQPage on About; still no founder Person (owner info) |
| C (20) | 17 | **18** | 18 | short answers on FAQ, About, /cabo-san-lucas-fishing-charters and comparison; key-facts list; calendar via integration 3. Still: distances being verified (R3), no own-trip data |
| D (15) | 10 | **11** | **12** | visible dates and `dateModified` on 4 pages (+1); regional vs our-trips template (+1 once applied). Still: no named author (owner), source unnamed (rule) |
| E (20) | 5 | 5 | 5 | off the site; nothing on the site can change it |
| F (15) | 1 | 1 | 1 | not measurable before deploy and indexing |
| **Total** | **58** | **61** | **62** | |

What lifts the score past 62 does not happen in code:
- **E + F: up to 29 points.** Real reviews on Google and Tripadvisor, and claimed listings with the same name everywhere, then a new dated search run after indexing.
- **Founder's first name: about 3 points** (B-a and D-a, with an author on the logs).
- **Cloudflare check: about 2 points.**
- **Verified distances: 1 point.**

## 6. Genuine owner decisions
1. **Founder's first name.** May the site say "<first name>, founder" (Person node and log author)? Worth about 3 points, and nothing else can replace it.
2. **Cloudflare:** do the 3 checks in `agent02-fixes.md` §GEO-010, then choose "everything open" or "block training crawlers only".
3. **Reviews and listings:** claim Google Business Profile, Tripadvisor and Yelp under "Exotic Fish Cabo", invite every real customer, and decide on Trustpilot (`free-presence-plan.md`).
4. **Weekly trip notes:** 2–3 lines per week when there were real trips (front-matter `ourTrips`, once integration 1 is applied).
