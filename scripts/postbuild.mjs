// Runs after `astro build`. Writes _headers, robots.txt and sitemap.xml.
// Staging (default): everything is noindex and robots.txt blocks all crawlers.
// Production: only when PUBLIC_SITE_ENV=production is set explicitly.
import { readdirSync, statSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';

const DIST = 'dist';
const SITE = 'https://fish-cabo.com';
const isProd = process.env.PUBLIC_SITE_ENV === 'production';
// PUBLIC LAUNCH SWITCH (src/data/launch.json): a production build made while online booking is closed carries NO
// /book-now pages (they answer 404 like any unknown URL) and no /book-now sitemap entry.
const bookingOpen = !isProd || JSON.parse(readFileSync('src/data/launch.json', 'utf8')).PUBLIC_BOOKING_LAUNCHED === true;
if (!bookingOpen) { rmSync(join(DIST, 'book-now.html'), { force: true }); rmSync(join(DIST, 'book-now'), { recursive: true, force: true }); console.log('postbuild: online booking CLOSED (launch.json) — /book-now pages removed from the production build'); }

const csp = [
  "default-src 'self'",
  "img-src 'self' data: https://i.ytimg.com",
  "script-src 'self' https://static.cloudflareinsights.com https://challenges.cloudflare.com",
  "connect-src 'self' https://cloudflareinsights.com",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  "frame-src https://challenges.cloudflare.com https://www.youtube-nocookie.com https://www.youtube.com https://player.vimeo.com https://www.google.com",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  'upgrade-insecure-requests',
].join('; ');

const headers = `/*
  Content-Security-Policy: ${csp}
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()
  Strict-Transport-Security: max-age=31536000; includeSubDomains
  X-Frame-Options: DENY
${isProd ? '' : '  X-Robots-Tag: noindex, nofollow\n'}
https://:name.:account.workers.dev/*
  X-Robots-Tag: noindex, nofollow

https://www.fish-cabo.com/*
  X-Robots-Tag: noindex, follow

/admin/*
  ! Content-Security-Policy
  Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-eval'; style-src 'self' 'unsafe-inline' https://unpkg.com; img-src 'self' data: blob: https:; connect-src 'self' https://api.github.com https://github.com https://unpkg.com https://*.githubusercontent.com; frame-src 'self' blob:; font-src 'self' data: https://unpkg.com; frame-ancestors 'none'
  X-Robots-Tag: noindex, nofollow
  Cache-Control: no-store

/book-now/*
  X-Robots-Tag: noindex, nofollow
  Cache-Control: no-store

/deploy-info.json
  X-Robots-Tag: noindex, nofollow
  Cache-Control: no-store

/_astro/*
  Cache-Control: public, max-age=31536000, immutable

/fonts/*
  Cache-Control: public, max-age=31536000, immutable

/css/*
  Cache-Control: public, max-age=31536000, immutable

/media/*
  Cache-Control: public, max-age=31536000, immutable

/og/*
  Cache-Control: public, max-age=31536000, immutable

/js/*
  Cache-Control: public, max-age=31536000, immutable

/favicon.ico
  Cache-Control: public, max-age=31536000
`;
writeFileSync(join(DIST, '_headers'), headers);

// 2026-12-15: the motion loader inside efc-chat.js gets the real hash of each file it loads (/js and /css are cached a year)
{
  const { createHash } = await import('node:crypto');
  const h = (f) => createHash('sha1').update(readFileSync(join(DIST, f))).digest('hex').slice(0, 8);
  const p = join(DIST, 'js/efc-chat.js');
  const src = readFileSync(p, 'utf8');
  const out = src.replace('__EFC_V_MCSS__', h('css/efc-motion.css')).replace('__EFC_V_MJS__', h('js/efc-motion.js')).replace('__EFC_V_LENIS__', h('js/lenis.min.js'));
  if (/__EFC_V_/.test(out)) throw new Error('postbuild: motion loader version token left in efc-chat.js');
  writeFileSync(p, out);
}

// Quota standard 2026-12-14: old-URL 301s (src/data/redirects.json) are applied by Workers Static Assets (_redirects),
// before any Worker — same single hop to https://fish-cabo.com<new path> as worker/index.ts did, with or without a final slash.
{
  const R = JSON.parse(readFileSync('src/data/redirects.json', 'utf8'));
  const lines = Object.entries(R).filter(([k]) => k.startsWith('/')).flatMap(([from, to]) => [`${from} https://fish-cabo.com${to} 301`, `${from}/ https://fish-cabo.com${to} 301`]);
  writeFileSync(join(DIST, '_redirects'), lines.join('\n') + '\n');
}

// F10 — any image still referenced on a Squarespace host (body images such as Brooke.webp or the author avatar) is
// served from the byte-for-byte copy made by .github/workflows/mirror-og.yml, when that copy exists.
{
  const mirror = JSON.parse(readFileSync('src/data/og-mirror.json', 'utf8'));
  const walkH = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walkH(p) : p.endsWith('.html') ? [p] : []; });
  let n = 0;
  for (const f of walkH(DIST)) {
    const html = readFileSync(f, 'utf8');
    const out = html.replace(/(src="|content=")?((?:https?:)?\/\/(?:static1\.squarespace\.com|images\.squarespace-cdn\.com)\/[^"\s)]+)/g, (m, attr, url) => {
      const key = url.replace(/^https?:/, '').split('?')[0];
      const local = mirror[key];
      if (!local) return m;
      n++;
      return (attr || '') + (attr === 'src="' ? local : SITE + local);
    });
    if (out !== html) writeFileSync(f, out);
  }
  console.log(`postbuild: ${n} Squarespace-hosted image references replaced by self-hosted copies`);
}

// Sitemap: the ORIGINAL Squarespace sitemap (same URLs, same lastmod), plus Fishing Reports created later in the CMS.
const orig = readFileSync('src/data/original-sitemap.xml', 'utf8');
const known = new Set([...orig.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replace(SITE, '') || '/'));
const extra = [];
try {
  for (const f of readdirSync(join(DIST, 'fishing-reports'))) {
    if (!f.endsWith('.html')) continue;
    const path = '/fishing-reports/' + f.replace(/\.html$/, '');
    if (path === '/fishing-reports/older' || known.has(path)) continue;
    // lastmod = the post's own publication date from the CMS (never the build time)
    let date = '';
    try { date = (readFileSync(join('src/content/fishing-reports', f.replace(/\.html$/, '.md')), 'utf8').match(/^date:\s*["']?(\d{4}-\d{2}-\d{2})/m) || [])[1] || ''; } catch {}
    extra.push(`<url><loc>${SITE}${path}</loc>${date ? `<lastmod>${date}</lastmod>` : ''}</url>`);
  }
} catch {}
// New pages (audit 2026-12-01, agent 02 GEO): About + San José del Cabo vs Cabo San Lucas. lastmod = date the content was written.
for (const [p, d] of [['/about-exotic-fish-cabo', '2026-12-01'], ['/san-jose-del-cabo-vs-cabo-san-lucas-fishing', '2026-12-01']])
  if (existsSync(join(DIST, p.slice(1) + '.html')) && !known.has(p)) extra.push(`<url><loc>${SITE}${p}</loc><lastmod>${d}</lastmod></url>`);
// Booking page (new URL, indexable). Its private sub-pages (/book-now/confirmation, /book-now/canceled) are noindex.
try { readFileSync(join(DIST, 'book-now.html')); if (!known.has('/book-now')) extra.push(`<url><loc>${SITE}/book-now</loc></url>`); } catch {}
// F7 — /cabo-fishing is a duplicate of the homepage and canonicalises to "/": list the canonical homepage URL instead
const fixed = orig.replace(`<loc>${SITE}/cabo-fishing</loc>`, `<loc>${SITE}/</loc>`);
// F9 — sitemap <image:loc>: the exact same files, self-hosted (all 102 references have a local copy in /media)
const manifestS = JSON.parse(readFileSync('src/data/media-manifest.json', 'utf8'));
const mkeyS = (p) => { const d = decodeURIComponent(p.replace(/\+/g, ' ')).replace(/\/$/, ''); const [id, ...r] = d.split('/'); return `${id}/${r.join('/').replace(/\.[a-z0-9]+$/i, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`; };
const fixedImg = fixed.replace(/<image:loc>https?:\/\/images\.squarespace-cdn\.com\/content\/v1\/6911316472567617bebc28b5\/([^<?]+)(?:\?[^<]*)?<\/image:loc>/g, (m, p) => {
  const k = mkeyS(p); const e = manifestS[k];
  return e ? `<image:loc>${SITE}/media/${k}-${e.widths.at(-1)}.webp</image:loc>` : m;
});
// Images removed from the pages at the owner's request (src/data/removed-images.json) are removed from the image sitemap too
const removedImgs = JSON.parse(readFileSync('src/data/removed-images.json', 'utf8')).paths.map((p) => p.split('/')[0]);
const cleanImg = removedImgs.reduce((x, id) => x.replace(new RegExp(`\\s*<image:image>\\s*<image:loc>[^<]*${id}[^<]*</image:loc>[\\s\\S]*?</image:image>`, 'g'), ''), fixedImg);
// New pages created after the migration (audit 2026-12-01): the cost page (SEO-002) and the 2 report categories (SEO-006: the
// only complete list of each series, kept indexable). Tag pages stay out of the sitemap (noindex, follow).
const NEW_PAGES = ['/fishing-charter-cost-san-jose-del-cabo', '/fishing-experience', '/terminos-y-condiciones', '/aviso-de-privacidad']; // + Spanish legal reference pages 2026-12-19 // + home split 2026-12-19
for (const p of NEW_PAGES) { try { readFileSync(join(DIST, p.slice(1) + '.html')); if (!known.has(p)) extra.push(`<url><loc>${SITE}${p}</loc></url>`); } catch {} }
try { for (const f of readdirSync(join(DIST, 'fishing-reports', 'category'))) if (f.endsWith('.html')) extra.push(`<url><loc>${SITE}/fishing-reports/category/${encodeURIComponent(f.replace(/\.html$/, ''))}</loc></url>`); } catch {}
const sitemap0 = extra.length ? cleanImg.replace('</urlset>', extra.join('') + '</urlset>') : cleanImg;

// SEO-007 (audit 2026-12-01): REAL lastmod dates instead of the frozen Squarespace ones.
//   - a page = the latest of (its original Squarespace lastmod, the last git commit of its source files);
//   - a Fishing Report = its own date (or `updated`), never older than the Squarespace value;
//   - pages that list the latest reports (/, /fishing-reports, the categories) = also the date of the newest report they show.
// Without git history (e.g. a build from a tarball), the original lastmod is kept: never the build time.
const reportsMeta = readdirSync('src/content/fishing-reports').filter((f) => f.endsWith('.md')).map((f) => {
  const src = readFileSync(join('src/content/fishing-reports', f), 'utf8');
  const get = (k) => ((src.match(new RegExp(`^${k}:\\s*["']?(\\d{4}-\\d{2}-\\d{2})`, 'm')) || [])[1] || '');
  const cat = ((src.match(/^category:\s*["']?([^"'\n]+)/m) || [])[1] || 'Fishing Report').trim();
  return { slug: f.replace(/\.md$/, ''), date: [get('date'), get('updated')].sort().at(-1), cat, draft: /^draft:\s*true\s*$/m.test(src) };
}).filter((r) => !r.draft && r.date);
const newest = (list) => list.map((r) => r.date).sort().at(-1) || '';
const gitDate = (files) => {
  const ex = files.filter((x) => { try { statSync(x); return true; } catch { return false; } });
  if (!ex.length) return '';
  try { return execSync(`git log -1 --format=%cs -- ${ex.map((x) => JSON.stringify(x)).join(' ')}`, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return ''; }
};
const sources = (p) => {
  if (p === '/') return ['src/data/original/home.json', 'src/pages/index.astro'];
  if (p === '/fishing-boats') return ['src/data/original/fishing-boats.json', 'src/pages/fishing-boats.astro', 'src/data/boat-showcase.json'];
  if (p === '/fishing-charters') return ['src/data/original/fishing-charters.json', 'src/pages/fishing-charters.astro'];
  if (p === '/book-now') return ['src/pages/book-now.astro'];
  if (p.startsWith('/fishing-reports')) return [];
  if (NEW_PAGES.includes(p)) return [`src/pages${p}.astro`];
  // Fort Knox 2026-12-13: pages written as .astro files (the 3 guides) also get their real git date
  return [`src/data/original${p}.json`, `src/pages${p}.astro`];
};
const lastmodOf = (p, orig) => {
  const d = [orig || ''];
  const r = p.match(/^\/fishing-reports\/([^/]+)$/);
  if (r) d.push(reportsMeta.find((x) => x.slug === r[1])?.date || '');
  else if (p === '/fishing-reports' || p === '/') d.push(newest(reportsMeta));
  else if (p.startsWith('/fishing-reports/category/')) { const c = decodeURIComponent(p.split('/').pop()); d.push(newest(reportsMeta.filter((x) => x.cat === c))); }
  d.push(gitDate(sources(p)));
  return d.filter(Boolean).sort().at(-1) || '';
};
const sitemap = sitemap0.replace(/<url>([\s\S]*?)<\/url>/g, (m, inner) => {
  const loc = (inner.match(/<loc>([^<]+)<\/loc>/) || [])[1];
  if (!loc) return m;
  const p = loc.replace(SITE, '') || '/';
  const orig = (inner.match(/<lastmod>([^<]+)<\/lastmod>/) || [])[1] || '';
  const lm = lastmodOf(p, orig);
  if (!lm) return m;
  return orig ? m.replace(`<lastmod>${orig}</lastmod>`, `<lastmod>${lm}</lastmod>`) : m.replace(/<\/loc>/, `</loc><lastmod>${lm}</lastmod>`);
});
const pages = [...known];

// Agent 01 round 2 (audit 2026-12-01). Reads the built HTML only; no text, title, H1 or URL changes.
const htmlOf = (p) => { const f = join(DIST, p === '/' ? 'index.html' : decodeURIComponent(p.slice(1)) + '.html'); try { return readFileSync(f, 'utf8'); } catch { return ''; } };
const xmlEsc = (s) => s.replace(/&(?!amp;|lt;|gt;|quot;|apos;)/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// (a) Image sitemap: 73 of 93 URLs (every page created after the Squarespace export) had no <image:image>.
//     Add the authentic photos the page itself shows in <main> (local /media files with a non-empty alt) + its og:image.
const pageImages = (html) => {
  const main = (html.match(/<main[\s\S]*?<\/main>/) || [''])[0];
  const out = [];
  for (const m of main.matchAll(/<img\b[^>]*>/g)) {
    const t = m[0]; const src = (t.match(/\ssrc="([^"]+)"/) || [])[1]; const alt = (t.match(/\salt="([^"]*)"/) || [])[1];
    if (!src || !alt || !alt.trim() || !/^\/(media|og)\//.test(src)) continue;
    const u = SITE + src.split('?')[0];
    if (!out.includes(u)) out.push(u);
  }
  const og = (html.match(/<meta content="([^"]+)" property="og:image"/) || html.match(/property="og:image" content="([^"]+)"/) || [])[1];
  if (og && og.startsWith(SITE + '/') && !out.includes(og)) out.push(og);
  return out.filter((u) => existsSync(join(DIST, decodeURIComponent(u.slice(SITE.length + 1))))).slice(0, 12);
};
let imgAdded = 0;
// (b) Indexable pages the Squarespace sitemap left out (legal pages), so every indexable URL is listed.
let sitemapR2 = sitemap;
for (const p of ['/privacy-policy', '/terms-conditions', '/cabo-fishing-techniques', '/fishing-license-catch-limits-cabo', '/inshore-vs-offshore-fishing-san-jose-del-cabo'])
  if (existsSync(join(DIST, p.slice(1) + '.html')) && !sitemapR2.includes(`<loc>${SITE}${p}</loc>`)) {
    const lm = lastmodOf(p, '');
    sitemapR2 = sitemapR2.replace('</urlset>', `<url><loc>${SITE}${p}</loc>${lm ? `<lastmod>${lm}</lastmod>` : ''}</url></urlset>`);
  }
sitemapR2 = sitemapR2.replace(/<url>([\s\S]*?)<\/url>/g, (m, inner) => {
  if (inner.includes('<image:image>')) return m;
  const loc = (inner.match(/<loc>([^<]+)<\/loc>/) || [])[1]; if (!loc) return m;
  const imgs = pageImages(htmlOf(loc.replace(SITE, '') || '/'));
  if (!imgs.length) return m;
  imgAdded++;
  return m.replace('</url>', imgs.map((u) => `<image:image><image:loc>${xmlEsc(u)}</image:loc></image:image>`).join('') + '</url>');
});
if (!/xmlns:image=/.test(sitemapR2)) sitemapR2 = sitemapR2.replace('<urlset', '<urlset xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"');
console.log(`postbuild: image entries added to ${imgAdded} sitemap URLs`);
writeFileSync(join(DIST, 'sitemap.xml'), sitemapR2);

// (c) JSON-LD, added only where missing: BreadcrumbList on every indexable, self-canonical page (except the homepage),
//     and a Service entity on the 10 boat pages (no price, no offer, no rating: nothing that is not on the page).
{
  const walkH = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walkH(p) : p.endsWith('.html') ? [p] : []; });
  const BOATS = Object.fromEntries(JSON.parse(readFileSync('src/data/boat-showcase.json', 'utf8')).boats.map((b) => [b.slug, b.name]));
  const SECTION = { 'fishing-boats': 'Fishing Boats', 'fishing-reports': 'Fishing Reports', 'cabo-fishing-videos': 'Cabo Fishing Videos' };
  const strip = (s) => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
  const VIDEOS = JSON.parse(readFileSync('src/data/videos-meta.json', 'utf8')).videos;
  let nb = 0, ns = 0, nv = 0;
  for (const f of walkH(DIST)) {
    const rel = relative(DIST, f).replace(/\\/g, '/');
    if (/^(admin|booking-admin|book-now\/|404)/.test(rel)) continue;
    let html = readFileSync(f, 'utf8');
    // staging builds add one global `noindex, nofollow` (Base.astro): ignore it so staging and production carry the same JSON-LD
    const own = isProd ? html : html.replace('<meta name="robots" content="noindex, nofollow">', '');
    if (/<meta[^>]+name="robots"[^>]+noindex|<meta[^>]+content="[^"]*noindex[^"]*"[^>]+name="robots"/.test(own)) continue;
    const path = rel === 'index.html' ? '/' : '/' + rel.replace(/\.html$/, '');
    const url = SITE + path.split('/').map((s) => encodeURIComponent(s)).join('/');
    const can = (html.match(/<link[^>]+rel="canonical"[^>]+href="([^"]+)"|<link[^>]+href="([^"]+)"[^>]+rel="canonical"/) || []).slice(1).find(Boolean);
    if (path === '/' || !can || decodeURIComponent(can) !== decodeURIComponent(url)) continue;
    const h1 = strip((html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || [])[1] || '');
    const title = strip((html.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '');
    const name = h1 || title.split(' | ')[0];
    const add = [];
    if (!html.includes('"BreadcrumbList"') && name) {
      const segs = path.split('/').filter(Boolean);
      const items = [{ name: 'Home', item: SITE + '/' }];
      if (segs.length > 1 && SECTION[segs[0]]) items.push({ name: SECTION[segs[0]], item: `${SITE}/${segs[0]}` });
      items.push({ name, item: url });
      add.push({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: items.map((x, i) => ({ '@type': 'ListItem', position: i + 1, ...x })) });
      nb++;
    }
    if (/^\/fishing-boats\/[^/]+$/.test(path) && !html.includes('"@type":"Service"')) {
      const desc = (html.match(/<meta[^>]+name="description"[^>]+content="([^"]*)"|<meta[^>]+content="([^"]*)"[^>]+name="description"/) || []).slice(1).find(Boolean) || '';
      const img = (html.match(/<meta content="([^"]+)" property="og:image"/) || html.match(/property="og:image" content="([^"]+)"/) || [])[1];
      const boat = BOATS[path.split('/').pop()] || name.split(/\s[–-]\s/)[0].replace(/^#\d+:?\s*/, '').trim();
      add.push({ '@context': 'https://schema.org', '@type': 'Service', '@id': `${url}#service`, name: `Private fishing charter on the ${boat}`,
        serviceType: 'Private sportfishing charter', url, description: strip(desc), ...(img ? { image: img } : {}),
        provider: { '@id': `${SITE}/#business` }, areaServed: { '@type': 'Place', name: 'San José del Cabo, Baja California Sur, Mexico' } });
      ns++;
    }
    // VideoObject (2026-12-06): only on video pages whose YouTube embed has verified facts in src/data/videos-meta.json.
    const yt = /^\/cabo-fishing-videos\/v\//.test(path) && (html.match(/youtube\.com\/embed\/([\w-]{11})/) || [])[1];
    if (yt && VIDEOS[yt] && !html.includes('"VideoObject"')) {
      // neutral description: the old Squarespace meta descriptions carry typos, first names and "contact us" (POLICE 2026-12-06)
      const desc = `${name}: sportfishing video from Exotic Fish Cabo, private fishing charters from Puerto Los Cabos Marina, San José del Cabo.`;
      add.push({ '@context': 'https://schema.org', '@type': 'VideoObject', '@id': `${url}#video`, name, description: desc,
        thumbnailUrl: `https://i.ytimg.com/vi/${yt}/hqdefault.jpg`, uploadDate: VIDEOS[yt].uploadDate, duration: VIDEOS[yt].duration,
        embedUrl: `https://www.youtube.com/embed/${yt}`, contentUrl: `https://www.youtube.com/watch?v=${yt}`, publisher: { '@id': `${SITE}/#business` } });
      nv++;
    }
    if (!add.length) continue;
    const tags = add.map((o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`).join('');
    html = html.replace('</head>', tags + '</head>');
    writeFileSync(f, html);
  }
  console.log(`postbuild: JSON-LD added — BreadcrumbList on ${nb} pages, Service on ${ns} boat pages, VideoObject on ${nv} video pages`);
}

// Owner policy 2026-12-22 (all projects): AI TRAINING crawlers of other companies are blocked; Google-Extended stays
// allowed on public content (permanent owner exception); search engines, AI search/citation crawlers and user-triggered
// fetchers stay open (SEO/GEO). Only robots.txt is used: it does not block anything technically, well-behaved crawlers obey it.
const AI_TRAINING_BLOCKED = ['GPTBot', 'ClaudeBot', 'anthropic-ai', 'CCBot', 'Applebot-Extended', 'Bytespider', 'Meta-ExternalAgent',
  'FacebookBot', 'cohere-training-data-crawler', 'Omgili', 'omgilibot', 'Webzio-Extended', 'ImagesiftBot', 'AI2Bot',
  'Ai2Bot-Dolma', 'PanguBot', 'img2dataset'];
// 2026-12-22 LA POLICE review: Diffbot (search engine and Knowledge Graph, officially "not used for AI training") and
// SemrushBot-OCOB (Semrush Content Toolkit, no training documented) removed from the list; Timpibot and cohere-ai left open
// (no official documentation of a training use).
const robotsProd = `# Search engines, AI search and citation crawlers, user-triggered fetchers: allowed.
# Google-Extended (Gemini / Vertex AI): allowed on public content (owner decision).
User-agent: Google-Extended
Allow: /

# AI training crawlers of other companies: not allowed (owner decision 2026-12-22).
${AI_TRAINING_BLOCKED.map((b) => `User-agent: ${b}`).join('\n')}
Disallow: /

User-agent: *
Allow: /

Sitemap: ${SITE}/sitemap.xml
`;
writeFileSync(join(DIST, 'robots.txt'), isProd ? robotsProd : 'User-agent: *\nDisallow: /\n');
console.log(`postbuild: ${pages.length} pages, mode=${isProd ? 'PRODUCTION' : 'staging (noindex)'}`);

// Deployment proof for the publish-notification workflow: which commit this build comes from, in which mode,
// and which Fishing Reports it contains. Not linked, not in the sitemap, served noindex + no-store.
import { execSync } from 'node:child_process';
const ciBranch = process.env.WORKERS_CI_BRANCH || '';
// Safety: a Cloudflare build of `main` must be a production build (`npm run build:prod`). A staging build there
// would publish noindex pages on fish-cabo.com, so it fails here and Cloudflare keeps the current live version.
if (ciBranch === 'main' && !isProd) {
  console.error('postbuild: Cloudflare build of main without PUBLIC_SITE_ENV=production — use `npm run build:prod`. Build stopped.');
  process.exit(1);
}
let commit = process.env.WORKERS_CI_COMMIT_SHA || '';
if (!commit) { try { commit = execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch {} }
const reportsDir = 'src/content/fishing-reports';
const reportsInfo = readdirSync(reportsDir).filter((f) => f.endsWith('.md')).map((f) => {
  const src = readFileSync(join(reportsDir, f), 'utf8');
  const get = (k) => ((src.match(new RegExp(`^${k}:\\s*(.*)$`, 'm')) || [])[1] || '').trim().replace(/^["']|["']$/g, '');
  return { slug: f.replace(/\.md$/, ''), title: get('title'), date: get('date').slice(0, 10), category: get('category'), draft: /^draft:\s*true\s*$/m.test(src) };
}).filter((r) => !r.draft).map(({ draft, ...r }) => r).sort((a, b) => b.date.localeCompare(a.date));
writeFileSync(join(DIST, 'deploy-info.json'), JSON.stringify({ commit, branch: ciBranch || null, mode: isProd ? 'production' : 'staging', builtAt: new Date().toISOString(), reports: reportsInfo }, null, 1));
console.log(`postbuild: deploy-info.json commit=${commit.slice(0, 7) || '?'} reports=${reportsInfo.length}`);

// EXOTIC International (owner GO 2026-12-13): /fr /de /zh /hi /ja generated from the finished English pages.
// A language appears only when 100 % of a page is translated (i18n/report.json); English pages gain hreflang + switcher.
execSync('node scripts/i18n/render.mjs', { stdio: 'inherit', env: { ...process.env, I18N_DIST: DIST } });
