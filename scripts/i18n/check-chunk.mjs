// Validates a translator's output file against its chunk: every key translated, HTML structure and links identical,
// placeholders kept, no English left untouched (except names), correct script for zh/hi/ja.
// Usage: node scripts/i18n/check-chunk.mjs <lang> <chunk-file-name>   e.g. fr chunk-03.json
import { readFileSync, existsSync } from 'node:fs';
import { sameStructure } from './lib.mjs';
const [lang, name] = process.argv.slice(2);
const chunk = JSON.parse(readFileSync(`i18n/work/${lang}/${name}`, 'utf8'));
const outF = `i18n/work/${lang}/${name.replace('chunk-', 'out-')}`;
if (!existsSync(outF)) { console.log(`MISSING FILE ${outF}`); process.exit(1); }
const out = JSON.parse(readFileSync(outF, 'utf8'));
const SCRIPT = { zh: /[一-鿿]/, ja: /[぀-ヿ一-鿿]/, hi: /[ऀ-ॿ]/ };
const problems = [];
for (const [k, v] of Object.entries(chunk)) {
  const t = out[k];
  if (typeof t !== 'string' || !t.trim()) { problems.push(`${k}: missing`); continue; }
  if (v.kind === 'html' && !sameStructure(v.en, t)) problems.push(`${k}: HTML tags/links differ`);
  for (const ph of v.en.match(/\{[a-z_]+\}/g) || []) if (!t.includes(ph)) problems.push(`${k}: placeholder ${ph} lost`);
  const plain = (s) => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  // left in Latin script: a problem only for real sentences (2+ lowercase words); names/brands may stay as they are
  if (SCRIPT[lang] && (plain(v.en).match(/\b[a-z]{3,}\b/g) || []).length >= 2 && !SCRIPT[lang].test(plain(t)) && plain(t) === plain(v.en)) problems.push(`${k}: not translated`);
  // identical to English is allowed (addresses, proper names, product names): never add words to make it different
  if (!SCRIPT[lang] && plain(t) === plain(v.en) && plain(v.en).split(' ').length > 6) console.log(`note ${k}: identical to English — fine if it is a name/address`);
}
const extra = Object.keys(out).filter((k) => !(k in chunk) && !k.startsWith('__'));
if (extra.length) problems.push(`unknown keys: ${extra.slice(0, 5).join(', ')}`);
console.log(problems.length ? `${problems.length} PROBLEM(S)\n` + problems.slice(0, 60).join('\n') : `OK ${Object.keys(chunk).length} segments`);
process.exit(problems.length ? 1 : 0);
