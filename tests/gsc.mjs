// Local tests for the Google Search Console follow-up (scripts/gsc.mjs) and /api/gsc-notify.
// A mock Google (token, sitemaps.submit, urlInspection) + mock deploy-info run on 127.0.0.1:8797; no real Google call.
//   node tests/notify.mjs keys > /tmp/jwks.json      (test OIDC keys, shared with tests/notify.mjs)
//   wrangler dev --local --port 8787 --var NOTIFY_TEST_JWKS:"$(cat /tmp/jwks.json)" ...   (dry-run emails: no RESEND key)
//   node tests/gsc.mjs [workerBase]
import { createServer } from 'node:http';
import { generateKeyPairSync, createSign, createVerify } from 'node:crypto';
import { execFile } from 'node:child_process';
import { readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';

const WORKER = process.argv[2] || 'http://127.0.0.1:8787';
const res = [];
const t = (n, ok, info = '') => { res.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${info ? ' — ' + info : ''}`); };

// ---- /api/gsc-notify (identity + content rules) ----
const { pem } = JSON.parse(readFileSync('/tmp/notify-test-key.json', 'utf8'));
const b64u = (b) => Buffer.from(b).toString('base64url');
const jwt = (over = {}) => {
  const now = Math.floor(Date.now() / 1000);
  const c = { iss: 'https://token.actions.githubusercontent.com', aud: 'fish-cabo-gsc-notify', exp: now + 300, nbf: now - 5, repository: 'ltronelmx-alt/fish-cabo-site', ref: 'refs/heads/main', workflow_ref: 'ltronelmx-alt/fish-cabo-site/.github/workflows/google-search-console.yml@refs/heads/main', sha: 'abc', event_name: 'schedule', ...over };
  const data = `${b64u(JSON.stringify({ alg: 'RS256', kid: 'test-kid', typ: 'JWT' }))}.${b64u(JSON.stringify(c))}`;
  return `${data}.${createSign('RSA-SHA256').update(data).sign(pem).toString('base64url')}`;
};
const call = async (token, body, path = '/api/gsc-notify') => {
  const r = await fetch(WORKER + path, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return [r.status, await r.json()];
};
const U = 'https://fish-cabo.com/fishing-reports/yellowfin-tuna-fishing-san-jose-del-cabo-cameron';
let [s, j] = await call(jwt(), { kind: 'indexed', items: [{ url: U, title: "Cameron's Yellowfin Tuna" }] });
t('gsc-notify: valid identity + indexed → email prepared to contact@', s === 200 && j.dryRun && j.to === 'contact@fish-cabo.com' && j.subject.startsWith('✅ Google indexed:') && j.text.includes(U), j.subject);
[s, j] = await call(jwt(), { kind: 'problem', detail: 'API failed 3 runs in a row: HTTP 403' });
t('gsc-notify: persistent problem → warning email', s === 200 && j.subject.includes('Google Search Console — problem') && j.text.includes('HTTP 403'));
[s, j] = await call(jwt({ workflow_ref: 'ltronelmx-alt/fish-cabo-site/.github/workflows/publish-notify.yml@refs/heads/main' }), { kind: 'indexed', items: [{ url: U }] });
t('gsc-notify: token of another workflow → 401', s === 401 && /workflow/.test(j.detail));
[s, j] = await call(jwt({ aud: 'fish-cabo-publish-notify' }), { kind: 'indexed', items: [{ url: U }] });
t('gsc-notify: publish-notify audience → 401', s === 401 && /audience/.test(j.detail));
[s, j] = await call(jwt({ ref: 'refs/heads/x' }), { kind: 'indexed', items: [{ url: U }] });
t('gsc-notify: other branch → 401', s === 401);
[s, j] = await call('', { kind: 'indexed', items: [{ url: U }] });
t('gsc-notify: no token → 401', s === 401);
[s, j] = await call(jwt(), { kind: 'indexed', items: [{ url: 'https://evil.example/x' }] });
t('gsc-notify: foreign URL dropped → nothing sent', s === 400);
[s, j] = await call(jwt({ aud: 'fish-cabo-gsc-notify' }), { status: 'published', slugs: ['x'] }, '/api/publish-notify');
t('publish-notify still refuses the gsc audience (unchanged)', s === 401);

// ---- scripts/gsc.mjs against a mock Google ----
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const SA = { type: 'service_account', client_email: 'efc-gsc@test-project.iam.gserviceaccount.com', private_key: privateKey.export({ format: 'pem', type: 'pkcs8' }) };
const mock = { reports: [{ slug: 'old-a', title: 'Old A', date: '2026-10-01' }, { slug: 'old-b', title: 'Old B', date: '2026-11-01' }], indexed: new Set(['old-a']), calls: [], q429: false, deny: false };
const srv = createServer((req, rsp) => {
  let body = ''; req.on('data', (c) => (body += c)); req.on('end', () => {
    const out = (code, o) => { rsp.writeHead(code, { 'content-type': 'application/json' }); rsp.end(JSON.stringify(o)); };
    mock.calls.push(`${req.method} ${req.url.split('?')[0]}`);
    if (req.url.startsWith('/deploy-info.json')) return out(200, { mode: 'production', commit: 'x', reports: mock.reports });
    if (req.url === '/token') {
      const p = new URLSearchParams(body); const [h, c, sig] = p.get('assertion').split('.');
      const ok = createVerify('RSA-SHA256').update(`${h}.${c}`).verify(publicKey, Buffer.from(sig, 'base64url'));
      const claims = JSON.parse(Buffer.from(c, 'base64url'));
      if (mock.deny) return out(400, { error: 'invalid_grant' });
      return ok && claims.scope === 'https://www.googleapis.com/auth/webmasters' && claims.iss === SA.client_email ? out(200, { access_token: 'tok-123', expires_in: 3600 }) : out(401, { error: 'bad_jwt' });
    }
    if (req.headers.authorization !== 'Bearer tok-123') return out(401, { error: { message: 'no token' } });
    if (req.method === 'PUT' && req.url === `/webmasters/v3/sites/${encodeURIComponent('sc-domain:fish-cabo.com')}/sitemaps/${encodeURIComponent('https://fish-cabo.com/sitemap.xml')}`) return out(200, {});
    if (req.method === 'POST' && req.url === '/v1/urlInspection/index:inspect') {
      if (mock.q429) return out(429, { error: { message: 'Quota exceeded' } });
      const { inspectionUrl, siteUrl } = JSON.parse(body); const slug = inspectionUrl.split('/').pop();
      if (siteUrl !== 'sc-domain:fish-cabo.com') return out(403, {});
      return out(200, { inspectionResult: { indexStatusResult: mock.indexed.has(slug) ? { verdict: 'PASS', coverageState: 'Submitted and indexed', lastCrawlTime: '2026-12-02T10:00:00Z' } : { verdict: 'NEUTRAL', coverageState: 'Discovered - currently not indexed' } } });
    }
    out(404, {});
  });
}).listen(8797);
const M = 'http://127.0.0.1:8797';
const STATE = '/tmp/gsc-test-state/state.json';
rmSync('/tmp/gsc-test-state', { recursive: true, force: true });
const run = (extra = {}) => new Promise((done) => {
  execFile('node', ['scripts/gsc.mjs', STATE], { encoding: 'utf8', env: { PATH: process.env.PATH, GSC_TEST: '1', GSC_SITE_BASE: M, GSC_TOKEN_BASE: M, GSC_WM_BASE: M, GSC_SC_BASE: M, GSC_NOTIFY_BASE: WORKER.replace('localhost', '127.0.0.1'), GSC_NOTIFY_TOKEN: jwt(), GSC_SERVICE_ACCOUNT_JSON: JSON.stringify(SA), ...extra } }, (e, stdout, stderr) => {
    done({ out: (stdout || '') + (stderr || ''), code: e ? e.code : 0, st: existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : null });
  });
});
const ageChecks = (h) => { const st = JSON.parse(readFileSync(STATE, 'utf8')); for (const a of Object.values(st.articles)) if (a.lastCheck) a.lastCheck = new Date(Date.now() - h * 36e5).toISOString(); writeFileSync(STATE, JSON.stringify(st)); };

let r = await run();
t('run 1 (no state): baseline — sitemap submitted, all articles inspected, NO email', r.code === 0 && /baseline run/.test(r.out) && mock.calls.filter((c) => c.startsWith('PUT')).length === 1 && /old-a → INDEXED/.test(r.out) && /old-b → not indexed/.test(r.out) && !/email \(/.test(r.out), r.out.split('\n').filter((l) => /email|sitemap|baseline/.test(l)).join(' | '));
t('secret never printed (private key / token absent from output)', !r.out.includes('PRIVATE KEY') && !r.out.includes('tok-123') && !r.out.includes(SA.private_key.slice(40, 80)));
mock.calls = [];
r = await run();
t('run 2 (nothing new, just checked): no sitemap resubmission, no inspection, no email (no duplicates)', r.code === 0 && !mock.calls.some((c) => c.startsWith('PUT') || c.includes('inspect')) && !/email \(/.test(r.out));
mock.reports.unshift({ slug: 'new-cameron', title: "Cameron's Yellowfin Tuna", date: '2026-12-01' });
mock.calls = [];
r = await run();
t('run 3 (new article published): sitemap submitted once, new article inspected (not indexed yet), no email', /1 new/.test(r.out) && mock.calls.filter((c) => c.startsWith('PUT')).length === 1 && /new-cameron → not indexed/.test(r.out) && !/email \(/.test(r.out) && r.st.articles['https://fish-cabo.com/fishing-reports/new-cameron'].sitemapSubmittedAt);
mock.indexed.add('new-cameron'); mock.calls = []; ageChecks(2);
r = await run();
t('run 4 (Google indexed it): ONE "indexed" email for the new article only', /new-cameron → INDEXED/.test(r.out) && /email \(indexed\): sent|email \(indexed\): dry/.test(r.out) && (r.out.match(/email \(/g) || []).length === 1 && !mock.calls.some((c) => c.startsWith('PUT')), r.out.split('\n').filter((l) => /email/.test(l)).join(' | '));
mock.calls = []; ageChecks(30);
r = await run();
t('run 5: indexed articles never re-inspected, no second email', !/new-cameron/.test(r.out) && !/old-a/.test(r.out) && !/email \(/.test(r.out));
mock.q429 = true; mock.reports.unshift({ slug: 'new-two', title: 'Two', date: '2026-12-02' });
r = await run();
t('Google quota (HTTP 429): stops cleanly, no failure counted, article kept for next run', r.code === 0 && /quota reached/.test(r.out) && r.st.failRuns === 0 && !r.st.articles['https://fish-cabo.com/fishing-reports/new-two'].indexed);
mock.q429 = false; mock.deny = true;
const outs = []; for (let i = 0; i < 4; i++) outs.push(await run());
t('Google refuses sign-in: runs 1-2 silent, run 3 sends ONE "problem" email, run 4 silent', !/email \(/.test(outs[0].out) && !/email \(/.test(outs[1].out) && /email \(problem\)/.test(outs[2].out) && !/email \(/.test(outs[3].out) && outs[3].st.failRuns === 4, outs.map((o) => o.st.failRuns).join(','));
mock.deny = false;
r = await run();
t('recovery: failure counter reset', r.st.failRuns === 0 && r.st.problemNotified === false);
const st = JSON.parse(readFileSync(STATE, 'utf8')); const n = 'https://fish-cabo.com/fishing-reports/new-two';
st.articles[n].firstSeen = new Date(Date.now() - 15 * 864e5).toISOString(); st.articles[n].lastCheck = new Date(Date.now() - 30 * 36e5).toISOString(); writeFileSync(STATE, JSON.stringify(st));
r = await run();
t('new article still not indexed after 14 days → ONE problem email', /email \(problem\)/.test(r.out) && r.st.articles[n].alerted);
ageChecks(30); r = await run();
t('… and never twice', !/email \(/.test(r.out));
r = await run({ GSC_SERVICE_ACCOUNT_JSON: '' });
t('missing secret → clear error, counted as a failure (no crash)', /GSC_SERVICE_ACCOUNT_JSON is not set/.test(r.out) && r.st.failRuns === 1);

t('outside test mode the mock URLs are ignored (real Google/fish-cabo endpoints only)', !/127\.0\.0\.1:8797/.test(readFileSync('scripts/gsc.mjs', 'utf8').match(/const pick[^\n]+/)[0]) && /TEST && local/.test(readFileSync('scripts/gsc.mjs', 'utf8')));
srv.close();
console.log(`\n${res.filter(Boolean).length}/${res.length} passed`);
process.exit(res.every(Boolean) ? 0 : 1);
