// Production guard (2026-12-19): never publish a legal placeholder such as "[legal name]" or "[address]".
// Runs after the build; fails a production build if any built page still contains one.
// Escape hatch for local test builds only: ALLOW_LEGAL_PLACEHOLDERS=1.
import { readFileSync, globSync } from 'node:fs';
if (process.env.PUBLIC_SITE_ENV === 'production' && process.env.ALLOW_LEGAL_PLACEHOLDERS !== '1') {
  const re = /\[(legal name|address|phone|nombre legal|domicilio|tel[eé]fono|LEGAL NAME|ADDRESS|PHONE)\]/;
  const bad = globSync('dist/**/*.html').filter((f) => re.test(readFileSync(f, 'utf8')));
  if (bad.length) { console.error(`legal-guard: ${bad.length} page(s) contain a legal placeholder, e.g. ${bad.slice(0, 3).join(', ')}. Fill src/data/legal-entity.json first.`); process.exit(1); }
  console.log('legal-guard: no legal placeholder in production pages');
}
