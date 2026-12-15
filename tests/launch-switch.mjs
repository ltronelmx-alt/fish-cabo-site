// PUBLIC LAUNCH SWITCH (src/data/launch.json). Builds the PRODUCTION site twice (switch off, then on — the file is
// restored afterwards), serves each with a production Worker (SITE_ENV=production) and checks that pages, links, legacy
// payment buttons, chat, sitemap and booking API all change TOGETHER. Also: a Stripe TEST key is refused in production,
// /booking-admin + readiness work before the launch, the Stripe webhook stays reachable.
// Usage: node tests/launch-switch.mjs   (takes a few minutes; leaves dist/ as a STAGING build)
import { spawn, execSync } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium, devices } = createRequire(import.meta.url)('playwright');

const PORT = 8793, BASE = `http://127.0.0.1:${PORT}`, PASS = 'launch-test-pass', LAUNCH = 'src/data/launch.json';
const original = readFileSync(LAUNCH, 'utf8');
const results = []; let section = '';
const t = (name, ok, info = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${section} › ${name}${!ok && info ? ' — ' + info : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const page = (f) => readFileSync(`dist/${f}`, 'utf8');
const count = (s, re) => (s.match(re) || []).length;

function build(open, card = false) {
  writeFileSync(LAUNCH, original.replace(/"PUBLIC_BOOKING_LAUNCHED":\s*(true|false)/, `"PUBLIC_BOOKING_LAUNCHED": ${open}`).replace(/"CARD_PAYMENTS_ENABLED":\s*(true|false)/, `"CARD_PAYMENTS_ENABLED": ${card}`));
  execSync('npm run build:prod', { stdio: 'ignore' });
}
async function start(extra = []) {
  rmSync('/tmp/wp-launch', { recursive: true, force: true }); twoFa = null;
  const p = spawn('npx', ['wrangler', 'dev', '--local', '--port', String(PORT), '--persist-to', '/tmp/wp-launch', ...['ADMIN_PASSWORD:' + PASS, 'CONTACT_TO:owner@example.test', 'STRIPE_WEBHOOK_SECRET:whsec_launch_test', ...extra].flatMap((v) => ['--var', v])], { stdio: 'ignore', detached: true });
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/')).ok) return p; } catch {} await sleep(1000); }
  throw new Error('wrangler dev did not start');
}
const stop = async (p) => { try { process.kill(-p.pid); } catch {} await sleep(1500); };
// 2026-12-14 (Fort Knox): a PRODUCTION Worker refuses the admin API until two-factor authentication is set up, and the
// ADMIN_2FA_DISABLED bypass is ignored in production by design. The test therefore enrols 2FA exactly like the owner
// (password → 2fa-setup → 2fa-enable with a real TOTP code) and then signs in with password + code. Nothing is weakened:
// the same readiness assertions run, now behind the full production login.
const b32d = (s) => { const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = '', out = []; for (const c of s.replace(/[\s=]/g, '').toUpperCase()) bits += A.indexOf(c).toString(2).padStart(5, '0'); for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2)); return Buffer.from(out); };
const totp = (secret, step) => { const m = Buffer.alloc(8); m.writeBigUInt64BE(BigInt(step)); const h = createHmac('sha1', b32d(secret)).update(m).digest(); const o = h[19] & 15; return String((((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1e6).padStart(6, '0'); };
let twoFa = null; // { port-run: secret } — one fresh database per start(), so enrolment happens once per server
const H = { 'content-type': 'application/json', 'x-efc-admin': '1', origin: BASE };
async function login(code) {
  const r = await fetch(BASE + '/api/admin/login', { method: 'POST', headers: H, body: JSON.stringify({ password: PASS, ...(code ? { code } : {}) }) });
  return { r, cookie: (r.headers.get('set-cookie') || '').split(';')[0] };
}
async function adminGet(path) {
  const step = () => Math.floor(Date.now() / 30000);
  if (!twoFa) {
    const { cookie } = await login();
    const s = await fetch(BASE + '/api/admin/2fa-setup', { method: 'POST', headers: { ...H, cookie }, body: '{}' }).then((x) => x.json());
    const en = await fetch(BASE + '/api/admin/2fa-enable', { method: 'POST', headers: { ...H, cookie }, body: JSON.stringify({ code: totp(s.secret, step()) }) }).then((x) => x.json());
    if (!s.ok || !en.ok) throw new Error('2FA enrolment failed: ' + JSON.stringify({ s: s.ok, en }));
    twoFa = { secret: s.secret, used: step() };
  }
  // a code already used is refused (replay protection): take the next time step when needed
  let st = step(); if (st <= twoFa.used) st = twoFa.used + 1; while (st > step() + 1) await sleep(2000); twoFa.used = st;
  const { r, cookie } = await login(totp(twoFa.secret, st));
  if (!r.ok) throw new Error('admin login with 2FA failed: ' + r.status);
  return fetch(BASE + '/api/admin/' + path, { headers: { cookie } }).then((x) => x.json());
}
async function chatAnswer(q) {
  const b = await chromium.launch(); const p = await (await b.newContext({ locale: 'en-US' })).newPage();
  await p.goto(BASE + '/fishing-charters', { waitUntil: 'load' });
  await p.click('#efc-chat-bubble'); await p.waitForSelector('#efc-messages .efc-bot');
  const n = await p.locator('#efc-messages .efc-bot').count();
  await p.fill('#efc-input', q); await p.press('#efc-input', 'Enter');
  await p.waitForFunction((k) => document.querySelectorAll('#efc-messages .efc-bot').length > k, n);
  const txt = await p.locator('#efc-messages .efc-bot').last().innerText(); await b.close(); return txt;
}
async function wisePaymentStep() {
  const b = await chromium.launch(); const ctx = await b.newContext({ ...devices['Pixel 7'] }); const p = await ctx.newPage();
  await p.goto(BASE + '/book-now?boat=boat-03', { waitUntil: 'networkidle' });
  await p.locator('label[data-h="8"]').click(); await p.waitForSelector('.day.s-available');
  await p.locator('.day.s-available').nth(5).click(); await p.locator('#show-price').click(); await p.waitForSelector('#quote:not([hidden])');
  const quoteTxt = await p.locator('#quote').innerText();
  await p.locator('#continue').click();
  for (const [k, v] of Object.entries({ fname: 'Ana', lname: 'Test', email: 'ana@example.test', phone: '+1 555 010 0000' })) await p.fill(`[name=${k}]`, v);
  await p.selectOption('[name=people]', '2');
  await p.locator('#to-pay').click(); await p.waitForSelector('#s-pay:not([hidden])');
  const r = await p.evaluate(() => ({ cardDisabled: document.querySelector('input[name=payment][value=stripe]').disabled, cardText: document.querySelector('label[data-card]').innerText, wiseChecked: document.querySelector('input[name=payment][value=wise]').checked, paypalDisabled: document.querySelector('input[name=payment][value=paypal]').disabled, sum: document.getElementById('sum').innerText, wiseNote: !document.getElementById('wise-note').hidden, help: document.querySelectorAll('#s-pay a[href="/contact"], #s-pay a[href^="https://wa.me/"]').length }));
  await b.close(); return { ...r, quoteTxt };
}
async function chatBookLink() {
  const b = await chromium.launch(); const p = await (await b.newContext({ locale: 'en-US' })).newPage();
  await p.goto(BASE + '/fishing-charters', { waitUntil: 'load' });
  await p.click('#efc-chat-bubble'); await p.waitForSelector('#efc-messages .efc-bot');
  const n = await p.locator('#efc-messages .efc-bot').count();
  await p.fill('#efc-input', 'how do I book?'); await p.press('#efc-input', 'Enter');
  await p.waitForFunction((k) => document.querySelectorAll('#efc-messages .efc-bot').length > k, n);
  const txt = await p.locator('#efc-messages .efc-bot').last().innerText();
  const hrefs = await p.locator('#efc-messages .efc-bot').last().locator('a').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
  await b.close(); return { txt, hrefs };
}
const reserveForm = () => { const f = new FormData(); for (const [k, v] of Object.entries({ fname: 'L', lname: 'T', email: 'l@example.test', phone: '+1 555 010 0000', date: new Date(Date.now() + 60 * 864e5).toISOString().slice(0, 10), people: '2', duration: '6', boat: 'boat-03', payment: 'stripe', 'cf-turnstile-response': 'x' , balance_policy: 'accepted', balance_policy_version: 'balance-cash-2026-12-14b' /* 2026-12-14: new mandatory cash-balance acceptance (owner rule) */ })) f.append(k, v); return f; };

try {
  // ---------------- switch OFF (state of production until the owner-authorised launch)
  section = 'Switch OFF (production)';
  build(false, true); // = production now: closed, cards configured
  const home = page('index.html'), boatsPage = page('fishing-boats.html'), panga = page('fishing-boats/23ft-panga.html'), cabo = page('cabo-fishing.html');
  t('no /book-now page in the production build, no /book-now in the sitemap', !existsSync('dist/book-now.html') && !existsSync('dist/book-now') && !page('sitemap.xml').includes('/book-now'));
  // The header was redesigned (2026-11): the BOOK NOW label now sits inside nested markup, so the old `>BOOK NOW<` pattern no
  // longer matched although the links were right. Check the links themselves: header + menu BOOK NOW (data-track) → /fishing-boats.
  { const bn = [...home.matchAll(/<a\b[^>]*data-track="(book_now_[a-z]+)"[^>]*>/g)].map((m) => [m[1], (m[0].match(/href="([^"]*)"/) || [])[1]]);
    const tracks = bn.map(([k]) => k);
    t('header BOOK NOW → /fishing-boats (as today)', tracks.includes('book_now_header') && tracks.includes('book_now_menu') && bn.every(([, h]) => h === '/fishing-boats') && !/href="\/book-now/.test(home), JSON.stringify(bn)); }
  t('FAQ "Book Now" on home and /cabo-fishing → /fishing-boats (as today)', /href="\/fishing-boats"[^>]*>Book Now</.test(home) && /href="\/fishing-boats"[^>]*>Book Now</.test(cabo));
  t('no BOOK THIS BOAT anywhere, no link to /book-now on any page', !boatsPage.includes('BOOK THIS BOAT') && !panga.includes('BOOK THIS BOAT') && !execSync("grep -rl 'href=\"/book-now' dist --include=*.html || true").toString().trim());
  t('original direct-payment buttons still on the boat pages (Stripe + Wise)', /buy\.stripe\.com/.test(panga) && /wise\.com\/pay\/me\/loict92/.test(panga));
  t('pages say booking is closed (<html data-booking="closed">)', /<html[^>]*data-booking="closed"/.test(home));
  t('entry prices untouched (home: From $350 ×5, From $600 ×1, $600USD ×1)', count(home, /From \$350/g) === 5 && count(home, /From \$600/g) === 1 && count(home, /\$600USD/g) === 1);
  let w = await start();
  const api = await fetch(BASE + '/api/booking/boats');
  t('public booking API closed (503) on the production Worker', api.status === 503);
  t('/book-now answers 404', (await fetch(BASE + '/book-now')).status === 404);
  t('Stripe webhook still reachable and signature-checked (unsigned → 400, not 503)', (await fetch(BASE + '/api/stripe/webhook', { method: 'POST', body: '{}' })).status === 400);
  const rd = (await adminGet('readiness')).readiness || {};
  t('/booking-admin works before the launch; readiness: database initialised (tables + unique indexes)', rd.database?.tablesAndIndexesOk === true && rd.productionRules === true && rd.publicBookingOpen === false, JSON.stringify(rd.database));
  t('readiness: the 3 manual bookings are blocked, once each', JSON.stringify(rd.database?.manualBlocks) === JSON.stringify(['Boat #2 2026-11-21', 'Boat #4 2026-12-15', 'Boat #6 2027-01-19']));
  t('readiness: 19 prices exactly as approved, 7.5 % card payment provision (owner 2026-12-01), 24 h Wise hold', rd.prices?.length === 19 && rd.prices.includes('#1 6h $350 (deposit $100)') && rd.prices.includes('#10 8h $5000 (deposit $1000)') && !rd.prices.some((x) => x.startsWith('#1 8h')) && rd.settings?.card_provision_pct === 7.5 && !('stripe_fee_pct' in (rd.settings || {})) && rd.settings?.wise_hold_hours === 24);
  t('readiness never returns a secret value', !JSON.stringify(rd).includes(PASS) && rd.ADMIN_PASSWORD === 'set');
  await stop(w);
  w = await start(['STRIPE_SECRET_KEY:sk_live_placeholder_not_real', 'BOOKING_LIVE:approved']);
  const rdl = (await adminGet('readiness')).readiness || {};
  t('cards ready (live key + approved) while CLOSED: readiness shows live mode, public stays closed', rdl.stripe?.keyType === 'sk_live' && rdl.stripe?.mode === 'live' && rdl.publicBookingOpen === false, JSON.stringify(rdl.stripe));
  const rr = await fetch(BASE + '/api/booking/reserve', { method: 'POST', headers: { origin: BASE }, body: reserveForm() });
  const rp = await fetch(BASE + '/api/booking/pay?ref=EFC-AAAAAA&t=' + 'a'.repeat(48), { redirect: 'manual' });
  t('…and no Checkout Session can be created: /api/booking/reserve and /api/booking/pay answer 503', rr.status === 503 && rp.status === 503, JSON.stringify([rr.status, rp.status]));
  const ch = await chatBookLink();
  t('chat (switch off): booking answer as today, book button → /contact, no /book-now', !ch.hrefs.includes('/book-now') && ch.hrefs.includes('/contact') && /Choose your date/.test(ch.txt), JSON.stringify(ch));
  await stop(w);

  // a Stripe TEST key on a production Worker never opens a test checkout for a customer
  section = 'Stripe test key in production';
  build(true);
  w = await start(['STRIPE_SECRET_KEY:sk_test_never_in_production', 'STRIPE_API_BASE:http://127.0.0.1:9']);
  const rs = await fetch(BASE + '/api/booking/reserve', { method: 'POST', headers: { origin: BASE }, body: reserveForm() });
  t('production + sk_test key → card payment refused (Turnstile/availability first, never a test checkout)', rs.status === 403 || rs.status === 503);
  const rd2 = (await adminGet('readiness')).readiness || {};
  t('readiness reports the test key as BLOCKED in production', rd2.stripe?.keyType === 'sk_test' && rd2.stripe?.mode === 'blocked', JSON.stringify(rd2.stripe));
  await stop(w);

  // ---------------- switch ON (one commit at the launch)
  section = 'Switch ON (production)';
  const homeOn = page('index.html'), boatsOn = page('fishing-boats.html'), pangaOn = page('fishing-boats/23ft-panga.html'), caboOn = page('cabo-fishing.html');
  t('/book-now page built and in the sitemap', existsSync('dist/book-now.html') && page('sitemap.xml').includes('<loc>https://fish-cabo.com/book-now</loc>'));
  // Same markup note as the OFF case: check the header + menu BOOK NOW links themselves (data-track), all → /book-now.
  { const bn = [...homeOn.matchAll(/<a\b[^>]*data-track="(book_now_[a-z]+)"[^>]*>/g)].map((m) => [m[1], (m[0].match(/href="([^"]*)"/) || [])[1]]);
    const tracks = bn.map(([k]) => k);
    t('header BOOK NOW + FAQ Book Now → /book-now', tracks.includes('book_now_header') && tracks.includes('book_now_menu') && bn.every(([, h]) => h === '/book-now') && /href="\/book-now"[^>]*>Book Now</.test(homeOn) && /href="\/book-now"[^>]*>Book Now</.test(caboOn), JSON.stringify(bn)); }
  t('BOOK THIS BOAT with preselection on the fleet page (10) and each boat page', new Set([...boatsOn.matchAll(/href="\/book-now\?boat=(boat-\d\d)"/g)].map((m) => m[1])).size === 10 && /href="\/book-now\?boat=boat-01"/.test(pangaOn));
  t('NO old direct-payment link left on any page (Stripe Payment Links, Wise, PayPal)', !execSync("grep -rlE 'buy\\.stripe\\.com|wise\\.com/pay|paypal\\.' dist --include=*.html || true").toString().trim());
  t('pages say booking is open', /<html[^>]*data-booking="open"/.test(homeOn));
  t('entry prices untouched', count(homeOn, /From \$350/g) === 5 && count(homeOn, /From \$600/g) === 1 && count(homeOn, /\$600USD/g) === 1);
  w = await start();
  t('public booking API open (no Stripe key here → boats list answers)', (await fetch(BASE + '/api/booking/boats')).status === 200);
  t('/book-now answers 200', (await fetch(BASE + '/book-now')).status === 200);
  const rs3 = await fetch(BASE + '/api/booking/reserve', { method: 'POST', headers: { origin: BASE }, body: reserveForm() });
  t('production Worker: Turnstile enforced (no secret → refused), no test relaxation', rs3.status === 403);
  const ch2 = await chatBookLink();
  t('chat (switch on): book button → /book-now', ch2.hrefs.includes('/book-now'), JSON.stringify(ch2));
  // Wise-only period (CARD_PAYMENTS_ENABLED false, no Stripe key)
  const bnOn = page('book-now.html');
  t('Wise-only: /book-now shows the card option disabled with "Card payments temporarily unavailable", PayPal a normal option ("currently unavailable", no +6 %)', /<label class="bk-off"[^>]*data-card><input type="radio" name="payment" value="stripe" disabled\s*\/?>/.test(bnOn) && bnOn.includes('Card payments temporarily unavailable') && /value="paypal"\s*\/?>/.test(bnOn) && !/value="paypal" disabled/.test(bnOn) && /Deposit by Wise<\/b> bank transfer \(no card processing\)/.test(bnOn) && /<b>PayPal<\/b> <small class="bk-ppoff">— currently unavailable<\/small>/.test(bnOn) && !/\+ ?6 ?%|6% processing|processing fee/.test(bnOn));
  t('Wise-only: booking API says card payments are off', (await fetch(BASE + '/api/booking/boats').then((r) => r.json())).cardPayments === false);
  const ws = await wisePaymentStep();
  t('Wise-only journey (Pixel 7): price shown, card disabled, Wise pre-selected with its 24 h notice, no card provision (Wise price), PayPal still offered, contact + WhatsApp present', ws.cardDisabled && ws.wiseChecked && !ws.paypalDisabled && ws.wiseNote && /Total charter price \(Wise price\)\s+\$800 USD/.test(ws.sum) && /Paid online now\s+\$200\.00 USD/.test(ws.sum) && !/fee|\$815|\$215/i.test(ws.sum) && /Total charter price: \$800 USD/.test(ws.quoteTxt) && !/\$815|· or \$|6 ?%|processing fee/.test(ws.quoteTxt) && /The deposit is paid by Wise bank transfer \(no card processing\)\./.test(ws.quoteTxt) && ws.help >= 2, JSON.stringify(ws));
  const cw = await chatAnswer('how do I pay the deposit?');
  t('Wise-only: chat payment answer = card temporarily unavailable, Wise; PayPal currently unavailable', /card payments temporarily unavailable; deposit by Wise \(no fee\)\. PayPal payments are currently unavailable\./.test(cw) && !/Stripe \(\+6%|6 ?%/.test(cw), cw);
  await stop(w);

  // cards enabled later by configuration only (owner adds the live key + this flag): no rebuild of the booking system
  section = 'Cards enabled later (configuration)';
  build(true, true);
  const bnCard = page('book-now.html');
  t('card option active again with its label (Apple Pay & Google Pay, no +6 %)', /<label data-card><input type="radio" name="payment" value="stripe" required\s*\/?> <span><b>Card via Stripe<\/b><small class="bk-wallets">Apple Pay &amp; Google Pay accepted<\/small>/.test(bnCard) && !/\+ ?6 ?%|processing fee/.test(bnCard) && !bnCard.includes('Card payments temporarily unavailable'));
  w = await start(['STRIPE_SECRET_KEY:sk_live_placeholder_not_real', 'BOOKING_LIVE:approved']);
  t('with a live key + BOOKING_LIVE=approved, the API reports card payments active', (await fetch(BASE + '/api/booking/boats').then((r) => r.json())).cardPayments === true);
  await stop(w);
  w = await start(['STRIPE_SECRET_KEY:sk_live_placeholder_not_real', 'BOOKING_LIVE:no']);
  t('live key WITHOUT BOOKING_LIVE=approved → card payments stay off', (await fetch(BASE + '/api/booking/boats').then((r) => r.json())).cardPayments === false);
  await stop(w);
} finally {
  writeFileSync(LAUNCH, original);
  execSync('npm run build', { stdio: 'ignore' }); // leave a staging build behind
}
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
