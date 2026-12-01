// GEO / entity tests (audit 2026-12-01, agent 02). Static: reads dist/ after `npm run build` — no server, no port.
// node tests/geo-entity.mjs
import fs from 'fs';
import path from 'path';

const DIST = 'dist';
const E = JSON.parse(fs.readFileSync('src/data/entity.json', 'utf8'));
const site = fs.readFileSync('src/data/site.ts', 'utf8');
let fail = 0;
const t = (name, ok, info = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ' ' + info}`); if (!ok) fail++; };

// 1. entity.json consistent with site.ts (single source of truth for visible data)
t('entity name = SITE.name', site.includes(`name: '${E.business.name}'`));
t('entity geo = SITE.gps', site.includes(`gps: { lat: ${E.business.geo.latitude}, lng: ${E.business.geo.longitude} }`));
t('entity street = SITE.address', site.includes(`streetAddress: '${E.business.address.streetAddress}'`) && site.includes(`postalCode: '${E.business.address.postalCode}'`));
t('entity foundingDate 2014', E.business.foundingDate === '2014' && site.includes("foundingDate: '2014'"));
t('entity sameAs ⊂ site.ts links', E.business.sameAs.every((u) => site.includes(u)));
t('website publisher -> #business', E.website.publisher['@id'] === E.business['@id'] && E.website.name === E.business.name);

// 2. built pages
const files = [];
(function walk(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) { if (!/^(admin|_astro|media|css|js|fonts|og)$/.test(f)) walk(p); } else if (f.endsWith('.html')) files.push(p); } })(DIST);
let bad = 0, rating = 0;
for (const f of files) {
  const h = fs.readFileSync(f, 'utf8');
  for (const m of h.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g)) { try { JSON.parse(m[1]); } catch { bad++; } if (/"(Review|AggregateRating)"|aggregateRating|reviewRating/.test(m[1])) rating++; }
}
t('all JSON-LD blocks parse', bad === 0, `${bad} invalid`);
t('no Review / AggregateRating structured data', rating === 0, `${rating} found`);

const NEW = { 'about-exotic-fish-cabo': 'About Exotic Fish Cabo', 'san-jose-del-cabo-vs-cabo-san-lucas-fishing': 'San José del Cabo vs Cabo San Lucas for Sportfishing' };
const titles = new Map();
for (const f of files) { const m = fs.readFileSync(f, 'utf8').match(/<title>([^<]*)<\/title>/); if (m) titles.set(m[1], (titles.get(m[1]) || 0) + 1); }
for (const [slug, h1] of Object.entries(NEW)) {
  const h = fs.readFileSync(`${DIST}/${slug}.html`, 'utf8');
  const title = (h.match(/<title>([^<]*)<\/title>/) || [])[1] || '';
  const desc = (h.match(/<meta name="description" content="([^"]*)"/) || [])[1] || '';
  t(`${slug}: one H1 "${h1}"`, (h.match(/<h1[\s>]/g) || []).length === 1 && h.includes(`<h1>${h1}</h1>`));
  t(`${slug}: unique title 30-60`, title.length >= 30 && title.length <= 60 && titles.get(title) === 1, `${title.length} "${title}"`);
  t(`${slug}: meta description 70-160`, desc.length >= 70 && desc.length <= 160, String(desc.length));
  t(`${slug}: self canonical`, h.includes(`<link rel="canonical" href="https://fish-cabo.com/${slug}">`));
  t(`${slug}: Base layout (header + footer)`, /<header/.test(h) && /<footer class="ftr"/.test(h));
  t(`${slug}: business entity in graph`, h.includes('"@id":"https://fish-cabo.com/#business","name":"Exotic Fish Cabo"'));
  t(`${slug}: no exact price (only From $350 / From $600)`, !/\$\s?(?!350\b|600\b)\d{2,}/.test(h.replace(/<script[\s\S]*?<\/script>/g, '').replace(/"priceRange":"[^"]*"/g, '')));
  t(`${slug}: no captain/boat name, no founder name`, !/Captain [A-Z][a-z]+|Lo[iï]c/.test(h.replace(/<script[\s\S]*?<\/script>/g, '')));
  t(`${slug}: linked from the footer of every page`, files.every((f) => fs.readFileSync(f, 'utf8').includes(`href="/${slug}"`)));
}

// 3. FAQ / CSL direct answers + GEO-009
const faq = fs.readFileSync(`${DIST}/cabo-fishing-faq.html`, 'utf8');
for (const q of ['Is San José del Cabo or Cabo San Lucas better for fishing?', 'How far ahead should we book, and how do we pay?', 'What happens if the weather is bad?', 'How far are the fishing grounds from the marina?'])
  t(`FAQ has "${q}"`, faq.includes(q));
t('FAQ: no "required by law"', !/required by law/.test(faq));
t('FAQ links to comparison page', faq.includes('href="/san-jose-del-cabo-vs-cabo-san-lucas-fishing"'));
t('CSL page links to comparison page', fs.readFileSync(`${DIST}/cabo-san-lucas-fishing-charters.html`, 'utf8').includes('href="/san-jose-del-cabo-vs-cabo-san-lucas-fishing"'));

// 4. footer address (SEO-010), no phone/email added to the footer
const home = fs.readFileSync(`${DIST}/index.html`, 'utf8');
const ftr = home.slice(home.indexOf('<footer class="ftr"'), home.indexOf('</footer>'));
t('footer shows address', /<address class="ftr-addr"[^>]*>[\s\S]*Puerto Los Cabos Marina[\s\S]*Bd Tiburón, La Playa, 23403[\s\S]*San José del Cabo, Baja California Sur[\s\S]*Mexico/.test(ftr));
t('footer has no phone/email', !/\+52|624-?122|contact@fish-cabo\.com|mailto:|tel:/.test(ftr));

// 5. llms.txt
const llms = fs.existsSync(`${DIST}/llms.txt`) ? fs.readFileSync(`${DIST}/llms.txt`, 'utf8') : '';
t('llms.txt present, no price', llms.startsWith('# Exotic Fish Cabo') && !/\$\d/.test(llms));

console.log(fail ? `\n${fail} FAILED` : '\nALL PASS');
process.exit(fail ? 1 : 0);
