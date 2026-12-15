// EXOTIC International (2026-12-13): regenerates i18n/js-strings.json — the English texts that client-side JavaScript
// shows to visitors, translated like the static HTML (i18n/<lang>.json, keyed by keyOf) and injected into each translated
// page as <script id="efc-i18n"> by render.mjs. Sources:
//   1. every literal passed to t('…') / t("…") / t(`…`) (no ${}) in src/**/*.{astro,ts} and public/js/efc-reviews.js;
//   2. every English value of the chat assistant (public/js/efc-chat.js: I18N.en, PRE_LAUNCH.en, WISE_ONLY.en);
//   3. customer-visible messages returned by the Worker to public pages (error: '…', err('…'), *_MSG / *_RULE constants,
//      the chat's live answers L('…')), shown there through t(message). Admin / technical answers are left out.
// Usage: node scripts/i18n/js-strings.mjs
import { readFileSync, writeFileSync, globSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';

const ROOT = new URL('../../', import.meta.url).pathname;
const read = (f) => readFileSync(join(ROOT, f), 'utf8');
const out = new Set();
const add = (s) => { if (typeof s === 'string' && /\p{L}/u.test(s) && s.trim()) out.add(s); };

/** Decode the body of a JS string literal (quote = ' " or `). */
const unquote = (body, quote) => { try { const v = vm.runInNewContext(quote + body + quote); return typeof v === 'string' ? v : null; } catch { return null; } };
const LIT = String.raw`'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|\x60((?:[^\x60\\]|\\.)*)\x60`;
const firstArg = (src, fn) => {
  const re = new RegExp(String.raw`(?<![\w$.])${fn}\(\s*(?:${LIT})`, 'g');
  const found = [];
  for (const m of src.matchAll(re)) {
    const [q, body] = m[1] != null ? ["'", m[1]] : m[2] != null ? ['"', m[2]] : ['`', m[3]];
    if (q === '`' && body.includes('${')) continue;
    const s = unquote(body, q); if (s != null) found.push(s);
  }
  return found;
};

// 1. t('…') in the site's client scripts
const srcFiles = [...globSync('src/**/*.{astro,ts}', { cwd: ROOT }), 'public/js/efc-reviews.js'].sort();
let fromT = 0;
for (const f of srcFiles) for (const s of firstArg(read(f), 't')) { add(s); fromT++; }

// 2. chat assistant: the English dictionaries (evaluated in a sandbox with a minimal DOM; nothing runs on the page)
{
  const code = read('public/js/efc-chat.js');
  const start = code.indexOf('const I18N = {'), end = code.indexOf('// SAFE RENDERING');
  if (start < 0 || end < 0) throw new Error('efc-chat.js: dictionary block not found');
  const block = code.slice(start, end).replace(/^\/\/ =+$/gm, '');
  const values = (o) => { for (const v of Object.values(o || {})) typeof v === 'string' ? add(v) : v && typeof v === 'object' && values(v); };
  for (const [booking, card] of [['open', 'on'], ['open', 'off'], ['closed', 'on']]) {
    const doc = { documentElement: { dataset: { booking, card }, lang: 'en-US' }, getElementById: () => null };
    const r = vm.runInNewContext(`${block}\n;({ en: I18N.en, pre: PRE_LAUNCH.en, wise: WISE_ONLY.en })`, { document: doc, Object, JSON, String });
    values(r.en); values(r.pre); values(r.wise);
  }
}

// 3. Worker messages a customer can see on the public pages (booking page, confirmation, contact form, chat)
{
  const PUBLIC = ['worker/index.ts', 'worker/booking/core.ts', 'worker/booking/util.ts', 'worker/booking/assist.ts'];
  const TECH = /^(Method not allowed|Forbidden|Bad request|Not found|Invalid form|Unknown boat\.?|Booking not found|rate|not configured|bad signature|bad json)$/;
  const consts = {};
  const all = PUBLIC.map(read).join('\n');
  for (const m of all.matchAll(/(?:export )?const ([A-Z][A-Z0-9_]*(?:MSG|RULE)) = '((?:[^'\\\n]|\\.)*)'/g)) consts[m[1]] = unquote(m[2], "'");
  const sentence = (s) => s && !TECH.test(s) && /^[\p{Lu}📝⏱️]/u.test(s) && /\s/.test(s);
  for (const s of Object.values(consts)) if (sentence(s)) add(s);
  for (const f of PUBLIC) {
    const src = read(f);
    // error: '…' / error: `… ${CONST} …` (only constants: the full sentence is known)
    for (const m of src.matchAll(new RegExp(String.raw`\berror: (?:${LIT})`, 'g'))) {
      let [q, body] = m[1] != null ? ["'", m[1]] : m[2] != null ? ['"', m[2]] : ['`', m[3]];
      if (q === '`') { let ok = true; body = body.replace(/\$\{(\w+)\}/g, (x, k) => (k in consts ? consts[k] : ((ok = false), x))); if (!ok) continue; }
      const s = unquote(body, q); if (sentence(s)) add(s);
    }
    for (const s of firstArg(src, 'err')) if (sentence(s)) add(s);
    if (f.endsWith('assist.ts')) for (const s of firstArg(src, 'L')) if (sentence(s)) add(s);
  }
}

const list = [...out].sort((a, b) => a.localeCompare(b, 'en'));
writeFileSync(join(ROOT, 'i18n/js-strings.json'), JSON.stringify(list, null, 2) + '\n');
console.log(`i18n/js-strings.json: ${list.length} strings (${fromT} t() calls in ${srcFiles.length} files, chat dictionary, Worker messages)`);
