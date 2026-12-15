// Merges i18n/work/<lang>/out-<NN>.part*.json into out-<NN>.json (translators write big chunks in several parts).
// Usage: node scripts/i18n/merge-parts.mjs <lang> <NN|legal>
import { readFileSync, writeFileSync, globSync } from 'node:fs';
const [lang, nn] = process.argv.slice(2);
const parts = globSync(`i18n/work/${lang}/out-${nn}.part*.json`).sort();
const out = {};
for (const p of parts) Object.assign(out, JSON.parse(readFileSync(p, 'utf8')));
writeFileSync(`i18n/work/${lang}/out-${nn}.json`, JSON.stringify(out, null, 1));
console.log(`merged ${parts.length} part(s) → ${Object.keys(out).length} keys`);
