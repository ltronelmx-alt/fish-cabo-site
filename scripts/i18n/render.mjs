// EXOTIC International — generates /fr/ /de/ /zh/ /hi/ /ja/ from the built English site (run by postbuild).
// Rules (owner 2026-12-13): English URLs unchanged; one page per language under its prefix; self-canonical; reciprocal
// hreflang + x-default (English); no forced redirect; a page is published in a language ONLY when 100 % of its text
// is translated and structurally valid (never a page mixing languages). English pages only gain hreflang links and the
// language switcher. Report: i18n/report.json. I18N_STRICT=1 fails the build if a translation is missing or broken.
import { readFileSync, writeFileSync, mkdirSync, existsSync, globSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { collect, parseHtml, SKIP_PAGE, LANGS, EN, ALL, SITE, safeSegment, keyOf, norm } from './lib.mjs';
import vm from 'node:vm';

const DIST = process.env.I18N_DIST || 'dist';
const ROOT = new URL('../../', import.meta.url).pathname;
const tr = Object.fromEntries(LANGS.map((L) => [L.code, (() => { const f = join(ROOT, `i18n/${L.code}.json`); return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : {}; })()]));
const jsStrings = (() => { const f = join(ROOT, 'i18n/js-strings.json'); return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : []; })();

const files = globSync('**/*.html', { cwd: DIST }).filter((f) => !SKIP_PAGE(f)).sort();
const pathOf = (rel) => '/' + rel.replace(/(^|\/)index\.html$/, '$1').replace(/\.html$/, '');
const relOfPath = new Map(files.map((f) => [pathOf(f).replace(/\/$/, '') || '/', f]));

// ---- pass 1: which pages are complete in which language ----
const pages = files.map((rel) => ({ rel, path: pathOf(rel), html: readFileSync(join(DIST, rel), 'utf8') }));
const report = { generatedAt: new Date().toISOString(), pages: pages.length, languages: {} };
const ok = {}; // ok[code] = Set of English paths published in that language
for (const L of LANGS) {
  const set = new Set(); const missing = new Map(); const broken = [];
  for (const p of pages) {
    const items = collect(parseHtml(p.html));
    let complete = true;
    for (const it of items) {
      const t = tr[L.code][it.key];
      // a report card (listing, "latest log", "next" link) of a report not translated yet is simply left out of that page
      if (!t && it.el?.closest?.('[data-i18n-card]')) continue;
      if (!t) { complete = false; missing.set(it.key, it.text); continue; }
      if (!safeSegment(it.kind, it.text, t)) { complete = false; broken.push({ key: it.key, page: p.rel }); }
    }
    if (complete && /^(terms-conditions|privacy-policy)\.html$/.test(p.rel) && !JSON.parse(readFileSync(join(ROOT, 'i18n/legal-notices.json'), 'utf8'))[L.code]) complete = false;
    if (complete) set.add(p.path);
  }
  ok[L.code] = set;
  report.languages[L.code] = { published: set.size, of: pages.length, missingSegments: missing.size, brokenSegments: broken.length, brokenSample: broken.slice(0, 10), missingSample: [...missing.values()].slice(0, 10) };
}

const SKIP_LINK = /^\/(api|media|og|fonts|_astro|js|css|admin|booking-admin|cms|fr|de|zh|hi|ja)(\/|$)/;
const dec = (p) => { try { return decodeURIComponent(p); } catch { return p; } };
const localize = (href0, code) => {
  if (!href0) return href0;
  // 2026-12-14 (SEO audit): absolute links to our own site and %20 paths (report categories/tags) are localized too
  const pre = href0 === SITE || href0.startsWith(SITE + '/') ? SITE : '';
  const href = pre ? href0.slice(SITE.length) || '/' : href0;
  if (!href.startsWith('/') || href.startsWith('//') || SKIP_LINK.test(href)) return href0;
  const m = href.match(/^([^?#]*)(.*)$/); const p = (m[1].replace(/\/$/, '') || '/');
  if (/\.[a-z0-9]{2,5}$/i.test(p)) return href0; // files (.xml, .txt, .pdf…)
  // reports pagination: /fishing-reports?offset=… is rewritten by the Worker for English only → the static translated page
  if (p === '/fishing-reports' && /[?&]offset=/.test(m[2]) && ok[code].has('/fishing-reports/older')) return `${pre}/${code}/fishing-reports/older`;
  if (!ok[code].has(dec(p))) return href0; // target not available in that language → English page
  return `${pre}/${code}${p === '/' ? '/' : p}${m[2]}`;
};
const abs = (code, path) => `${SITE}${code === 'en' ? '' : `/${code}`}${path === '/' ? '/' : encodeURI(dec(path))}`;
const altsOf = (path) => ALL.filter((L) => L.code === 'en' || ok[L.code].has(path));

function head(root, path, L) {
  const h = root.querySelector('head');
  for (const l of h.querySelectorAll('link[rel="alternate"][hreflang]')) l.remove();
  const alts = altsOf(path);
  const canon0 = h.querySelector('link[rel="canonical"]')?.getAttribute('href') || '';
  const selfCanon = !canon0 || dec(new URL(canon0, SITE).pathname.replace(/\/$/, '') || '/') === dec(path) && !new URL(canon0, SITE).search;
  if (alts.length > 1 && selfCanon) { // hreflang only where the page is its own canonical (SEO audit 2026-12-14)
    const tags = alts.map((A) => `<link rel="alternate" hreflang="${A.hreflang}" href="${abs(A.code, path)}"/>`).join('') + `<link rel="alternate" hreflang="x-default" href="${abs('en', path)}"/>`;
    const canon = h.querySelector('link[rel="canonical"]');
    if (canon) canon.insertAdjacentHTML('afterend', tags); else h.insertAdjacentHTML('beforeend', tags);
  }
  if (L.code === 'en') return;
  const canon = h.querySelector('link[rel="canonical"]');
  if (canon) { const c = canon.getAttribute('href') || ''; if (c.startsWith(SITE)) canon.setAttribute('href', /[?&]offset=/.test(c) ? abs(L.code, path) : SITE + '/' + L.code + (c.slice(SITE.length).replace(/^\/$/, '/') || '/')); }
  for (const m of h.querySelectorAll('meta[property="og:url"], meta[name="twitter:url"], meta[itemprop="url"]')) { const c = m.getAttribute('content') || ''; if (c.startsWith(SITE)) m.setAttribute('content', SITE + '/' + L.code + (c.slice(SITE.length) || '/')); }
  const loc = h.querySelectorAll('meta[property="og:locale"]');
  if (loc.length) for (const m of loc) m.setAttribute('content', L.og);
  else h.insertAdjacentHTML('beforeend', `<meta property="og:locale" content="${L.og}"/>`);
}

function ld(root, L) {
  for (const s of root.querySelectorAll('script[type="application/ld+json"]')) {
    let data; try { data = JSON.parse(s.innerHTML); } catch { continue; }
    const fix = (o) => {
      if (Array.isArray(o)) return o.forEach(fix);
      if (!o || typeof o !== 'object') return;
      const entity = /#(business|website)$/.test(o['@id'] || '') || ['LocalBusiness', 'Organization', 'WebSite'].includes(o['@type']);
      if (!entity) {
        for (const k of ['url', 'item', '@id', 'mainEntityOfPage']) {
          if (typeof o[k] === 'string' && o[k].startsWith(SITE + '/') ) { const u = new URL(o[k]); const p = u.pathname.replace(/\/$/, '') || '/'; if (ok[L.code].has(p)) o[k] = `${SITE}/${L.code}${p === '/' ? '/' : p}${u.search}${u.hash}`; }
        }
        if (['WebPage', 'Article', 'BlogPosting', 'FAQPage', 'AboutPage', 'CollectionPage', 'VideoObject', 'HowTo', 'Service'].includes(o['@type'])) o.inLanguage = L.hreflang;
      } else if (/#website$/.test(o['@id'] || '')) o.inLanguage = ALL.filter((A) => A.code === 'en' || ok[A.code].size).map((A) => A.hreflang); // one site, all its languages (GEO audit)
      for (const v of Object.values(o)) if (v && typeof v === 'object') fix(v);
    };
    fix(data); s.set_content(JSON.stringify(data).replace(/</g, '\\u003c'));
  }
}

function switcher(root, path, L) {
  for (const box of root.querySelectorAll('[data-efc-lang]')) {
    for (const a of box.querySelectorAll('a[data-lang]')) {
      const code = a.getAttribute('data-lang');
      if (code !== 'en' && !ok[code].has('/')) { (a.closest('li') || a).remove(); continue; } // language not published yet: not offered
      const target = code === 'en' ? abs('en', path) : ok[code].has(path) ? abs(code, path) : `${SITE}/${code}/`;
      a.setAttribute('href', target.slice(SITE.length) || '/');
      if (code === L.code) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
    }
    const cur = box.querySelector('[data-lang-current]'); if (cur) cur.set_content(L.code.toUpperCase());
  }
}

// strings carrying a phone number or an e-mail address (confirmed-customer texts of /book-now/*) are only shipped on the
// booking pages — never on public pages (owner rule: no number for prospects; regression found 2026-12-14)
const PRIVATE_STR = /\+\d[\d\s().-]{7,}\d|[\w.+-]+@[\w-]+\.[a-z]{2,}/i;
function jsDict(root, L, path = '') {
  if (L.code === 'en' || !jsStrings.length) return;
  const booking = path === '/book-now/confirmation'; // the only page whose script shows those confirmed-customer texts
  const d = {}; for (const s of jsStrings) { if (!booking && PRIVATE_STR.test(s)) continue; const t = tr[L.code][keyOf(s)]; if (t && (booking || !PRIVATE_STR.test(t))) d[s] = t; }
  (root.querySelector('body') || root.querySelector('head')).insertAdjacentHTML('beforeend', `<script type="application/json" id="efc-i18n">${JSON.stringify({ lang: L.code, t: d }).replace(/</g, '\\u003c')}</script>`);
}

let written = 0;
for (const p of pages) {
  // English page: hreflang + switcher only
  const enRoot = parseHtml(p.html); head(enRoot, p.path, EN); switcher(enRoot, p.path, EN);
  // the #website node lists every published language on every page, English included (same node everywhere)
  for (const sc of enRoot.querySelectorAll('script[type="application/ld+json"]')) {
    let d; try { d = JSON.parse(sc.innerHTML); } catch { continue; }
    let hit = false; const v = (o) => { if (Array.isArray(o)) return o.forEach(v); if (!o || typeof o !== 'object') return; if (/#website$/.test(o['@id'] || '') && o.inLanguage) { o.inLanguage = ALL.filter((A) => A.code === 'en' || ok[A.code].size).map((A) => A.hreflang); hit = true; } for (const x of Object.values(o)) if (x && typeof x === 'object') v(x); };
    v(d); if (hit) sc.set_content(JSON.stringify(d).replace(/</g, '\\u003c'));
  }
  writeFileSync(join(DIST, p.rel), enRoot.toString());
  for (const L of LANGS) {
    if (!ok[L.code].has(p.path)) continue;
    const root = parseHtml(p.html);
    const items = collect(root);
    for (const it of items) if (!tr[L.code][it.key]) it.el?.closest?.('[data-i18n-card]')?.remove();
    for (const it of collect(root)) it.apply(tr[L.code][it.key]);
    root.querySelector('html')?.setAttribute('lang', L.html);
    for (const a of root.querySelectorAll('a[href]')) if (!a.closest('[data-efc-lang]')) a.setAttribute('href', localize(a.getAttribute('href'), L.code));
    if (/^(terms-conditions|privacy-policy)\.html$/.test(p.rel)) { // legal pages: prevalence notice (owner 2026-12-13)
      const notices = JSON.parse(readFileSync(join(ROOT, 'i18n/legal-notices.json'), 'utf8'));
      const h1 = root.querySelector('main h1'); const note = notices[L.code]?.[p.rel.startsWith('terms') ? 'terms' : 'privacy'];
      if (h1 && note) h1.insertAdjacentHTML('afterend', `<p class="efc-legal-notice"><em>${note}</em></p>`);
    }
    head(root, p.path, L); ld(root, L); switcher(root, p.path, L); jsDict(root, L, p.path);
    const out = join(DIST, L.code, p.rel); mkdirSync(dirname(out), { recursive: true }); writeFileSync(out, root.toString()); written++;
  }
}

// ---- chat assistant dictionaries loaded on demand (2026-12-14): dist/js/chat/<lang>.json = { English chat text: translation }
// for DE / ZH / HI / JA (FR is built into the chat). Fetched by public/js/efc-chat.js only when a visitor needs that language
// on a page of another language — nothing is added to the pages. Same translations as the #efc-i18n map.
{
  const code = readFileSync(join(ROOT, 'public/js/efc-chat.js'), 'utf8');
  const start = code.indexOf('const I18N = {'), end = code.indexOf('// SAFE RENDERING');
  const en = new Set();
  if (start >= 0 && end > start) {
    const block = code.slice(start, end).replace(/^\/\/ =+$/gm, '');
    const values = (o) => { for (const v of Object.values(o || {})) typeof v === 'string' ? (/\p{L}/u.test(v) && en.add(v)) : v && typeof v === 'object' && values(v); };
    for (const [booking, card] of [['open', 'on'], ['open', 'off'], ['closed', 'on']]) {
      const doc = { documentElement: { dataset: { booking, card }, lang: 'en-US' }, getElementById: () => null };
      const r = vm.runInNewContext(`${block}\n;({ en: I18N.en, pre: PRE_LAUNCH.en, wise: WISE_ONLY.en })`, { document: doc, Object, JSON, String });
      values(r.en); values(r.pre); values(r.wise);
    }
  }
  const dir = join(DIST, 'js/chat'); mkdirSync(dir, { recursive: true });
  const counts = {};
  for (const code2 of ['de', 'zh', 'hi', 'ja']) {
    const d = {}; for (const s of en) { const t = tr[code2]?.[keyOf(s)] || tr[code2]?.[keyOf(norm(s))]; if (t) d[s] = t; }
    writeFileSync(join(dir, `${code2}.json`), JSON.stringify(d));
    counts[code2] = `${Object.keys(d).length}/${en.size}`;
  }
  console.log('i18n: chat dictionaries ' + Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(' · '));
}

// ---- sitemap: alternates on every URL + the translated URLs ----
const smf = join(DIST, 'sitemap.xml');
if (existsSync(smf)) {
  let sm = readFileSync(smf, 'utf8');
  if (!sm.includes('xmlns:xhtml')) sm = sm.replace('<urlset ', '<urlset xmlns:xhtml="http://www.w3.org/1999/xhtml" ');
  const extra = [];
  sm = sm.replace(/<url>([\s\S]*?)<\/url>/g, (m, inner) => {
    const loc = (inner.match(/<loc>([^<]+)<\/loc>/) || [])[1]; if (!loc) return m;
    const path = (loc.slice(SITE.length).replace(/\/$/, '')) || '/';
    const alts = altsOf(path); if (alts.length < 2) return m;
    const links = alts.map((A) => `<xhtml:link rel="alternate" hreflang="${A.hreflang}" href="${abs(A.code, path)}"/>`).join('') + `<xhtml:link rel="alternate" hreflang="x-default" href="${abs('en', path)}"/>`;
    const lm = (inner.match(/<lastmod>[^<]+<\/lastmod>/) || [''])[0];
    for (const A of alts) if (A.code !== 'en') extra.push(`<url><loc>${abs(A.code, path)}</loc>${lm}${links}</url>`);
    return `<url>${inner}${links}</url>`;
  });
  sm = sm.replace('</urlset>', extra.join('') + '</urlset>');
  writeFileSync(smf, sm);
  report.sitemap = { translatedUrls: extra.length };
}
// path-specific headers (noindex on booking result pages) mirrored for every language
const hf = join(DIST, '_headers');
if (existsSync(hf)) {
  let h = readFileSync(hf, 'utf8');
  const block = (h.match(/\n\/book-now\/\*\n(?:[ \t]+.*\n)+/) || [])[0];
  if (block) for (const L of LANGS) if (!h.includes(`/${L.code}/book-now/*`)) h += block.replace('/book-now/*', `/${L.code}/book-now/*`);
  writeFileSync(hf, h);
}
writeFileSync(join(ROOT, 'i18n/report.json'), JSON.stringify(report, null, 1));
console.log(`i18n: ${written} translated pages written · ` + LANGS.map((L) => `${L.code} ${report.languages[L.code].published}/${pages.length}`).join(' · '));
if (process.env.I18N_STRICT === '1' && LANGS.some((L) => report.languages[L.code].published !== pages.length)) { console.error('i18n: STRICT — incomplete translations, see i18n/report.json'); process.exit(1); }
