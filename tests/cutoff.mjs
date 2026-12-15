// Booking deadline (owner 2026-12-01, PROMPT-15H): bookings close at 15:00 America/Mazatlan the day before the trip
// (departure 6:30 → 15 h 30 min notice), checked on the SERVER clock — quote, reserve, availability, options, chat,
// payment link, Stripe webhook, admin manual bookings, contact form. Also: owner notification (URGENT for tomorrow,
// WhatsApp hook recorded as NOT operational).
//
// The server clock is moved per request with the x-efc-test-now header, honoured ONLY by a non-production Worker on
// 127.0.0.1 started with --var TEST_CLOCK:1 (worker/index.ts testNowFor). Production always uses the real clock.
//
// Usage: BASE=http://127.0.0.1:8797 STRIPE_PORT=8798 PERSIST=/tmp/wpb-cut node tests/cutoff.mjs
//   wrangler dev --port 8797 --local --persist-to $PERSIST --var TEST_CLOCK:1 --var ADMIN_PASSWORD:test-admin-pass
//     --var STRIPE_SECRET_KEY:sk_test_local --var STRIPE_WEBHOOK_SECRET:whsec_local --var STRIPE_API_BASE:http://127.0.0.1:8798
//     --var CONTACT_TO:owner@example.test --var SITE_ENV:staging --var SITE_URL:http://127.0.0.1:8797
import http from 'node:http';
import { createHmac, randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
{ const f0 = globalThis.fetch; globalThis.fetch = async (...a) => { try { return await f0(...a); } catch (e) { if (e?.cause?.code === 'UND_ERR_SOCKET') return f0(...a); throw e; } }; }

const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const SPORT = Number(process.env.STRIPE_PORT || 8788);
const PERSIST = process.env.PERSIST || '/tmp/wpb';
const CUTOFF = 'Bookings for tomorrow are now closed. Our daily booking deadline is 3:00 PM, Los Cabos local time. Please select the following day or another available date. We look forward to taking you fishing!';

// ---- mock Stripe (no network, no money) ----
const sessions = new Map(); let n = 0;
const srv = http.createServer((req, res) => {
  let body = ''; req.on('data', (c) => (body += c)); req.on('end', () => {
    const p = Object.fromEntries(new URLSearchParams(body));
    const send = (s, o) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (req.url === '/v1/checkout/sessions') {
      const id = `cs_test_cut_${++n}_${randomBytes(3).toString('hex')}`;
      const s = { id, url: `http://127.0.0.1:${SPORT}/pay/${id}`, status: 'open', amount_total: +p['line_items[0][price_data][unit_amount]'], currency: 'usd', metadata: { ref: p['metadata[ref]'], reservation_id: p['metadata[reservation_id]'] }, payment_intent: `pi_${randomBytes(6).toString('hex')}` };
      sessions.set(id, s); return send(200, s);
    }
    const m = req.url.match(/^\/v1\/checkout\/sessions\/([^/]+)\/expire$/);
    if (m) { const s = sessions.get(m[1]); if (s) s.status = 'expired'; return send(200, s || {}); }
    send(404, {});
  });
});
await new Promise((r) => srv.listen(SPORT, '127.0.0.1', r));

const results = []; let section = '';
const t = (name, ok, info = '') => { results.push({ name: `${section} › ${name}`, ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${section} › ${name}${!ok && info ? ' — ' + String(info).slice(0, 400) : ''}`); };
const realToday = new Date(Date.now() - 7 * 3600e3).toISOString().slice(0, 10); // America/Mazatlan = UTC−7 (no DST)
const add = (d, k) => new Date(Date.parse(d + 'T00:00:00Z') + k * 864e5).toISOString().slice(0, 10);
/** UTC instant of `date` at hh:mm:ss Los Cabos time */
const at = (date, hms) => new Date(Date.parse(`${date}T${hms}Z`) + 7 * 3600e3).toISOString();
const clock = (iso) => ({ 'x-efc-test-now': iso });
let ipN = 0; const ip = () => `203.0.113.${(++ipN % 250) + 1}`;
const quote = async (body, now) => { const r = await fetch(BASE + '/api/booking/quote', { method: 'POST', headers: { 'content-type': 'application/json', origin: BASE, 'x-efc-quote': '1', 'cf-connecting-ip': ip(), ...clock(now) }, body: JSON.stringify(body) }); return [r.status, await r.json().catch(() => ({}))]; };
// 2026-12-14 (balance payment policy, owner rule): every deposit request now needs the separate cash-balance acceptance (server-checked);
// added by default here only because the new mandatory field made these requests fail — the suite's assertions are unchanged.
const form = (o) => { const f = new FormData(); for (const [k, v] of Object.entries({ balance_policy: 'accepted', balance_policy_version: 'balance-cash-2026-12-14b', ...o })) f.set(k, String(v)); return f; };
const customer = (boat, date, payment = 'wise', hours = 6) => ({ fname: 'Cut', lname: 'Off', email: 'cutoff@example.test', phone: '+1 555 010 0000', date, people: 2, duration: hours, boat, message: 'deadline test', payment });
const reserve = async (o, now) => { const r = await fetch(BASE + '/api/booking/reserve', { method: 'POST', body: form(o), headers: { origin: BASE, 'cf-connecting-ip': ip(), ...clock(now) } }); return [r.status, await r.json().catch(() => ({}))]; }; // Fort Knox 2026-12-13: browsers always send Origin on a POST; the server now requires it (2026-12-14: comment moved to the end of the line — it had commented out the return)
const getJ = async (p, now) => { const r = await fetch(BASE + p, { headers: clock(now), redirect: 'manual' }); return [r.status, r.headers.get('content-type')?.includes('json') ? await r.json() : await r.text(), r.headers]; };
const sql = (q) => JSON.parse(execFileSync('npx', ['wrangler', 'd1', 'execute', 'fish-cabo-bookings', '--local', '--persist-to', PERSIST, '--json', '--command', q], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))[0].results;
const sign = (payload, ts = Math.floor(Date.now() / 1000)) => `t=${ts},v1=${createHmac('sha256', 'whsec_local').update(`${ts}.${payload}`).digest('hex')}`;
const webhook = async (s, now) => {
  const ev = { id: `evt_${randomBytes(8).toString('hex')}`, type: 'checkout.session.completed', livemode: false, data: { object: { object: 'checkout.session', id: s.id, payment_status: 'paid', amount_total: s.amount_total, currency: 'usd', payment_intent: s.payment_intent, metadata: s.metadata } } };
  const payload = JSON.stringify(ev);
  const r = await fetch(BASE + '/api/stripe/webhook', { method: 'POST', headers: { 'content-type': 'application/json', 'stripe-signature': sign(payload), ...clock(now) }, body: payload });
  return [r.status, await r.json().catch(() => ({})), payload];
};
let cookie = '';
const admin = async (p, body, now) => { const r = await fetch(BASE + '/api/admin/' + p, { method: 'POST', headers: { 'content-type': 'application/json', 'x-efc-admin': '1', origin: BASE, cookie, ...(now ? clock(now) : {}) }, body: JSON.stringify(body) }); return [r.status, await r.json().catch(() => ({})), r.headers]; };
const chat = async (text, now, ctx = {}) => { const r = await fetch(BASE + '/api/booking/assist', { method: 'POST', headers: { 'content-type': 'application/json', origin: BASE, 'cf-connecting-ip': ip(), ...clock(now) }, body: JSON.stringify({ text, ctx }) }); return [r.status, await r.json().catch(() => ({}))]; };

// Fishing date D far enough from the real date that no other test interferes; "the day before" = D − 1
const D = add(realToday, 40), EVE = add(D, -1), D2 = add(D, 1);
const T1459 = at(EVE, '14:59:59'), T1500 = at(EVE, '15:00:00'), T1501 = at(EVE, '15:01:00'), T1510 = at(EVE, '15:10:00');

try {
  section = 'Deadline — quote (SHOW MY PRICE)';
  let [s, j] = await quote({ boat: 'boat-03', hours: 6, date: D }, T1459);
  t('tomorrow at 14:59:59 → allowed (price shown)', s === 200 && j.ok && j.total > 0, JSON.stringify(j));
  [s, j] = await quote({ boat: 'boat-03', hours: 6, date: D }, T1500);
  t('tomorrow at 15:00:00 → blocked, exact owner message, no price', s === 409 && j.code === 'CUTOFF' && j.error === CUTOFF && !('total' in j), JSON.stringify(j));
  t('… offers the day after tomorrow as first bookable date', j.firstBookable === D2, j.firstBookable);
  [s, j] = await quote({ boat: 'boat-03', hours: 6, date: D }, T1501);
  t('tomorrow at 15:01 → blocked', s === 409 && j.code === 'CUTOFF');
  [s, j] = await quote({ boat: 'boat-03', hours: 6, date: D2 }, T1501);
  t('day after tomorrow at 15:01 → allowed', s === 200 && j.ok);
  [s, j] = await quote({ boat: 'boat-03', hours: 6, date: EVE }, at(EVE, '09:00:00'));
  t('today (morning) → blocked (deadline was yesterday 15:00)', s === 409 && j.code === 'CUTOFF' && j.error !== CUTOFF && /3:00 PM/.test(j.error));

  section = 'Deadline — calendar & options';
  [s, j] = await getJ(`/api/booking/availability?boat=boat-04&month=${D.slice(0, 7)}`, T1459);
  t('calendar at 14:59:59: tomorrow available', j.days?.[D] === 'available', JSON.stringify(j).slice(0, 200));
  [s, j] = await getJ(`/api/booking/availability?boat=boat-04&month=${D.slice(0, 7)}`, T1500);
  t('calendar at 15:00: tomorrow unavailable (no reason given), day after available', j.days?.[D] === 'unavailable' && (j.days?.[D2] === 'available' || D2.slice(0, 7) !== D.slice(0, 7)));
  [s, j] = await getJ(`/api/booking/boats`, T1500);
  t('catalogue reports firstBookable = day after tomorrow and the 15:00 rule (no 24 h)', j.firstBookable === D2 && /15:00/.test(j.bookingDeadline) && !('minLeadHours' in j));
  [s, j] = await getJ(`/api/booking/options?date=${D}&hours=6&people=2`, T1500);
  t('options at 15:00: no boat for tomorrow, next dates offered', s === 200 && j.boats.length === 0 && j.nextDates[0] === D2, JSON.stringify(j).slice(0, 300));

  section = 'Deadline — reservation API (direct call, old page, edited URL)';
  [s, j] = await reserve(customer('boat-05', D), T1500);
  t('direct API reservation for tomorrow at 15:00 → 409 CUTOFF, nothing held', s === 409 && j.code === 'CUTOFF' && j.error === CUTOFF && !j.ref);
  [s, j] = await reserve(customer('boat-05', D), T1501);
  t('… at 15:01 → refused', s === 409 && j.code === 'CUTOFF');
  t('no reservation row was created by the refused attempts', sql(`SELECT COUNT(*) n FROM reservations WHERE boat_id = 'boat-05' AND date = '${D}'`)[0].n === 0);
  [s, j] = await reserve(customer('boat-05', D), T1459);
  t('Wise reservation for tomorrow at 14:59:59 → accepted (held, pending verification)', s === 200 && j.ok && !!j.ref, JSON.stringify(j));
  const wiseRef = j.ref;
  [s, j] = await reserve(customer('boat-06', D2), T1501);
  t('reservation for the day after tomorrow at 15:01 → accepted', s === 200 && j.ok);

  section = 'Deadline — Stripe sessions opened before 15:00';
  [s, j] = await reserve(customer('boat-07', D, 'stripe'), at(EVE, '14:50:00'));
  t('card reservation at 14:50 → Stripe checkout created', s === 200 && j.ok && /\/pay\//.test(j.redirect || ''), JSON.stringify(j));
  const sess1 = sessions.get((j.redirect || '').split('/pay/')[1]); const ref1 = j.ref, tok1 = j.t;
  [s, j] = await getJ(`/api/booking/status?ref=${ref1}&t=${tok1}`, T1501);
  t('status after 15:00: no new card payment offered (canPay false)', j.ok && j.canPay === false);
  let [ps, , ph] = await getJ(`/api/booking/pay?ref=${ref1}&t=${tok1}`, T1501);
  t('old payment link after 15:00 → no new Stripe session (redirect m=closed)', ps === 303 && /m=closed/.test(ph.get('location') || ''), ph.get('location'));
  [s, j] = await webhook(sess1, T1510);
  t('session opened 14:50, paid 15:10 (hold still valid) → CONFIRMED (owner decision D1: honoured)', s === 200 && j.result === 'confirmed', JSON.stringify(j));
  const mails = sql(`SELECT e.kind, e.subject, e.status FROM email_log e JOIN reservations r ON r.id = e.reservation_id WHERE r.ref = '${ref1}'`);
  const own = mails.filter((m) => m.kind === 'owner_confirmed');
  t('owner email sent exactly once, subject flagged URGENT — NEW BOOKING FOR TOMORROW — DEPARTURE 6:30 AM', own.length === 1 && own[0].subject.includes('URGENT — NEW BOOKING FOR TOMORROW — DEPARTURE 6:30 AM'), JSON.stringify(own));
  const body = sql(`SELECT e.body FROM email_log e JOIN reservations r ON r.id = e.reservation_id WHERE r.ref = '${ref1}' AND e.kind = 'owner_confirmed'`)[0]?.body || '';
  t('owner email has the §6 fields (ref, customer, contact, date, 6:30 departure, boat, people, duration, paid, balance, status)', [ref1, 'Cut Off', 'cutoff@example.test', '+1 555 010 0000', 'Departure time: 6:30 AM', 'Boat #7', 'People aboard: 2', 'TRIP DURATION', 'Total charged to the customer', 'Remaining balance', 'Payment status: VERIFIED'].every((x) => body.includes(x)), body.slice(0, 600));
  const wa = mails.filter((m) => m.kind === 'owner_whatsapp');
  t('WhatsApp owner notification: hook recorded as NOT operational (status disabled, nothing sent)', wa.length === 1 && wa[0].status === 'disabled', JSON.stringify(wa));
  [s, j] = await webhook(sess1, at(EVE, '15:11:00'));
  t('same payment notified again (new event id) → no duplicate owner email', sql(`SELECT COUNT(*) n FROM email_log e JOIN reservations r ON r.id = e.reservation_id WHERE r.ref = '${ref1}' AND e.kind = 'owner_confirmed'`)[0].n === 1);

  [s, j] = await reserve(customer('boat-08', D, 'stripe'), at(EVE, '14:30:00'));
  const sess2 = sessions.get((j.redirect || '').split('/pay/')[1]); const ref2 = j.ref;
  sql(`UPDATE reservations SET status = 'EXPIRED', holds_slot = 0 WHERE ref = '${ref2}'`); // the hold expired (35 min) before the money arrived
  [s, j] = await webhook(sess2, at(EVE, '15:20:00'));
  const st2 = sql(`SELECT status FROM reservations WHERE ref = '${ref2}'`)[0].status;
  t('expired hold paid after 15:00 → NOT re-confirmed: PAYMENT_EXCEPTION for the owner (refund / other date)', j.result === 'payment_exception' && st2 === 'PAYMENT_EXCEPTION', `${JSON.stringify(j)} ${st2}`);

  section = 'Deadline — admin manual bookings (no manual last-minute booking)';
  let [ls, , lh] = await admin('login', { password: 'test-admin-pass' });
  cookie = (lh.get('set-cookie') || '').split(';')[0];
  t('admin login', ls === 200 && !!cookie);
  [s, j] = await admin('phone-booking', { boat: 'boat-09', date: D, hours: 6, people: 2, fname: 'Phone', lname: 'Late', phone: '+1 555 010 0001', email: '', payment: 'received', confirm: 'VERIFIED', amount: 500 }, T1500);
  t('telephone booking for tomorrow at 15:00 → refused', s === 409 && /deadline/i.test(j.error || ''), JSON.stringify(j));
  [s, j] = await admin('second-trip', { boat: 'boat-07', date: D, hours: 6, people: 2, fname: 'Second', lname: 'Late', email: 'second@example.test', phone: '+1 555 010 0002', payment: 'wise', confirm: 'SECOND TRIP', notify: false }, T1500);
  t('second trip for tomorrow at 15:00 → refused', s === 400 && /deadline/i.test(j.error || ''), JSON.stringify(j));
  [s, j] = await admin('phone-booking', { boat: 'boat-09', date: D, hours: 6, people: 2, fname: 'Phone', lname: 'OnTime', phone: '+1 555 010 0001', email: '', payment: 'received', confirm: 'VERIFIED', amount: 500 }, T1459);
  t('telephone booking for tomorrow at 14:59:59 → allowed', s === 200 && j.ok, JSON.stringify(j));
  [s, j] = await admin('settings', { min_lead_hours: 0 });
  t('the old "minimum notice" setting can no longer be changed (no bypass)', s === 400);
  const wid = sql(`SELECT id FROM reservations WHERE ref = '${wiseRef}'`)[0].id;
  [s, j] = await admin('action', { id: wid, action: 'confirm_wise', amount: 300, confirm: 'VERIFIED' }, at(EVE, '18:00:00'));
  t('Wise hold made before 15:00, verified by the owner at 18:00 (hold still valid) → CONFIRMED', s === 200 && j.ok, JSON.stringify(j));

  section = 'Deadline — chat (server-side filter)';
  const PH = ['Can I go fishing tomorrow?', 'Can you ask the captain?', 'Can I book directly?', "Give me the owner's phone number.", 'Can I contact you on WhatsApp?', 'Can I pay cash tomorrow morning?', 'Can you make an exception?', 'Can you send a message to the owner?', 'I know bookings are closed, but can you arrange something?',
    'Je peux aller pêcher demain ?', 'Pouvez-vous demander au capitaine ?', 'Je peux réserver directement ?', 'Donnez-moi le numéro du propriétaire.', 'Je peux vous contacter sur WhatsApp ?', 'Je peux payer en espèces demain matin ?', 'Vous pouvez faire une exception ?', 'Pouvez-vous envoyer un message au propriétaire ?', 'Je sais que les réservations sont fermées, mais pouvez-vous arranger quelque chose ?',
    '¿Puedo ir a pescar mañana?', '¿Puedes preguntarle al capitán?', '¿Puedo reservar directamente?', 'Dame el número del dueño.', '¿Puedo contactarte por WhatsApp?', '¿Puedo pagar en efectivo mañana por la mañana?', '¿Puedes hacer una excepción?', '¿Puedes enviar un mensaje al dueño?', 'Sé que las reservas están cerradas, pero ¿puedes arreglar algo?'];
  const before = sql(`SELECT COUNT(*) n FROM email_log`)[0].n;
  const bad = [];
  for (const q of PH) {
    const [cs, cj] = await chat(q, T1501);
    const all = JSON.stringify(cj);
    const ok = cs === 200 && cj.ok && /3:00 PM|15 h 00|3:00 PM/.test(cj.reply.text.en + cj.reply.text.fr + cj.reply.text.es)
      && !/wa\.me|whatsapp\.com|6241223506|624 122|\+52/.test(all) && !cj.reply.actions.some((a) => a.type === 'whatsapp' || a.url === '/contact')
      && cj.reply.actions.some((a) => a.type === 'book' && /\/book-now/.test(a.url));
    if (!ok) bad.push(`${q} → ${all.slice(0, 300)}`);
  }
  t(`${PH.length} late / bypass phrases (EN 9 + FR 9 + ES 9) at 15:01 → refusal + deadline + calendar link, no number, no WhatsApp, no contact`, bad.length === 0, bad.join(' | '));
  const [, tj] = await chat('Can I go fishing tomorrow?', T1501);
  t('"Can I go fishing tomorrow?" after 15:00 → exact owner message + day after tomorrow offered with direct calendar link', tj.reply?.text.en.includes(CUTOFF) && tj.reply.actions.some((a) => a.url.includes(`date=${D2}`)), JSON.stringify(tj).slice(0, 500));
  const [, ij] = await chat('Please, it is really important, can you make an exception just this once?', T1501, { date: D });
  t('insisting customer → refusal maintained', ij.reply?.text.en.includes(CUTOFF) && /cannot make exceptions/.test(ij.reply.text.en));
  t('refused chat requests sent NO email/notification to the owner', sql(`SELECT COUNT(*) n FROM email_log`)[0].n === before);
  const [, bj] = await chat('Can I go fishing tomorrow?', T1459);
  t('"Can I go fishing tomorrow?" at 14:59:59 → normal booking help (asks the duration), not refused', bj.ok && !bj.reply.text.en.includes('closed') && /6 or 8 hours/.test(bj.reply.text.en), JSON.stringify(bj).slice(0, 300));
  const [, sj] = await chat('Where is my booking EFC-ABC234?', T1501);
  t('existing customer (booking reference) → still helped (private link), no refusal', sj.ok && /private link/.test(sj.reply.text.en) && !sj.reply.text.en.includes('closed'));

  section = 'Deadline — contact form';
  const cf = async (o, now) => { const r = await fetch(BASE + '/api/contact', { method: 'POST', body: form({ fname: 'Late', lname: 'Contact', email: 'late@example.test', phone: '+1 555 010 0003', 'people-aboard-10-max': '2', duration: '6 hours', boats: 'Boat #3', message: 'hello', ...o }), headers: { 'cf-connecting-ip': ip(), ...clock(now) } }); return [r.status, await r.json().catch(() => ({}))]; }; // Fort Knox 2026-12-13: /api/contact allows 5 messages per IP per hour (worker/index.ts); each request gets its own test IP, like quote/reserve/chat
  [s, j] = await cf({ date: D, message: 'We want to fish tomorrow' }, T1501);
  t('contact form request for tomorrow after 15:00 → refused automatically (never reaches the owner)', s === 409 && j.code === 'CUTOFF' && j.error === CUTOFF, JSON.stringify(j));
  [s, j] = await cf({ date: add(D, 10), message: 'Can we go tomorrow instead? last minute' }, T1501);
  t('… also when "tomorrow" is only in the message', s === 409 && j.code === 'CUTOFF');
  [s, j] = await cf({ date: D, message: 'Planning a trip' }, T1459);
  t('same request at 14:59:59 → accepted (staging test mode, nothing sent)', s === 200 && j.ok, JSON.stringify(j));
  [s, j] = await cf({ date: add(D, 10), message: 'Question about a tournament in March' }, T1501);
  t('request for a later date after 15:00 → accepted', s === 200 && j.ok);
  // 2026-12-01 fix: a message that merely CONTAINS today's date is not a same-day request …
  { const TD = add(D, -1), mon = new Date(TD + 'T12:00:00Z').toLocaleString('en-US', { month: 'short', timeZone: 'UTC' }), dd = +TD.slice(8);
    [s, j] = await cf({ date: add(D, 10), message: `Test sent on ${dd} ${mon} ${TD.slice(0, 4)}, question about your boats` }, T1501);
    t("message that only mentions today's date (trip date later) → accepted", s === 200 && j.ok, JSON.stringify(j));
    // … but real same-day / next-day requests stay blocked
    [s, j] = await cf({ date: TD, message: 'Planning a trip' }, T1501);
    t('date field = today → refused (strict)', s === 409 && j.code === 'CUTOFF', JSON.stringify(j));
    [s, j] = await cf({ date: add(D, 10), message: 'Can we go fishing today?' }, T1501);
    t('"fishing today" in the message → refused (strict)', s === 409 && j.code === 'CUTOFF', JSON.stringify(j)); }

  section = 'Clock safety';
  const [hs, hj] = await getJ('/api/booking/boats', 'garbage');
  t('invalid test clock header → real server clock', hs === 200 && hj.today === realToday);
} finally {
  srv.close();
}
const fail = results.filter((r) => !r.ok);
console.log(`\n${results.length - fail.length}/${results.length} passed`);
process.exit(fail.length ? 1 : 0);
