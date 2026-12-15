// Fort Knox 2026-12-13 — restore an encrypted booking backup (.efcbackup from /booking-admin → "Encrypted backup")
// into an ISOLATED local D1 database, then print a verification summary. Never touches Cloudflare.
// Usage: node scripts/restore-backup.mjs <file.efcbackup> --persist-to /tmp/restore-db   (asks for the passphrase,
//        or reads it from the EFC_BACKUP_PASSPHRASE environment variable). Needs: npx wrangler (local only).
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { webcrypto as crypto } from 'node:crypto';
import readline from 'node:readline/promises';

const file = process.argv[2]; const pi = process.argv.indexOf('--persist-to'); const persist = pi > 0 ? process.argv[pi + 1] : '';
if (!file || !persist) { console.error('Usage: node scripts/restore-backup.mjs <file.efcbackup> --persist-to <dir>'); process.exit(2); }
const env = JSON.parse(readFileSync(file, 'utf8'));
if (env.format !== 'efc-backup-v1') throw new Error('Not an Exotic Fish Cabo backup file');
let pass = process.env.EFC_BACKUP_PASSPHRASE;
if (!pass) { const rl = readline.createInterface({ input: process.stdin, output: process.stdout }); pass = await rl.question('Passphrase: '); rl.close(); }
const ub = (b) => Uint8Array.from(Buffer.from(b, 'base64'));
const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']);
const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: ub(env.kdf.salt), iterations: env.kdf.iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
let plain;
try { plain = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: ub(env.cipher.iv) }, key, ub(env.data)))); }
catch { console.error('Wrong passphrase or damaged file (integrity check failed).'); process.exit(1); }
const q = (v) => v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`;
const lines = ['PRAGMA defer_foreign_keys = true;'];
for (const o of plain.schema.filter((x) => x.type === 'table')) lines.push(o.sql.replace(/^CREATE TABLE /i, 'CREATE TABLE IF NOT EXISTS ') + ';');
for (const [name, t] of Object.entries(plain.tables)) {
  lines.push(`DELETE FROM "${name}";`);
  for (const r of t.rows) lines.push(`INSERT INTO "${name}" (${t.columns.map((c) => `"${c}"`).join(',')}) VALUES (${r.map(q).join(',')});`);
}
for (const o of plain.schema.filter((x) => x.type !== 'table')) lines.push(o.sql.replace(/^CREATE (UNIQUE )?INDEX /i, (m) => m + 'IF NOT EXISTS ') + ';');
const sqlFile = join(mkdtempSync(join(tmpdir(), 'efc-restore-')), 'restore.sql'); writeFileSync(sqlFile, lines.join('\n'));
execFileSync('npx', ['wrangler', 'd1', 'execute', 'fish-cabo-bookings', '--local', '--persist-to', persist, '--file', sqlFile, '-y'], { stdio: ['ignore', 'ignore', 'inherit'] });
const count = (name) => JSON.parse(execFileSync('npx', ['wrangler', 'd1', 'execute', 'fish-cabo-bookings', '--local', '--persist-to', persist, '--json', '--command', `SELECT COUNT(*) n FROM "${name}"`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))[0].results[0].n;
let ok = true;
for (const [name, t] of Object.entries(plain.tables)) { const n = count(name); if (n !== t.rows.length) ok = false; console.log(`${n === t.rows.length ? 'OK ' : 'BAD'} ${name}: ${n}/${t.rows.length} rows`); }
console.log(ok ? `RESTORE OK — backup of ${plain.createdAt} restored into ${persist}` : 'RESTORE INCOMPLETE');
process.exit(ok ? 0 : 1);
