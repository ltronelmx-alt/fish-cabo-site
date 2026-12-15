// Splits the MISSING segments of one language into work files for translators (i18n/work/<lang>/chunk-NN.json),
// grouped page by page so each translator sees coherent context. Legal pages get their own chunk (stricter rules).
// Usage: node scripts/i18n/chunks.mjs <lang> [wordsPerChunk=15000]
import { readFileSync, writeFileSync, mkdirSync, existsSync, globSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { collect, parseHtml, SKIP_PAGE } from './lib.mjs';
const lang = process.argv[2]; const per = Number(process.argv[3] || 15000);
const tr = existsSync(`i18n/${lang}.json`) ? JSON.parse(readFileSync(`i18n/${lang}.json`, 'utf8')) : {};
const files = globSync('**/*.html', { cwd: 'dist' }).filter((f) => !SKIP_PAGE(f)).sort();
const LEGAL = /^(terms-conditions|privacy-policy)\.html$/;
const order = []; const seen = new Set(); const legal = new Set(); const pageOf = {};
for (const f of [...files.filter((f) => LEGAL.test(f)), ...files.filter((f) => !LEGAL.test(f))])
  for (const it of collect(parseHtml(readFileSync(join('dist', f), 'utf8')))) {
    if (seen.has(it.key) || tr[it.key]) continue; seen.add(it.key); pageOf[it.key] = f;
    if (LEGAL.test(f)) legal.add(it.key);
    order.push(it);
  }
const words = (t) => (t.replace(/<[^>]+>/g, ' ').match(/[\p{L}\p{N}]+/gu) || []).length;
const dir = `i18n/work/${lang}`; rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
let chunk = {}, w = 0, n = 0; const out = [];
const flush = (name) => { if (Object.keys(chunk).length) { writeFileSync(join(dir, name), JSON.stringify(chunk, null, 1)); out.push(`${name} ${Object.keys(chunk).length} segs ${w} words`); } chunk = {}; w = 0; };
for (const it of order.filter((x) => legal.has(x.key))) { chunk[it.key] = { page: pageOf[it.key], kind: it.kind, en: it.text }; w += words(it.text); }
flush('chunk-legal.json');
for (const it of order.filter((x) => !legal.has(x.key))) {
  chunk[it.key] = { page: pageOf[it.key], kind: it.kind, en: it.text }; w += words(it.text);
  if (w >= per) flush(`chunk-${String(++n).padStart(2, '0')}.json`);
}
flush(`chunk-${String(++n).padStart(2, '0')}.json`);
console.log(out.join('\n'));
