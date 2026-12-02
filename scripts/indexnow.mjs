// IndexNow ping (SEO-017, audit 2026-12-01) — free, no account: tells Bing (and the other IndexNow engines: Yandex, Seznam,
// Naver…) which URLs of fish-cabo.com changed. Run MANUALLY after a production deploy (never from the build):
//   node scripts/indexnow.mjs --dry-run            → prints what would be sent (no network)
//   node scripts/indexnow.mjs                      → sends every URL of dist/sitemap.xml (run `npm run build:prod` first)
//   node scripts/indexnow.mjs --since <git-ref>    → only the URLs whose sitemap <lastmod> is on/after the date of <git-ref>
//   node scripts/indexnow.mjs https://fish-cabo.com/a https://fish-cabo.com/b   → only these URLs
// The key file public/d74706d7e26ba1d352181d85c748023c.txt is deployed at https://fish-cabo.com/d74706d7e26ba1d352181d85c748023c.txt (proof of ownership).
// Expected answer: HTTP 200 (accepted) or 202 (accepted, key validation pending). 403 = key file not reachable; 422 = URL not on the host.
import { readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';

const HOST = 'fish-cabo.com';
const KEY = 'd74706d7e26ba1d352181d85c748023c';
const KEY_LOCATION = `https://${HOST}/${KEY}.txt`;
const ENDPOINT = 'https://api.indexnow.org/indexnow';
const args = process.argv.slice(2);
const dry = args.includes('--dry-run');
const si = args.indexOf('--since');
const explicit = args.filter((a) => /^https:\/\//.test(a));

let urls = explicit;
if (!urls.length) {
  const sm = readFileSync('dist/sitemap.xml', 'utf8');
  const entries = [...sm.matchAll(/<url>[\s\S]*?<loc>([^<]+)<\/loc>[\s\S]*?(?:<lastmod>([^<]+)<\/lastmod>)?[\s\S]*?<\/url>/g)].map((m) => ({ loc: m[1], lastmod: m[2] || '' }));
  let since = '';
  if (si >= 0) since = execSync(`git log -1 --format=%cs ${JSON.stringify(args[si + 1])}`).toString().trim();
  urls = entries.filter((e) => !since || (e.lastmod && e.lastmod >= since)).map((e) => e.loc);
}
urls = [...new Set(urls)].filter((u) => new URL(u).host === HOST);
if (!urls.length) { console.log('indexnow: nothing to send'); process.exit(0); }
const body = { host: HOST, key: KEY, keyLocation: KEY_LOCATION, urlList: urls.slice(0, 10000) };
if (dry) { console.log(JSON.stringify({ endpoint: ENDPOINT, ...body, urlList: body.urlList.length + ' URLs', sample: body.urlList.slice(0, 5) }, null, 1)); process.exit(0); }
const res = await fetch(ENDPOINT, { method: 'POST', headers: { 'content-type': 'application/json; charset=utf-8' }, body: JSON.stringify(body) });
console.log(`indexnow: ${res.status} ${res.statusText} — ${body.urlList.length} URL(s) sent ${new Date().toISOString()}`);
if (res.status !== 200 && res.status !== 202) { console.log(await res.text()); process.exit(1); }
