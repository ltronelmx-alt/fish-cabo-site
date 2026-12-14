// Cloudflare free-quota alerts (worker/quota-watch.ts) — local proof, no network, nothing sent.
// Starts its own `wrangler dev --local` on :8840 (fresh --persist-to under /tmp, --test-scheduled) and ONE mock server on
// :8841 that plays the Cloudflare GraphQL API (/graphql), Resend (/emails) and ntfy (/<topic>).
// Needs a built ./dist (npm run build). Usage: node tests/quota-watch.mjs
import http from 'node:http';
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { createHash } from 'node:crypto';

const PORT = 8840, MOCK = 8841, BASE = `http://127.0.0.1:${PORT}`, PASS = 'quota-test-pass';
const TOKEN = 'cfat_DUMMY_analytics_token_0123456789', ACC = '0123456789abcdef0123456789abcdef', TOPIC = 'efc-quota-topic-0123456789abcdefXYZ';
const NTFY_TOKEN = 'tk_quotatesttoken0123456789', RESEND_KEY = 're_mock_quota_local';
const SECRETS = [TOKEN, TOPIC, NTFY_TOKEN, RESEND_KEY];
let fails = 0; const t = (n, ok, i = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${!ok && i ? ' — ' + String(i).slice(0, 300) : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- mock: usage today (account-wide groups) + mode
let usage = { fish: 0, other: 0, read: 0, written: 0 }, gqlMode = 'ok';
const gql = [], emails = [], pushes = [];
const mock = http.createServer((q, r) => {
  let b = ''; q.on('data', (c) => (b += c)); q.on('end', () => {
    const send = (code, o) => { r.writeHead(code, { 'content-type': 'application/json' }); r.end(JSON.stringify(o)); };
    if (q.url === '/graphql') {
      gql.push({ h: q.headers, body: b });
      if (gqlMode === 'error') return send(200, { data: null, errors: [{ message: 'mock: not authorized for that account' }] });
      if (gqlMode === 'http500') return send(500, { errors: [{ message: 'mock 500' }] });
      return send(200, { data: { viewer: { accounts: [{
        workers: [{ sum: { requests: usage.fish }, dimensions: { scriptName: 'fish-cabo' } }, { sum: { requests: usage.other }, dimensions: { scriptName: 'other-project' } }],
        d1: [{ sum: { rowsRead: usage.read, rowsWritten: usage.written }, dimensions: { databaseId: '80275ccc-e82f-4ccd-ba5f-fc947bbc481d' } }],
      }] } }, errors: null });
    }
    if (q.url === '/emails') { emails.push(JSON.parse(b || '{}')); return send(200, { id: 'mock_' + emails.length }); }
    if (q.url === '/' + TOPIC) { pushes.push({ h: q.headers, body: b }); return send(200, { id: 'x' }); }
    send(404, {});
  });
}).listen(MOCK, '127.0.0.1');

let wr = null;
async function start(withToken) {
  const persist = `/tmp/wq-quota-${withToken ? 'on' : 'off'}`;
  rmSync(persist, { recursive: true, force: true });
  const vars = ['ADMIN_PASSWORD:' + PASS, 'CONTACT_TO:owner@example.test', 'CONTACT_FROM:Exotic Fish Cabo TEST <bookings@example.test>',
    'RESEND_API_KEY:' + RESEND_KEY, `RESEND_API_BASE:http://127.0.0.1:${MOCK}`, 'SITE_ENV:staging', `SITE_URL:${BASE}`,
    'OWNER_ALERT_PROVIDER:ntfy', 'OWNER_ALERT_NTFY_TOPIC:' + TOPIC, 'OWNER_ALERT_NTFY_TOKEN:' + NTFY_TOKEN, `OWNER_ALERT_URL:http://127.0.0.1:${MOCK}`,
    'CF_ACCOUNT_ID:' + ACC, `CF_GRAPHQL_URL:http://127.0.0.1:${MOCK}/graphql`, ...(withToken ? ['CF_ANALYTICS_TOKEN:' + TOKEN] : [])];
  wr = spawn('npx', ['wrangler', 'dev', '--local', '--port', String(PORT), '--persist-to', persist, '--test-scheduled', ...vars.flatMap((v) => ['--var', v])], { stdio: 'ignore', detached: true });
  for (let i = 0; i < 90; i++) { try { const r = await fetch(BASE + '/api/booking/boats'); if (r.status < 500 || r.status === 503) break; } catch {} await sleep(1000); }
}
const stop = async () => { try { process.kill(-wr.pid, 'SIGTERM'); } catch {} await sleep(1500); };
// trigger the hourly cron, then wait for the GraphQL call (if any) and the alerts it causes to settle
async function cron(expectGql = true) {
  const n = gql.length;
  // /__scheduled (wrangler --test-scheduled) now reaches the static assets first (run_worker_first does not list it),
  // so it is tried first and the equivalent /cdn-cgi/handler/scheduled endpoint is used when it answers 404
  let r = await fetch(`${BASE}/__scheduled?cron=17+*+*+*+*`);
  if (r.status === 404) r = await fetch(`${BASE}/cdn-cgi/handler/scheduled?cron=17+*+*+*+*`);
  for (let i = 0; i < 40 && expectGql && gql.length === n; i++) await sleep(100);
  await sleep(1500);
  return r.status;
}
const pct = (p) => Math.round(1000 * p); // account Workers requests for p % of 100,000

try {
  // 1. no token → no request at all
  await start(false);
  let s = await cron(false);
  t('no CF_ANALYTICS_TOKEN: cron runs (200), no GraphQL request, no alert', s === 200 && gql.length === 0 && emails.length === 0 && pushes.length === 0, `${s} ${gql.length}`);
  await stop();

  await start(true);
  // 2. below 50 %
  usage = { fish: 5000, other: pct(40) - 5000, read: 100000, written: 2000 };
  s = await cron();
  t('below 50 %: one GraphQL POST, nothing sent', s === 200 && gql.length === 1 && emails.length === 0 && pushes.length === 0, `${gql.length} ${emails.length} ${pushes.length}`);
  const q0 = gql[0] ? JSON.parse(gql[0].body).query : '';
  t('GraphQL: Bearer token, account filter, both datasets in ONE query', gql[0]?.h.authorization === 'Bearer ' + TOKEN && q0.includes(`accountTag: "${ACC}"`) && /workersInvocationsAdaptive/.test(q0) && /d1AnalyticsAdaptiveGroups/.test(q0) && /rowsRead/.test(q0) && /rowsWritten/.test(q0), q0);
  t('GraphQL: today UTC window', q0.includes(`datetime_geq: "${new Date().toISOString().slice(0, 10)}T00:00:00Z"`) && q0.includes(`date_geq: "${new Date().toISOString().slice(0, 10)}"`));

  // admin endpoint
  let r = await fetch(BASE + '/api/admin/quota');
  t('GET /api/admin/quota without session → 401', r.status === 401, r.status);
  const lh = await fetch(BASE + '/api/admin/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-efc-admin': '1', origin: BASE }, body: JSON.stringify({ password: PASS }) });
  const cookie = (lh.headers.get('set-cookie') || '').split(';')[0];
  r = await fetch(BASE + '/api/admin/quota', { headers: { cookie } });
  let j = await r.json().catch(() => ({}));
  t('GET /api/admin/quota (admin) → latest snapshot', r.status === 200 && j.snapshot?.account?.workers_requests === pct(40) && j.snapshot?.worker?.workers_requests === 5000 && j.snapshot?.pct?.account?.workers_requests === 40 && j.snapshot?.account?.d1_rows_read === 100000, JSON.stringify(j));
  t('snapshot contains no secret', !SECRETS.some((x) => JSON.stringify(j).includes(x)));

  // admin page: the inline script (with the new Settings quota line) is still allowed by its CSP hash, no inline handler
  r = await fetch(BASE + '/booking-admin');
  const html = await r.text(), src = (html.match(/<script>([\s\S]*?)<\/script>/) || [])[1] || '';
  const h = `'sha256-${createHash('sha256').update(src).digest('base64')}'`;
  t('admin page: CSP script hash matches the script (quota line included), no unsafe-inline script', /quotaLine/.test(src) && (r.headers.get('content-security-policy') || '').includes(`script-src 'self' ${h}`) && !/ on[a-z]+="/i.test(html), r.headers.get('content-security-policy'));
  // 3. 52 % → exactly one 50 % alert (account Workers requests)
  usage = { ...usage, other: pct(52) - 5000 };
  await cron();
  t('52 %: one email + one push', emails.length === 1 && pushes.length === 1, `${emails.length} ${pushes.length} ${emails.map((e) => e.subject)}`);
  t('52 %: email subject', emails[0]?.subject === 'Cloudflare free quota 50% — Workers requests (account)' && emails[0]?.to?.[0] === 'owner@example.test', emails[0]?.subject);
  t('52 %: push priority 3, ASCII title', pushes[0]?.h.priority === '3' && pushes[0]?.h.title === 'Cloudflare free quota 50% - Workers requests (account)', JSON.stringify(pushes[0]?.h));

  // 4. same again → no duplicate
  await cron();
  t('same level again: no duplicate', gql.length === 3 && emails.length === 1 && pushes.length === 1, `${gql.length} ${emails.length} ${pushes.length}`);

  // 5. GraphQL errors → no alert, no crash, then 500
  usage = { ...usage, other: pct(95) };
  gqlMode = 'error'; s = await cron();
  t('GraphQL error: cron 200, no alert', s === 200 && emails.length === 1 && pushes.length === 1);
  gqlMode = 'http500'; s = await cron();
  t('GraphQL HTTP 500: cron 200, no alert', s === 200 && emails.length === 1 && pushes.length === 1);
  r = await fetch(BASE + '/api/admin/quota', { headers: { cookie } }); j = await r.json().catch(() => ({}));
  t('after errors the last good snapshot is kept', j.snapshot?.pct?.account?.workers_requests === 52, JSON.stringify(j.snapshot?.pct));
  gqlMode = 'ok';

  // 6. 91 % → 75 % and 90 % (not 50 % again)
  usage = { ...usage, other: pct(91) - 5000 };
  await cron();
  const subj = emails.slice(1).map((e) => e.subject).sort();
  t('91 %: 75 % and 90 % alerts only', emails.length === 3 && subj[0] === 'Cloudflare free quota 75% — Workers requests (account)' && subj[1] === 'Cloudflare free quota 90% — Workers requests (account)', JSON.stringify(subj));
  t('91 %: push priorities 4 and 5', pushes.length === 3 && pushes.slice(1).map((p) => p.h.priority).sort().join() === '4,5', pushes.map((p) => p.h.priority).join());
  await cron();
  t('91 % again: no duplicate', emails.length === 3 && pushes.length === 3);

  // 7. per-Worker scope + D1 rows written
  usage = { ...usage, fish: pct(60), other: pct(91) - pct(60), written: 76000 };
  await cron();
  const s7 = emails.slice(3).map((e) => e.subject).sort();
  t('Worker share 60 % + D1 rows written 76 % → worker 50 % + D1 (account) 50/75 + D1 (database) 50/75', s7.length === 5
    && s7.includes('Cloudflare free quota 50% — Workers requests (Worker fish-cabo)')
    && s7.includes('Cloudflare free quota 75% — D1 rows written (account)') && s7.includes('Cloudflare free quota 75% — D1 rows written (D1 database of fish-cabo)'), JSON.stringify(s7));

  // secrets never in messages
  const all = JSON.stringify(emails) + JSON.stringify(pushes.map((p) => ({ body: p.body, title: p.h.title, tags: p.h.tags, click: p.h.click })));
  t('no token, topic, ntfy token or Resend key in any email/push body or title', !SECRETS.some((x) => all.includes(x)));
  t('email body states the usage and the reset', /91,000 of 100,000 free per day \(91%\)/.test(emails.find((e) => /90%/.test(e.subject))?.text || '') && /00:00 UTC/.test(emails[0]?.text || ''), emails[2]?.text);
} finally {
  await stop(); mock.close();
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
