// Browser test of the /book-now customer flow (Playwright, desktop + mobile) against `wrangler dev` (local D1).
// Usage: node tests/booking-ui.mjs [baseUrl]   — needs a running Worker (see tests/booking.mjs header). Uses Wise (no Stripe call).
import { createRequire } from 'node:module';
const { chromium, devices } = createRequire(import.meta.url)('playwright'); // global install (same as tests/qa.mjs)

const BASE = process.argv[2] || 'http://127.0.0.1:8787';
const SHOTS = process.env.SHOTS || '/tmp/bk-shots';
const results = []; const t = (name, ok, info = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && info ? ' — ' + info : ''}`); };
import { execFileSync } from 'node:child_process';
// 2026-12-14 (balance payment policy, owner rule): the deposit button stays disabled until the separate cash-balance checkbox is
// ticked — ticked here right before each click, only because the new mandatory checkbox made these clicks fail.
const tickPolicy = async (p) => { const c = p.locator('#bpol-ok'); if (await c.count() && !(await c.isChecked())) await c.check(); };
try { execFileSync('npx', ['wrangler', 'd1', 'execute', 'fish-cabo-bookings', '--local', '--persist-to', process.env.PERSIST || '/tmp/wpb', '--command', 'DELETE FROM rate_limits'], { stdio: 'ignore' }); } catch {} // one local IP for every browser request
const browser = await chromium.launch();

async function run(label, ctxOpts, boatId, number, hours, total, deposit) {
  // pricing rule (owner 2026-12-01): card price = total + ceil(deposit / 0.925) − deposit (net deposit preserved); online = deposit + provision; Wise = total
  const pv = { 100: 9, 200: 17, 300: 25, 400: 33, 500: 41, 1000: 82 }[deposit], cardTotal = total + pv, $ = (n) => '$' + n.toLocaleString('en-US');
  const ctx = await browser.newContext(ctxOpts);
  const p = await ctx.newPage();
  const reqs = []; p.on('request', (r) => { if (r.url().includes('/api/')) reqs.push(r.url()); });
  await p.goto(`${BASE}/book-now?boat=${boatId}`, { waitUntil: 'networkidle' });
  const html = await p.content();
  t(`${label}: page source has no price/deposit amount (the approved $ price scale aside)`, !/\$\s?\d/.test(html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<p class="price-scale[^"]*"[^>]*>[\s\S]*?<\/p>/, '')) && (html.match(/class="price-scale/g) || []).length === 1);
  t(`${label}: boat #${number} preselected from the boat page link`, await p.locator(`input[name=boat][value=${boatId}]`).isChecked());
  const d6 = await p.locator('label[data-h="6"]').isVisible(), d8 = await p.locator('label[data-h="8"]').isVisible();
  t(`${label}: durations shown = ${number === 1 ? '6 h only' : '6 h and 8 h'}`, d6 && d8 === (number !== 1));
  if (number !== 1) await p.locator(`input[name=duration][value="${hours}"]`).check();
  await p.waitForSelector('#s-date:not([hidden]) .day.s-available');
  t(`${label}: SHOW MY PRICE hidden until a date is chosen`, await p.locator('#s-price').isHidden());
  const todayL = await p.evaluate(() => fetch('/api/booking/boats').then((r) => r.json()).then((j) => j.today));
  const ds = await p.locator('.day[data-d]').evaluateAll((els) => els.map((e) => e.getAttribute('data-d')));
  t(`${label}: calendar — previous month disabled, no past day selectable`, (await p.locator('.bk-nav[data-m="-1"]').isDisabled()) && ds.every((d) => d >= todayL), ds.slice(0, 3).join(','));
  t(`${label}: legend = Available / Unavailable only`, (await p.locator('.bk-legend').innerText()).replace(/\s+/g, ' ').trim() === 'Available Unavailable');
  // next month, first available day (well beyond the 24 h notice)
  await p.locator('.bk-nav[data-m="1"]').click(); await p.waitForTimeout(400);
  const day = p.locator('.day.s-available').first(); const date = await day.getAttribute('data-d'); await day.click();
  t(`${label}: no price displayed before SHOW MY PRICE`, (await p.locator('#quote').isHidden()) && !(await p.locator('body').innerText()).includes(`$${total.toLocaleString('en-US')}`) && !(await p.locator('body').innerText()).includes(`$${cardTotal.toLocaleString('en-US')}`));
  await p.locator('#show-price').click(); await p.waitForSelector('#quote:not([hidden])');
  const qtxt = await p.locator('#quote').innerText();
  const qn = qtxt.replace(/\s+/g, ' ');
  t(`${label}: quote = card price ${$(cardTotal)} USD (provision included) + Wise price ${$(total)} USD shown clearly, for that boat/duration/date, no fee wording`, qn.includes(`Total charter price: ${$(cardTotal)} USD · or ${$(total)} USD by Wise bank transfer (no card processing)`) && qtxt.includes(`Boat #${number}`) && qtxt.includes(`${hours}-hour`) && !/processing fee|6 ?%|surcharge/i.test(qtxt), qtxt);
  t(`${label}: contact details not requested before the price`, await p.locator('#s-details').isHidden());
  if (ctxOpts.viewport?.width < 500 || ctxOpts.isMobile) await p.screenshot({ path: `${SHOTS}/${label}-quote.png`, fullPage: false });
  if (number !== 1) {
    // changing the duration invalidates the quote
    await p.locator(`input[name=duration][value="${hours === 6 ? 8 : 6}"]`).check(); await p.waitForTimeout(300);
    t(`${label}: changing the duration hides the old quote`, await p.locator('#quote').isHidden());
    await p.locator(`input[name=duration][value="${hours}"]`).check(); await p.waitForTimeout(400);
    await p.locator(`.day[data-d="${date}"]`).click(); // the calendar stays on the month being viewed
    await p.locator('#show-price').click(); await p.waitForSelector('#quote:not([hidden])');
  }
  await p.locator('#continue').click();
  t(`${label}: details step after CONTINUE`, await p.locator('#s-details').isVisible());
  await p.fill('input[name=fname]', 'Ui'); await p.fill('input[name=lname]', 'Tester'); await p.fill('input[name=email]', 'ui@example.test'); await p.fill('input[name=phone]', '+1 555 000 1111');
  await p.selectOption('select[name=people]', '2');
  await p.locator('#to-pay').click(); await p.waitForSelector('#s-pay:not([hidden])');
  await p.locator('input[name=payment][value=stripe]').check();
  let sum = await p.locator('#sum').innerText();
  const charge = (deposit + pv).toLocaleString('en-US', { minimumFractionDigits: 2 }), sn = () => sum.replace(/\s+/g, ' ');
  t(`${label}: card summary — card price ${$(cardTotal)}, deposit ${$(deposit + pv)}, paid online now $${charge}, balance ${$(total - deposit)} cash, NO fee line`, sn().includes(`Total charter price (card price) ${$(cardTotal)} USD Deposit ${$(deposit + pv)} USD Paid online now $${charge} USD Balance in cash on the day ${$(total - deposit)} USD Payment method Card via Stripe`) && !/fee|6 ?%/i.test(sum), sum);
  await p.locator('input[name=payment][value=wise]').check();
  sum = await p.locator('#sum').innerText();
  t(`${label}: Wise summary — Wise price ${$(total)}, deposit ${$(deposit)}, paid online now = deposit, same balance, no provision`, sn().includes(`Total charter price (Wise price) ${$(total)} USD Deposit ${$(deposit)} USD Paid online now ${$(deposit)}.00 USD Balance in cash on the day ${$(total - deposit)} USD Payment method Wise`) && !/fee|6 ?%/i.test(sum) && !sum.includes($(cardTotal)), sum);
  const legal = await p.locator('.bk-legal').innerText();
  t(`${label}: legal statement next to the pay button, no checkbox`, legal.startsWith('By paying your deposit, you confirm that you have read and agree to our Terms & Conditions and acknowledge our Privacy Policy.') && (await p.locator('input[type=checkbox]:not([name=balance_policy])').count()) === 0); // 2026-12-14: the only checkbox allowed is the separate cash-balance acceptance (owner rule) — still no Terms checkbox
  if (ctxOpts.isMobile) await p.screenshot({ path: `${SHOTS}/${label}-summary.png`, fullPage: false });
  await tickPolicy(p); await p.locator('.bk-go').click(); await p.waitForURL(/\/book-now\/confirmation/, { timeout: 15000 });
  // wait for the real status heading, not the loading one ("Checking your booking…") — avoids a timing race
  await p.waitForFunction(() => { const h = document.querySelector('main h1'); return h && !/checking your booking/i.test(h.textContent || ''); }, null, { timeout: 15000 }); const conf = await p.locator('main').innerText();
  t(`${label}: Wise booking → confirmation page (awaiting verification, not "confirmed")`, /Wise/i.test(conf) && !/booking is confirmed/i.test(conf), conf.slice(0, 200));
  // local run = email not really sent (dry run) → honest fallback, never "We also sent…"
  t(`${label}: Wise confirmation does not claim the email was sent when it was not accepted; Contact Form fallback (no WhatsApp before a confirmed booking, 2026-12-01)`, !conf.includes('We also sent these instructions') && conf.includes('We could not confirm that our email') && (await p.locator('main a[href*="wa.me"]').count()) === 0 && (await p.locator('main a[href="/contact"]').count()) >= 1);
  t(`${label}: only single-combination quotes (SHOW MY PRICE + re-check before payment), never a price grid`, reqs.filter((u) => u.includes('/api/booking/quote')).length <= 4 && !reqs.some((u) => /price|grid/i.test(u.replace('/api/booking/quote', ''))));
  // same boat + date again → booked → REQUEST AVAILABILITY opens the chat assistant (2026-12-01)
  const p2 = await ctx.newPage(); await p2.goto(`${BASE}/book-now?boat=${boatId}`, { waitUntil: 'networkidle' });
  if (number !== 1) await p2.locator(`input[name=duration][value="${hours}"]`).check();
  await p2.waitForSelector('.day'); await p2.locator('.bk-nav[data-m="1"]').click(); await p2.waitForTimeout(400);
  await p2.locator(`.day[data-d="${date}"]`).click();
  const href = await p2.locator('#req').getAttribute('href');
  await p2.locator('#req').click(); await p2.waitForTimeout(500);
  const chatOpen = await p2.evaluate(() => document.getElementById('efc-chat-window')?.classList.contains('active'));
  t(`${label}: booked date → REQUEST AVAILABILITY opens the chat assistant (no WhatsApp, stays on /book-now)`, href === '/contact' && chatOpen && /\/book-now/.test(p2.url()), `${href} ${chatOpen} ${p2.url()}`);
  t(`${label}: no SHOW MY PRICE on a booked date`, await p2.locator('#s-price').isHidden());
  await ctx.close();
}

import { mkdirSync } from 'node:fs'; mkdirSync(SHOTS, { recursive: true });
await run('desktop-boat1', { viewport: { width: 1366, height: 900 } }, 'boat-01', 1, 6, 350, 100);
await run('mobile-boat7', { ...devices['Pixel 7'] }, 'boat-07', 7, 8, 1900, 400);
{ const ctx = await browser.newContext(); const p = await ctx.newPage(); await p.goto(`${BASE}/book-now?boat=4`, { waitUntil: 'networkidle' });
  t('short link /book-now?boat=4 preselects Boat #4 (link the owner can send)', await p.locator('input[name=boat][value=boat-04]').isChecked()); await ctx.close(); }
await browser.close();
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
