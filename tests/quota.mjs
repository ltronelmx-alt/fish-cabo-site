// Quota standard (owner GO 2026-12-14): static pages must NOT run the Worker, dynamic routes must, and nothing that the
// Worker used to guarantee for pages may be lost (security headers, old-URL 301s, noindex rules, canonical/hreflang).
// Local only. The Worker marks its own responses with x-efc-worker: 1 when TEST_MARK_WORKER=1 on a localhost host.
//
// Usage (after `npm run build`, staging) or `npm run build:prod` with MODE=prod:
//   npx wrangler dev --port 8830 --local --persist-to /tmp/wq --var TEST_MARK_WORKER:1 --var SITE_ENV:staging --var ADMIN_PASSWORD:x
//   BASE=http://127.0.0.1:8830 node tests/quota.mjs
const BASE = process.env.BASE || 'http://127.0.0.1:8830';
const PROD = process.env.MODE === 'prod';
let pass = 0, fail = 0;
const t = (name, ok, info = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : `  ${String(info).slice(0, 300)}`}`); };
const get = (p, o = {}) => fetch(BASE + p, { redirect: 'manual', ...o });
const viaWorker = (r) => r.headers.get('x-efc-worker') === '1';

const PAGES = ['/', '/fishing-boats', '/fishing-charters', '/cabo-fishing-faq', '/terms-conditions', '/contact', '/book-now',
  '/fishing-reports/older', '/fr/', '/de/fishing-boats', '/zh/', '/hi/', '/ja/', '/fr/terms-conditions', '/404-does-not-exist'];
const SEC = { 'content-security-policy': /default-src 'self'/, 'x-content-type-options': /nosniff/, 'x-frame-options': /DENY/,
  'strict-transport-security': /max-age=31536000/, 'referrer-policy': /strict-origin/, 'permissions-policy': /camera=\(\)/ };

for (const p of PAGES) {
  const r = await get(p);
  const ok = p.includes('does-not-exist') ? r.status === 404 : r.status === 200;
  t(`${p} served (${r.status})`, ok || (PROD && p === '/book-now' && r.status === 404));
  t(`${p} without the Worker`, !viaWorker(r));
  for (const [h, re] of Object.entries(SEC)) t(`${p} ${h}`, re.test(r.headers.get(h) || ''), r.headers.get(h));
  if (r.status === 200 && !p.includes('book-now')) {
    const html = await r.text();
    t(`${p} canonical`, /<link (?=[^>]*rel="canonical")[^>]*href="https:\/\/fish-cabo\.com/.test(html));
    if (['/', '/fr/', '/ja/', '/fishing-boats'].includes(p)) t(`${p} hreflang + x-default`, /hreflang="x-default"/.test(html) && /hreflang="ja"/.test(html));
    t(`${p} robots meta/header as expected`, PROD ? !/noindex/.test(r.headers.get('x-robots-tag') || '') : /noindex/.test(r.headers.get('x-robots-tag') || ''), r.headers.get('x-robots-tag'));
  }
}
// private booking sub-pages and the CMS stay noindex + no-store without the Worker
for (const p of ['/book-now/confirmation', '/admin/']) {
  const r = await get(p);
  t(`${p} noindex`, /noindex/.test(r.headers.get('x-robots-tag') || ''), r.status + ' ' + r.headers.get('x-robots-tag'));
  t(`${p} no-store`, /no-store/.test(r.headers.get('cache-control') || ''));
  t(`${p} without the Worker`, !viaWorker(r));
}
// static files: long cache, no Worker
for (const p of ['/favicon.ico', '/llms.txt']) { const r = await get(p); t(`${p} without the Worker`, r.status === 200 && !viaWorker(r), r.status); }

// old URLs: one 301 to the apex, without the Worker
const R = JSON.parse(await (await import('node:fs/promises')).readFile('src/data/redirects.json', 'utf8'));
for (const [from, to] of Object.entries(R).filter(([k]) => k.startsWith('/')).slice(0, 4)) {
  for (const f of [from, from + '/']) {
    const r = await get(f);
    t(`301 ${f}`, r.status === 301 && r.headers.get('location') === `https://fish-cabo.com${to}`, `${r.status} ${r.headers.get('location')}`);
    t(`301 ${f} without the Worker`, !viaWorker(r));
  }
}

// dynamic routes still run the Worker (API, admin, reports pagination, robots)
const dyn = [['/api/booking/boats', (r) => r.status === 200 || r.status === 503], ['/booking-admin', (r) => r.status === 200 || r.status === 401 || r.status === 403],
  ['/fishing-reports?offset=1700000000000', (r) => r.status === 200], ['/robots.txt', (r) => r.status === 200], ['/api/nope', (r) => r.status === 404]];
for (const [p, okf] of dyn) { const r = await get(p); t(`${p} runs the Worker`, viaWorker(r) && okf(r), `${r.status} ${r.headers.get('x-efc-worker')}`); }
{ const r = await get('/api/contact', { method: 'POST', body: new FormData() }); t('POST /api/contact runs the Worker', viaWorker(r)); }
{ const r = await get('/api/booking/assist', { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://evil.example' }, body: '{"text":"hi"}' }); t('assist Origin protection kept', viaWorker(r) && r.status === 403, r.status); }
{ const r = await get('/api/admin/summary'); t('admin API protected', viaWorker(r) && (r.status === 401 || r.status === 403), r.status); }

// _headers carries the workers.dev noindex rule (production Worker / previews on *.workers.dev)
const hdr = await (await import('node:fs/promises')).readFile('dist/_headers', 'utf8');
t('_headers: www host is noindex until the owner adds the www→apex Redirect Rule', /https:\/\/www\.fish-cabo\.com\/\*\n {2}X-Robots-Tag: noindex/.test(hdr));
t('_headers: workers.dev noindex rule', /https:\/\/:name\.:account\.workers\.dev\/\*\n {2}X-Robots-Tag: noindex, nofollow/.test(hdr));
const wr = await (await import('node:fs/promises')).readFile('wrangler.jsonc', 'utf8');
t('wrangler: run_worker_first limited to dynamic routes', /"run_worker_first": \["\/api\/\*", "\/booking-admin", "\/booking-admin\/\*", "\/fishing-reports", "\/robots\.txt"\]/.test(wr));

console.log(`\nquota: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
