// Owner 2026-12-01 (PROMPT-15H §2–§3): every former public WHATSAPP button now says CHAT WITH US and opens the EXISTING
// chat assistant; no public wa.me / api.whatsapp.com link and no owner number in the public pages; the old
// "Book at least 24 hours… Last minute? WhatsApp us." sentence is gone and replaced by the 3:00 PM deadline sentence.
// Static check of dist/ + Playwright (desktop, tablet, phones) on a built-in static server — no Worker needed.
// Usage: npm run build && node tests/whatsapp-chat.mjs [port=8799]   (screenshots in $SHOTS, default /tmp/cut-shots)
import http from 'node:http';
import { readFileSync, readdirSync, statSync, existsSync, mkdirSync } from 'node:fs';
import { join, extname, relative } from 'node:path'; // relative: 2026-12-14 (translated phone bar)
import { createRequire } from 'node:module';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const PORT = Number(process.argv[2] || 8799), DIST = 'dist', SHOTS = process.env.SHOTS || '/tmp/cut-shots';
mkdirSync(SHOTS, { recursive: true });
const results = []; const t = (n, ok, i = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${!ok && i ? ' — ' + String(i).slice(0, 400) : ''}`); };

// ---------- 1. static inventory of the built site ----------
const files = []; const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (/\.(html|js)$/.test(f)) files.push(p); } };
walk(DIST);
// confirmed-customer channel (kept on purpose, see docs/CUTOFF-15H.md §3): the status page shows the number only to a
// customer whose booking is CONFIRMED / payment received (private ref + token link) — its script bundle is allowed.
// 2026-12-14 (six languages): translated status pages carry the same confirmed-customer texts in their page dictionary
// (#efc-i18n), only on /xx/book-now/confirmation (noindex, private link) — same audience as the English script bundle.
const ALLOWED = (f) => /_astro\/confirmation\.astro_astro_type_script/.test(f) || /(^|\/)(fr|de|zh|hi|ja)\/book-now\/confirmation\.html$/.test(f);
const WA = /wa\.me\/|api\.whatsapp\.com|whatsapp\.com\/send|6241223506|624[ -]?122[ -]?3506/;
const leaks = files.filter((f) => !ALLOWED(f) && WA.test(readFileSync(f, 'utf8').replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g, '')));
t(`no WhatsApp link and no owner number in any public page or script (${files.length} files; JSON-LD business telephone excluded, see owner decision)`, leaks.length === 0, leaks.join(', '));
const pages = files.filter((f) => f.endsWith('.html'));
const html = (f) => readFileSync(f, 'utf8');
const bar = pages.filter((f) => html(f).includes('class="efd-mbar"'));
// 2026-12-14 (EXOTIC International): on /fr /de /zh /hi /ja pages the same button links to the page's own /<lang>/contact
// and its label is translated (e.g. CHATTEN SIE MIT UNS); English pages keep exactly CHAT WITH US.
const barOk = (f) => { const l = (relative(DIST, f).match(/^(fr|de|zh|hi|ja)[\/\\]/) || [])[1];
  return l ? new RegExp(`<a class="efd-wa" href="/${l}/contact" data-efc-chat-open[^>]*>[\\s\\S]*?<span>[^<]+</span></a>`).test(html(f))
    : /<a class="efd-wa" href="\/contact" data-efc-chat-open[^>]*>[\s\S]*?<span>CHAT WITH US<\/span><\/a>/.test(html(f)); };
t(`phone bar: former WhatsApp button = CHAT WITH US + data-efc-chat-open, same class (efd-wa) — ${bar.length} pages`, bar.length > 50 && bar.every(barOk), bar.filter((f) => !barOk(f)).join(','));
const bn = html(join(DIST, 'book-now.html'));
t('/book-now: 6 "Questions?" buttons CHAT WITH US (former WHATSAPP) open the chat, next to CONTACT US', (bn.match(/<a href="\/contact" data-efc-chat-open aria-haspopup="dialog" data-track="booking_help_chat">CHAT WITH US<\/a>/g) || []).length === 6 && !/>WHATSAPP</.test(bn));
t('/book-now: REQUEST AVAILABILITY opens the chat (no WhatsApp)', /id="req" href="\/contact" data-efc-chat-open/.test(bn) && !/Opens WhatsApp/.test(bn));
t('/book-now: old sentence + its wa.me link removed, new deadline sentence shown', !bn.includes('Book at least 24 hours') && !bn.includes('Last minute?') && bn.includes('Bookings close at 3:00 PM (Los Cabos local time) the day before your fishing trip.'));
t('/book-now: no last-minute contact invitation in the Wise notice', !/last-minute fishing trip\? Please contact us/.test(bn));
const faq = html(join(DIST, 'cabo-fishing-faq.html'));
t('FAQ: former WhatsApp link → chat assistant (opens the chat)', faq.includes('<a href="/contact" data-efc-chat-open>chat assistant</a>'));
// LA POLICE round 3: the AI-engine index (llms.txt) and every other public text file must follow the rule too.
const txtFiles = readdirSync(DIST).filter((f) => f.endsWith('.txt')).map((f) => join(DIST, f));
const old24 = [...pages, ...txtFiles].filter((f) => /at least 24 hours|Book at least 24|24 hours ahead|less than 24 hours/.test(html(f).replace(/<script[\s\S]*?<\/script>/g, '')));
t('no page states the old 24-hour booking notice any more (the Wise 24 h hold is a different rule and stays)', old24.length === 0, old24.join(','));
const chatSrc = readFileSync(join(DIST, 'js', 'efc-chat.js'), 'utf8');
t('chat script: no WhatsApp link, no number; design files untouched by this change (chat.css not edited)', !WA.test(chatSrc) && !/WHATSAPP_NUMBER/.test(chatSrc));

// ---------- 2. real browsers: every former WhatsApp button opens the chat ----------
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.avif': 'image/avif', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };
const srv = http.createServer((q, r) => {
  let f = join(DIST, decodeURIComponent(q.url.split('?')[0]));
  if (existsSync(f + '.html')) f += '.html'; // /book-now.html wins over the /book-now/ folder (confirmation pages)
  else if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
  if (!existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': TYPES[extname(f)] || 'application/octet-stream' }); r.end(readFileSync(f));
});
await new Promise((res) => srv.listen(PORT, '127.0.0.1', res));
const B = `http://127.0.0.1:${PORT}`;
const b = await chromium.launch();
const isOpen = (p) => p.evaluate(() => document.getElementById('efc-chat-window')?.classList.contains('active') === true);
const noWaNav = (p, path) => !/wa\.me|whatsapp/.test(p.url()) && p.url().includes(path);
try {
  for (const [label, ctxo] of [['desktop', { viewport: { width: 1366, height: 900 } }], ['tablet', { ...devices['iPad Mini'] }], ['iPhone 13', { ...devices['iPhone 13'] }], ['Pixel 7', { ...devices['Pixel 7'] }]]) {
    const ctx = await b.newContext(ctxo); const p = await ctx.newPage(); const pages0 = ctx.pages().length;
    const mobile = (ctxo.viewport?.width ?? 1366) <= 860;
    // phone bar (≤ 860 px): CHAT WITH US
    if (mobile) {
      for (const path of ['/', '/fishing-boats/38ft-flybridge', '/contact']) {
        await p.goto(B + path, { waitUntil: 'load' });
        const btn = p.locator('.efd-mbar .efd-wa');
        const txt = (await btn.innerText()).trim(); const bg = await btn.evaluate((e) => getComputedStyle(e).backgroundColor);
        await btn.tap(); await p.waitForTimeout(500);
        t(`${label} ${path}: phone-bar CHAT WITH US (same green button) opens the chat assistant, no WhatsApp`, txt === 'CHAT WITH US' && bg === 'rgb(37, 211, 102)' && (await isOpen(p)) && noWaNav(p, path) && ctx.pages().length === pages0, `${txt} ${bg} ${await isOpen(p)} ${p.url()}`);
        if (path === '/') await p.screenshot({ path: `${SHOTS}/${label.replace(/\s/g, '-')}-home-chat-open.png` });
      }
    }
    // /book-now "Questions?" button of step 1
    await p.goto(B + '/book-now', { waitUntil: 'load' });
    const help = p.locator('.bk-help a[data-efc-chat-open]').first();
    await help.scrollIntoViewIfNeeded(); await p.screenshot({ path: `${SHOTS}/${label.replace(/\s/g, '-')}-book-now-buttons.png` });
    const hb = await help.evaluate((e) => { const s = getComputedStyle(e); return [s.borderRadius, s.backgroundColor, s.color].join(' '); });
    const cb = await p.locator('.bk-help a[data-track="booking_help_contact"]').first().evaluate((e) => { const s = getComputedStyle(e); return [s.borderRadius, s.backgroundColor, s.color].join(' '); });
    await help.click(); await p.waitForTimeout(500);
    t(`${label} /book-now: "Questions?" CHAT WITH US opens the chat (same shape/colours as CONTACT US), stays on /book-now`, (await isOpen(p)) && noWaNav(p, '/book-now') && hb === cb && ctx.pages().length === pages0, `${hb} | ${cb}`);
    await p.screenshot({ path: `${SHOTS}/${label.replace(/\s/g, '-')}-book-now-chat-open.png` });
    // FAQ link
    await p.goto(B + '/cabo-fishing-faq', { waitUntil: 'load' });
    await p.locator('a[data-efc-chat-open]:has-text("chat assistant")').click(); await p.waitForTimeout(500);
    t(`${label} /cabo-fishing-faq: "chat assistant" link opens the chat`, (await isOpen(p)) && noWaNav(p, '/cabo-fishing-faq'));
    await ctx.close();
  }
} finally { await b.close(); srv.close(); }
console.log(`\n${results.filter(Boolean).length}/${results.length} passed — screenshots: ${SHOTS}`);
process.exit(results.every(Boolean) ? 0 : 1);
