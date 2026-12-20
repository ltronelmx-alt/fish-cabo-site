// Balance payment policy (OWNER RULE 2026-12-14, after a guest paid his balance to the Wise account):
// Stripe / Wise = DEPOSIT only; the balance is paid in cash directly to the captain; mandatory separate checkbox
// (server-validated, proof stored in D1 without IP / user agent, never backfilled); no Stripe session and no Wise details
// once a deposit is confirmed; an extra payment never changes a confirmed booking (owner alert only, no automatic refund).
// Calm customer wording (owner update the same day): no threat in the booking flow / e-mails / chat — Terms only.
//
// Local only: starts its own `wrangler dev` (port 8900, fresh --persist-to /tmp/pay-bp) and a MOCK Stripe (8901). No
// network, no money, no e-mail (no RESEND_API_KEY → dry run). Needs `npm run build` first.
// Usage: node tests/balance-policy.mjs
import http from 'node:http';
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
{ const f0 = globalThis.fetch; globalThis.fetch = async (...x) => { try { return await f0(...x); } catch (e) { if (e?.cause?.code === 'UND_ERR_SOCKET') return f0(...x); throw e; } }; }

const PORT = 8900, SPORT = 8901, BASE = `http://127.0.0.1:${PORT}`, PERSIST = '/tmp/pay-bp', PASS = 'test-admin-pass';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const t = (name, ok, info = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : `  ${String(info).slice(0, 500)}`}`); };

// the single source of the wording (src/lib/balance-policy.ts), read as text
const SRC = readFileSync(new URL('../src/lib/balance-policy.ts', import.meta.url), 'utf8');
const C = (name) => (SRC.match(new RegExp(`export const ${name} = '((?:[^'\\\\]|\\\\.)*)'`)) || [])[1]?.replace(/\\'/g, "'");
const VERSION = C('BALANCE_POLICY_VERSION'), CLAUSE = C('BALANCE_POLICY_CLAUSE'), CASH = C('BALANCE_POLICY_CASH'), NO_EXTRA = C('BALANCE_POLICY_NO_EXTRA'), DEP_ONLY = C('BALANCE_POLICY_DEPOSIT_ONLY'), BRING = C('BALANCE_POLICY_BRING'), TERMS_RISK = C('BALANCE_POLICY_TERMS_RISK');
t('owner wording: version id and exact checkbox text', VERSION === 'balance-cash-2026-12-14b' && CLAUSE === 'I understand and agree to pay the remaining balance in cash directly to my captain on the day of my fishing trip.', `${VERSION} | ${CLAUSE}`);
const EMAILS_SRC = readFileSync(new URL('../worker/booking/emails.ts', import.meta.url), 'utf8');
t('e-mail literals identical to the single source (cash, no extra payment, deposit only, bring cash)', [CASH, NO_EXTRA, DEP_ONLY, BRING].every((s) => EMAILS_SRC.includes(`'${s}'`)));

// ---- mock Stripe: records every call ----
const calls = []; let n = 0;
const srv = http.createServer((req, res) => {
  let body = ''; req.on('data', (c) => (body += c)); req.on('end', () => {
    calls.push({ path: req.url, body: new URLSearchParams(body) });
    const send = (s, o) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (req.url === '/v1/checkout/sessions') { const id = `cs_test_bp_${++n}_${randomBytes(3).toString('hex')}`; return send(200, { id, url: `https://checkout.example/${id}` }); }
    const m = req.url.match(/^\/v1\/checkout\/sessions\/([^/]+)\/expire$/);
    if (m) return send(200, { id: m[1], status: 'expired' });
    send(404, { error: { message: 'mock: unknown path' } });
  });
}).listen(SPORT, '127.0.0.1');
const sessions = () => calls.filter((c) => c.path === '/v1/checkout/sessions');

rmSync(PERSIST, { recursive: true, force: true });
const wr = spawn('npx', ['wrangler', 'dev', '--local', '--port', String(PORT), '--persist-to', PERSIST,
  ...['ADMIN_PASSWORD:' + PASS, 'STRIPE_SECRET_KEY:sk_test_local', 'STRIPE_WEBHOOK_SECRET:whsec_local', `STRIPE_API_BASE:http://127.0.0.1:${SPORT}`,
    'CONTACT_TO:owner@example.test', 'SITE_ENV:staging', `SITE_URL:${BASE}`].flatMap((v) => ['--var', v])], { stdio: 'ignore', detached: true });
for (let i = 0; i < 90; i++) { try { if ((await fetch(BASE + '/api/booking/boats')).ok) break; } catch {} await sleep(1000); }
const sql = (q) => JSON.parse(execFileSync('npx', ['wrangler', 'd1', 'execute', 'fish-cabo-bookings', '--local', '--persist-to', PERSIST, '--json', '--command', q], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))[0].results;

const H = { origin: BASE };
const form = (o) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) if (v != null) f.append(k, String(v)); return f; };
const day = (k) => new Date(Date.now() + k * 864e5).toISOString().slice(0, 10);
let ipN = 0;
const ACCEPT = { balance_policy: 'accepted', balance_policy_version: VERSION };
const reserve = async (o) => { const r = await fetch(`${BASE}/api/booking/reserve`, { method: 'POST', headers: { ...H, 'cf-connecting-ip': `198.51.100.${++ipN}` }, body: form({ fname: 'Bal', lname: 'Ance', email: 'bp@example.test', phone: '+1 555 010 3333', people: 2, duration: 6, message: 'test', 'cf-turnstile-response': 'x', ...o }) }); return [r.status, await r.json().catch(() => ({}))]; };
const hook = async (evid, obj) => {
  const p = JSON.stringify({ id: evid, type: 'checkout.session.completed', livemode: false, data: { object: obj } }), ts = Math.floor(Date.now() / 1000);
  const sig = createHmac('sha256', 'whsec_local').update(`${ts}.${p}`).digest('hex');
  const x = await fetch(`${BASE}/api/stripe/webhook`, { method: 'POST', body: p, headers: { 'stripe-signature': `t=${ts},v1=${sig}` } });
  return [x.status, await x.json().catch(() => ({}))];
};
const row = (ref) => sql(`SELECT id, ref, token, status, holds_slot, stripe_session_id, stripe_payment_intent, charge_cents, balance_usd FROM reservations WHERE ref='${ref}'`)[0];
const status = async (r) => (await fetch(`${BASE}/api/booking/status?ref=${r.ref}&t=${r.token}`)).json();
const payLink = (r) => fetch(`${BASE}/api/booking/pay?ref=${r.ref}&t=${r.token}`, { redirect: 'manual' });
let cookie = '';
const admin = async (path, body) => (await fetch(`${BASE}/api/admin/${path}`, body ? { method: 'POST', headers: { ...H, 'x-efc-admin': '1', 'content-type': 'application/json', cookie }, body: JSON.stringify(body) } : { headers: { cookie } })).json();

const browser = await chromium.launch();
try {
  // ---------- 1. server: no acceptance → 400, nothing created ----------
  const s0 = sessions().length, r0 = sql('SELECT COUNT(*) n FROM reservations')[0]?.n ?? 0;
  let [s, j] = await reserve({ boat: 'boat-03', date: day(40), payment: 'stripe' });
  t('card reserve WITHOUT the acceptance → 400 BALANCE_POLICY', s === 400 && j.code === 'BALANCE_POLICY' && j.field === 'balance_policy', `${s} ${JSON.stringify(j)}`);
  t('… no Stripe session created, no reservation, no hold', sessions().length === s0 && sql('SELECT COUNT(*) n FROM reservations')[0].n === r0);
  [s, j] = await reserve({ boat: 'boat-03', date: day(40), payment: 'wise' });
  t('Wise reserve WITHOUT the acceptance → 400, no Wise instructions, no reservation', s === 400 && j.code === 'BALANCE_POLICY' && !j.redirect && !JSON.stringify(j).includes('wise.com') && sql('SELECT COUNT(*) n FROM reservations')[0].n === r0, `${s} ${JSON.stringify(j)}`);
  [s, j] = await reserve({ boat: 'boat-03', date: day(40), payment: 'wise', balance_policy: 'accepted', balance_policy_version: 'balance-cash-2026-12-14' });
  t('acceptance of an OLD clause version → 400', s === 400 && j.code === 'BALANCE_POLICY', `${s} ${JSON.stringify(j)}`);
  [s, j] = await reserve({ boat: 'boat-03', date: day(40), payment: 'stripe', balance_policy: 'yes', balance_policy_version: VERSION });
  t('a value other than "accepted" → 400', s === 400 && j.code === 'BALANCE_POLICY');
  t('no email was logged for the refused attempts', sql('SELECT COUNT(*) n FROM email_log')[0].n === 0);

  // ---------- 2. with acceptance: OK + proof row ----------
  const before = Date.now();
  [s, j] = await reserve({ boat: 'boat-03', date: day(40), payment: 'stripe', lang: 'fr', ...ACCEPT });
  t('card reserve WITH the acceptance → 200, Stripe Checkout', s === 200 && /checkout\.example/.test(j.redirect || ''), JSON.stringify(j));
  const card = row(j.ref);
  const proof = sql(`SELECT * FROM balance_policy_acceptances WHERE reservation_id='${card.id}'`)[0];
  const hash = createHash('sha256').update(CLAUSE).digest('hex');
  t('proof stored: accepted=1, version, language, UTC time, SHA-256 of the clause', proof && proof.accepted === 1 && proof.clause_version === VERSION && proof.lang === 'fr' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/.test(proof.accepted_at) && Date.parse(proof.accepted_at) >= before - 5000 && proof.text_sha256 === hash && proof.via === 'booking_form', JSON.stringify(proof));
  const cols = sql(`SELECT name FROM pragma_table_info('balance_policy_acceptances')`).map((c) => c.name);
  t('data minimisation: no IP / user-agent column', !cols.some((c) => /ip|agent|ua/i.test(c)), cols.join(','));
  const sess = sessions().at(-1).body;
  t('Stripe session: exact deposit amount, "deposit only" description, cash-to-captain message next to the pay button', sess.get('line_items[0][price_data][unit_amount]') === String(card.charge_cents)
    && /captain|capitaine/i.test(sess.get('line_items[0][price_data][product_data][description]') || '') && (sess.get('custom_text[submit][message]') || '').length > 40 && (sess.get('custom_text[submit][message]') || '').length <= 1200, [...sess.entries()].filter(([k]) => /descr|custom|amount/.test(k)).join(' | '));

  [s, j] = await reserve({ boat: 'boat-04', date: day(41), payment: 'wise', lang: 'en', ...ACCEPT });
  const wise = row(j.ref);
  let st = await status(wise);
  t('Wise WITH acceptance → status page gets the Wise link (deposit awaited)', s === 200 && st.policyAccepted === true && /wise\.com/.test(st.wiseUrl || ''), JSON.stringify(st));
  const wmail = sql(`SELECT body FROM email_log WHERE reservation_id='${wise.id}' AND kind='customer_wise_pending'`)[0]?.body || '';
  t('Wise instructions e-mail: deposit only + exact balance + cash to the captain + bring cash + no additional payment, no threat wording', wmail.includes(DEP_ONLY) && wmail.includes(CASH) && wmail.includes(`Cash to bring for the balance: $${wise.balance_usd.toLocaleString('en-US')} USD`) && wmail.includes(BRING) && wmail.includes(NO_EXTRA) && !/cancel/i.test(wmail), wmail.slice(0, 600));

  // ---------- 3. confirmed card booking: no new session, no reuse ----------
  let [hs, hj] = await hook('evt_bp_1', { id: card.stripe_session_id, payment_status: 'paid', amount_total: card.charge_cents, currency: 'usd', payment_intent: 'pi_bp_1', metadata: { reservation_id: card.id, ref: card.ref } });
  t('deposit webhook confirms the card booking', hs === 200 && row(card.ref).status === 'CONFIRMED', JSON.stringify(hj));
  let k = sessions().length; const pr = await payLink(card);
  t('pay link for a CONFIRMED booking → refused (m=nopay), NO new Stripe session', pr.status === 303 && /m=nopay/.test(pr.headers.get('location') || '') && sessions().length === k, `${pr.status} ${pr.headers.get('location')}`);
  const receipt = sql(`SELECT body FROM email_log WHERE reservation_id='${card.id}' AND kind='customer_deposit_receipt'`)[0]?.body || '';
  t('deposit receipt: payment information with the exact balance, no Wise details', receipt.includes('Cash to bring for the balance') || receipt.includes('Espèces à prévoir pour le solde'), receipt.slice(0, 500));
  t('… never a Wise link in a confirmed booking e-mail', !/wise\.com/i.test(receipt));
  // extra payment = possible unauthorized balance payment
  const slotBefore = row(card.ref);
  [hs, hj] = await hook('evt_bp_2', { id: 'cs_test_extra', payment_status: 'paid', amount_total: 150000, currency: 'usd', payment_intent: 'pi_bp_extra', metadata: { reservation_id: card.id, ref: card.ref } });
  const after = row(card.ref);
  t('extra payment on a CONFIRMED booking: status, date and original payment unchanged', hj.result === 'duplicate_payment' && after.status === 'CONFIRMED' && after.holds_slot === 1 && after.stripe_payment_intent === slotBefore.stripe_payment_intent, `${JSON.stringify(hj)} ${JSON.stringify(after)}`);
  const alert = sql(`SELECT subject, body FROM email_log WHERE reservation_id='${card.id}' AND kind LIKE 'owner_duplicate_%'`)[0];
  t('… owner alert mentions the balance policy and that nothing was changed automatically', /possible unauthorized balance payment — owner decision required, nothing was changed automatically/.test(alert?.body || '') && /balance payment policy/i.test(alert?.body || ''), alert?.body?.slice(0, 400));
  t('… no refund call, no cancellation (mock Stripe never asked to refund)', !calls.some((c) => /refund/.test(c.path)) && sql(`SELECT COUNT(*) n FROM audit_log WHERE reservation_id='${card.id}' AND action IN ('cancel','refunded','refund_pending')`)[0].n === 0);
  st = await status(card);
  t('status page of the confirmed card booking: no Wise details', !st.wiseUrl && st.status === 'CONFIRMED');

  // ---------- 4. confirmed Wise booking: Wise details disappear ----------
  const lr = await fetch(`${BASE}/api/admin/login`, { method: 'POST', headers: { ...H, 'x-efc-admin': '1', 'content-type': 'application/json' }, body: JSON.stringify({ password: PASS }) });
  cookie = (lr.headers.get('set-cookie') || '').split(';')[0];
  const cw = await admin('action', { id: wise.id, action: 'confirm_wise', amount: 400, confirm: 'VERIFIED', wiseRef: 'test' });
  st = await status(wise);
  t('Wise deposit verified → CONFIRMED, and the status API no longer returns any Wise link', cw.ok && st.status === 'CONFIRMED' && st.wiseUrl === null && st.instructionsEmailed === null, JSON.stringify(st));
  const wrec = sql(`SELECT body FROM email_log WHERE reservation_id='${wise.id}' AND kind='customer_deposit_receipt'`)[0]?.body || '';
  t('Wise deposit receipt: no Wise link, balance in cash to the captain', !/wise\.com/i.test(wrec) && wrec.includes(CASH), wrec.slice(0, 400));

  // ---------- 5. bookings created by the team (no acceptance yet): pay link gated, acceptance on the status page ----------
  const pb = await admin('phone-booking', { boat: 'boat-06', date: day(43), hours: 6, people: 2, fname: 'Phone', lname: 'Guest', email: 'pg@example.test', phone: '+1 555 010 4444', payment: 'stripe' });
  const ph = row(pb.ref);
  t('owner phone booking (card) created without any acceptance (never backfilled)', pb.ok && !sql(`SELECT 1 FROM balance_policy_acceptances WHERE reservation_id='${ph.id}'`).length, JSON.stringify(pb));
  k = sessions().length; let pl = await payLink(ph);
  t('its pay link → status page with m=policy, NO Stripe session', pl.status === 303 && /m=policy/.test(pl.headers.get('location') || '') && sessions().length === k, `${pl.status} ${pl.headers.get('location')}`);
  const acc = (b) => fetch(`${BASE}/api/booking/accept-policy`, { method: 'POST', headers: { ...H, 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.9' }, body: JSON.stringify(b) });
  let ar = await acc({ ref: ph.ref, t: ph.token });
  t('accept-policy without the checkbox → 400', ar.status === 400);
  ar = await fetch(`${BASE}/api/booking/accept-policy`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ref: ph.ref, t: ph.token, ...ACCEPT }) });
  t('accept-policy without Origin → 403', ar.status === 403);
  ar = await acc({ ref: ph.ref, t: 'f'.repeat(48), ...ACCEPT });
  t('accept-policy with a wrong token → 404', ar.status === 404);
  ar = await acc({ ref: ph.ref, t: ph.token, lang: 'de', ...ACCEPT });
  const pproof = sql(`SELECT * FROM balance_policy_acceptances WHERE reservation_id='${ph.id}'`)[0];
  t('accept-policy with the checkbox → proof stored (via status page)', ar.status === 200 && pproof?.via === 'status_page' && pproof.lang === 'de' && pproof.clause_version === VERSION, JSON.stringify(pproof));
  pl = await payLink(ph);
  t('… then the pay link opens Stripe Checkout (legitimate retry works)', pl.status === 303 && /checkout\.example/.test(pl.headers.get('location') || ''), pl.headers.get('location'));
  pl = await payLink(ph);
  t('retry of a failed/abandoned deposit payment still works (old session expired first)', pl.status === 303 && /checkout\.example/.test(pl.headers.get('location') || ''));
  // a payment is recorded (e.g. late webhook) → no new session even if the status was not updated
  sql(`INSERT INTO payments (reservation_id, provider, amount_cents, currency, status, external_id, created_at) VALUES ('${ph.id}', 'stripe', ${ph.charge_cents}, 'usd', 'paid', 'pi_manual_test', '${new Date().toISOString()}')`);
  k = sessions().length; pl = await payLink(ph);
  t('once a payment is recorded, no new Stripe session is ever created', sessions().length === k && !/checkout\.example/.test(pl.headers.get('location') || ''), `${pl.status} ${pl.headers.get('location')}`);
  // Wise phone booking without acceptance: no Wise details on the status page until accepted
  const pw = await admin('phone-booking', { boat: 'boat-07', date: day(44), hours: 6, people: 2, fname: 'Phone', lname: 'Wise', email: 'pw@example.test', phone: '+1 555 010 5555', payment: 'wise' });
  const pwr = row(pw.ref);
  st = await status(pwr);
  t('owner Wise booking without acceptance: status page gives NO Wise details yet', st.status === 'AWAITING_PAYMENT_VERIFICATION' && st.policyAccepted === false && st.wiseUrl === null, JSON.stringify(st));
  await acc({ ref: pwr.ref, t: pwr.token, ...ACCEPT });
  st = await status(pwr);
  t('… after acceptance, the Wise details are shown', st.policyAccepted === true && /wise\.com/.test(st.wiseUrl || ''));

  // ---------- 6. admin: read-only proof, CSP hash intact ----------
  const d1 = await admin(`booking?id=${card.id}`), d2 = await admin(`booking?id=${pwr.id}`);
  t('admin booking details expose the proof (UTC, lang, version)', d1.balancePolicy?.version === VERSION && d1.balancePolicy?.lang === 'fr' && d1.balancePolicy?.acceptedAt === proof.accepted_at, JSON.stringify(d1.balancePolicy));
  const ap = await fetch(`${BASE}/booking-admin`); const html = await ap.text(); const csp = ap.headers.get('content-security-policy') || '';
  const inline = (html.match(/<script>([\s\S]*?)<\/script>/) || [])[1] || '';
  const h64 = createHash('sha256').update(inline).digest('base64');
  t('admin page shows "Balance policy accepted … / not recorded (booking before 2026-12-14)" and its CSP hash still matches', html.includes("'Balance policy accepted'") && html.includes('not recorded (booking before 2026-12-14)') && csp.includes(`'sha256-${h64}'`) && !/script-src[^;]*unsafe-inline/.test(csp), csp);
  // an "old" booking (no row): admin shows null
  sql(`DELETE FROM balance_policy_acceptances WHERE reservation_id='${pwr.id}'`);
  t('booking without a proof row → admin balancePolicy null (UI: not recorded)', (await admin(`booking?id=${pwr.id}`)).balancePolicy === null);
  void d2;

  // ---------- 7. browser: /book-now payment step ----------
  sql('DELETE FROM rate_limits');
  for (const [label, opts] of [['desktop', { viewport: { width: 1280, height: 900 } }], ['mobile-375', { viewport: { width: 375, height: 760 }, isMobile: true, hasTouch: true }]]) {
    const ctx = await browser.newContext(opts); const p = await ctx.newPage();
    const errs = []; p.on('console', (m) => { if (m.type() === 'error' && /Content Security Policy|Refused to/.test(m.text())) errs.push(m.text()); });
    const date = day(label === 'desktop' ? 50 : 51);
    await p.goto(`${BASE}/book-now?boat=boat-08&date=${date}&hours=6&people=2`, { waitUntil: 'networkidle' });
    await p.locator('#show-price').click(); await p.waitForSelector('#quote:not([hidden])');
    await p.locator('#continue').click();
    await p.fill('input[name=fname]', 'Ui'); await p.fill('input[name=lname]', 'Policy'); await p.fill('input[name=email]', 'ui@example.test'); await p.fill('input[name=phone]', '+1 555 000 2222');
    await p.selectOption('select[name=people]', '2');
    await p.locator('#to-pay').click(); await p.waitForSelector('#s-pay:not([hidden])');
    await p.locator('input[name=payment][value=wise]').check();
    const block = await p.locator('#bpol').innerText();
    const bal = await p.evaluate(() => fetch('/api/booking/summary', { method: 'POST', headers: { 'content-type': 'application/json', 'x-efc-quote': '1' }, body: JSON.stringify({ boat: 'boat-08', hours: 6 }) }).then((r) => r.json()).then((j) => j.balance));
    t(`${label}: "Payment information" block visible with the owner's sentences and the exact balance`, await p.locator('#bpol').isVisible() && block.includes('Payment information') && block.includes(CASH) && block.includes(NO_EXTRA) && block.includes(`Cash to bring for the balance: $${bal.toLocaleString('en-US')} USD`), block);
    t(`${label}: calm wording — no capitals threat, no ⚠️, no cancellation sentence before payment`, !/⚠|CANCELLATION|cancellation of your fishing trip/i.test(block));
    const cb = p.locator('#bpol-ok');
    t(`${label}: checkbox separate from the Terms statement, never pre-checked, clause text exact`, !(await cb.isChecked()) && (await p.locator('.bk-bpchk').innerText()).trim() === CLAUSE && (await p.locator('.bk-legal').count()) === 1);
    t(`${label}: PAY DEPOSIT button disabled until the box is ticked`, await p.locator('.bk-go').isDisabled());
    const contrast = await p.evaluate(() => {
      const rgb = (s) => s.match(/[\d.]+/g).slice(0, 3).map(Number); const L = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const bg = rgb(getComputedStyle(document.getElementById('bpol')).backgroundColor);
      return [...document.querySelectorAll('#bpol p')].map((e) => { const s = getComputedStyle(e); const a = L(rgb(s.color)), b = L(bg); return { r: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), w: s.fontWeight }; });
    });
    t(`${label}: WCAG AA contrast ≥ 4.5:1 for every line, amount in bold`, contrast.every((c) => c.r >= 4.5) && Number(contrast[2].w) >= 600, JSON.stringify(contrast));
    const ov = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    t(`${label}: no horizontal overflow`, ov <= 0, ov);
    const pos = () => p.evaluate(() => { const r = document.querySelector('.bk-go').getBoundingClientRect(); return { y: r.top + scrollY, height: r.height }; });
    await cb.scrollIntoViewIfNeeded(); const y0 = await pos(); await cb.check(); await sleep(150); const y1 = await pos();
    t(`${label}: ticking enables the button without layout shift of the button`, (await p.locator('.bk-go').isEnabled()) && Math.abs(y0.y - y1.y) < 1 && Math.abs(y0.height - y1.height) < 1, `${y0?.y} → ${y1?.y}`);
    await cb.uncheck(); t(`${label}: unticking disables it again`, await p.locator('.bk-go').isDisabled()); await cb.check();
    if (label === 'desktop') {
      const reqs = []; p.on('request', (r) => { if (r.url().includes('/api/booking/reserve')) reqs.push(r.postData() || ''); });
      await p.locator('.bk-go').click(); await p.waitForURL(/\/book-now\/confirmation/, { timeout: 15000 });
      t('desktop: the request carries balance_policy=accepted + the version', reqs.some((b) => b.includes('accepted') && b.includes(VERSION)));
      await p.waitForSelector('#bs h1:not(:has-text("Checking"))');
      const conf = await p.locator('#bs').innerText();
      t('confirmation page (Wise): deposit only + exact balance + cash to the captain + bring cash + no additional payment', conf.includes(DEP_ONLY) && conf.includes(CASH) && conf.includes(BRING) && conf.includes(NO_EXTRA) && conf.includes(`$${bal.toLocaleString('en-US')} USD`), conf.slice(0, 800));
    }
    t(`${label}: no CSP violation`, errs.length === 0, errs.join(' | '));
    await ctx.close();
  }

  // ---------- 8. six languages ----------
  const enTerms = await (await fetch(`${BASE}/terms-conditions`)).text();
  const EN_CLAUSE = (enTerms.match(/<p>(3\.2 [\s\S]*?)<\/p>/) || [])[1] || ''; // Terms 2026-12: the balance clause is section 3.2 (section "Our role" moved to 21 by the owner)
  for (const l of ['fr', 'de', 'zh', 'hi', 'ja']) {
    const tr = JSON.parse(readFileSync(new URL(`../i18n/${l}.json`, import.meta.url), 'utf8'));
    const key = (s) => createHash('sha1').update(s).digest('hex').slice(0, 14);
    const html = (await (await fetch(`${BASE}/${l}/book-now`)).text()).replace(/<script[\s\S]*?<\/script>/g, ''); // the #efc-i18n map holds English keys
    const T = (s) => tr[key(s)];
    t(`/${l}/book-now: payment information + checkbox translated (no English left)`, T('Payment information') && html.includes(T('Payment information')) && html.includes(T(CASH)) && html.includes(T(NO_EXTRA)) && html.includes(T(CLAUSE)) && !html.includes(CLAUSE) && !html.includes(CASH) && html.includes(`value="${VERSION}"`), l);
    const terms = await (await fetch(`${BASE}/${l}/terms-conditions`)).text();
    t(`/${l}/terms-conditions: balance clause translated`, !!T(EN_CLAUSE) && terms.includes(T(EN_CLAUSE)) && !terms.includes(TERMS_RISK), l);
  }
  const terms = await (await fetch(`${BASE}/terms-conditions`)).text();
  t('English Terms: the strict clause (exact owner sentence) is in the accepted Terms', terms.includes(TERMS_RISK));
  const faq = await (await fetch(`${BASE}/cabo-fishing-faq`)).text();
  t('FAQ + its FAQPage JSON-LD: balance in cash directly to the captain, no additional payment', (faq.match(/directly to your captain/g) || []).length >= 2 && /"@type":"FAQPage"[\s\S]*Please do not send additional payments/.test(faq));

  // ---------- 9. chat: "can I pay the balance by Wise?" never suggests a non-cash way ----------
  const qs = [['en-US', 'Can I pay the balance by Wise?', /in cash directly to your captain/], ['fr-FR', 'Puis-je payer le solde par Wise ?', /espèces, directement à votre capitaine/], ['es-MX', '¿Puedo pagar el saldo restante por Wise?', /efectivo, directamente a tu capitán/], ['de-DE', 'Kann ich den Restbetrag per Wise bezahlen?', /in bar direkt an Ihren Kapitän/], ['ja-JP', '残金はWiseで払えますか？', /現金で船長に直接/]];
  for (const [locale, q, re] of qs) {
    const ctx = await browser.newContext({ locale }); const p = await ctx.newPage();
    await p.goto(BASE + '/', { waitUntil: 'load' });
    await p.click('#efc-chat-bubble'); await p.waitForSelector('#efc-messages .efc-bot');
    const nb = await p.locator('#efc-messages .efc-bot').count();
    await p.fill('#efc-input', q); await p.press('#efc-input', 'Enter');
    await p.waitForFunction((k) => document.querySelectorAll('#efc-messages .efc-bot').length > k, nb, { timeout: 15000 });
    const a = await p.locator('#efc-messages .efc-bot').last().innerText();
    const suggests = /(balance|solde|saldo|Restbetrag|残金)[^.。]*(by|par|por|per|で)\s*(Wise|Stripe|card|carte|tarjeta|Karte|transfer|virement|transferencia|Überweisung|振込)[^.。]*(possible|accepted|can|pouvez|puedes|können|できます)/i;
    t(`chat ${locale}: balance → cash directly to the captain, no other way suggested, no threat`, re.test(a) && !suggests.test(a) && !/annul|cancel|cancela|storn|キャンセル/i.test(a), a.slice(0, 400));
    await ctx.close();
  }
} catch (e) { t('unexpected error', false, e.stack); }
finally {
  await browser.close(); srv.close();
  try { process.kill(-wr.pid); } catch {}
  console.log(`\n${pass}/${pass + fail} passed`);
  process.exit(fail ? 1 : 0);
}
