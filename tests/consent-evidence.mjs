// Booking evidence (2026-12-19): table booking_consents + build manifest src/data/legal-versions.json.
// Proves: an abandoned / expired / canceled payment never becomes an acceptance; the acceptance is recorded only when the
// deposit is received and verified (signed Stripe webhook, owner Wise check); owner phone bookings / second trips carry
// via owner_phone / owner_second_trip and NO customer acceptance; the language of the PAGE shown and the hashes of the texts
// of that language are stored; reservations made before the migration are left exactly as they were (never backfilled).
//
// Local only: starts its own `wrangler dev` (port 8910, fresh --persist-to /tmp/pay-ce) and a MOCK Stripe (8911). No
// network, no money, no e-mail (no RESEND_API_KEY → dry run). Needs `npm run build` first (dist/ + the manifest).
// Usage: node tests/consent-evidence.mjs
import http from 'node:http';
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
{ const f0 = globalThis.fetch; globalThis.fetch = async (...x) => { try { return await f0(...x); } catch (e) { if (e?.cause?.code === 'UND_ERR_SOCKET') return f0(...x); throw e; } }; }

const PORT = 8910, SPORT = 8911, BASE = `http://127.0.0.1:${PORT}`, PERSIST = '/tmp/pay-ce', PASS = 'test-admin-pass';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const t = (name, ok, info = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : `  ${String(info).slice(0, 600)}`}`); };
const sha = (s) => createHash('sha256').update(s, 'utf8').digest('hex');

const MAN = JSON.parse(readFileSync(new URL('../src/data/legal-versions.json', import.meta.url), 'utf8'));
const VERSION = (readFileSync(new URL('../src/lib/balance-policy.ts', import.meta.url), 'utf8').match(/BALANCE_POLICY_VERSION = '([^']+)'/) || [])[1];
const LANGS = ['en', 'fr', 'de', 'zh', 'hi', 'ja'];

// ---------- 0. manifest (generated at build) ----------
t('manifest: Terms, Privacy, acceptance line and balance checkbox hashed for each of the 6 languages',
  ['terms', 'privacy', 'acceptance_line', 'balance_clause'].every((k) => LANGS.every((L) => /^[a-f0-9]{64}$/.test(MAN[k]?.sha256?.[L] || ''))), JSON.stringify(MAN).slice(0, 400));
t('manifest: versions (Last updated dates of the published pages, balance clause version)', MAN.terms.version === 'terms:2026-12' && MAN.privacy.version === 'privacy:2026-12' && MAN.balance_clause.version === VERSION && /^accept-line:[a-f0-9]{12}$/.test(MAN.acceptance_line.version), `${MAN.terms.version} ${MAN.privacy.version} ${MAN.acceptance_line.version}`);
const printed = (doc, L) => execFileSync('node', ['scripts/legal-manifest.mjs', '--print', doc, L], { encoding: 'utf8' });
t('manifest is reproducible from dist/ (--print gives back the hashed text: en + fr acceptance line, ja Terms)',
  sha(printed('acceptance_line', 'en')) === MAN.acceptance_line.sha256.en && sha(printed('acceptance_line', 'fr')) === MAN.acceptance_line.sha256.fr && sha(printed('terms', 'ja')) === MAN.terms.sha256.ja);
t('the hashed acceptance line is the text displayed next to the pay button (en)', printed('acceptance_line', 'en') === 'By paying your deposit, you confirm that you have read and agree to our Terms & Conditions and acknowledge our Privacy Policy.', printed('acceptance_line', 'en'));
t('the French page has its own hashes (translated texts, not the English ones)', MAN.terms.sha256.fr !== MAN.terms.sha256.en && MAN.acceptance_line.sha256.fr !== MAN.acceptance_line.sha256.en && MAN.balance_clause.sha256.fr !== MAN.balance_clause.sha256.en);

// ---------- mock Stripe ----------
const calls = []; let n = 0;
const srv = http.createServer((req, res) => {
  let body = ''; req.on('data', (c) => (body += c)); req.on('end', () => {
    calls.push({ path: req.url, body: new URLSearchParams(body) });
    const send = (s, o) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (req.url === '/v1/checkout/sessions') { const id = `cs_test_ce_${++n}_${randomBytes(3).toString('hex')}`; return send(200, { id, url: `https://checkout.example/${id}` }); }
    const m = req.url.match(/^\/v1\/checkout\/sessions\/([^/]+)\/expire$/);
    if (m) return send(200, { id: m[1], status: 'expired' });
    send(404, { error: { message: 'mock: unknown path' } });
  });
}).listen(SPORT, '127.0.0.1');

let wr = null;
const start = async () => {
  wr = spawn('npx', ['wrangler', 'dev', '--local', '--port', String(PORT), '--persist-to', PERSIST,
    ...['ADMIN_PASSWORD:' + PASS, 'STRIPE_SECRET_KEY:sk_test_local', 'STRIPE_WEBHOOK_SECRET:whsec_local', `STRIPE_API_BASE:http://127.0.0.1:${SPORT}`,
      'CONTACT_TO:owner@example.test', 'SITE_ENV:staging', `SITE_URL:${BASE}`].flatMap((v) => ['--var', v])], { stdio: 'ignore', detached: true });
  for (let i = 0; i < 90; i++) { try { if ((await fetch(BASE + '/api/booking/boats')).ok) return; } catch {} await sleep(1000); }
  throw new Error('wrangler dev did not start');
};
const stop = async () => { try { process.kill(-wr.pid, 'SIGTERM'); } catch {} for (let i = 0; i < 20; i++) { try { await fetch(BASE + '/api/booking/boats'); } catch { return; } await sleep(500); } };
const sql = (q) => JSON.parse(execFileSync('npx', ['wrangler', 'd1', 'execute', 'fish-cabo-bookings', '--local', '--persist-to', PERSIST, '--json', '--command', q], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))[0].results;

const H = { origin: BASE };
const form = (o) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) if (v != null) f.append(k, String(v)); return f; };
const day = (k) => new Date(Date.now() + k * 864e5).toISOString().slice(0, 10);
let ipN = 0;
const ACCEPT = { balance_policy: 'accepted', balance_policy_version: VERSION };
const reserve = async (o) => { const r = await fetch(`${BASE}/api/booking/reserve`, { method: 'POST', headers: { ...H, 'cf-connecting-ip': `198.51.100.${++ipN}` }, body: form({ fname: 'Ev', lname: 'Idence', email: 'ev@example.test', phone: '+1 555 010 7777', people: 2, duration: 6, message: 'test', 'cf-turnstile-response': 'x', ...ACCEPT, ...o }) }); return [r.status, await r.json().catch(() => ({}))]; };
const hook = async (evid, type, obj, secret = 'whsec_local') => {
  const p = JSON.stringify({ id: evid, type, livemode: false, data: { object: obj } }), ts = Math.floor(Date.now() / 1000);
  const sig = createHmac('sha256', secret).update(`${ts}.${p}`).digest('hex');
  const x = await fetch(`${BASE}/api/stripe/webhook`, { method: 'POST', body: p, headers: { 'stripe-signature': `t=${ts},v1=${sig}` } });
  return [x.status, await x.json().catch(() => ({}))];
};
const row = (ref) => sql(`SELECT id, ref, token, status, holds_slot, stripe_session_id, charge_cents, lang, terms_version, consent_at FROM reservations WHERE ref='${ref}'`)[0];
const ev = (id) => sql(`SELECT * FROM booking_consents WHERE reservation_id='${id}'`)[0];
let cookie = '';
const admin = async (path, body) => (await fetch(`${BASE}/api/admin/${path}`, body ? { method: 'POST', headers: { ...H, 'x-efc-admin': '1', 'content-type': 'application/json', cookie }, body: JSON.stringify(body) } : { headers: { cookie } })).json();
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

rmSync(PERSIST, { recursive: true, force: true });
try {
  // ---------- 1. a database from BEFORE the migration, with existing bookings ----------
  await start();
  const now0 = new Date().toISOString();
  sql(`DROP TABLE booking_consents`);
  sql(`UPDATE meta SET v = '2' WHERE k = 'schema_version'`);
  for (const [id, ref, st, src, slot] of [['old-1', 'EFC-OLD001', 'CONFIRMED', 'online', 1], ['old-2', 'EFC-OLD002', 'EXPIRED', 'online', 0], ['old-3', 'EFC-OLD003', 'CONFIRMED', 'phone', 1]])
    sql(`INSERT INTO reservations (id, ref, token, boat_id, date, hours, slot, holds_slot, status, payment_method, total_usd, deposit_usd, balance_usd, fee_cents, charge_cents, first_name, last_name, email, phone, people, message, consent_at, terms_version, lang, source, created_at, updated_at)
      VALUES ('${id}', '${ref}', '${'a'.repeat(48)}', 'boat-0${slot ? 9 : 8}', '${day(200 + Number(id.slice(-1)))}', 6, 0, ${slot}, '${st}', 'wise', 600, 200, 400, 0, 20000, 'Old', 'Guest', 'old@example.test', '+1 555 000 0000', 2, 'old', '2026-11-20T10:00:00.000Z', 'terms:2026-03;privacy:2026-02', 'en', '${src}', '2026-11-20T10:00:00.000Z', '2026-11-20T10:00:00.000Z')`);
  sql(`INSERT INTO balance_policy_acceptances (reservation_id, accepted, accepted_at, lang, clause_version, text_sha256, via) VALUES ('old-1', 1, '2026-12-15T10:00:00.000Z', 'en', 'balance-cash-2026-12-14b', '${'b'.repeat(64)}', 'booking_form')`);
  const snapshot = JSON.stringify(sql(`SELECT * FROM reservations WHERE id LIKE 'old-%' ORDER BY id`)) + JSON.stringify(sql(`SELECT * FROM balance_policy_acceptances WHERE reservation_id LIKE 'old-%'`));
  await stop();
  await start(); // fresh Worker → ensureSchema applies M3 on the existing database
  t('migration M3 applied on an existing database (schema_version 4 since M4 review_optout 2026-12-22, table booking_consents created)', sql(`SELECT v FROM meta WHERE k='schema_version'`)[0]?.v === '4' && sql(`SELECT name FROM sqlite_master WHERE name='booking_consents'`).length === 1);
  t('existing bookings are NOT backfilled (no evidence row)', sql(`SELECT COUNT(*) n FROM booking_consents`)[0].n === 0);
  const cols = sql(`SELECT name FROM pragma_table_info('booking_consents')`).map((c) => c.name);
  t('data minimisation: no IP / user-agent / card / bank column', !cols.some((c) => /ip|agent|ua_|card|iban|bank|account/i.test(c)), cols.join(','));
  t('reservations table untouched (same columns as before: no new column)', !sql(`SELECT name FROM pragma_table_info('reservations')`).some((c) => /operator|presented|accepted|sha/.test(c.name)));

  // ---------- 2. card booking on the FRENCH page, abandoned (customer leaves Stripe) ----------
  let [s, j] = await reserve({ boat: 'boat-03', date: day(40), payment: 'stripe', lang: 'fr', page_lang: 'fr' });
  const a = row(j.ref);
  let e = ev(a.id);
  t('card reserve (fr page) → evidence row: booking_form, presented_lang fr, French hashes from the manifest', s === 200 && e?.via === 'booking_form' && e.presented_lang === 'fr'
    && e.terms_sha256 === MAN.terms.sha256.fr && e.privacy_sha256 === MAN.privacy.sha256.fr && e.acceptance_line_sha256 === MAN.acceptance_line.sha256.fr && e.balance_clause_sha256_presented === MAN.balance_clause.sha256.fr
    && e.terms_version === MAN.terms.version && e.privacy_version === MAN.privacy.version && e.acceptance_line_version === MAN.acceptance_line.version, JSON.stringify(e));
  t('… Stripe session created → stage payment_initiated, NOT accepted, NOT verified', e?.stage === 'payment_initiated' && ISO.test(e.payment_initiated_at || '') && e.accepted_at === null && e.payment_verified_at === null, JSON.stringify(e));
  t('… exactly ONE evidence row for this reservation (D1 quota)', sql(`SELECT COUNT(*) n FROM booking_consents WHERE reservation_id='${a.id}'`)[0].n === 1);
  const cx = await fetch(`${BASE}/api/booking/cancel-checkout`, { method: 'POST', headers: { ...H, 'content-type': 'application/json' }, body: JSON.stringify({ ref: a.ref, t: a.token }) }).then((r) => r.json());
  e = ev(a.id);
  t('abandoned card payment (CANCELED) → no acceptance, no payment verified', cx.status === 'CANCELED' && row(a.ref).status === 'CANCELED' && e.accepted_at === null && e.payment_verified_at === null && e.confirmed_at === null, JSON.stringify(e));

  // ---------- 3. card booking on the ENGLISH page (browser in German), Stripe session expires ----------
  [s, j] = await reserve({ boat: 'boat-04', date: day(41), payment: 'stripe', lang: 'de', page_lang: 'en' });
  const b = row(j.ref);
  let [hs, hj] = await hook('evt_ce_exp', 'checkout.session.expired', { id: b.stripe_session_id, metadata: { reservation_id: b.id, ref: b.ref } });
  e = ev(b.id);
  t('page language recorded, not the browser language (lang=de for e-mails, presented_lang=en, English hashes)', b.lang === 'de' && e.presented_lang === 'en' && e.terms_sha256 === MAN.terms.sha256.en && e.acceptance_line_sha256 === MAN.acceptance_line.sha256.en, JSON.stringify(e));
  t('expired Stripe session (signed webhook) → EXPIRED, no acceptance', hs === 200 && row(b.ref).status === 'EXPIRED' && e.accepted_at === null && e.payment_verified_at === null, `${JSON.stringify(hj)} ${JSON.stringify(e)}`);

  // ---------- 4. Wise booking never paid: the hold expires ----------
  [s, j] = await reserve({ boat: 'boat-05', date: day(42), payment: 'wise', lang: 'ja', page_lang: 'ja' });
  const w0 = row(j.ref);
  e = ev(w0.id);
  t('Wise reserve (ja page) → instructions issued = payment_initiated at creation, Japanese hashes', e?.stage === 'payment_initiated' && e.payment_initiated_at === e.created_at && e.presented_lang === 'ja' && e.terms_sha256 === MAN.terms.sha256.ja, JSON.stringify(e));
  sql(`UPDATE reservations SET hold_expires_at = '2000-01-01T00:00:00.000Z' WHERE id = '${w0.id}'`);
  await fetch(`${BASE}/api/booking/status?ref=${w0.ref}&t=${w0.token}`); // runs the sweep
  e = ev(w0.id);
  t('Wise hold expired without payment → EXPIRED, no acceptance', row(w0.ref).status === 'EXPIRED' && e.accepted_at === null && e.payment_verified_at === null, JSON.stringify(e));

  // ---------- 5. card booking paid: acceptance ONLY with the verified (signed) payment ----------
  [s, j] = await reserve({ boat: 'boat-06', date: day(43), payment: 'stripe', lang: 'en', page_lang: 'en' });
  const c = row(j.ref);
  [hs, hj] = await hook('evt_ce_forged', 'checkout.session.completed', { id: c.stripe_session_id, payment_status: 'paid', amount_total: c.charge_cents, currency: 'usd', payment_intent: 'pi_forged', metadata: { reservation_id: c.id, ref: c.ref } }, 'whsec_wrong');
  t('forged webhook (bad signature) → 400, booking not confirmed, no acceptance', hs === 400 && row(c.ref).status === 'AWAITING_PAYMENT' && ev(c.id).accepted_at === null);
  [hs, hj] = await hook('evt_ce_unpaid', 'checkout.session.completed', { id: c.stripe_session_id, payment_status: 'unpaid', amount_total: c.charge_cents, currency: 'usd', payment_intent: 'pi_ce_c', metadata: { reservation_id: c.id, ref: c.ref } });
  t('signed webhook but payment_status unpaid → no acceptance', hj.result === 'not_paid_yet' && ev(c.id).accepted_at === null, JSON.stringify(hj));
  [hs, hj] = await hook('evt_ce_paid', 'checkout.session.completed', { id: c.stripe_session_id, payment_status: 'paid', amount_total: c.charge_cents, currency: 'usd', payment_intent: 'pi_ce_c', metadata: { reservation_id: c.id, ref: c.ref } });
  e = ev(c.id);
  t('signed webhook, paid → CONFIRMED; accepted_at = payment_verified_at = confirmed_at, verified by stripe_webhook', hj.result === 'confirmed' && e.stage === 'confirmed' && ISO.test(e.accepted_at || '') && e.accepted_at === e.payment_verified_at && e.confirmed_at === e.accepted_at && e.payment_verified_by === 'stripe_webhook' && e.accepted_at > e.created_at, JSON.stringify(e));
  const before = JSON.stringify(e);
  [hs, hj] = await hook('evt_ce_paid_retry', 'checkout.session.completed', { id: c.stripe_session_id, payment_status: 'paid', amount_total: c.charge_cents, currency: 'usd', payment_intent: 'pi_ce_c', metadata: { reservation_id: c.id, ref: c.ref } });
  t('repeated event → evidence unchanged (first acceptance kept, no extra write)', hj.result === 'already_processed' && JSON.stringify(ev(c.id)) === before);

  // ---------- 6. Wise booking verified by the owner ----------
  const lr = await fetch(`${BASE}/api/admin/login`, { method: 'POST', headers: { ...H, 'x-efc-admin': '1', 'content-type': 'application/json' }, body: JSON.stringify({ password: PASS }) });
  cookie = (lr.headers.get('set-cookie') || '').split(';')[0];
  [s, j] = await reserve({ boat: 'boat-07', date: day(44), payment: 'wise', lang: 'fr', page_lang: 'fr' });
  const w = row(j.ref);
  t('Wise booking before verification: not accepted', ev(w.id).accepted_at === null);
  const cw = await admin('action', { id: w.id, action: 'confirm_wise', amount: 400, confirm: 'VERIFIED', wiseRef: 'test' });
  e = ev(w.id);
  t('owner verifies the Wise deposit → CONFIRMED, accepted_at recorded now, verified by owner_wise_check', cw.ok && row(w.ref).status === 'CONFIRMED' && e.stage === 'confirmed' && e.payment_verified_by === 'owner_wise_check' && ISO.test(e.accepted_at || '') && e.presented_lang === 'fr', JSON.stringify(e));

  // ---------- 7. page language missing (old cached page) or not white-listed → never guessed ----------
  [s, j] = await reserve({ boat: 'boat-08', date: day(45), payment: 'wise', lang: 'fr' });
  e = ev(row(j.ref).id);
  t('no page_lang → presented_lang NULL and no hashes (never guessed from the browser language)', s === 200 && e.presented_lang === null && e.terms_sha256 === null && e.acceptance_line_sha256 === null, JSON.stringify(e));
  [s, j] = await reserve({ boat: 'boat-09', date: day(46), payment: 'wise', page_lang: '<script>' });
  e = ev(row(j.ref).id);
  t('page_lang outside the 6 languages → presented_lang NULL', s === 200 && e.presented_lang === null);

  // ---------- 8. bookings recorded by the owner: no simulated customer acceptance ----------
  const pr = await admin('phone-booking', { boat: 'boat-02', date: day(47), hours: 6, people: 2, fname: 'Phone', lname: 'Received', email: 'pr@example.test', phone: '+1 555 010 4444', payment: 'received', amount: 400, confirm: 'VERIFIED' });
  const prr = row(pr.ref); e = ev(prr.id);
  t('phone booking, deposit received → via owner_phone, CONFIRMED, verified by owner_received, NO acceptance, no texts presented', pr.ok && e?.via === 'owner_phone' && e.stage === 'confirmed' && e.payment_verified_by === 'owner_received' && e.accepted_at === null && e.presented_lang === null && e.terms_sha256 === null, JSON.stringify(e));
  t('… reservations.terms_version NULL (no false "accepted terms" on the booking); consent_at kept (NOT NULL column) = record time', prr.terms_version === null && ISO.test(prr.consent_at), JSON.stringify(prr));
  const pw = await admin('phone-booking', { boat: 'boat-03', date: day(48), hours: 6, people: 2, fname: 'Phone', lname: 'Wise', email: 'pw@example.test', phone: '+1 555 010 5555', payment: 'wise' });
  const pwr = row(pw.ref);
  await admin('action', { id: pwr.id, action: 'confirm_wise', amount: 400, confirm: 'VERIFIED' });
  e = ev(pwr.id);
  t('phone booking (Wise) verified by the owner → payment verified + confirmed, still NO customer acceptance', row(pw.ref).status === 'CONFIRMED' && e.via === 'owner_phone' && e.payment_verified_by === 'owner_wise_check' && e.accepted_at === null && e.stage === 'confirmed', JSON.stringify(e));
  const pc = await admin('phone-booking', { boat: 'boat-04', date: day(49), hours: 6, people: 2, fname: 'Phone', lname: 'Card', email: 'pc@example.test', phone: '+1 555 010 6666', payment: 'stripe' });
  e = ev(row(pc.ref).id);
  t('phone booking (card link) → request_created until the customer opens the payment link', e?.via === 'owner_phone' && e.stage === 'request_created' && e.payment_initiated_at === null && e.accepted_at === null, JSON.stringify(e));
  const st = await admin('second-trip', { boat: 'boat-06', date: day(43), hours: 6, people: 2, fname: 'Second', lname: 'Trip', email: 'st@example.test', phone: '+1 555 010 8888', payment: 'wise', confirm: 'SECOND TRIP', notify: false });
  e = st.ok ? ev(st.id) : null;
  t('second trip recorded by the owner → via owner_second_trip, no acceptance, terms_version NULL', st.ok && e?.via === 'owner_second_trip' && e.accepted_at === null && e.presented_lang === null && row(st.ref).terms_version === null, `${JSON.stringify(st)} ${JSON.stringify(e)}`);

  // ---------- 9. operator reference (owner only), admin views, exports ----------
  let op = await admin('action', { id: prr.id, action: 'operator_ref', operator_ref: 'Capt. ref 12' });
  t('owner sets the optional service-provider reference', op.ok && ev(prr.id).operator_ref === 'Capt. ref 12', JSON.stringify(op));
  op = await admin('action', { id: 'old-1', action: 'operator_ref', operator_ref: 'x' });
  t('… refused on a booking made before the migration (never backfilled)', !op.ok && sql(`SELECT COUNT(*) n FROM booking_consents WHERE reservation_id='old-1'`)[0].n === 0);
  const unauth = await fetch(`${BASE}/api/admin/action`, { method: 'POST', headers: { ...H, 'x-efc-admin': '1', 'content-type': 'application/json' }, body: JSON.stringify({ id: prr.id, action: 'operator_ref', operator_ref: 'hack' }) });
  t('… requires the admin session', unauth.status === 401 && ev(prr.id).operator_ref === 'Capt. ref 12', unauth.status);
  const d1 = await admin(`booking?id=${c.id}`), d0 = await admin('booking?id=old-1');
  t('admin booking details expose the evidence (read-only); old booking → null', d1.evidence?.accepted_at === ev(c.id).accepted_at && d1.evidence?.via === 'booking_form' && d0.ok && d0.evidence === null, JSON.stringify(d1.evidence));
  const csv = await (await fetch(`${BASE}/api/admin/export.csv`, { headers: { cookie } })).text();
  const head = csv.replace(/^\uFEFF/, '').split('\r\n')[0];
  t('CSV export carries the evidence columns (empty for old bookings)', ['evidence_via', 'evidence_presented_lang', 'evidence_terms_sha256', 'evidence_accepted_at', 'evidence_payment_verified_by', 'operator_ref'].every((k) => head.includes(k)) && csv.includes(MAN.terms.sha256.fr) && csv.includes('"owner_phone"'), head);
  const rd = await admin('readiness');
  t('diagnostic: booking_consents in the required tables, database OK', rd.readiness?.database?.tablesAndIndexesOk === true && !(rd.readiness?.database?.missing || []).length, JSON.stringify(rd.readiness?.database));
  const bk = await fetch(`${BASE}/api/admin/backup`, { method: 'POST', headers: { ...H, 'x-efc-admin': '1', 'content-type': 'application/json', cookie }, body: JSON.stringify({ passphrase: 'a-long-test-passphrase' }) });
  t('encrypted backup still produced (it includes every table, booking_consents too)', bk.ok && (await bk.json()).format === 'efc-backup-v1');
  const ap = await (await fetch(`${BASE}/booking-admin`)).text();
  t('admin page shows "Booking evidence" and the service-provider field', ap.includes("'Booking evidence'") && ap.includes('operator_ref') && ap.includes('not recorded (booking before 2026-12-19)'));

  // ---------- 9b. real browser: the page sends the language of the page shown (no new field, click or screen) ----------
  sql('DELETE FROM rate_limits');
  const browser = await chromium.launch();
  try {
    for (const [pre, date] of [['/fr', day(60)], ['', day(61)]]) {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'de-DE' }); const p = await ctx.newPage();
      const reqs = []; p.on('request', (r) => { if (r.url().includes('/api/booking/reserve')) reqs.push(r.postData() || ''); });
      await p.goto(`${BASE}${pre}/book-now?boat=boat-10&date=${date}&hours=6&people=2`, { waitUntil: 'networkidle' });
      await p.locator('#show-price').click(); await p.waitForSelector('#quote:not([hidden])');
      await p.locator('#continue').click();
      await p.fill('input[name=fname]', 'Ui'); await p.fill('input[name=lname]', 'Lang'); await p.fill('input[name=email]', 'ui@example.test'); await p.fill('input[name=phone]', '+1 555 000 2222');
      await p.selectOption('select[name=people]', '2');
      await p.locator('#to-pay').click(); await p.waitForSelector('#s-pay:not([hidden])');
      const boxes = await p.locator('#s-pay input[type=checkbox]').count();
      await p.locator('input[name=payment][value=wise]').check(); await p.locator('#bpol-ok').check();
      await p.locator('.bk-go').click(); await p.waitForURL(/\/book-now\/confirmation/, { timeout: 15000 });
      const want = pre ? 'fr' : 'en';
      const r = sql(`SELECT r.lang, c.presented_lang, c.terms_sha256, c.acceptance_line_sha256 FROM reservations r JOIN booking_consents c ON c.reservation_id = r.id WHERE r.boat_id = 'boat-10' AND r.date = '${date}'`)[0];
      t(`browser ${pre || '/'}book-now (browser in German): page_lang=${want} sent, evidence = ${want} texts; still one checkbox only`, reqs.some((b) => b.includes('name="page_lang"') && b.includes(`\r\n\r\n${want}\r\n`)) && r?.presented_lang === want && r.terms_sha256 === MAN.terms.sha256[want] && r.acceptance_line_sha256 === MAN.acceptance_line.sha256[want] && boxes === 1, `${JSON.stringify(r)} boxes=${boxes}`);
      if (!pre) t('… the e-mail language keeps its previous rule (English page → browser language)', r?.lang === 'de', r?.lang);
      await ctx.close();
    }
  } finally { await browser.close(); }

  // ---------- 10. old bookings unchanged; one row per new reservation ----------
  const after = JSON.stringify(sql(`SELECT * FROM reservations WHERE id LIKE 'old-%' ORDER BY id`)) + JSON.stringify(sql(`SELECT * FROM balance_policy_acceptances WHERE reservation_id LIKE 'old-%'`));
  t('bookings made before the migration are exactly as they were (reservations + balance proof)', after === snapshot, `${snapshot.slice(0, 200)}\n${after.slice(0, 200)}`);
  t('no evidence row was ever created for them', sql(`SELECT COUNT(*) n FROM booking_consents WHERE reservation_id LIKE 'old-%'`)[0].n === 0);
  const nNew = sql(`SELECT COUNT(*) n FROM reservations WHERE id NOT LIKE 'old-%'`)[0].n, nEv = sql(`SELECT COUNT(*) n FROM booking_consents`)[0].n;
  t('one evidence row per new reservation, no more (D1 quota)', nNew === nEv, `${nNew} reservations, ${nEv} rows`);
  t('acceptance only where a payment was verified on a booking-form booking (invariant over the whole table)', sql(`SELECT COUNT(*) n FROM booking_consents WHERE accepted_at IS NOT NULL AND (via <> 'booking_form' OR payment_verified_at IS NULL OR accepted_at <> payment_verified_at)`)[0].n === 0
    && sql(`SELECT COUNT(*) n FROM booking_consents c JOIN reservations r ON r.id = c.reservation_id WHERE c.accepted_at IS NOT NULL AND r.status IN ('EXPIRED','CANCELED')`)[0].n === 0);
  t('no real call: only the local mock Stripe was used, never a refund', calls.every((x) => !/refund/.test(x.path)));
  void now0;
} catch (err) { t('test run', false, err?.stack || err); }
finally { await stop(); srv.close(); }
console.log(`\n${pass}/${pass + fail} passed`);
process.exit(fail ? 1 : 0);
