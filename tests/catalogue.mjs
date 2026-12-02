// Static consistency checks (no server): boat catalogue, approved prices, legacy boats.ts, and NO price grid in public files.
// Usage: npm run build && node tests/catalogue.mjs
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { PRICING, cardChargeCents, cardProvisionUsd, CARD_PROVISION_DEFAULT_PCT } from '../worker/booking/pricing.ts';

const results = []; const t = (name, ok, info = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && info ? ' — ' + info : ''}`); };
const cat = JSON.parse(readFileSync(new URL('../src/data/boats.json', import.meta.url), 'utf8')).boats;
const legacy = readFileSync(new URL('../src/data/boats.ts', import.meta.url), 'utf8');
const APPROVED = { 1: [350, null, 100], 2: [550, 600, 200], 3: [680, 800, 200], 4: [640, 800, 200], 5: [1500, 1800, 300], 6: [1400, 1600, 400], 7: [1600, 1900, 400], 8: [2700, 3000, 500], 9: [3000, 3500, 500], 10: [4500, 5000, 1000] };

t('10 boats, ids boat-01..boat-10 = #1..#10', cat.length === 10 && cat.every((b, i) => b.id === `boat-${String(i + 1).padStart(2, '0')}` && b.number === i + 1));
t('every boat has a price configuration and nothing else is configured', cat.every((b) => PRICING[b.id]) && Object.keys(PRICING).length === 10);
t('prices and deposits = owner-approved table (USD)', cat.every((b) => { const [p6, p8, dep] = APPROVED[b.number]; const p = PRICING[b.id]; return p[6] === p6 && p[8] === p8 && p.deposit === dep; }));
const combos = Object.values(PRICING).reduce((n, p) => n + (p[6] != null) + (p[8] != null), 0);
t('exactly 19 valid boat/duration combinations; Boat #1 = 6 h only', combos === 19 && PRICING['boat-01'][8] === null && PRICING['boat-01'][6] === 350);
t('balance > 0 for every combination', Object.values(PRICING).every((p) => [6, 8].every((h) => p[h] == null || p[h] - p.deposit > 0)));
// Pricing rule (owner 2026-12-01): card payment provision = ceil(deposit / 0.925) − deposit (net deposit preserved) whole USD, INCLUDED in the card price
const PROV = { 100: 9, 200: 17, 300: 25, 400: 33, 500: 41, 1000: 82 }; // owner's table
{ // owner's worked example (2026-12-01): Boat #3, 8 hours
  const tot = PRICING['boat-03'][8], dep = PRICING['boat-03'].deposit, online = cardChargeCents(dep, 7.5) / 100;
  t("owner example Boat #3 8 h: Wise $800, card $817, paid online $217, balance in cash $600", tot === 800 && tot - dep === 600 && online === 217 && (tot - dep) + online === 817); }
t('card deposit = owner table (net 100→109, 200→217, 300→325, 400→433, 500→541, 1000→1082) at the 7.5 % default', CARD_PROVISION_DEFAULT_PCT === 7.5 && Object.entries(PROV).every(([d, v]) => cardProvisionUsd(+d, 7.5) === v));
t('card charge = (deposit + provision) × 100 cents exactly, whole dollars, for all 10 boats', Object.values(PRICING).every((p) => cardChargeCents(p.deposit, 7.5) === (p.deposit + PROV[p.deposit]) * 100 && cardChargeCents(p.deposit, 7.5) % 100 === 0));
t('net deposit always preserved after an assumed 7.5 % proportional cost (card deposit × 0.925 ≥ net deposit), and card deposit is the SMALLEST whole dollar doing so', Object.keys(PROV).every((d) => { const c = +d + cardProvisionUsd(+d, 7.5); return c * 925 >= +d * 1000 && (c - 1) * 925 < +d * 1000; }) && cardProvisionUsd(0, 7.5) === 0);
const rows19 = Object.values(PRICING).flatMap((p) => [6, 8].filter((h) => p[h] != null).map((h) => ({ total: p[h], dep: p.deposit })));
t('19 combinations: card price = total + provision, online = deposit + provision, balance = total − deposit (unchanged), Wise = total / deposit', rows19.length === 19 && rows19.every(({ total, dep }) => {
  const prov = cardProvisionUsd(dep, 7.5); const cardPrice = total + prov, online = cardChargeCents(dep, 7.5) / 100;
  return cardPrice - online === total - dep && online === dep + PROV[dep] && cardPrice === total + PROV[dep];
}));
t('public catalogue (boats.json) has no price or deposit field', !cat.some((b) => Object.keys(b).some((k) => /price|deposit/i.test(k))));
t('sizes in boats.json match the boat names/slugs', cat.every((b) => b.name.startsWith(String(b.sizeFt)) && b.slug.includes(String(b.sizeFt))));
// legacy src/data/boats.ts (not imported by any page) must not drift from boats.json
const leg = [...legacy.matchAll(/slug: '([^']+)'[^]*?label: 'Boat#(\d+)', capacity: (\d+)/g)].map((m) => ({ slug: m[1], n: +m[2], cap: +m[3] }));
t('legacy boats.ts in sync with boats.json (slug, number, capacity)', leg.length === 10 && leg.every((l) => { const b = cat[l.n - 1]; return b && b.slug === l.slug && b.capacity === l.cap; }), JSON.stringify(leg));
// no public file may carry the grid: look for any 3 of the distinctive totals together
const DIST = ['4500', '3500', '2700', '1900', '1800', '1600', '1400'];
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const pub = walk('dist').filter((f) => /\.(html|js|json|txt|xml)$/.test(f));
const bad = pub.filter((f) => { const s = readFileSync(f, 'utf8'); return DIST.filter((v) => new RegExp(`\\b${v}\\b`).test(s)).length >= 3 && /deposit|price/i.test(s); });
t(`no price grid in any public file (${pub.length} files under dist/)`, bad.length === 0, bad.join(', '));
const bk = readFileSync('dist/book-now.html', 'utf8');
// Owner 2026-11-10 approved ONE public amount family on /book-now: the $ → $$$$ price scale (PriceScale.astro, tiers in
// boat-showcase.json). This assertion predates it (2026-11-08) and was never updated. Same strict rule as tests/booking.mjs:
// exactly one scale block, only the approved tiers inside it, and NO other dollar amount anywhere else in the page.
{ const sc = JSON.parse(readFileSync('src/data/boat-showcase.json', 'utf8')).priceScale;
  const scale = bk.match(/<p class="price-scale[^"]*"[^>]*>[\s\S]*?<\/p>/g) || [];
  const tiers = scale.join(' ').replace(/<[^>]+>/g, ' ').match(/\$[\d,]+(?:\s*[–-]\s*[\d,]+)?\+?/g) || [];
  const approved = [1, 2, 3, 4].map((n) => String(sc[n])).join(' ');
  t('/book-now HTML: no dollar amount except the approved $ price scale', scale.length === 1 && tiers.length > 0 && tiers.every((x) => approved.includes(x)) && !/\$\s?\d/.test(bk.replace(scale[0], '')), JSON.stringify(tiers)); }
const legacyPages = walk('dist/fishing-boats').filter((f) => f.endsWith('.html')).map((f) => readFileSync(f, 'utf8'));
// Owner 2026-11-09: no parallel payment systems. An OPEN build (staging, or production after the launch switch) has BOOK
// THIS BOAT and none of the old direct-payment links; the CLOSED production build is checked in tests/launch-switch.mjs.
t('open build: BOOK THIS BOAT on the 10 boat pages and NO old Stripe/Wise/PayPal payment link', legacyPages.length === 10 && legacyPages.every((h) => h.includes('BOOK THIS BOAT') && !/buy\.stripe\.com|wise\.com\/pay|paypal\./.test(h)));
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
