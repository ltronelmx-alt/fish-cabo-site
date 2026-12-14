// Accepts translator outputs into the language file i18n/<lang>.json: every out-*.json of i18n/work/<lang>/ whose
// segments pass the structure check. Keys are content hashes, so obsolete segments are simply never used again.
// Usage: node scripts/i18n/accept.mjs <lang>
import { readFileSync, writeFileSync, existsSync, globSync } from 'node:fs';
import { sameStructure } from './lib.mjs';
const lang = process.argv[2];
const file = `i18n/${lang}.json`;
const tr = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
let added = 0, rejected = 0;
for (const outF of globSync(`i18n/work/${lang}/out-*.json`).filter((f) => !/\.part\d+\.json$/.test(f))) {
  const chunk = JSON.parse(readFileSync(outF.replace('/out-', '/chunk-'), 'utf8'));
  const out = JSON.parse(readFileSync(outF, 'utf8'));
  for (const [k, v] of Object.entries(chunk)) {
    const t = out[k]; if (typeof t !== 'string' || !t.trim()) continue;
    if (v.kind === 'html' && !sameStructure(v.en, t)) { rejected++; continue; }
    if (tr[k] !== t) { tr[k] = t; added++; }
  }
}
writeFileSync(file, JSON.stringify(Object.fromEntries(Object.entries(tr).sort()), null, 0));
console.log(`${lang}: ${Object.keys(tr).length} translations (${added} new/updated, ${rejected} rejected)`);
