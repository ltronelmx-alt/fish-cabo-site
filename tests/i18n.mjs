// EXOTIC International — offline checks of the six-language build (reads dist/ after `npm run build:prod`).
// Usage: node tests/i18n.mjs [--lang fr]
import { readFileSync, existsSync, globSync } from 'node:fs';
import { join } from 'node:path';
import { parseHtml, collect, SKIP_PAGE, LANGS, SITE } from '../scripts/i18n/lib.mjs';

const only = process.argv.includes('--lang') ? process.argv[process.argv.indexOf('--lang') + 1] : null;
let pass = 0, fail = 0; const fails = [];
const t = (name, ok, info = '') => { ok ? pass++ : (fail++, fails.push(`${name} ${info}`.slice(0, 300))); };
const DIST = 'dist';
const enFiles = globSync('**/*.html', { cwd: DIST }).filter((f) => !SKIP_PAGE(f));
const pathOf = (rel) => '/' + rel.replace(/(^|\/)index\.html$/, '$1').replace(/\.html$/, '');
const abs = (code, p) => `${SITE}${code === 'en' ? '' : '/' + code}${p}`;
const sitemap = existsSync(join(DIST, 'sitemap.xml')) ? readFileSync(join(DIST, 'sitemap.xml'), 'utf8') : '';
const enText = new Set();
const sentence = (s) => (s.replace(/<[^>]+>/g, ' ').match(/\b[a-z]{3,}\b/g) || []).length >= 4;

for (const rel of enFiles) {
  const root = parseHtml(readFileSync(join(DIST, rel), 'utf8'));
  for (const it of collect(root)) if (sentence(it.text)) enText.add(it.text);
}
const published = Object.fromEntries(LANGS.map((L) => [L.code, new Set(globSync('**/*.html', { cwd: join(DIST, L.code) }).map((f) => pathOf(f)))]));

for (const rel of enFiles) {
  const p = pathOf(rel); const html = readFileSync(join(DIST, rel), 'utf8'); const root = parseHtml(html);
  const alts = Object.fromEntries(root.querySelectorAll('link[rel="alternate"][hreflang]').map((l) => [l.getAttribute('hreflang'), decodeURI(l.getAttribute('href'))]));
  const avail = LANGS.filter((L) => published[L.code].has(p));
  // 2026-12-14 renderer rule: a translated page's canonical is itself, except when the English page canonicalises to
  // another URL — then it keeps that target, localized. hreflang only on self-canonical pages; noindex / alias pages
  // (tags, categories, /cabo-fishing, /review, /book-now/confirmation|canceled, /fishing-reports/older) are not in the sitemap.
  const enCanon = decodeURI(root.querySelector('link[rel="canonical"]')?.getAttribute('href') || '');
  const noindex = /noindex/i.test(root.querySelector('meta[name="robots"]')?.getAttribute('content') || '');
  // English /fishing-reports/older canonicalises to /fishing-reports?offset=…, which the Worker serves only in English:
  // a translated page then keeps its own (self) canonical, without hreflang (owner rule 2026-12-14).
  const queryCanon = enCanon.includes('?');
  const selfCanon = !enCanon || enCanon === abs('en', p) || enCanon === abs('en', p).replace(/\/$/, '') || enCanon + '/' === abs('en', p);
  const indexable = selfCanon && !noindex && sitemap.includes(`<loc>${encodeURI(abs('en', p))}</loc>`) && !p.startsWith('/fishing-reports/category/'); // translated categories: kept out of the sitemap
  const localCanon = (code) => (enCanon.startsWith(SITE) ? `${SITE}/${code}${enCanon.slice(SITE.length) || '/'}` : enCanon);
  if (avail.length && selfCanon) {
    t(`EN ${p}: hreflang en + x-default`, alts.en === abs('en', p).replace(/\/$/, p === '/' ? '/' : '') || alts.en === abs('en', p), JSON.stringify(alts));
    for (const L of avail) t(`EN ${p}: hreflang ${L.hreflang}`, alts[L.hreflang] === abs(L.code, p));
  }
  for (const L of LANGS) {
    if (only && L.code !== only) continue;
    if (!published[L.code].has(p)) continue;
    const f = join(DIST, L.code, rel); const h = readFileSync(f, 'utf8'); const r = parseHtml(h);
    const id = `${L.code} ${p}`;
    t(`${id}: html lang`, r.querySelector('html').getAttribute('lang') === L.html);
    const canon = r.querySelector('link[rel="canonical"]')?.getAttribute('href');
    const canonD = canon ? decodeURI(canon) : canon; // tag/category pages: %20 in the href, a space in the file name
    if (canon && (selfCanon || queryCanon)) t(`${id}: self canonical`, canonD === abs(L.code, p) || canonD === abs(L.code, p).replace(/\/$/, ''), canon);
    if (canon && !selfCanon && !queryCanon) t(`${id}: canonical = localized English target`, canonD === localCanon(L.code) || canonD + '/' === localCanon(L.code) || canonD === localCanon(L.code).replace(/\/$/, ''), `${canon} (EN ${enCanon})`);
    const a2 = Object.fromEntries(r.querySelectorAll('link[rel="alternate"][hreflang]').map((l) => [l.getAttribute('hreflang'), decodeURI(l.getAttribute('href'))]));
    if (selfCanon) t(`${id}: reciprocal hreflang`, a2[L.hreflang] === abs(L.code, p) && !!a2.en && a2['x-default'] === a2.en, JSON.stringify(a2));
    if (indexable) t(`${id}: in sitemap`, sitemap.includes(`<loc>${abs(L.code, p)}</loc>`));
    else t(`${id}: not in sitemap (noindex / non-canonical)`, !sitemap.includes(`<loc>${abs(L.code, p)}</loc>`));
    t(`${id}: og:locale`, (r.querySelector('meta[property="og:locale"]')?.getAttribute('content') || '') === L.og);
    const bad = r.querySelectorAll('a[href^="/"]').filter((a) => !a.closest('[data-efc-lang]')).map((a) => a.getAttribute('href'))
      .filter((u) => !/^\/(api|media|og|fonts|_astro|js|css|admin|booking-admin|cms|fr|de|zh|hi|ja)(\/|$)/.test(u) && !/\.[a-z0-9]{2,5}($|\?)/i.test(u))
      .filter((u) => published[L.code].has((u.split(/[?#]/)[0].replace(/\/$/, '')) || '/'));
    t(`${id}: internal links stay in ${L.code}`, !bad.length, bad.slice(0, 3).join(' '));
    let ldOk = true; for (const s of r.querySelectorAll('script[type="application/ld+json"]')) { try { const j = JSON.parse(s.innerHTML); if (JSON.stringify(j).includes('"@id":"https://fish-cabo.com/' + L.code + '/#business"')) ldOk = false; } catch { ldOk = false; } }
    t(`${id}: JSON-LD valid, one business entity`, ldOk);
    // 2026-12-14: a bare site URL (the /review QR code label "fish-cabo.com/review") is not an English sentence
    const left = collect(r).filter((it) => enText.has(it.text) && !it.el?.closest?.('[data-efc-lang]') && !/^fish-cabo\.com\/\S*$/.test(it.text.trim()));
    t(`${id}: no English sentence left`, !left.length, left.slice(0, 2).map((x) => x.text.slice(0, 80)).join(' | '));
    t(`${id}: switcher marks ${L.code}`, !!r.querySelector(`[data-efc-lang] a[data-lang="${L.code}"][aria-current="true"]`));
  }
}
console.log(fails.slice(0, 40).join('\n'));
console.log(`\n${pass}/${pass + fail} passed · published: ` + LANGS.map((L) => `${L.code} ${published[L.code].size}`).join(' · '));
process.exitCode = fail ? 1 : 0;
