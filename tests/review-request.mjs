// Google review request the day after the trip (owner GO 2026-12-22, worker/booking/review.ts).
// Starts its own `wrangler dev` (port 8792) wired to a MOCK Resend on 127.0.0.1:8793 (no real email is sent).
// Needs `npm run build` first. Usage: node tests/review-request.mjs
import http from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';

const PORT = 8792, MOCK = 8793, BASE = `http://127.0.0.1:${PORT}`, PERSIST = '/tmp/wp-review', PASS = 'review-test-pass', OWNER = 'owner@example.test';
const GOOGLE = 'https://g.page/r/CVkU9WoXqp_DEBM/review';
const results = []; let section = '';
const t = (name, ok, info = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${section} > ${name}${!ok && info ? ' : ' + info : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sent = [];
const mock = http.createServer((req, res) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => { sent.push(JSON.parse(b || '{}')); res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"id":"mock"}'); }); }).listen(MOCK, '127.0.0.1');
rmSync(PERSIST, { recursive: true, force: true });
const wr = spawn('npx', ['wrangler', 'dev', '--local', '--port', String(PORT), '--persist-to', PERSIST, '--test-scheduled',
  ...['ADMIN_PASSWORD:' + PASS, 'CONTACT_TO:' + OWNER, 'CONTACT_FROM:Exotic Fish Cabo TEST <bookings@example.test>', 'RESEND_API_KEY:re_mock_local',
    `RESEND_API_BASE:http://127.0.0.1:${MOCK}`, 'SITE_ENV:staging', `SITE_URL:${BASE}`].flatMap((v) => ['--var', v])], { stdio: 'ignore', detached: true });
for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/booking/boats')).ok) break; } catch {} await sleep(1000); }
const sql = (q) => JSON.parse(execFileSync('npx', ['wrangler', 'd1', 'execute', 'fish-cabo-bookings', '--local', '--persist-to', PERSIST, '--json', '--command', q], { encoding: 'utf8' }))[0].results;
const lh = await fetch(BASE + '/api/admin/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-efc-admin': '1', origin: BASE }, body: JSON.stringify({ password: PASS }) });
const cookie = (lh.headers.get('set-cookie') || '').split(';')[0];
const job = async () => (await (await fetch(BASE + '/api/admin/run-hourly-job', { method: 'POST', headers: { 'content-type': 'application/json', 'x-efc-admin': '1', origin: BASE, cookie }, body: '{}' })).json()).summary;
let ipN = 0, dayN = 80;
const fut = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const localDay = (n) => { const d = new Date(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mazatlan' }).format(new Date()) + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
async function book(boat, email = 'Guest@Example.TEST') {
  const f = new FormData();
  for (const [k, v] of Object.entries({ fname: 'Ana', lname: 'Review', email, phone: '+1 555 010 0000', date: fut(++dayN), people: '2', duration: '6', boat, payment: 'wise', message: 'review test', page_lang: 'en', 'cf-turnstile-response': 'x', terms: 'on',
    balance_policy: 'accepted', balance_policy_version: 'balance-cash-2026-12-14b' })) f.append(k, v);
  const r = await fetch(BASE + '/api/booking/reserve', { method: 'POST', body: f, headers: { origin: BASE, 'cf-connecting-ip': `203.0.113.${++ipN}` } });
  const j = await r.json(); if (!j.redirect) throw new Error('reserve failed: ' + JSON.stringify(j));
  const ref = new URL(j.redirect, BASE).searchParams.get('ref');
  return { ref, id: sql(`SELECT id FROM reservations WHERE ref='${ref}'`)[0].id };
}
const set = (b, cols) => sql(`UPDATE reservations SET ${cols}, holds_slot = 0 WHERE id='${b.id}'`);
const reviewMails = (b) => sent.filter((m) => (m.text || '').includes(GOOGLE) && (m.text || '').includes(b.id));
const logOf = (b) => sql(`SELECT status FROM email_log WHERE reservation_id='${b.id}' AND kind='customer_review_request'`).map((x) => x.status).join(',');

try {
  section = 'Eligibility';
  const A = await book('boat-03'); set(A, `status='CONFIRMED', is_test=0, date='${localDay(-1)}'`);
  const P = await book('boat-04'); set(P, `status='AWAITING_PAYMENT', is_test=0, date='${localDay(-1)}'`);
  const X = await book('boat-05'); set(X, `status='CANCELED', is_test=0, date='${localDay(-1)}'`);
  const T0 = await book('boat-06'); set(T0, `status='CONFIRMED', is_test=0, date='${localDay(0)}'`);
  const O = await book('boat-07'); set(O, `status='CONFIRMED', is_test=0, date='${localDay(-5)}'`);
  const Z = await book('boat-08'); set(Z, `status='CONFIRMED', is_test=1, date='${localDay(-1)}'`);
  const N = await book('boat-09'); set(N, `status='CONFIRMED', is_test=0, date='${localDay(-1)}'`); sql(`DELETE FROM booking_consents WHERE reservation_id='${N.id}'`);
  const F = await book('boat-10', 'autre@example.test'); set(F, `status='CONFIRMED', is_test=0, lang='fr', date='${localDay(-1)}'`);
  const reviewCount = () => sent.filter((m) => (m.text || '').includes(GOOGLE)).length;
  const s1 = await job();
  t('confirmed trip of yesterday: exactly one review request, logged as sent', reviewMails(A).length === 1 && logOf(A) === 'sent', JSON.stringify(s1));
  t('awaiting payment, canceled, trip today, trip 5 days ago, test booking, booking without consent record: nothing', [P, X, T0, O, Z, N].every((b) => reviewMails(b).length === 0 && logOf(b) === ''));
  t('French customer gets the French email', reviewMails(F).length === 1 && /sortie de pêche/.test(reviewMails(F)[0].subject));
  t('job summary counts 2 review requests', s1.reviewRequests === 2, JSON.stringify(s1));
  await job(); await job();
  t('repeated hourly runs: nothing re-sent (one message per reservation)', reviewCount() === 2 && logOf(A) === 'sent' && logOf(F) === 'sent');

  section = 'Content';
  const m = reviewMails(A)[0], mf = reviewMails(F)[0];
  t('sent to the customer only, Reply-To = owner', m.to.length === 1 && m.to[0] === 'guest@example.test' && m.reply_to === OWNER, JSON.stringify([m.to, m.reply_to]));
  t('official Google link without any customer data in it', m.html.includes(`href="${GOOGLE}"`) && !/g\.page[^"\s]*\?/.test(m.html + m.text));
  t('no incentive, no rating request, no filtering wording', !/discount|coupon|gift|free|reward|5[- ]star|five star|if you (enjoyed|loved|were happy)/i.test(m.text) && /Nothing is offered in exchange/.test(m.text));
  t('unsubscribe link present (text and HTML)', m.text.includes('/api/booking/review-optout?r=') && m.html.includes('/api/booking/review-optout?r='));
  t('no em dash in the English and French emails', ![m.subject, m.text, m.html, mf.subject, mf.text, mf.html].some((x) => x.includes('\u2014')));
  t('no booking price, phone or payment data in the email', !/\$|USD|\+1 555|wise|deposit/i.test(m.text));

  t('RFC 8058 one-click headers (List-Unsubscribe + List-Unsubscribe-Post)', /^<http:\/\/127\.0\.0\.1:\d+\/api\/booking\/review-optout\?r=/.test(m.headers?.['List-Unsubscribe'] || '') && m.headers?.['List-Unsubscribe-Post'] === 'List-Unsubscribe=One-Click', JSON.stringify(m.headers));
  t('honest wording: once per trip, private reply offered without replacing the public review', /once per trip/.test(m.text) && /any question or concern/.test(m.text) && !/one-time|If anything was not right/.test(m.text));

  section = 'Unsubscribe';
  const link = new URL(m.text.match(/http:\/\/127\.0\.0\.1:\d+\/api\/booking\/review-optout\?\S+/)[0]);
  const g = await fetch(link); const gh = await g.text();
  t('GET shows a confirmation page (noindex, no-store) and records nothing (mail scanners)', g.status === 200 && /noindex/.test(g.headers.get('x-robots-tag') || '') && /no-store/.test(g.headers.get('cache-control') || '') && /<form method="post"/.test(gh) && sql(`SELECT COUNT(*) n FROM review_optout`)[0].n === 0);
  t('the page never shows the email address', !/guest@example\.test/i.test(gh));
  const bad = new FormData(); bad.append('r', link.searchParams.get('r')); bad.append('s', '0'.repeat(64));
  const b1 = await fetch(BASE + '/api/booking/review-optout', { method: 'POST', body: bad });
  t('forged signature: refused, nothing recorded', /not valid/.test(await b1.text()) && sql(`SELECT COUNT(*) n FROM review_optout`)[0].n === 0);
  const ok = new FormData(); ok.append('r', link.searchParams.get('r')); ok.append('s', link.searchParams.get('s'));
  const p1 = await fetch(BASE + '/api/booking/review-optout', { method: 'POST', body: ok });
  const rows = sql(`SELECT * FROM review_optout`);
  t('valid POST records the opt-out: hash only, no address stored', /any more/.test(await p1.text()) && rows.length === 1 && /^[0-9a-f]{64}$/.test(rows[0].email_sha256) && !JSON.stringify(rows).includes('@'));
  await fetch(BASE + '/api/booking/review-optout', { method: 'POST', body: ok });
  t('second POST is idempotent', sql(`SELECT COUNT(*) n FROM review_optout`)[0].n === 1);
  t('opt-out page sends nosniff + CSP frame-ancestors none', g.headers.get('x-content-type-options') === 'nosniff' && /frame-ancestors 'none'/.test(g.headers.get('content-security-policy') || ''));
  const oc = await fetch(mf.headers['List-Unsubscribe'].slice(1, -1), { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'List-Unsubscribe=One-Click' });
  t('mail-client one-click POST (no origin, body List-Unsubscribe=One-Click) records the opt-out', oc.status === 200 && sql(`SELECT COUNT(*) n FROM review_optout`)[0].n === 2);
  const B = await book('boat-03', 'GUEST@example.test'); set(B, `status='CONFIRMED', is_test=0, date='${localDay(-1)}'`);
  await job();
  t('a later trip with the same address (other case) gets no review request', reviewMails(B).length === 0 && logOf(B) === '');
  t('schema check lists review_optout', sql(`SELECT name FROM sqlite_master WHERE name='review_optout'`).length === 1 && sql(`SELECT v FROM meta WHERE k='schema_version'`)[0].v === '4');
} catch (e) { t('unexpected error', false, String(e && e.stack || e)); }
finally { try { process.kill(-wr.pid); } catch {} mock.close(); }
const fails = results.filter((x) => !x).length;
console.log(`\n${results.length - fails}/${results.length} passed`);
process.exit(fails ? 1 : 0);
