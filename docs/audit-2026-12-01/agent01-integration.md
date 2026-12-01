# Agent 01 (SEO) — integration requests for files I do not own (audit 2026-12-01)

Apply only if the owner/coordinator agrees. Nothing below is required for the agent 01 branch to build or pass its checks.

## 1. Menu/footer link to the new cost page (SEO-002) — `src/components/Footer.astro` (owner: coordinator)
In the "CHARTERS & BOOKING" column, after the link whose text is `Fishing Boats`, add one item:
`<a href="/fishing-charter-cost-san-jose-del-cabo">Fishing Charter Cost</a>` (same markup/class as the sibling links).
Today the page already receives 28 internal links from content (boat pages, species, zones, family, contact, home FAQ, /fishing-boats price guide).

## 2. `/book-now` title is 62 characters (SEO-013) — `src/pages/book-now.astro` line 15
Anchor: `const title = 'Book a Fishing Charter in San Jose del Cabo | Exotic Fish Cabo';`
Replace with: `const title = 'Book a Fishing Charter in San José del Cabo';` (43 characters; og:title follows the same constant).

## 3. Agent 02 pages (not edited by agent 01)
- `src/data/original/cabo-san-lucas-fishing-charters.json`: two heading skips H2→H4 ("Why Choose a Fishing Charter from San José…", "6-Hour Private Fishing Charter") → H3 via content-edits; title is 63 characters; no booking CTA in content (CRO-008: add the same block as the species pages: "Ready to fish San José del Cabo? …" + `<p><a href="/book-now">CHECK DATES &amp; PRICE</a></p>`).
- `src/data/original/cabo-fishing-faq.json`: in the answer to "How much does a fishing charter cost?", append ` See <a href="/fishing-charter-cost-san-jose-del-cabo">how much a fishing charter costs in San José del Cabo</a>.`
- SEO-009 (JSON-LD templates / BreadcrumbList / single brand name), SEO-010 (visible NAP in footer and /contact), SEO-011 (About page, author Person): agent 02 scope.

## 4. Fishing Logs SEO titles/descriptions (content folder: agent 01 may only fix typos/og there) — owner approval needed
`src/content/fishing-reports/*.md`, field `seoTitle:` (and the `<title>`/og:title of `originalHead` for imported ones). Proposed (≤ 60 chars):
- november-23-29-2026: `November 23–29 Fishing Log | San José del Cabo`
- november-16-22-2026: `November 16–22 Fishing Log | San José del Cabo`
- november-2-8-2026: `November 2–8 Fishing Log | San José del Cabo`
- october-2026-recap: `October 2026 Fishing Log Recap | San José del Cabo`
- october-26-november-1-2026: `Fishing Log Oct 26–Nov 1, 2026 | San José del Cabo`
- redsnapper-…-october: `Red Snapper Fishing Report – San José del Cabo, Oct 2026`
- september-28-october-4-2026 `description:` is 291 characters → shorten to ≤ 160.
Do not touch dates, facts or the "regional activity" disclaimer.

## 5. Deployment checks for the coordinator
- `https://<staging>/d74706d7e26ba1d352181d85c748023c.txt` must answer 200 with the key (served from `public/`; check the Worker does not intercept `.txt`).
- After the production deploy: `npm run build:prod && node scripts/indexnow.mjs --dry-run`, then `node scripts/indexnow.mjs` (expected HTTP 200/202). The script never runs during the build.
- Optional (not needed, the old URL still answers with a canonical): 301 in `src/data/redirects.json` from `/fishing-reports/tag/Rosterfish%20fishing` to `/fishing-reports/tag/Roosterfish%20fishing`.
- SEO-020 (www → apex keeps the trailing slash): `worker/index.ts` — normalise the slash inside the same 301 (Worker is not in agent 01 scope).
