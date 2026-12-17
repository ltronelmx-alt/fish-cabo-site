// Fishing Logs (Claude, 2026-12-17): writes i18n/work/<lang>/chunk-01.json with every segment still missing in that
// language, read from the PRE em-dash-clean build (run: PUBLIC_SITE_ENV=production npx astro build && PUBLIC_SITE_ENV=production
// node scripts/postbuild.mjs, then this script). Translate into out-01.json, then node scripts/i18n/accept.mjs <lang>.
import { readFileSync, writeFileSync, mkdirSync, rmSync, globSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { collect, parseHtml, SKIP_PAGE, LANGS } from './lib.mjs';
const files = globSync('**/*.html', { cwd: 'dist' }).filter((f) => !SKIP_PAGE(f)).sort();
for (const L of LANGS) {
  const tr = JSON.parse(readFileSync(`i18n/${L.code}.json`, 'utf8'));
  const chunk = {};
  for (const f of files) for (const it of collect(parseHtml(readFileSync(join('dist', f), 'utf8'))))
    if (!tr[it.key] && !chunk[it.key]) chunk[it.key] = { page: f, kind: it.kind, en: it.text };
  const dir = `i18n/work/${L.code}`; rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'chunk-01.json'), JSON.stringify(chunk, null, 1));
  console.log(L.code, Object.keys(chunk).length);
}
