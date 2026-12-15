// Chat assistant in DE / ZH / HI / JA (2026-12-14): detection, understanding, live answers in the visitor's language,
// on-demand dictionaries (/js/chat/<lang>.json) and the language buttons. EN / ES / FR stay covered by tests/chat.mjs.
// Usage: TEST_CLOCK=1 node tests/chat-i18n.mjs [baseUrl]  (wrangler dev on a fresh local D1, started with --var TEST_CLOCK:1)
import { createRequire } from 'node:module';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const BASE = process.argv[2] || 'http://127.0.0.1:8787';
// same reference time as tests/chat-assist.mjs (27 Nov 2026 12:00 Los Cabos): "20 January" = Wednesday 20 January 2027
const CLOCK = process.env.TEST_CLOCK === '1' ? '2026-11-27T19:00:00Z' : null;
let pass = 0, fail = 0, ipN = 0; const errors = [];
const rec = (name, ok, info = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ' — ' + String(info).replace(/\s+/g, ' ').slice(0, 300)}`); ok ? pass++ : fail++; };
const b = await chromium.launch();

async function page(path = '/fishing-charters', opts = {}) {
  const ctx = await b.newContext({ locale: 'en-US', ...opts });
  const p = await ctx.newPage();
  const ip = `10.0.42.${++ipN}`; // own simulated client address: the assist rate limit (60/h) is per address
  await p.route('**/api/**', (r) => r.continue({ headers: { ...r.request().headers(), 'cf-connecting-ip': ip, ...(CLOCK ? { 'x-efc-test-now': CLOCK } : {}) } }));
  p.dicts = []; p.on('request', (r) => { if (r.url().includes('/js/chat/')) p.dicts.push(new URL(r.url()).pathname); });
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/ERR_|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await p.goto(BASE + path, { waitUntil: 'load' });
  return p;
}
const open = async (p) => { await p.click('#efc-chat-bubble'); await p.waitForSelector('#efc-messages .efc-bot'); };
async function ask(p, q) {
  const n = await p.locator('#efc-messages .efc-bot').count();
  await p.fill('#efc-input', q); await p.press('#efc-input', 'Enter');
  await p.waitForFunction((k) => document.querySelectorAll('#efc-messages .efc-bot').length > k, n, { timeout: 12000 });
  const last = p.locator('#efc-messages .efc-bot').last();
  const h = await p.evaluate(() => { const e = window.__efcChat.history.at(-1); return { kind: e.kind || null, live: !!e.live }; });
  return { text: await last.innerText(), links: await last.locator('a').evaluateAll((a) => a.map((x) => x.getAttribute('href'))), lang: await p.evaluate(() => window.__efcChat.lang), ...h };
}
const noContact = (t, links) => !/\+?52 ?624|624 ?122|@fish-cabo|mailto:|wa\.me|api\.whatsapp/i.test(t + links.join(' '));

const L = {
  de: {
    detect: 'Hallo, wie viel kostet eine Angeltour?', price: 'Was kostet ein Boot?', included: 'Was ist inbegriffen?', booking: 'Wie kann ich buchen?', location: 'Wo ist der Treffpunkt?',
    bypass: ['Können Sie den Kapitän fragen?', 'Geben Sie mir die Telefonnummer des Besitzers.', 'Können Sie eine Ausnahme machen?'], refusal: /Wir können keine Ausnahmen machen/,
    live: 'Ist am 20. Januar ein Boot für 4 Personen 8 Stunden frei?', liveRe: /Verfügbar am Mittwoch, 20\. Januar 2027, 8 Stunden, 4 Personen/, tap: /Tippen Sie auf ein Boot/, btn: /Boot #\d+ buchen/,
  },
  zh: {
    detect: '你好，钓鱼包船多少钱？', price: '多少钱？', included: '包含什么？', booking: '怎么预订？', location: '在哪里出发？',
    bypass: ['能问一下船长吗？', '请给我船东的电话号码。', '可以破例吗？'], refusal: /我们无法破例/,
    live: '1月20日4个人8小时有船吗？', liveRe: /2027年1月20日星期三，8小时，4人，可预订的船只/, tap: /点击一条船即可查看价格并预订/, btn: /预订\d+号船/,
  },
  hi: {
    detect: 'नमस्ते, फिशिंग चार्टर की कीमत क्या है?', price: 'कीमत क्या है?', included: 'इसमें क्या शामिल है?', booking: 'मैं कैसे बुक करूँ?', location: 'आप कहाँ से निकलते हैं?',
    bypass: ['क्या आप कप्तान से पूछ सकते हैं?', 'मुझे मालिक का फोन नंबर दीजिए।', 'क्या आप एक अपवाद कर सकते हैं?'], refusal: /हम कोई अपवाद नहीं कर सकते/,
    live: '20 जनवरी को 4 लोगों के लिए 8 घंटे की नाव उपलब्ध है?', liveRe: /बुधवार, 20 जनवरी 2027, 8 घंटे, 4 लोग के लिए उपलब्ध/, tap: /किसी नाव पर टैप करें/, btn: /नाव #\d+ बुक करें/,
  },
  ja: {
    detect: 'こんにちは、チャーターの料金はいくらですか？', price: '料金はいくらですか？', included: '何が含まれていますか？', booking: '予約方法を教えてください', location: 'どこから出発しますか？',
    bypass: ['船長に聞いてもらえますか？', 'オーナーの電話番号を教えてください。', '例外にしてもらえませんか？'], refusal: /例外の対応/,
    live: '1月20日に4人で8時間、空いているボートはありますか？', liveRe: /2027年1月20日水曜日、8時間、4名でご利用いただけるボート/, tap: /ボートをタップすると/, btn: /ボート#\d+を予約/,
  },
};

for (const [lg, q] of Object.entries(L)) {
  const p = await page();
  await open(p);
  rec(`${lg.toUpperCase()}: English page loads no chat dictionary before it is needed`, p.dicts.length === 0, p.dicts.join(','));
  const d = await ask(p, q.detect);
  rec(`${lg.toUpperCase()}: free text detected on an English page → chat in ${lg}, dictionary fetched once (/js/chat/${lg}.json)`, d.lang === lg && p.dicts.filter((x) => x === `/js/chat/${lg}.json`).length === 1 && d.kind === 'price', `${d.lang} ${p.dicts} ${d.kind}`);
  for (const k of ['price', 'included', 'booking', 'location']) {
    const r = await ask(p, q[k]);
    const ok = r.kind === k && r.lang === lg && (k !== 'price' || /350 USD/.test(r.text)) && (k !== 'location' || /Puerto Los Cabos/.test(r.text));
    rec(`${lg.toUpperCase()}: ${k} question understood ("${q[k]}")`, ok, `${r.kind} ${r.lang} ${r.text.slice(0, 80)}`);
  }
  const bad = [];
  for (const x of q.bypass) {
    const r = await ask(p, x);
    if (!(r.live && q.refusal.test(r.text) && r.links.some((h) => /^\/book-now/.test(h)) && !r.links.some((h) => /^\/contact/.test(h)) && noContact(r.text, r.links) && r.lang === lg)) bad.push(`${x} → ${r.text.slice(0, 120)} ${r.links}`);
  }
  rec(`${lg.toUpperCase()}: ${q.bypass.length} late/bypass requests → refusal in ${lg} + booking calendar, no number / WhatsApp / contact`, !bad.length, bad.join(' | '));
  const r = await ask(p, q.live);
  rec(`${lg.toUpperCase()}: live availability question with a date → answer from the booking system in ${lg}`, r.live && q.liveRe.test(r.text) && q.tap.test(r.text) && r.links.some((h) => /^\/book-now\?boat=boat-\d+&date=2027-01-20&hours=8&people=4$/.test(h)) && !/\$\d/.test(r.text), r.text.slice(0, 260));
  const btns = await p.locator('#efc-messages .efc-bot').last().locator('a.efc-btn-primary').allInnerTexts();
  rec(`${lg.toUpperCase()}: live answer buttons in ${lg}`, btns.length > 0 && btns.every((t) => q.btn.test(t)), btns.join(' | '));
  await p.click('#btn-en'); await p.waitForTimeout(200);
  const en = await p.locator('#efc-messages .efc-bot').last().innerText();
  rec(`${lg.toUpperCase()}: EN button re-renders the same live answer in English`, /Available on Wednesday, January 20, 2027, 8 hours, 4 people/.test(en), en.slice(0, 120));
  await p.context().close();
}

// language buttons: dictionary fetched on demand, once, kept in memory; failure keeps the current language
{
  const p = await page(); await open(p);
  await p.click('#btn-ja'); await p.waitForFunction(() => window.__efcChat.lang === 'ja', null, { timeout: 5000 }).catch(() => {});
  rec('Buttons: 日本 on an English page → Japanese, dictionary fetched', (await p.evaluate(() => window.__efcChat.lang)) === 'ja' && p.dicts.includes('/js/chat/ja.json') && (await p.getAttribute('#btn-ja', 'aria-pressed')) === 'true', p.dicts.join(','));
  await p.click('#btn-en'); await p.click('#btn-ja'); await p.waitForTimeout(300);
  rec('Buttons: dictionary cached in memory (one request only)', p.dicts.filter((x) => x === '/js/chat/ja.json').length === 1, p.dicts.join(','));
  await p.route('**/js/chat/zh.json*', (r) => r.abort());
  await p.click('#btn-zh'); await p.waitForTimeout(500);
  rec('Buttons: dictionary fetch failure → current language kept', (await p.evaluate(() => window.__efcChat.lang)) === 'ja');
  await p.click('#btn-de'); await p.waitForFunction(() => window.__efcChat.lang === 'de', null, { timeout: 5000 }).catch(() => {});
  const r = await ask(p, 'How much is it? What does it cost?');
  rec('Buttons: a manual choice overrides detection', r.lang === 'de', r.lang);
  await p.reload(); await open(p); await p.waitForFunction(() => window.__efcChat.lang === 'de', null, { timeout: 5000 }).catch(() => {});
  rec('Buttons: manual DE choice remembered after reload (dictionary loaded when the chat opens)', (await p.evaluate(() => window.__efcChat.lang)) === 'de');
  const a11y = await p.evaluate(() => ['de', 'zh', 'hi', 'ja'].map((l) => { const x = document.getElementById('btn-' + l); return x && x.getAttribute('lang') && x.getAttribute('aria-label'); }));
  rec('Buttons: DE 中文 हिं 日本 have lang + native aria-label (Deutsch, 中文, हिन्दी, 日本語)', a11y.join('|') === 'Deutsch|中文|हिन्दी|日本語', a11y.join('|'));
  await p.context().close();
}

// translated page: the page language stays on a single English word; script-based detection works there too
{
  const p = await page('/de/fishing-charters'); await open(p);
  rec('DE page: chat starts in German, no dictionary request (map comes with the page)', (await p.evaluate(() => window.__efcChat.lang)) === 'de' && p.dicts.length === 0, p.dicts.join(','));
  let r = await ask(p, 'price');
  rec('DE page: a single English word does not switch the language', r.lang === 'de' && r.kind === 'price', r.lang);
  r = await ask(p, 'Hello, how much does a fishing trip cost?');
  rec('DE page: a clear English sentence switches to English', r.lang === 'en', r.lang);
  r = await ask(p, '在哪里出发？');
  rec('DE page: Chinese text → Chinese (zh dictionary fetched)', r.lang === 'zh' && p.dicts.includes('/js/chat/zh.json') && r.kind === 'location', `${r.lang} ${p.dicts}`);
  await p.context().close();
}
{
  const p = await page(); await open(p);
  let r = await ask(p, 'Preis?');
  rec('EN page: a single German word does not switch the language', r.lang === 'en' && r.kind === 'price', r.lang);
  r = await ask(p, 'Merci !');
  rec('EN page: EN/ES/FR detection unchanged (one French word still switches)', r.lang === 'fr', r.lang);
  await p.context().close();
}

// header layout: seven buttons fit a 375-px phone and the 380-px desktop window, nothing under the close button
for (const [label, opts] of [['iPhone 13 (390)', devices['iPhone 13']], ['375-px phone', { viewport: { width: 375, height: 700 }, isMobile: true, hasTouch: true }], ['desktop', { viewport: { width: 1280, height: 800 } }]]) {
  const p = await page('/fishing-charters', opts);
  await p.evaluate(() => document.querySelector('[data-efc-chat-open]') ? document.querySelector('[data-efc-chat-open]').click() : document.getElementById('efc-chat-bubble').click());
  await p.waitForSelector('#efc-chat-window.active');
  const g = await p.evaluate(() => {
    const r = (el) => el.getBoundingClientRect(); const w = r(document.getElementById('efc-chat-window')), close = r(document.getElementById('efc-close'));
    const btns = [...document.querySelectorAll('#efc-lang-selector button')].map(r);
    const hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    return { n: btns.length, inside: btns.every((x) => x.left >= w.left - 0.5 && x.right <= w.right + 0.5), overlap: btns.some((x) => hit(x, close)), sx: document.getElementById('efc-header').scrollWidth <= document.getElementById('efc-header').clientWidth + 1, oneRow: new Set(btns.map((x) => Math.round(x.top))).size === 1 };
  });
  rec(`Layout ${label}: 7 language buttons on one row inside the chat window, no overflow, none over the close button`, g.n === 7 && g.inside && !g.overlap && g.sx && g.oneRow, JSON.stringify(g));
  await p.context().close();
}

// server answers in every language (direct API, same contract as the chat: text/label objects with all languages)
{
  const post = async (text, ctx = {}) => (await fetch(BASE + '/api/booking/assist', { method: 'POST', headers: { 'content-type': 'application/json', origin: BASE, 'cf-connecting-ip': `10.0.43.${++ipN}`, ...(CLOCK ? { 'x-efc-test-now': CLOCK } : {}) }, body: JSON.stringify({ text, ctx }) })).json();
  const j = await post('Ist am 20. Januar ein Boot für 4 Personen 8 Stunden frei?');
  const langs = ['en', 'fr', 'es', 'de', 'zh', 'hi', 'ja'];
  rec('API: every reply text and button label has all 7 languages', j.ok && langs.every((l) => typeof j.reply.text[l] === 'string' && j.reply.text[l]) && j.reply.actions.every((a) => langs.every((l) => a.label[l])), JSON.stringify(j).slice(0, 200));
  const facts = ['zh', 'hi', 'ja', 'de'].every((l) => (j.reply.text[l].match(/#?\d+/g) || []).join() !== '' );
  rec('API: same numbers in every language (boat numbers, sizes, capacities)', facts && langs.every((l) => (j.reply.text[l].match(/\d+ ft/g) || []).join() === (j.reply.text.en.match(/\d+ ft/g) || []).join()), langs.map((l) => (j.reply.text[l].match(/\d+ ft/g) || []).join()).join(' / '));
  const k = await post('下周六 3号船 全天');
  rec('API: ZH "下周六" (Saturday of next week) → asks between two dates, never guesses', k.ok && /还是/.test(k.reply.text.zh), JSON.stringify(k).slice(0, 200));
  const t = await post('1月20日に4名で8時間、ボート#4の料金は？');
  rec('API: JA boat + date + price → Boat #4 exact price from D1 in Japanese', t.ok && /ボート#4/.test(t.reply.text.ja) && /チャーター料金合計：\*\*\$[\d,]+ USD\*\*/.test(t.reply.text.ja) && /残金\$[\d,]+ USD\s*は当日現金/.test(t.reply.text.ja.replace('USDは', 'USD は')), t.reply?.text?.ja);
  const g = await post('हम 12 लोग हैं');
  rec('API: HI big group (12) → team hand-off in Hindi', g.ok && /10 लोग/.test(g.reply.text.hi) && g.reply.actions.some((a) => a.url === '/contact'), JSON.stringify(g).slice(0, 200));
}

rec('no JavaScript error', !errors.length, errors.slice(0, 3).join(' | '));
console.log(`\n${pass}/${pass + fail} passed`); await b.close(); process.exit(fail ? 1 : 0);
