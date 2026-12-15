// Inventory of every English text segment of the built site (dist/), deduplicated.
// Writes i18n/source.json  { key: { text, kind, pages: n, first: "page" } }  and prints the volume per language file.
// Usage: npm run build:prod && node scripts/i18n/extract.mjs [--missing fr]
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { globSync } from 'node:fs';
import { collect, parseHtml, SKIP_PAGE, LANGS } from './lib.mjs';

const DIST = 'dist';
const files = globSync('**/*.html', { cwd: DIST }).filter((f) => !SKIP_PAGE(f)).sort();
const src = {};
let segs = 0;
for (const f of files) {
  const root = parseHtml(readFileSync(join(DIST, f), 'utf8'));
  for (const it of collect(root)) {
    segs++;
    const e = (src[it.key] ||= { text: it.text, kind: it.kind, pages: 0, first: f });
    e.pages++;
  }
}
writeFileSync('i18n/source.json', JSON.stringify(src, null, 0));
const words = (t) => (t.replace(/<[^>]+>/g, ' ').match(/[\p{L}\p{N}]+/gu) || []).length;
const total = Object.values(src).reduce((a, e) => a + words(e.text), 0);
console.log(`pages: ${files.length} · segment occurrences: ${segs} · unique segments: ${Object.keys(src).length} · unique words: ${total}`);
for (const L of LANGS) {
  const f = `i18n/${L.code}.json`; const tr = existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : {};
  const miss = Object.keys(src).filter((k) => !tr[k]);
  console.log(`${L.code}: ${Object.keys(src).length - miss.length}/${Object.keys(src).length} translated · missing words ${miss.reduce((a, k) => a + words(src[k].text), 0)}`);
}
