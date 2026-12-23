// Customer e-mail strings (worker/booking/emails.ts, core.ts, i18n.ts): every literal passed to L('…') or tl(x, '…').
// 1) writes i18n/email-strings.json (English list, part of the translation inventory)
// 2) writes i18n/emails.json { fr: { "<English>": "<translation>" }, … } bundled into the Worker.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { LANGS, keyOf, norm } from './lib.mjs';
const files = ['worker/booking/emails.ts', 'worker/booking/core.ts', 'worker/booking/i18n.ts', 'worker/booking/review.ts'];
const set = new Set();
for (const f of files) {
  const src = readFileSync(f, 'utf8');
  for (const m of src.matchAll(/\b(?:L|tl\([^,()]+,)\s*\(?\s*'((?:[^'\\]|\\.)+)'/g)) set.add(m[1].replace(/\\'/g, "'"));
}
const list = [...set].filter((s) => /\p{L}{2}/u.test(s)).sort();
writeFileSync('i18n/email-strings.json', JSON.stringify(list, null, 1));
const out = {};
for (const L of LANGS) {
  const tr = existsSync(`i18n/${L.code}.json`) ? JSON.parse(readFileSync(`i18n/${L.code}.json`, 'utf8')) : {};
  out[L.code] = {};
  for (const s of list) { const t = tr[keyOf(norm(s))]; if (t) out[L.code][s] = s.match(/^\s*/)[0] + t.trim() + s.match(/\s*$/)[0]; }
}
writeFileSync('i18n/emails.json', JSON.stringify(out));
console.log(`email strings: ${list.length} · ` + LANGS.map((L) => `${L.code} ${Object.keys(out[L.code]).length}`).join(' · '));
