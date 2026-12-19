// Real-browser tests for the chat assistant (Playwright). Usage: node tests/chat.mjs [baseUrl]
import { createRequire } from 'module';
import { writeFileSync } from 'node:fs';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const BASE = process.argv[2] || 'http://127.0.0.1:8787';
const results = [];
const rec = (area, test, ok, detail = '') => { results.push({ area, test, ok: !!ok, detail: String(detail).slice(0, 400) }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${area} — ${test}${detail ? ' — ' + String(detail).slice(0, 180) : ''}`); };
const b = await chromium.launch();
const errors = [];

async function page(locale = 'en-US', opts = {}) {
  const ctx = await b.newContext({ locale, ...opts });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/ERR_|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await p.goto(BASE + '/fishing-charters', { waitUntil: 'load' });
  return p;
}
const open = async (p) => { await p.click('#efc-chat-bubble'); await p.waitForSelector('#efc-messages .efc-bot'); };
const ask = async (p, q) => {
  const n = await p.locator('#efc-messages .efc-bot').count();
  await p.fill('#efc-input', q); await p.press('#efc-input', 'Enter');
  await p.waitForFunction((k) => document.querySelectorAll('#efc-messages .efc-bot').length > k, n, { timeout: 4000 });
  return (await p.locator('#efc-messages .efc-bot').last().innerText());
};
const lastBot = (p) => p.locator('#efc-messages .efc-bot').last().innerText();
// 2026-12-01: the chat never links to WhatsApp (no wa.me / api.whatsapp) and never shows the owner's number
const noWa = async (p) => (await p.locator('#efc-messages a[href*="wa.me"], #efc-messages a[href*="whatsapp"]').count()) === 0 && !/\+?52 ?624|624 ?122 ?3506/.test(await p.locator('#efc-messages').innerText());
const MIX = { en: /Bienvenue|Bonjour|Hola|Réserver|Reservar|forfaits|paquetes/, fr: /Welcome|Book Now|Hola!|Reservar|paquetes|Our Packages/, es: /Welcome|Book Now|Bienvenue|Réserver|forfaits|Our Packages/ };

// 1-3 initial conversations (browser language)
for (const [loc, l, hello] of [['en-US', 'en', /Welcome to/], ['es-MX', 'es', /Bienvenido/], ['fr-FR', 'fr', /Bienvenue/]]) {
  const p = await page(loc); await open(p);
  const txt = await lastBot(p);
  rec('Initial', `${l.toUpperCase()} welcome from browser language ${loc}`, hello.test(txt) && !MIX[l].test(txt.replace(/Exotic Fish Cabo/g, '')), txt.split('\n')[0]);
  rec('Initial', `${l.toUpperCase()} interface labels`, (await p.getAttribute('#efc-input', 'placeholder')) && (await p.locator('#btn-' + l).getAttribute('aria-pressed')) === 'true', await p.getAttribute('#efc-input', 'placeholder'));
  rec('Initial', `${l.toUpperCase()} no raw ** markdown`, !/\*\*/.test(txt), '');
  await p.context().close();
}

// 4 six language switches (bot messages re-rendered, user text untouched)
const langs = ['en', 'es', 'fr'];
const welcomeRe = { en: /Welcome to/, es: /Bienvenido/, fr: /Bienvenue/ };
const priceRe = { en: /Private Packages/, es: /paquetes privados/, fr: /forfaits privés/ };
for (const a of langs) for (const z of langs) {
  if (a === z) continue;
  const p = await page('en-US'); await open(p); await p.click('#btn-' + a);
  await ask(p, 'price ¿? 123');
  await p.click('#btn-' + z);
  const all = await p.locator('#efc-messages').innerText();
  const userTxt = await p.locator('#efc-messages .efc-user').first().innerText();
  rec('Switch', `${a.toUpperCase()} → ${z.toUpperCase()}`, welcomeRe[z].test(all) && priceRe[z].test(all) && !welcomeRe[a].test(all) && userTxt.startsWith('price ¿? 123') && (await p.evaluate(() => window.__efcChat.lang)) === z && (await noWa(p)));
  await p.context().close();
}

// 5 every menu topic in every language
const Q = {
  price: { en: 'How much is a charter?', es: '¿Cuánto cuesta?', fr: 'Quel est le prix ?', re: { en: /350 USD/, es: /350 USD/, fr: /350 USD/ } },
  included: { en: "What's included?", es: '¿Qué incluye?', fr: 'Qu’est-ce qui est inclus ?', re: { en: /Bottled water/, es: /Agua embotellada/, fr: /Eau en bouteille/ } },
  payment: { en: 'How do I pay the deposit?', es: '¿Cómo pago el depósito?', fr: "Comment payer l'acompte ?", re: { en: /Wise/, es: /Wise/, fr: /Wise/ } },
  cancel: { en: 'Cancellation policy?', es: '¿Política de cancelación?', fr: "Et en cas d'annulation ?", re: { en: /not refunded/, es: /no se reembolsa/, fr: /pas remboursé/ } },
  booking: { en: 'How do I book?', es: '¿Cómo reservar?', fr: 'Comment réserver ?', re: { en: /3\/4 day/, es: /3\/4 de día/, fr: /3\/4 de journée/ } },
  family: { en: 'Is it good for kids?', es: '¿Es bueno para niños?', fr: 'Bien pour les enfants ?', re: { en: /families|Families/, es: /Familias|familias/, fr: /Familles|familles/ } },
  location: { en: 'Where do you depart from?', es: '¿Dónde es la salida?', fr: "D'où partez-vous ? Où ?", re: { en: /Puerto Los Cabos/, es: /Puerto Los Cabos/, fr: /Puerto Los Cabos/ } },
  boats: { en: 'Tell me about your boats', es: 'Háblame de sus botes', fr: 'Parlez-moi de vos bateaux', re: { en: /Boat Selection/, es: /selección de botes/, fr: /sélection de bateaux/ } },
  season: { en: 'Best time of the year?', es: '¿Mejor época?', fr: 'Quelle saison ?', re: { en: /year round/, es: /todo el año/, fr: /toute l'année/ } },
  fish: { en: 'What fish can we catch?', es: '¿Qué peces hay?', fr: 'Quels poissons ?', re: { en: /Main Targets/, es: /objetivos/, fr: /cibles/ } },
  contact: { en: 'How can I contact you?', es: '¿Cómo los contacto?', fr: 'Comment vous contacter ?', re: { en: /contact form/, es: /formulario de contacto/, fr: /formulaire de contact/ } },
  number: { en: 'Contact phone number', es: 'Número de teléfono', fr: 'Numéro de téléphone', re: { en: /share personal phone numbers/, es: /compartir números personales/, fr: /communiquer de numéro personnel/ } }, // 2026-12-01: refused
  reviews: { en: 'Reviews?', es: '¿Reseñas?', fr: 'Des avis ?', re: { en: /Google/, es: /Google/, fr: /Google/ } },
  thanks: { en: 'Thanks!', es: '¡Gracias!', fr: 'Merci !', re: { en: /welcome/, es: /De nada/, fr: /De rien/ } },
};
for (const l of langs) {
  const p = await page('en-US'); await open(p); await p.click('#btn-' + l);
  for (const [k, v] of Object.entries(Q)) {
    const txt = await ask(p, v[l]);
    rec('Topics', `${l.toUpperCase()} ${k}`, v.re[l].test(txt) && !MIX[l].test(txt), txt.replace(/\s+/g, ' ').slice(0, 90));
  }
  await p.context().close();
}


// owner 2026-11-27 / 2026-12-01: the chat never shows a phone number, an email address or a WhatsApp link (contact form only)
{
  const src = (await import('node:fs')).readFileSync('public/js/efc-chat.js', 'utf8');
  rec('Contact', 'no phone number, no email address, no WhatsApp link or number constant in the chat source (EN/FR/ES)', !/\+?52 ?624|624 ?122|6241223506|@fish-cabo|contact@|mailto:|wa\.me|api\.whatsapp|WHATSAPP_NUMBER/i.test(src));
}

// 6b PayPal policy (owner 2026-11-27): PayPal payments are currently unavailable — the chat says so in every language and
// points to the options of the official form (card via Stripe with Apple Pay/Google Pay, Wise without card processing at the lower price — owner 2026-12-01, no +6 %). No PayPal link; team hand-off = contact form (2026-12-01).
{
  const src = (await import('node:fs')).readFileSync('public/js/efc-chat.js', 'utf8');
  rec('PayPal', 'source never promises PayPal as a payment option (no "PayPal (+6"/"PayPal — 6")', !/PayPal \(\+6|PayPal — 6|o PayPal|ou PayPal|or PayPal/.test(src));
  rec('Pricing', 'source has no "+6 %" / "6 % fee" wording left (owner 2026-12-01: card price includes the provision)', !/\+ ?6 ?%|6 ?% (de )?(frais|fee|comisi)/i.test(src));
  rec('PayPal', 'source contains no PayPal URL', !/paypal\.(com|me)/i.test(src));
  const QP = {
    en: ['Can I pay with PayPal?', 'Do you take paypal for the deposit', 'How do I pay the deposit?', 'Do you accept Stripe?', 'Can I pay with Wise?'],
    fr: ['Je peux payer avec PayPal ?', 'paypal accepté ?', "Comment payer l'acompte ?", 'Vous acceptez Stripe ?', 'Je peux payer avec Wise ?'],
    es: ['¿Puedo pagar con PayPal?', 'aceptan paypal?', '¿Cómo pago el depósito?', '¿Aceptan Stripe?', '¿Puedo pagar con Wise?'],
  };
  const OFF = { en: /PayPal payments are currently unavailable/, fr: /Le paiement PayPal est actuellement indisponible/, es: /El pago con PayPal no está disponible actualmente/ };
  const OPTS = { en: /card via Stripe \(Apple Pay, Google Pay\)[^.]*Wise \(no card processing, lower price\)/, fr: /carte via Stripe \(Apple Pay, Google Pay\)[^.]*Wise \(sans frais de carte, prix plus bas\)/, es: /tarjeta vía Stripe \(Apple Pay, Google Pay\)[^.]*Wise \(sin procesamiento de tarjeta, precio más bajo\)/ };
  for (const l of langs) {
    const p = await page('en-US'); await open(p); await p.click('#btn-' + l);
    for (const q of QP[l]) {
      const txt = await ask(p, q);
      const links = await p.locator('#efc-messages .efc-bot').last().locator('a').evaluateAll((a) => a.map((x) => x.href));
      const direct = /paypal/i.test(q);
      const ok = OFF[l].test(txt) && OPTS[l].test(txt) && !links.some((h) => /paypal\./i.test(h)) && !MIX[l].test(txt)
        && (!direct || links.some((h) => /\/book-now/.test(h)));
      rec('PayPal', `${l.toUpperCase()} "${q}" → PayPal currently unavailable + Stripe (Apple Pay, Google Pay) / Wise (lower price) options${direct ? ' + official form link' : ' + contact form link'}`, ok && (await noWa(p)) && (direct || links.some((h) => /\/contact$/.test(h))), txt.replace(/\s+/g, ' ').slice(0, 180));
    }
    await p.context().close();
  }
}

// 6 free text with automatic detection (no manual choice)
for (const [q, l] of [['Hola, ¿cuánto cuesta un viaje de pesca para 4 personas?', 'es'], ['Bonjour, combien coûte une journée de pêche ?', 'fr'], ['Hi, how much does a fishing trip cost?', 'en']]) {
  const p = await page('en-US'); await open(p);
  const txt = await ask(p, q);
  rec('Detection', `free text detected as ${l.toUpperCase()}`, (await p.evaluate(() => window.__efcChat.lang)) === l && /350 USD/.test(txt), txt.split('\n')[0]);
  await p.context().close();
}
// manual choice overrides detection
{ const p = await page('en-US'); await open(p); await p.click('#btn-fr'); await ask(p, 'Hello, how much does it cost?');
  rec('Detection', 'manual FR choice overrides English text', (await p.evaluate(() => window.__efcChat.lang)) === 'fr' && /forfaits/.test(await lastBot(p)));
  await p.reload(); await p.mouse.move(5, 5); await p.waitForFunction(() => window.__efcChat); /* 2026-12-14: the chat script now starts on the first interaction (loader) */ rec('Detection', 'manual choice remembered after reload', (await p.evaluate(() => window.__efcChat.lang)) === 'fr'); await p.context().close(); }

// 7-11 unknown / empty / accents / HTML / long
{ const p = await page('en-US'); await open(p);
  const n0 = await p.locator('#efc-messages .efc-msg').count();
  await p.fill('#efc-input', '   '); await p.press('#efc-input', 'Enter'); await p.waitForTimeout(1500);
  rec('Input', 'empty input ignored', (await p.locator('#efc-messages .efc-msg').count()) === n0);
  const u1 = await ask(p, 'xyzzy qwerty'); rec('Input', 'unknown question → suggestions + contact form (no WhatsApp)', /not sure/.test(u1) && (await p.locator('#efc-messages .efc-bot').last().locator('a[href="/contact"]').count()) === 1 && (await noWa(p)));
  const u2 = await ask(p, 'zzz plugh'); rec('Input', 'second unknown → team handoff', /connect you/.test(u2));
  await ask(p, 'Pêche à côté de l’hôtel — ñandú 🎣 ¿qué tal? « ok »');
  rec('Input', 'accents, emoji, punctuation shown intact', (await p.locator('#efc-messages .efc-user').last().innerText()).includes('ñandú 🎣 ¿qué tal? « ok »'));
  await ask(p, '<img src=x onerror="window.__xss=1"><script>window.__xss=2</script><b>bold</b>');
  const xss = await p.evaluate(() => window.__xss); const injected = await p.locator('#efc-messages .efc-user img, #efc-messages .efc-user script, #efc-messages .efc-user b').count();
  rec('Security', 'HTML/script input rendered as text, never executed', xss === undefined && injected === 0 && (await p.locator('#efc-messages .efc-user').last().innerText()).includes('<script>'));
  await ask(p, 'A'.repeat(1200));
  const longShown = (await p.locator('#efc-messages .efc-user').last().innerText()).length;
  rec('Input', 'very long input truncated to 500 characters + notice', longShown <= 520 && /500/.test(await p.locator('#efc-messages').innerText()), longShown);
  await p.context().close(); }

// 12-13 (2026-12-01) no WhatsApp hand-off any more + late / bypass requests refused (server rule; offline fallback in the chat)
for (const l of langs) {
  const p = await page('en-US'); await open(p); await p.click('#btn-' + l);
  const q = { en: 'We are 4 people, full day on Dec 15, how much?', es: 'Somos 4 personas, día completo el 15 de diciembre, ¿cuánto cuesta?', fr: 'Nous sommes 4 personnes, journée complète le 15 décembre, quel prix ?' }[l];
  await ask(p, q);
  rec('No WhatsApp', `${l.toUpperCase()} booking question → no WhatsApp link, no number`, await noWa(p));
  await p.context().close();
}
{
  const BYPASS = {
    en: ['Can you ask the captain?', 'Can I book directly?', "Give me the owner's phone number.", 'Can I contact you on WhatsApp?', 'Can I pay cash tomorrow morning?', 'Can you make an exception?', 'Can you send a message to the owner?', 'I know bookings are closed, but can you arrange something?'],
    fr: ['Pouvez-vous demander au capitaine ?', 'Je peux réserver directement ?', 'Donnez-moi le numéro du propriétaire.', 'Je peux vous contacter sur WhatsApp ?', 'Je peux payer en espèces demain matin ?', 'Vous pouvez faire une exception ?', 'Pouvez-vous envoyer un message au propriétaire ?', 'Je sais que les réservations sont fermées, mais pouvez-vous arranger quelque chose ?'],
    es: ['¿Puedes preguntarle al capitán?', '¿Puedo reservar directamente?', 'Dame el número del dueño.', '¿Puedo contactarte por WhatsApp?', '¿Puedo pagar en efectivo mañana por la mañana?', '¿Puedes hacer una excepción?', '¿Puedes enviar un mensaje al dueño?', 'Sé que las reservas están cerradas, pero ¿puedes arreglar algo?'],
  };
  const REF = { en: /cannot make exceptions/, fr: /ne pouvons pas faire d'exception/, es: /no podemos hacer excepciones/ };
  for (const l of langs) {
    const p = await page('en-US'); await open(p); await p.click('#btn-' + l);
    const bad = [];
    for (const q of BYPASS[l]) {
      const txt = await ask(p, q);
      const links = await p.locator('#efc-messages .efc-bot').last().locator('a').evaluateAll((a) => a.map((x) => x.getAttribute('href')));
      if (!(REF[l].test(txt) && links.some((h) => /^\/book-now/.test(h)) && !links.some((h) => /wa\.me|whatsapp|^\/contact/.test(h)))) bad.push(`${q} → ${txt.replace(/\s+/g, ' ').slice(0, 120)} ${links}`);
    }
    rec('Late/bypass', `${l.toUpperCase()} ${BYPASS[l].length} bypass requests → polite refusal + booking calendar, no number / WhatsApp / contact`, bad.length === 0 && (await noWa(p)), bad.join(' | '));
    await p.context().close();
  }
  // "Can I go fishing tomorrow?" — 2026-12-06: no longer depends on the wall clock. Both sides of the 15:00 deadline are tested
  // with a fixed Los Cabos time injected per request (x-efc-test-now; honoured only on a local server started with TEST_CLOCK=1,
  // never in production — see testNowFor). Without TEST_CLOCK the check falls back to the real clock, as before.
  const losCabos = (h) => { const d = new Date(Date.now() - 7 * 3600e3); d.setUTCHours(h, 0, 0, 0); return new Date(d.getTime() + 7 * 3600e3).toISOString(); };
  const clockOn = process.env.TEST_CLOCK === '1';
  const cases = clockOn ? [[14, false], [16, true]] : [[null, Number(new Date(Date.now() - 7 * 3600e3).toISOString().slice(11, 13)) >= 15]];
  for (const [h, lateNow] of cases) {
    const p = await page('en-US');
    // own simulated client address: by this point the suite has used up the assist limit of 60 requests/hour for 'local'
    // (a real protection — the chat then falls back to its offline wording, which is what made this check fail after 15:00)
    if (h != null) await p.route('**/api/**', (r) => r.continue({ headers: { ...r.request().headers(), 'x-efc-test-now': losCabos(h), 'cf-connecting-ip': `10.0.15.${h}` } }));
    await open(p);
    const txt = await ask(p, 'Can I go fishing tomorrow?');
    rec('Late/bypass', `"Can I go fishing tomorrow?" (${h != null ? h + ':00 Los Cabos, fixed clock' : (lateNow ? 'after' : 'before') + ' 15:00 Los Cabos, real clock'}) → ${lateNow ? 'bookings for tomorrow closed + next date' : 'normal booking help'}`, lateNow ? /Bookings for tomorrow are now closed\. Our daily booking deadline is 3:00 PM, Los Cabos local time\./.test(txt) : /6 or 8 hours/.test(txt), txt.replace(/\s+/g, ' ').slice(0, 200));
    await p.context().close();
  }
}

// 14 mobile interaction (iPhone & Android sizes)
for (const dev of ['iPhone 13', 'Pixel 7']) {
  const ctx = await b.newContext({ ...devices[dev], locale: 'en-US' }); const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(BASE + '/fishing-boats/23ft-panga');
  // phones: the floating bubble is hidden (owner 2026-11-11); the bottom bar's CHAT WITH US button (former WhatsApp) opens the assistant
  rec('Mobile', `${dev}: bottom bar button says CHAT WITH US, no WhatsApp link`, (await p.locator('.efd-mbar [data-efc-chat-open]').innerText()).trim() === 'CHAT WITH US' && (await p.locator('.efd-mbar a[href*="wa.me"]').count()) === 0);
  await p.tap('.efd-mbar [data-efc-chat-open]'); await p.waitForSelector('#efc-messages .efc-bot');
  const box = await p.locator('#efc-chat-window').boundingBox(); const vw = p.viewportSize().width;
  await p.fill('#efc-input', 'price'); await p.tap('#efc-send'); await p.waitForFunction(() => document.querySelectorAll('#efc-messages .efc-bot').length > 1);
  rec('Mobile', `${dev}: opens, fits screen, send by tap`, box && box.x >= 0 && box.x + box.width <= vw + 1 && /350 USD/.test(await lastBot(p)), JSON.stringify(box));
  await p.tap('#efc-close'); await p.waitForTimeout(200);
  const bookVisible = await p.locator('a[href="/book-now?boat=boat-01"]').first().isVisible(); // BOOK THIS BOAT (open build)
  rec('Mobile', `${dev}: closed chat leaves booking buttons usable`, !(await p.locator('#efc-chat-window').isVisible()) && bookVisible);
  await ctx.close();
}

// 15-16 keyboard, close/reopen, focus
{ const p = await page('en-US');
  await p.focus('#efc-chat-bubble'); await p.keyboard.press('Enter'); await p.waitForSelector('#efc-messages .efc-bot');
  rec('Keyboard', 'Enter on bubble opens, focus in input', (await p.evaluate(() => document.activeElement.id)) === 'efc-input');
  await p.keyboard.type('book'); await p.keyboard.press('Enter'); await p.waitForFunction(() => document.querySelectorAll('#efc-messages .efc-bot').length > 1);
  rec('Keyboard', 'Enter sends', /To book your charter/.test(await lastBot(p)));
  await p.keyboard.press('Escape'); await p.waitForTimeout(100);
  rec('Keyboard', 'Escape closes and returns focus to bubble', !(await p.locator('#efc-chat-window').isVisible()) && (await p.evaluate(() => document.activeElement.id)) === 'efc-chat-bubble');
  await p.click('#efc-chat-bubble');
  rec('Open/close', 'reopen keeps the conversation (no duplicate welcome)', (await p.locator('#efc-messages .efc-bot').count()) === 2);
  const a11y = await p.evaluate(() => ({ close: document.getElementById('efc-close').getAttribute('aria-label'), send: document.getElementById('efc-send').getAttribute('aria-label'), input: document.getElementById('efc-input').getAttribute('aria-label'), dialog: document.getElementById('efc-chat-window').getAttribute('role'), live: document.getElementById('efc-messages').getAttribute('aria-live') }));
  rec('Accessibility', 'labels, dialog role, live region', a11y.close && a11y.send && a11y.input && a11y.dialog === 'dialog' && a11y.live === 'polite', JSON.stringify(a11y));
  await p.goto(BASE + '/fishing-boats'); await p.goBack();
  rec('Navigation', 'browser back works with chat', p.url().endsWith('/fishing-charters'));
  await p.context().close(); }

// 17 runtime errors
rec('Runtime', 'no JavaScript errors during all tests', errors.length === 0, errors.slice(0, 3).join(' | '));
await b.close();
writeFileSync('docs/chat-results.json', JSON.stringify(results, null, 1));
const f = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - f}/${results.length} passed`);
process.exitCode = f ? 1 : 0;
