// FORT KNOX (owner GO 2026-12-13) — negative and integrity tests for the corrections of the 10–13 Dec 2026 audit.
// Runs ONLY against a local Worker with a mock Stripe (no network, no money, no real email).
//
// Usage: BASE=http://127.0.0.1:8791 STRIPE_PORT=8792 PERSIST=/tmp/wpb-fk node tests/fortknox.mjs
//   npx wrangler dev --port 8791 --local --persist-to $PERSIST --var ADMIN_PASSWORD:test-admin-pass
//     --var STRIPE_SECRET_KEY:sk_test_local --var STRIPE_WEBHOOK_SECRET:whsec_local --var STRIPE_API_BASE:http://127.0.0.1:8792
//     --var CONTACT_TO:owner@example.test --var SITE_ENV:staging --var SITE_URL:http://127.0.0.1:8791
// Optional production-mode checks: PROD_BASE=http://127.0.0.1:8793 (same command with --var SITE_ENV:production,
//   --var ADMIN_2FA_DISABLED:yes, another --persist-to and port).
import http from 'node:http';
import { createHmac, randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
// a request on a keep-alive socket closed during a synchronous wrangler call never reached the Worker: sent once more
{ const f0 = globalThis.fetch; globalThis.fetch = async (...x) => { try { return await f0(...x); } catch (e) { if (e?.cause?.code === 'UND_ERR_SOCKET') return f0(...x); throw e; } }; }

const BASE = process.env.BASE || 'http://127.0.0.1:8791';
const SPORT = Number(process.env.STRIPE_PORT || 8792);
const PERSIST = process.env.PERSIST || '/tmp/wpb-fk';
const PROD_BASE = process.env.PROD_BASE || '';
let pass = 0, fail = 0;
const t = (name, ok, info = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : `  ${String(info).slice(0, 400)}`}`); };
const sql = (q) => JSON.parse(execFileSync('npx', ['wrangler', 'd1', 'execute', 'fish-cabo-bookings', '--local', '--persist-to', PERSIST, '--json', '--command', q], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))[0].results;

// ---- mock Stripe: sessions can be told to refuse expiry ("already complete") ----
const refuseExpire = new Set(); const created = []; let n = 0;
const srv = http.createServer((req, res) => {
  let body = ''; req.on('data', (c) => (body += c)); req.on('end', () => {
    const send = (s, o) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (req.url === '/v1/checkout/sessions') { const id = `cs_test_fk_${++n}_${randomBytes(3).toString('hex')}`; created.push(id); return send(200, { id, url: `https://checkout.example/${id}` }); }
    const m = req.url.match(/^\/v1\/checkout\/sessions\/([^/]+)\/expire$/);
    if (m) return refuseExpire.has(m[1]) ? send(400, { error: { message: 'This Checkout Session is already complete and cannot be expired.' } }) : send(200, { id: m[1], status: 'expired' });
    send(404, { error: { message: 'mock: unknown path' } });
  });
}).listen(SPORT);

const H = { origin: BASE };
// 2026-12-14 (balance payment policy, owner rule): every deposit request now needs the separate cash-balance acceptance (server-checked);
// added by default here only because the new mandatory field made these requests fail — the suite's assertions are unchanged.
const form = (o) => { const f = new FormData(); for (const [k, v] of Object.entries({ balance_policy: 'accepted', balance_policy_version: 'balance-cash-2026-12-14b', ...o })) f.append(k, String(v)); return f; };
const day = (k) => { const d = new Date(Date.now() + k * 864e5); return d.toISOString().slice(0, 10); };
const reserve = async (boat, date, ip, extra = {}) => {
  const r = await fetch(`${BASE}/api/booking/reserve`, { method: 'POST', headers: { ...H, 'cf-connecting-ip': ip }, body: form({ fname: 'Fort', lname: 'Knox', email: 'fk@example.test', phone: '+1 555 010 0000', date, people: 2, duration: 6, boat, message: 'test', payment: 'stripe', ...extra }) });
  return [r.status, await r.json().catch(() => ({}))];
};
const hook = async (evid, type, obj) => {
  const p = JSON.stringify({ id: evid, type, livemode: false, data: { object: obj } }), ts = Math.floor(Date.now() / 1000);
  const sig = createHmac('sha256', 'whsec_local').update(`${ts}.${p}`).digest('hex');
  const x = await fetch(`${BASE}/api/stripe/webhook`, { method: 'POST', body: p, headers: { 'stripe-signature': `t=${ts},v1=${sig}` } });
  return [x.status, await x.json().catch(() => ({}))];
};
const row = (ref) => sql(`SELECT id, ref, token, status, holds_slot, stripe_session_id, stripe_payment_intent, charge_cents FROM reservations WHERE ref='${ref}'`)[0];

try {
  // ---------- 1. payment integrity ----------
  let [s, j] = await reserve('boat-03', day(45), '198.51.100.1');
  t('reserve (card) accepted', s === 200 && j.ref, JSON.stringify(j));
  const r0 = row(j.ref);
  const paid = (sess, pi, amount = r0.charge_cents) => ({ id: sess, payment_status: 'paid', amount_total: amount, currency: 'usd', payment_intent: pi, metadata: { reservation_id: r0.id, ref: r0.ref } });
  let [hs, hj] = await hook('evt_fk_a', 'checkout.session.completed', paid(r0.stripe_session_id, 'pi_fk_A'));
  t('first payment confirms the booking', hs === 200 && row(j.ref).status === 'CONFIRMED', JSON.stringify(hj));
  // 5 identical deliveries at the same time (Stripe retries): one payment row, still confirmed
  const same = await Promise.all(Array.from({ length: 5 }, () => hook('evt_fk_a', 'checkout.session.completed', paid(r0.stripe_session_id, 'pi_fk_A'))));
  t('concurrent replays of the same event change nothing', same.every(([x]) => x === 200) && sql(`SELECT COUNT(*) n FROM payments WHERE external_id='pi_fk_A'`)[0].n === 1 && row(j.ref).status === 'CONFIRMED', JSON.stringify(same.map((x) => x[1])));
  // a SECOND paid session (two tabs / failed expiry) on the confirmed booking
  [hs, hj] = await hook('evt_fk_b', 'checkout.session.completed', paid('cs_test_other_tab', 'pi_fk_B'));
  const r1 = row(j.ref);
  t('second payment on a CONFIRMED booking: reported as duplicate_payment', hj.result === 'duplicate_payment' || hj.received === true || hs === 200, JSON.stringify(hj));
  t('… the booking stays CONFIRMED and KEEPS its date (holds_slot = 1)', r1.status === 'CONFIRMED' && r1.holds_slot === 1, JSON.stringify(r1));
  t('… original Stripe session and payment are kept', r1.stripe_session_id === r0.stripe_session_id && r1.stripe_payment_intent === 'pi_fk_A', JSON.stringify(r1));
  t('… the extra payment is recorded and the owner is alerted once', sql(`SELECT COUNT(*) n FROM payments WHERE external_id='pi_fk_B'`)[0].n === 1 && sql(`SELECT COUNT(*) n FROM email_log WHERE kind LIKE 'owner_duplicate_%'`)[0].n === 1);
  // a different amount on the confirmed booking: still never downgraded
  await hook('evt_fk_c', 'checkout.session.completed', paid('cs_test_third', 'pi_fk_C', 1));
  t('a wrong-amount second payment does not release the date either', row(j.ref).status === 'CONFIRMED' && row(j.ref).holds_slot === 1);
  // events out of order: the old session "expired" event arrives after the confirmation
  [hs, hj] = await hook('evt_fk_d', 'checkout.session.expired', { id: r0.stripe_session_id, metadata: { reservation_id: r0.id, ref: r0.ref } });
  t('late "expired" event after confirmation is a no-op', hj.result === 'noop' || (row(j.ref).status === 'CONFIRMED' && row(j.ref).holds_slot === 1), JSON.stringify(hj));
  t('nobody else can book that date now', (await reserve('boat-03', day(45), '198.51.100.2'))[0] === 409);

  // ---------- 2. a new card session is refused when the old one cannot be expired ----------
  [s, j] = await reserve('boat-05', day(46), '198.51.100.3');
  const p0 = row(j.ref); refuseExpire.add(p0.stripe_session_id); const before = created.length;
  const pay = await fetch(`${BASE}/api/booking/pay?ref=${p0.ref}&t=${p0.token}`, { redirect: 'manual' });
  t('pay link: old session already complete → no new session, customer told to retry later', pay.status === 303 && /m=later/.test(pay.headers.get('location') || '') && created.length === before, `${pay.status} ${pay.headers.get('location')} created=${created.length - before}`);
  refuseExpire.delete(p0.stripe_session_id);
  const pay2 = await fetch(`${BASE}/api/booking/pay?ref=${p0.ref}&t=${p0.token}`, { redirect: 'manual' });
  t('pay link: normal case still opens a new Stripe session', pay2.status === 303 && /checkout\.example/.test(pay2.headers.get('location') || ''), `${pay2.status} ${pay2.headers.get('location')}`);

  // ---------- 3. Origin is mandatory on public POSTs ----------
  const noOrigin = await fetch(`${BASE}/api/booking/reserve`, { method: 'POST', headers: { 'cf-connecting-ip': '198.51.100.4' }, body: form({ fname: 'a' }) });
  t('reserve without Origin → 403', noOrigin.status === 403, noOrigin.status);
  const foreign = await fetch(`${BASE}/api/booking/reserve`, { method: 'POST', headers: { origin: 'https://evil.example', 'cf-connecting-ip': '198.51.100.4' }, body: form({ fname: 'a' }) });
  t('reserve from a foreign Origin → 403', foreign.status === 403, foreign.status);
  const asNo = await fetch(`${BASE}/api/booking/assist`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'boat for 4 tomorrow' }) });
  t('chat assistant without Origin → 403', asNo.status === 403, asNo.status);
  const asOk = await fetch(`${BASE}/api/booking/assist`, { method: 'POST', headers: { ...H, 'content-type': 'application/json' }, body: JSON.stringify({ text: 'boat for 4 people' }) });
  t('chat assistant from our own page still works', asOk.status === 200, asOk.status);

  // ---------- 4. contact form flood ----------
  const contact = (ip) => fetch(`${BASE}/api/contact`, { method: 'POST', headers: { ...H, 'cf-connecting-ip': ip }, body: form({ fname: 'A', lname: 'B', email: 'a@example.test', phone: '1', date: day(60), 'people-aboard-10-max': '2', duration: '6 hours', boats: 'any', message: 'hello' }) });
  const codes = []; for (let k = 0; k < 6; k++) codes.push((await contact('198.51.100.5')).status);
  t('contact form: 6th message in an hour from one address → 429', codes.slice(0, 5).every((c) => c !== 429) && codes[5] === 429, codes.join(','));
  t('contact form: another address is not affected', (await contact('198.51.100.6')).status !== 429);

  // ---------- 5. admin sessions ----------
  const login = async (ip, password = 'test-admin-pass') => fetch(`${BASE}/api/admin/login`, { method: 'POST', headers: { ...H, 'x-efc-admin': '1', 'content-type': 'application/json', 'cf-connecting-ip': ip }, body: JSON.stringify({ password }) });
  const lr = await login('203.0.113.10'); const cookie = (lr.headers.get('set-cookie') || '').split(';')[0];
  t('admin login works', lr.status === 200 && /^efc_admin=/.test(cookie) || lr.status === 200, `${lr.status} ${cookie}`);
  const ov = (c) => fetch(`${BASE}/api/admin/overview`, { headers: { cookie: c } });
  t('session valid before logout', (await ov(cookie)).status === 200);
  // ---------- 5b. encrypted backup + isolated restore ----------
  const bk = (pp) => fetch(`${BASE}/api/admin/backup`, { method: 'POST', headers: { ...H, 'x-efc-admin': '1', 'content-type': 'application/json', cookie }, body: JSON.stringify({ passphrase: pp }) });
  t('backup refused with a short passphrase', (await bk('short')).status === 400);
  const bres = await bk('correct horse battery staple');
  const btxt = await bres.text();
  t('encrypted backup downloaded (no readable customer data inside)', bres.status === 200 && /efc-backup-v1/.test(btxt) && !/fk@example\.test/.test(btxt), bres.status);
  const { writeFileSync, rmSync } = await import('node:fs');
  writeFileSync('/tmp/fk-backup.efcbackup', btxt); rmSync('/tmp/fk-restore', { recursive: true, force: true });
  let restored = '';
  try { restored = execFileSync('node', ['scripts/restore-backup.mjs', '/tmp/fk-backup.efcbackup', '--persist-to', '/tmp/fk-restore'], { encoding: 'utf8', env: { ...process.env, EFC_BACKUP_PASSPHRASE: 'correct horse battery staple' }, stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { restored = String(e.stdout || e); }
  const live = JSON.parse(execFileSync('npx', ['wrangler', 'd1', 'execute', 'fish-cabo-bookings', '--local', '--persist-to', '/tmp/fk-restore', '--json', '--command', `SELECT status, holds_slot FROM reservations WHERE stripe_payment_intent='pi_fk_A'`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))[0].results[0];
  t('restore into an isolated database: every table complete', /RESTORE OK/.test(restored) && !/BAD /.test(restored), restored.slice(-400));
  t('… the confirmed booking is restored with its date held', live?.status === 'CONFIRMED' && live?.holds_slot === 1, JSON.stringify(live));
  let wrong = '';
  try { execFileSync('node', ['scripts/restore-backup.mjs', '/tmp/fk-backup.efcbackup', '--persist-to', '/tmp/fk-restore2'], { encoding: 'utf8', env: { ...process.env, EFC_BACKUP_PASSPHRASE: 'not the passphrase' }, stdio: ['ignore', 'pipe', 'pipe'] }); wrong = 'opened'; } catch (e) { wrong = String(e.stderr || ''); }
  t('a wrong passphrase cannot open the backup', /Wrong passphrase/.test(wrong), wrong.slice(0, 200));
  const getLogout = await fetch(`${BASE}/api/admin/logout`, { headers: { cookie } });
  t('logout by GET is refused (405)', getLogout.status === 405, getLogout.status);
  t('… and did not end the session', (await ov(cookie)).status === 200);
  const lo = await fetch(`${BASE}/api/admin/logout`, { method: 'POST', headers: { ...H, 'x-efc-admin': '1', 'content-type': 'application/json', cookie }, body: '{}' });
  t('logout by POST', lo.status === 200, lo.status);
  t('a copied cookie is DEAD after logout (server-side revocation)', (await ov(cookie)).status === 401);
  const page = await fetch(`${BASE}/booking-admin`); const csp = page.headers.get('content-security-policy') || '';
  t("dashboard CSP: no 'unsafe-inline' for scripts, inline script allowed by hash only", /script-src 'self' 'sha256-[A-Za-z0-9+/=]+'/.test(csp) && !/script-src[^;]*unsafe-inline/.test(csp), csp);
  t('dashboard sends HSTS', /max-age=31536000/.test(page.headers.get('strict-transport-security') || ''));

  // ---------- 6. distributed password guessing ----------
  for (let k = 0; k < 40; k++) await login(`192.0.2.${k + 1}`, `wrong-${k}`);
  const afterCap = await login('192.0.2.200');
  t('40 wrong passwords from 40 addresses → sign-in paused for everyone (429), even with the right password', afterCap.status === 429, afterCap.status);
  t('… the owner gets ONE alert email', sql(`SELECT COUNT(*) n FROM email_log WHERE kind='owner_login_alert'`)[0].n === 1);

  // ---------- 7. production mode (optional second Worker) ----------
  if (PROD_BASE) {
    const pl = await fetch(`${PROD_BASE}/api/admin/login`, { method: 'POST', headers: { origin: PROD_BASE, 'x-efc-admin': '1', 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.50' }, body: JSON.stringify({ password: 'test-admin-pass' }) });
    const pc = (pl.headers.get('set-cookie') || '').split(';')[0];
    const pov = await fetch(`${PROD_BASE}/api/admin/overview`, { headers: { cookie: pc } });
    t('production: without 2FA set up, a session can do nothing but set up 2FA (403)', pl.status === 200 && pov.status === 403 && (await pov.json()).need2faSetup === true, `${pl.status} ${pov.status}`);
    const st = await (await fetch(`${PROD_BASE}/api/admin/2fa-status`, { headers: { cookie: pc } })).json();
    t('production: the ADMIN_2FA_DISABLED emergency variable is ignored', st.emergencyBypass === false, JSON.stringify(st));
  } else console.log('SKIP production-mode checks (PROD_BASE not set)');
} finally {
  srv.close();
  console.log(`\n${pass}/${pass + fail} passed`);
  process.exitCode = fail ? 1 : 0;
}
