// Fishing Logs publication lock (scripts/check-reports.mjs) — proves the lock blocks forbidden content and lets clean logs through.
// Offline. Usage: node tests/report-lock.mjs
import { mkdtempSync, writeFileSync, readdirSync, copyFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
const SRC = 'src/content/fishing-reports';
let fails = 0;
const t = (name, ok, info = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? ' — ' + info : ''}`); };
function run(body) {
  const d = mkdtempSync(join(tmpdir(), 'lock-'));
  for (const f of readdirSync(SRC)) copyFileSync(join(SRC, f), join(d, f));
  if (body !== null) writeFileSync(join(d, 'zz-lock-test.md'), `---\ntitle: "Lock test"\ndate: 2099-01-02\ncategory: Fishing Report\n---\n${body}\n`);
  const r = spawnSync('node', ['scripts/check-reports.mjs', d], { encoding: 'utf8' });
  rmSync(d, { recursive: true, force: true });
  return { ok: r.status === 0, out: (r.stdout + r.stderr).replace(/\s+/g, ' ').slice(0, 160) };
}
t('current published logs pass', run(null).ok);
const blocked = {
  'competitor name (Gordo Banks Pangas)': 'We fished next to Gordo Banks Pangas.',
  'competitor domain': 'See gordobankspangas.com.',
  'HTML-entity obfuscation': 'Thanks to G&#111;rdo Banks Pangas.',
  'marketplace name with space': 'Book on Fishing Booker next time.',
  'competitor link': '<a href="https://www.daliken.com">read</a>',
  'other fleet name': 'Fiesta Sportfishing boats were out.',
  'aggregator': 'Also listed on Viator.',
  'unknown external link': 'More at https://www.some-other-charter.com/report',
  'foreign Facebook page': 'Follow https://www.facebook.com/someotherfleet/',
  'captain name': 'Captain Pedro found the fish.',
  'weight not rounded': 'A 152 lb tuna came aboard.',
};
for (const [k, body] of Object.entries(blocked)) { const r = run(body); t(`blocked: ${k}`, !r.ok, r.out); }
const allowed = {
  'zone name Gordo Banks': 'Great day at Gordo Banks and the Iman Bank.',
  'tournament name (event)': 'The Bisbee tournament brought more boats.',
  'own booking link': 'Book at https://fish-cabo.com/book-now today.',
  'own Instagram': 'https://www.instagram.com/exoticfishcabo/',
  'marina map link': 'https://maps.app.goo.gl/d3TAakiLjgiS9kNM7',
};
for (const [k, body] of Object.entries(allowed)) { const r = run(body); t(`allowed: ${k}`, r.ok, r.out); }
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
