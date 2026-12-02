# GEO gap analysis vs "the competitor" (2026-12-02, fast mode)

Scope: AI-engine visibility, fishing expertise/techniques, practical guides. Reuses docs/audit-2026-12-01/agent02-*.md (no new general audit, no scores).
The competitor's name/domain is deliberately not written in any site file. Source URLs below are for internal reference only (this doc is not deployed).

## 1. What the competitor publishes (fetched 2026-12-02)
Source: homepage nav + "More" menu, https://sanjosedelcabosportfishingcharters.com/ (via WebFetch).
- Techniques hub: /the-ultimate-guide-to-fishing-techniques-in-los-cabos/ (8 techniques, local baits, technique by species/month/conditions, tackle table, FAQ, Article schema, visible "last updated", named publisher + named captain manager).
- /how-cabo-captains-find-fish, /cabo-fishing-bait-guide, /best-baits-for-dorado-fishing-in-baja/
- /mexico-fishing-license-cabo/ (who needs one, cost table, where to buy, bag limits, penalties, protected areas, FAQ, "sources" section, last updated).
- /can-i-keep-the-fish-i-catch-in-mexico/, /vacuum-sealed-fish-cabo/, /catch-cook-cabo-fishing-trips/, /best-fish-to-eat-in-cabo/
- /deep-sea-fishing-vs-inshore-fishing-cabo/ (zone guide, comparison table, how to choose, FAQ, team byline, last updated).
- /shared-vs-private-fishing-charters-cabo/, /choose-your-fishing-experience/, /panga-fishing-trips-23ft-26ft/, /half-day-fishing-charters-san-jose/, /afternoon-fishing-in-los-cabos-pm-trips/
- /safety-on-board/, /is-it-safe-to-book-fishing-charter-online/, /before-your-trip/, /weather-forecast-fishing-cabo/
- /shore-fishing-san-jose-del-cabo/, /fly-fishing-san-jose-del-cabo/, /whale-watching-san-jose-del-cabo/, /fishing-near-your-hotel-in-los-cabos/, /puerto-los-cabos-marina-a-local-captains-guide-for-visitors/
- Extra spots: /punta-gorda-fishing-san-jose-del-cabo/, /top-fishing-spots-san-jose-del-cabo/, /los-cabos-fishing-spots/; extra species: sailfish, blue vs striped marlin split.
- E-E-A-T signals: "About this guide" blocks with named people, captains page, Spanish version, awards, reviews blocks.

## 2. What we already cover (src/pages/*.astro, src/data/original/*.json, public/llms.txt)
FAQ, cost, SJD vs CSL, CSL charters, Puerto Los Cabos marina, family, beginners, what to bring, calendar, 20-species guide (with per-species techniques and tackle classes), marlin/tuna/dorado/wahoo/roosterfish pages, deep-sea pages, 6 fishing grounds (Gordo, Iman, La Fortuna, El 25, Vinorama, San Luis), tournaments, videos, weekly reports, About (key facts + HowTo).

## 3. Topic gaps (they have, we don't have as a dedicated, citable page)
| Gap | Value for AI answers | Can we fill it from OUR facts only? |
|---|---|---|
| Techniques hub (trolling, live bait, jigging, bottom, chunking, sight casting, fly) + how crews find fish + bait | High ("how do they fish in Cabo", "best technique for X") | Yes: techniques/tackle already on /fish-species, live-bait facts in FAQ |
| License + catch limits + keeping your fish | High (very frequent traveller question) | Yes: FAQ facts (license not included, paid cash at marina, limits, roosterfish C&R, taking fish home). No amounts published. |
| Inshore vs offshore | High (comparison queries) | Yes: species/grounds pages, private 6h/8h, fleet sizes |
| Shared vs private | Medium | Partly (we only do private) — folded into the inshore/offshore page |
| Safety on board, weather page | Medium | No: safety equipment details not validated — owner input needed |
| Shore fishing, whale watching, fly-fishing page, hotel-by-hotel page, transport, catch & cook, vacuum sealing | Medium/low | No: services/facts we do not offer or cannot verify |
| Named captains / authors | High for E-E-A-T | No: owner's definitive choice (collective expertise only) |
| Spanish version | Medium | Out of scope |

## 4. Done in this branch (geo-daliken)
New pages: /cabo-fishing-techniques, /fishing-license-catch-limits-cabo, /inshore-vs-offshore-fishing-san-jose-del-cabo (answer-first, question headings, FAQPage + WebPage + Breadcrumb JSON-LD, visible "Last updated"), added to llms.txt and the sitemap.

## 5. Remaining / impossible now
- Internal links from existing pages (not edited by rule): see report.
- Safety-on-board page, weather page: need validated owner facts.
- Off-site reputation (reviews, mentions) remains the largest GEO gap (agent02-r2 §1 criterion E).
