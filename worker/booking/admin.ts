// Owner dashboard API (/booking-admin — separate from Sveltia CMS at /admin/). Password = Cloudflare secret ADMIN_PASSWORD (set by the owner, never in code).
// Session: signed HttpOnly cookie (Secure, SameSite=Strict, 12 h). POSTs also require same Origin + a custom header (CSRF).
// Every change is written to audit_log. An override never confirms a booking by itself: payment must still be verified.
import { getSettings, paypalSchemaReady } from './schema';
import { paypalMode, paypalPaymentsOn } from './paypal';
import { gcalStatus } from './gcal';
import { get2fa, enabled as twoFaOn, epochOf, setup2fa, enable2fa, verifyLogin, disable2fa, status2fa } from './totp';
import { paypalEnabled } from './envmode';
import { json, nowIso, newId, newRef, newToken, hmacHex, sha256Hex, safeEqual, rateLimit, isDate, localToday, addDays, cutoffPassed } from './util';
/** Owner rule 2026-12-01: no manual last-minute booking either — the 15:00-day-before deadline applies in /booking-admin too. */
const ADMIN_CUTOFF = 'Booking deadline passed: bookings close at 3:00 PM (Los Cabos time) the day before the trip — no manual last-minute booking (owner rule 2026-12-01).';
import { db, boats, audit, loadRes, runSweep, cron, isProductionEnv, isStagingEnv, adminUrl, bookingOpen, cardPaymentsOn, cardEnabled, stripeMode as stripeModeOf, notifyConfirmed, sendLogged, sendOnce, findOptions, parseSel, chargeCents, dayStates, priceOf, durationsOf, BOOKED_MSG, policyOf, type BEnv, type Boat } from './core';
import * as M from './emails';
import { consentInsert, consentPaid, consentOf } from './consent';
import type { Res } from './emails';
import { ADMIN_HTML } from './admin-page';
import { ownerAlertMode, ntfyPush, ownerAlertDiag, type AlertEnv } from './owner-alert';
import { quotaSnapshot } from '../quota-watch';

const COOKIE = 'efc_admin';
const TTL = 12 * 3600;
const STATUSES = ['DRAFT', 'HELD', 'AWAITING_PAYMENT', 'AWAITING_PAYMENT_VERIFICATION', 'CONFIRMED', 'CANCELED', 'EXPIRED', 'PAYMENT_EXCEPTION', 'REFUND_PENDING', 'REFUNDED'];
const SETTING_RANGES: Record<string, [number, number]> = {
  departure_hour_local: [0, 23], departure_minute_local: [0, 59], booking_window_days: [7, 730], card_provision_pct: [0, 20],
  stripe_hold_minutes: [31, 120], wise_hold_hours: [1, 168], override_hold_hours: [1, 336],
};

// session key = password + 2FA epoch + session generation: enabling/disabling 2FA, changing the password or SIGNING OUT
// (Fort Knox 2026-12-13: the generation is bumped on logout) signs every open session out — a copied cookie dies with logout.
async function sessionGen(d: D1Database) { return (await d.prepare(`SELECT v FROM meta WHERE k = 'admin_session_gen'`).first<{ v: string }>())?.v || '0'; }
async function bumpSessionGen(d: D1Database) { await d.prepare(`INSERT INTO meta (k, v) VALUES ('admin_session_gen', ?1) ON CONFLICT(k) DO UPDATE SET v = ?1`).bind(String(Date.now())).run(); }
const key = async (env: BEnv, d: D1Database) => sha256Hex(`${env.ADMIN_PASSWORD}|efc-admin-session-v2|${epochOf(await get2fa(d))}|${await sessionGen(d)}`);
const isProd = (env: BEnv) => (env as { SITE_ENV?: string }).SITE_ENV === 'production';
// Emergency bypass (Cloudflare variable). Fort Knox 2026-12-13: NEVER honoured in production — 2FA is mandatory there;
// the recovery codes are the way back in if the phone is lost.
const twoFaBypassed = (env: BEnv) => !isProd(env) && (env as { ADMIN_2FA_DISABLED?: string }).ADMIN_2FA_DISABLED === 'yes';
// Fort Knox 2026-12-13: distributed password guessing. Failures from ALL addresses are counted together; past the cap,
// logins pause for everyone for the rest of the window and the owner gets one alert email per hour. With 2FA mandatory in
// production, a password alone never opens the dashboard.
const GLOBAL_FAIL_MAX = 40, GLOBAL_WINDOW = 900;
async function globalFails(d: D1Database) {
  const now = Math.floor(Date.now() / 1000);
  const r = await d.prepare(`SELECT n, window_start FROM rate_limits WHERE k = 'loginfail:global'`).first<{ n: number; window_start: number }>();
  return r && r.window_start > now - GLOBAL_WINDOW ? r.n : 0;
}
async function noteGlobalFail(env: BEnv, d: D1Database) {
  await rateLimit(d, 'loginfail:global', GLOBAL_FAIL_MAX, GLOBAL_WINDOW);
  if ((await globalFails(d)) >= GLOBAL_FAIL_MAX && env.CONTACT_TO && (await rateLimit(d, 'loginfail:alert', 1, 3600))) {
    const text = `Security alert: ${GLOBAL_FAIL_MAX} or more wrong passwords were tried on the booking dashboard in the last 15 minutes, from several addresses. Sign-in is paused for 15 minutes. Two-factor authentication still protects the dashboard. No action is needed unless this keeps happening.`;
    await sendLogged(env, d, null, 'owner_login_alert', env.CONTACT_TO, { subject: '⚠️ Booking dashboard — many failed sign-ins', text, html: `<p>${text}</p>` });
  }
}
async function sessionOk(request: Request, env: BEnv, d: D1Database) {
  if (!env.ADMIN_PASSWORD) return false;
  const c = (request.headers.get('cookie') || '').split(/;\s*/).find((x) => x.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1) || '';
  const [exp, sig] = c.split('.');
  if (!exp || !sig || Number(exp) < Date.now() / 1000) return false;
  return safeEqual(sig, await hmacHex(await key(env, d), `admin|${exp}`));
}
const secure = (request: Request) => (new URL(request.url).protocol === 'https:' ? '; Secure' : '');

const PAGE_HEADERS = {
  'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow',
  'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff', 'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'content-security-policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'",
};

// Fort Knox 2026-12-13: no 'unsafe-inline' for scripts — the single inline script of the dashboard is allowed by its hash.
let scriptHash: Promise<string> | null = null;
const inlineScriptHash = () => scriptHash ??= (async () => {
  const src = (ADMIN_HTML.match(/<script>([\s\S]*?)<\/script>/) || [])[1] || '';
  const dg = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(src)));
  return `'sha256-${btoa(String.fromCharCode(...dg))}'`;
})();

export async function adminPage(request: Request, env: BEnv) {
  if (!env.ADMIN_PASSWORD) return new Response('Booking dashboard not configured yet (ADMIN_PASSWORD secret missing).', { status: 503, headers: { 'x-robots-tag': 'noindex, nofollow', 'cache-control': 'no-store' } });
  const csp = PAGE_HEADERS['content-security-policy'].replace("script-src 'self' 'unsafe-inline'", `script-src 'self' ${await inlineScriptHash()}`);
  return new Response(ADMIN_HTML, { headers: { ...PAGE_HEADERS, 'content-security-policy': csp, 'strict-transport-security': 'max-age=31536000; includeSubDomains' } });
}

export async function adminApi(request: Request, env: BEnv): Promise<Response> {
  const u = new URL(request.url);
  const path = u.pathname.replace('/api/admin/', '');
  if (!env.ADMIN_PASSWORD) return json({ ok: false, error: 'not configured' }, 503);
  if (request.method === 'POST') {
    const o = request.headers.get('origin');
    if (!o || new URL(o).host !== u.host || request.headers.get('x-efc-admin') !== '1') return json({ ok: false, error: 'Forbidden' }, 403);
  }
  const d = await db(env);
  if (path === 'login' && request.method === 'POST') {
    const ip = request.headers.get('cf-connecting-ip') || 'local';
    if (!(await rateLimit(d, `login:${ip}`, 8, 900))) return json({ ok: false, error: 'Too many attempts. Wait 15 minutes.' }, 429);
    if ((await globalFails(d)) >= GLOBAL_FAIL_MAX) return json({ ok: false, error: 'Too many attempts. Wait 15 minutes.' }, 429);
    const { password = '', code = '' } = (await request.json().catch(() => ({}))) as { password?: string; code?: string };
    const good = safeEqual(await sha256Hex(String(password)), await sha256Hex(env.ADMIN_PASSWORD));
    const ipm = ip.replace(/\d+$/, 'x');
    if (!good) { await audit(d, 'admin', 'login_failed', null, { ip: ipm }).run(); await noteGlobalFail(env, d); return json({ ok: false, error: 'Wrong password' }, 401); }
    // second factor (Google Authenticator) once the owner has enabled it
    if (twoFaOn(await get2fa(d)) && !twoFaBypassed(env)) {
      if (!String(code).trim()) return json({ ok: false, need2fa: true, error: 'Enter the 6-digit code from Google Authenticator.' }, 401);
      const v = await verifyLogin(d, String(code));
      if (!v.ok) { await audit(d, 'admin', 'login_2fa_failed', null, { ip: ipm }).run(); await noteGlobalFail(env, d); return json({ ok: false, need2fa: true, error: 'Wrong or already used code. Wait for the next code and try again.' }, 401); }
      await audit(d, 'admin', 'login', null, { ip: ipm, factor: v.via, ...(v.via === 'recovery' ? { recoveryLeft: v.recoveryLeft } : {}) }).run();
    } else await audit(d, 'admin', twoFaBypassed(env) ? 'login_2fa_bypassed' : 'login', null, { ip: ipm }).run();
    const exp = Math.floor(Date.now() / 1000) + TTL;
    return json({ ok: true }, 200, { 'set-cookie': `${COOKIE}=${exp}.${await hmacHex(await key(env, d), `admin|${exp}`)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${TTL}${secure(request)}` });
  }
  if (!(await sessionOk(request, env, d))) return json({ ok: false, error: 'Not signed in' }, 401);
  if (path === 'logout') {
    // Fort Knox 2026-12-13: POST only (CSRF-checked above) and server-side revocation of every open session
    if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);
    await bumpSessionGen(d);
    await audit(d, 'admin', 'logout', null).run();
    return json({ ok: true }, 200, { 'set-cookie': `${COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure(request)}` });
  }
  // Fort Knox 2026-12-13: in production, 2FA is mandatory. Until it is on, a session can only set it up.
  if (isProd(env) && !twoFaOn(await get2fa(d)) && !['2fa-status', '2fa-setup', '2fa-enable'].includes(path))
    return json({ ok: false, need2faSetup: true, error: 'Two-factor authentication is required. Set it up in Settings first.' }, 403);
  await runSweep(d);

  if (path === 'overview' && request.method === 'GET') {
    const s = await getSettings(d);
    return json({ ok: true, today: localToday(), settings: s, boats: await boats(d), statuses: STATUSES });
  }
  if (path === 'bookings' && request.method === 'GET') {
    const where: string[] = [], args: unknown[] = [];
    const st = u.searchParams.get('status'); if (st && STATUSES.includes(st)) { where.push('r.status = ?'); args.push(st); }
    const boat = u.searchParams.get('boat'); if (boat) { where.push('r.boat_id = ?'); args.push(boat); }
    const from = u.searchParams.get('from'); if (from && isDate(from)) { where.push('r.date >= ?'); args.push(from); }
    const to = u.searchParams.get('to'); if (to && isDate(to)) { where.push('r.date <= ?'); args.push(to); }
    const q = (u.searchParams.get('q') || '').trim(); if (q) { where.push(`(r.ref LIKE ?1x OR r.email LIKE ?1x OR r.last_name LIKE ?1x OR r.first_name LIKE ?1x OR r.phone LIKE ?1x)`.replaceAll('?1x', '?')); for (let i = 0; i < 5; i++) args.push(`%${q}%`); }
    const { results } = await d.prepare(`SELECT r.id, r.ref, r.boat_id, b.name boat_name, b.number boat_number, r.date, r.hours, r.slot, r.status, r.payment_method, r.total_usd, r.deposit_usd,
        r.charge_cents, r.first_name, r.last_name, r.email, r.phone, r.people, r.source, r.is_test, r.hold_expires_at, r.created_at
      FROM reservations r JOIN boats b ON b.id = r.boat_id ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY r.date DESC, r.created_at DESC LIMIT 500`).bind(...args).all();
    return json({ ok: true, bookings: results });
  }
  if (path === 'booking' && request.method === 'GET') {
    const r = await loadRes(d, 'r.id = ?', u.searchParams.get('id'));
    if (!r) return json({ ok: false, error: 'Not found' }, 404);
    const [a, e, p, bp, ev] = await Promise.all([
      d.prepare(`SELECT at, actor, action, details FROM audit_log WHERE reservation_id = ? ORDER BY id`).bind(r.id).all(),
      d.prepare(`SELECT kind, recipient, subject, status, at, body FROM email_log WHERE reservation_id = ? ORDER BY id`).bind(r.id).all(),
      d.prepare(`SELECT provider, amount_cents, currency, status, external_id, created_at FROM payments WHERE reservation_id = ? ORDER BY id`).bind(r.id).all(),
      policyOf(d, r.id), // balance payment policy acceptance (owner 2026-12-14) — read-only, never backfilled
      consentOf(d, r.id), // booking evidence (2026-12-19) — read-only here, never backfilled
    ]);
    const { token, ...safe } = r; void token;
    // the owner's official confirmation, pre-filled for copy/paste (never sent automatically)
    const official = r.status === 'CONFIRMED' ? M.customerConfirmed(r) : null;
    return json({ ok: true, booking: safe, audit: a.results, emails: e.results, payments: p.results,
      evidence: ev ?? null,
      balancePolicy: bp ? { acceptedAt: bp.accepted_at, lang: bp.lang, version: bp.clause_version, textSha256: bp.text_sha256, via: bp.via } : null, official: official && { subject: official.subject.replace(/^\[TEST\] /, ''), text: official.text } });
  }
  // "Needs action" (2026-11-27): one short list built from the real statuses and the email log — each line opens the booking.
  if (path === 'todo' && request.method === 'GET') {
    await runSweep(d);
    const today = localToday(), soon = addDays(today, 3);
    const items: { id: string; ref: string; date: string; boat: number; status: string; test: number; why: string; due: string | null; kind: string }[] = [];
    const row = (r: any, why: string, kind: string, due: string | null = null) => items.push({ id: r.id, ref: r.ref, date: r.date, boat: r.boat_number, status: r.status, test: r.is_test, why, due, kind });
    const base = `SELECT r.id, r.ref, r.date, r.status, r.is_test, r.hold_expires_at, r.email, r.customer_notified_at, r.owner_notified_at, r.payment_method, b.number boat_number FROM reservations r JOIN boats b ON b.id = r.boat_id`;
    const [wise, exc, refund, soonRes, mails] = await Promise.all([
      d.prepare(`${base} WHERE r.status = 'AWAITING_PAYMENT_VERIFICATION' AND r.holds_slot = 1 ORDER BY r.hold_expires_at`).all<any>(),
      d.prepare(`${base} WHERE r.status = 'PAYMENT_EXCEPTION' ORDER BY r.date`).all<any>(),
      d.prepare(`${base} WHERE r.status = 'REFUND_PENDING' ORDER BY r.date`).all<any>(),
      d.prepare(`${base} WHERE r.date BETWEEN ? AND ? AND (r.status IN ('HELD','AWAITING_PAYMENT') OR (r.status = 'CONFIRMED' AND (r.customer_notified_at IS NULL OR trim(coalesce(r.email,'')) = ''))) ORDER BY r.date`).bind(today, soon).all<any>(),
      // last attempt of each (booking, email kind) that ended in failure, with no later success for the same kind
      d.prepare(`SELECT e.reservation_id id, e.kind, e.status, e.at FROM email_log e
                 WHERE e.id IN (SELECT MAX(id) FROM email_log WHERE reservation_id IS NOT NULL GROUP BY reservation_id, kind)
                   AND (e.status LIKE 'failed%' OR e.status LIKE 'rejected%')
                   AND NOT EXISTS (SELECT 1 FROM email_log x WHERE x.reservation_id = e.reservation_id AND x.id > e.id
                                   AND x.kind IN (e.kind, e.kind || '_resend') AND x.status IN ('sent', 'dry_run'))`).all<any>(),
    ]);
    for (const r of wise.results) row(r, 'Wise deposit to verify', 'wise', r.hold_expires_at);
    for (const r of exc.results) row(r, 'Payment received but booking NOT confirmed — check it', 'exception');
    for (const r of refund.results) row(r, 'Refund to process', 'refund');
    for (const r of soonRes.results) row(r, r.status === 'CONFIRMED' ? (String(r.email || '').trim() ? 'Trip within 3 days — deposit receipt not sent to the customer' : 'Trip within 3 days — no customer email on file') : 'Trip within 3 days — deposit not paid yet', 'soon', r.hold_expires_at);
    if (mails.results.length) {
      const ids: string[] = [...new Set((mails.results as any[]).map((m) => String(m.id)))];
      const info = new Map<string, any>();
      for (const id of ids) { const r = await d.prepare(`${base} WHERE r.id = ?`).bind(id).first<any>(); if (r) info.set(id, r); }
      for (const m of mails.results) { const r = info.get(m.id); if (r && !['CANCELED', 'EXPIRED', 'REFUNDED'].includes(r.status)) row(r, `${m.kind.startsWith('owner') ? 'Owner' : 'Customer'} email failed (${m.kind}, ${m.status})`, 'email', m.at); }
    }
    const rank: Record<string, number> = { exception: 0, email: 1, wise: 2, soon: 3, refund: 4 };
    items.sort((a, b) => (rank[a.kind] - rank[b.kind]) || String(a.due || a.date).localeCompare(String(b.due || b.date)));
    return json({ ok: true, today, items });
  }
  // Team link tool (2026-11-27): same engine as /book-now and the site assistant (findOptions). Returns ready-to-send /book-now links.
  if (path === 'find' && request.method === 'GET') {
    const { sel, errors } = parseSel({ date: u.searchParams.get('date'), hours: u.searchParams.get('hours'), people: u.searchParams.get('people'), boat: u.searchParams.get('boat') });
    if (!sel.date) errors.push({ code: 'DATE', field: 'date', error: 'Choose a date.' });
    if (!sel.hours) errors.push({ code: 'DURATION', field: 'hours', error: 'Choose 6 or 8 hours.' });
    if (errors.length) return json({ ok: false, error: errors.map((e) => e.error).join(' ') }, 400);
    const o = await findOptions(d, { date: sel.date!, hours: sel.hours!, people: sel.people ?? null, boat: sel.boat ?? null });
    const link = (boat: string, date = sel.date!) => `${u.origin}/book-now?` + new URLSearchParams({ boat, date, hours: String(sel.hours), ...(sel.people ? { people: String(sel.people) } : {}) });
    return json({ ok: true, ...o, links: Object.fromEntries(o.boats.map((b) => [b.id, link(b.id)])),
      dateLinks: o.nextDatesFor ? Object.fromEntries(o.nextDates.map((x) => [x, link(o.nextDatesFor!, x)])) : {} });
  }
  if (path === 'calendar' && request.method === 'GET') {
    const month = u.searchParams.get('month') || localToday().slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(month)) return json({ ok: false }, 400);
    const from = `${month}-01`, to = addDays(new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 1)).toISOString().slice(0, 10), -1);
    const list = await boats(d);
    const [res, blocks] = await Promise.all([
      d.prepare(`SELECT id, ref, boat_id, date, slot, status, hours, first_name, last_name FROM reservations WHERE date BETWEEN ? AND ? AND (holds_slot = 1 OR status = 'PAYMENT_EXCEPTION')`).bind(from, to).all(),
      d.prepare(`SELECT boat_id, date, reason FROM blocked_dates WHERE date BETWEEN ? AND ?`).bind(from, to).all(),
    ]);
    const states: Record<string, unknown> = {};
    for (const b of list) states[b.id] = await dayStates(d, b.id, from, to);
    return json({ ok: true, month, from, to, boats: list.map((b) => ({ id: b.id, number: b.number, name: b.name })), reservations: res.results, blocks: blocks.results, states });
  }
  if (path === 'clients' && request.method === 'GET') {
    // Private contact list (owner, 2026-11-08): ONLY name + email, one line per email address (case-insensitive).
    // Built from the bookings themselves (no separate table to keep in sync); the most recent NON-EMPTY name wins.
    const { results } = await d.prepare(`SELECT lower(trim(email)) e, trim(first_name || ' ' || last_name) n, created_at FROM reservations WHERE trim(email) <> '' ORDER BY created_at DESC`).all<{ e: string; n: string }>();
    const by = new Map<string, string>();
    for (const r of results) if (!by.has(r.e) || (!by.get(r.e) && r.n)) by.set(r.e, r.n);
    const clients = [...by].map(([email, name]) => ({ name, email })).sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email));
    return json({ ok: true, clients });
  }
  if (path === 'audit' && request.method === 'GET') {
    const { results } = await d.prepare(`SELECT a.at, a.actor, a.action, a.details, r.ref FROM audit_log a LEFT JOIN reservations r ON r.id = a.reservation_id ORDER BY a.id DESC LIMIT 300`).all();
    return json({ ok: true, audit: results });
  }
  // Fort Knox 2026-12-13: complete ENCRYPTED backup of the booking database, downloaded by the owner only (session + 2FA
  // in production). AES-256-GCM, key derived from the owner's passphrase (PBKDF2-SHA-256, 100 000 iterations — the
  // Workers maximum). The passphrase is never stored or logged; without it the file is unreadable. Restore (isolated):
  // node scripts/restore-backup.mjs <file> --persist-to <dir>   (see docs/fort-knox/BACKUP-RESTORE.md)
  if (path === 'backup' && request.method === 'POST') {
    const pass = String(((await request.clone().json().catch(() => ({}))) as { passphrase?: unknown }).passphrase || '');
    if (pass.length < 12) return json({ ok: false, error: 'Choose a passphrase of at least 12 characters (keep it in your password manager).' }, 400);
    if (!(await rateLimit(d, 'admin:backup', 10, 3600))) return json({ ok: false, error: 'Too many backups. Try again later.' }, 429);
    const { results: tbls } = await d.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name NOT LIKE 'd1_%' ORDER BY name`).all<{ name: string }>();
    const tables: Record<string, { columns: string[]; rows: unknown[][] }> = {};
    for (const { name } of tbls) {
      if (!/^[a-z0-9_]+$/i.test(name)) continue;
      const r = await d.prepare(`SELECT * FROM "${name}"`).raw({ columnNames: true }) as unknown[][];
      const [columns, ...rows] = r as [string[], ...unknown[][]];
      tables[name] = { columns: columns || [], rows };
    }
    const schema = (await d.prepare(`SELECT type, name, sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name NOT LIKE 'd1_%' ORDER BY CASE type WHEN 'table' THEN 0 ELSE 1 END, name`).all()).results;
    const plain = new TextEncoder().encode(JSON.stringify({ app: 'fish-cabo-bookings', createdAt: nowIso(), schema, tables }));
    const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']);
    const k = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 100000 }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, plain));
    const b64 = (u: Uint8Array) => { let x = ''; for (let i = 0; i < u.length; i += 0x8000) x += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(x); };
    await audit(d, 'admin', 'backup_exported', null, { tables: Object.keys(tables).length, rows: Object.values(tables).reduce((a, t) => a + t.rows.length, 0) }).run();
    return new Response(JSON.stringify({ format: 'efc-backup-v1', kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: 100000, salt: b64(salt) }, cipher: { name: 'AES-GCM', iv: b64(iv) }, data: b64(ct) }), {
      headers: { 'content-type': 'application/octet-stream', 'content-disposition': `attachment; filename="fish-cabo-bookings-${localToday()}.efcbackup"`, 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
  }
  if (path === 'export.csv' && request.method === 'GET') {
    const { results } = await d.prepare(`SELECT r.ref, b.number boat_number, b.name boat, r.date, r.hours, r.slot, r.status, r.payment_method, r.total_usd, r.deposit_usd, r.balance_usd,
        printf('%.2f', r.charge_cents / 100.0) charged_usd, r.first_name, r.last_name, r.email, r.phone, r.people, r.message, r.source, r.is_test, r.created_at, r.updated_at, r.admin_note,
        c.via evidence_via, c.stage evidence_stage, c.presented_lang evidence_presented_lang, c.terms_version evidence_terms_version, c.terms_sha256 evidence_terms_sha256,
        c.privacy_version evidence_privacy_version, c.privacy_sha256 evidence_privacy_sha256, c.acceptance_line_version evidence_acceptance_line_version,
        c.acceptance_line_sha256 evidence_acceptance_line_sha256, c.balance_clause_sha256_presented evidence_balance_clause_sha256, c.payment_initiated_at evidence_payment_initiated_at,
        c.payment_verified_at evidence_payment_verified_at, c.payment_verified_by evidence_payment_verified_by, c.accepted_at evidence_accepted_at, c.confirmed_at evidence_confirmed_at, c.operator_ref
      FROM reservations r JOIN boats b ON b.id = r.boat_id LEFT JOIN booking_consents c ON c.reservation_id = r.id ORDER BY r.date, b.number`).all<Record<string, unknown>>();
    const cols = ['ref', 'boat_number', 'boat', 'date', 'hours', 'slot', 'status', 'payment_method', 'total_usd', 'deposit_usd', 'balance_usd', 'charged_usd', 'first_name', 'last_name', 'email', 'phone', 'people', 'message', 'source', 'is_test', 'created_at', 'updated_at', 'admin_note',
      // booking evidence (2026-12-19; empty for older bookings, never backfilled)
      'evidence_via', 'evidence_stage', 'evidence_presented_lang', 'evidence_terms_version', 'evidence_terms_sha256', 'evidence_privacy_version', 'evidence_privacy_sha256',
      'evidence_acceptance_line_version', 'evidence_acceptance_line_sha256', 'evidence_balance_clause_sha256', 'evidence_payment_initiated_at', 'evidence_payment_verified_at',
      'evidence_payment_verified_by', 'evidence_accepted_at', 'evidence_confirmed_at', 'operator_ref'];
    // leading = + - @ neutralised (CSV formula injection)
    const cell = (v: unknown) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return `"${s.replace(/"/g, '""')}"`; };
    const csv = [cols.join(','), ...results.map((r) => cols.map((c) => cell(r[c])).join(','))].join('\r\n');
    await audit(d, 'admin', 'export_csv', null, { rows: results.length }).run();
    return new Response('﻿' + csv, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="bookings-${localToday()}.csv"`, 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
  }
  if (path === '2fa-status' && request.method === 'GET') return json({ ok: true, ...(await status2fa(d)), emergencyBypass: twoFaBypassed(env) });
  if (path === 'readiness' && request.method === 'GET') {
    // LAUNCH READINESS (owner, 2026-11-09): admin session only, available in production. Says what is configured and
    // whether it works — NEVER a secret value (only key types, the last 4 characters of the Stripe account id, counts).
    // Read-only: no email, no payment; the Stripe calls are GET /v1/account and GET /v1/webhook_endpoints.
    return json({ ok: true, readiness: await readiness(env, d, u) });
  }
  // Cloudflare free-quota snapshot (read-only; written by the hourly job, worker/quota-watch.ts). Admin session only.
  if (path === 'quota' && request.method === 'GET') return json({ ok: true, snapshot: await quotaSnapshot(d) });
  if (request.method !== 'POST') return json({ ok: false, error: 'Not found' }, 404);
  const body = (await request.json().catch(() => ({}))) as Record<string, any>;

  // two-factor authentication (Google Authenticator)
  if (path === '2fa-setup') {
    if (twoFaOn(await get2fa(d))) return json({ ok: false, error: 'Two-factor authentication is already on. Disable it first to change phone.' }, 409);
    await audit(d, 'admin', '2fa_setup_started', null).run();
    return json({ ok: true, ...(await setup2fa(d)) });
  }
  if (path === '2fa-enable') {
    const r = await enable2fa(d, String(body.code || ''));
    if (r.ok) await audit(d, 'admin', '2fa_enabled', null).run();
    return json(r, r.ok ? 200 : 400);
  }
  if (path === '2fa-disable') {
    const st = await get2fa(d);
    if (!twoFaOn(st)) return json({ ok: true });
    if (!twoFaBypassed(env) && !(await verifyLogin(d, String(body.code || ''))).ok) return json({ ok: false, error: 'Enter a current code from Google Authenticator (or a recovery code) to disable it.' }, 400);
    await disable2fa(d);
    await audit(d, 'admin', '2fa_disabled', null, { emergency: twoFaBypassed(env) }).run();
    return json({ ok: true });
  }
  if (path === 'run-hourly-job') {
    // STAGING ONLY (owner request 2026-11-09): run the existing hourly job on demand, because crons never run on
    // Cloudflare Previews. Same code as the cron; deadlines and one-time claims apply. Does not exist on fish-cabo.com.
    if (isProductionEnv(env, u)) return json({ ok: false, error: 'Not found' }, 404);
    if (request.method !== 'POST') return json({ ok: false, error: 'POST only' }, 405);
    const summary = await cron(env);
    await audit(d, 'admin', 'hourly_job_run_manually', null, { ...summary, host: u.hostname }).run();
    return json({ ok: true, summary });
  }
  if (path === 'action') return action(request, env, d, body);
  if (path === 'second-trip') return secondTrip(request, env, d, body);
  if (path === 'phone-booking') return phoneBooking(request, env, d, body);
  if (path === 'test-alert') {
    // Owner-triggered REAL reception test (2026-12-01): one email to CONTACT_TO through the same Resend path as the booking
    // notices + one phone push (ntfy) through the same provider. No booking is created, changed or charged.
    const urgent = !!body.urgent, at = new Date().toISOString();
    const subject = `${urgent ? 'URGENT — ' : ''}TEST — owner notifications (${at.slice(0, 16).replace('T', ' ')} UTC)`;
    const text = `This is a TEST sent from /booking-admin to check that owner notifications really arrive.\nNo booking was created and nothing was charged.\n\nIf you receive this email, booking emails use the same path.`;
    const email = env.CONTACT_TO ? await sendLogged(env, d, null, 'owner_test_email', env.CONTACT_TO, { subject, text, html: `<p>${text.replace(/\n/g, '<br>')}</p>` }) : false;
    const mode = ownerAlertMode(env as AlertEnv);
    const push = mode === 'ntfy' ? await ntfyPush(env as AlertEnv, {
      title: urgent ? 'TEST - URGENT - BOOKING FOR TOMORROW 6:30 AM' : 'TEST - New confirmed booking',
      body: `TEST from /booking-admin (${at}). No booking was created. If your phone rang, real booking alerts will ring the same way.`,
      urgent,
    }) : { ok: false, status: 0 };
    await audit(d, 'admin', 'test_owner_notifications', null, { urgent, email, push, mode }).run();
    return json({ ok: email && push.ok, email: { ok: email, to: env.CONTACT_TO || null, dryRun: !env.RESEND_API_KEY }, push: { ...push, mode, diag: ownerAlertDiag(env as AlertEnv) } });
  }
  if (path === 'block') {
    const boat = String(body.boat || ''), date = String(body.date || ''), on = !!body.block;
    if (!(boat === '*' || /^boat-\d{2}$/.test(boat)) || !isDate(date)) return json({ ok: false, error: 'Bad request' }, 400);
    await d.batch([
      on ? d.prepare(`INSERT OR REPLACE INTO blocked_dates (boat_id, date, reason, created_at) VALUES (?, ?, ?, ?)`).bind(boat, date, String(body.reason || '').slice(0, 200), nowIso())
         : d.prepare(`DELETE FROM blocked_dates WHERE boat_id = ? AND date = ?`).bind(boat, date),
      audit(d, 'admin', on ? 'block_date' : 'unblock_date', null, { boat, date, reason: body.reason || null }),
    ]);
    const existing = await d.prepare(`SELECT COUNT(*) n FROM reservations WHERE date = ? AND holds_slot = 1 AND (boat_id = ? OR ? = '*')`).bind(date, boat, boat).first<{ n: number }>();
    return json({ ok: true, warning: on && existing?.n ? `${existing.n} existing booking(s) on that date are NOT canceled automatically.` : null });
  }
  if (path === 'price') {
    const boat = String(body.boat || ''), field = String(body.field || '');
    const v = body.value === '' || body.value == null ? null : Number(body.value);
    if (!/^boat-\d{2}$/.test(boat) || !['price6', 'price8', 'deposit', 'capacity', 'active'].includes(field)) return json({ ok: false, error: 'Bad request' }, 400);
    if (v !== null && (!Number.isInteger(v) || v < 0 || v > 100000)) return json({ ok: false, error: 'Whole USD amount please' }, 400);
    const b = (await boats(d)).find((x) => x.id === boat);
    if (!b) return json({ ok: false }, 404);
    const now = nowIso();
    let old: number | null, stmt: D1PreparedStatement;
    if (field === 'price6' || field === 'price8') {
      if (v === 0) return json({ ok: false, error: 'Use an empty value for "price on request"' }, 400);
      old = field === 'price6' ? b.p6 : b.p8;
      stmt = d.prepare(`UPDATE prices SET price_usd = ?, updated_at = ? WHERE boat_id = ? AND hours = ?`).bind(v, now, boat, field === 'price6' ? 6 : 8);
    } else if (field === 'deposit') {
      if (!v) return json({ ok: false, error: 'Deposit required' }, 400);
      old = b.deposit_usd; stmt = d.prepare(`UPDATE boats SET deposit_usd = ? WHERE id = ?`).bind(v, boat);
    } else if (field === 'capacity') {
      if (!v || v > 20) return json({ ok: false, error: '1–20' }, 400);
      old = b.capacity; stmt = d.prepare(`UPDATE boats SET capacity = ? WHERE id = ?`).bind(v, boat);
    } else {
      old = b.active; stmt = d.prepare(`UPDATE boats SET active = ? WHERE id = ?`).bind(v ? 1 : 0, boat);
    }
    await d.batch([stmt, d.prepare(`INSERT INTO price_history (boat_id, field, old_value, new_value, changed_at, changed_by) VALUES (?, ?, ?, ?, ?, 'admin')`).bind(boat, field, old, v, now),
      audit(d, 'admin', 'edit_boat', null, { boat, field, old, new: v })]);
    return json({ ok: true });
  }
  if (path === 'settings') {
    const stmts: D1PreparedStatement[] = [];
    for (const [k, v] of Object.entries(body)) {
      const r = SETTING_RANGES[k]; const n = Number(v);
      if (!r || !Number.isFinite(n) || n < r[0] || n > r[1]) return json({ ok: false, error: `Invalid value for ${k} (${r ? r.join('–') : 'unknown'})` }, 400);
      stmts.push(d.prepare(`INSERT INTO settings (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v`).bind(k, String(n)));
    }
    if (!stmts.length) return json({ ok: false }, 400);
    stmts.push(audit(d, 'admin', 'settings', null, body));
    await d.batch(stmts);
    return json({ ok: true });
  }
  return json({ ok: false, error: 'Not found' }, 404);
}

async function action(request: Request, env: BEnv, d: D1Database, body: Record<string, any>) {
  const r = await loadRes(d, 'r.id = ?', String(body.id || ''));
  if (!r) return json({ ok: false, error: 'Not found' }, 404);
  const now = nowIso();
  const fail = (error: string) => json({ ok: false, error }, 409);
  switch (body.action) {
    case 'confirm_wise': {
      // explicit confirmation: the owner checked the money in Wise
      if (r.payment_method !== 'wise') return fail('Not a Wise booking');
      if (body.confirm !== 'VERIFIED') return fail('Type VERIFIED to confirm you checked the deposit in Wise.');
      const amount = Math.round(Number(body.amount) * 100);
      if (!Number.isFinite(amount) || amount < r.deposit_usd * 100) return fail(`Amount received must be at least the deposit (${r.deposit_usd} USD).`);
      let ok = await d.prepare(`UPDATE reservations SET status = 'CONFIRMED', hold_expires_at = NULL, updated_at = ? WHERE id = ? AND status = 'AWAITING_PAYMENT_VERIFICATION' AND holds_slot = 1 RETURNING id`).bind(now, r.id).first();
      if (!ok && r.status === 'EXPIRED' && cutoffPassed(r.date)) return fail(`${ADMIN_CUTOFF} This Wise hold had already expired, so it cannot be revived for this date: refund the customer or move the booking to another date.`);
      if (!ok && r.status === 'EXPIRED') {
        try { ok = await d.prepare(`UPDATE reservations SET status = 'CONFIRMED', holds_slot = 1, hold_expires_at = NULL, updated_at = ? WHERE id = ? AND holds_slot = 0 RETURNING id`).bind(now, r.id).first(); }
        catch (e) { if (!/UNIQUE/i.test(String(e))) throw e; return fail('The 24 h hold expired and this boat/date has been booked by someone else since. Refund the customer or record a second trip.'); }
      }
      if (!ok) return fail(`Cannot confirm a booking in status ${r.status}.`);
      await d.batch([
        d.prepare(`INSERT INTO payments (reservation_id, provider, amount_cents, currency, status, external_id, created_at) VALUES (?, 'wise', ?, 'usd', 'verified', ?, ?)`).bind(r.id, amount, String(body.wiseRef || '').slice(0, 100) || null, now),
        audit(d, 'admin', 'wise_verified', r.id, { amount_cents: amount, wiseRef: body.wiseRef || null }),
        consentPaid(d, r.id, 'owner_wise_check', true, now), // booking evidence: deposit verified by the owner → (online booking) acceptance recorded now
      ]);
      await notifyConfirmed(env, d, r.id);
      return json({ ok: true });
    }
    case 'cancel': {
      if (body.confirm !== 'CANCEL') return fail('Type CANCEL to confirm.');
      if (['CANCELED', 'REFUNDED', 'EXPIRED'].includes(r.status)) return fail(`Already ${r.status}`);
      const paid = ['CONFIRMED', 'PAYMENT_EXCEPTION'].includes(r.status);
      const status = paid ? 'REFUND_PENDING' : 'CANCELED';
      await d.batch([
        d.prepare(`UPDATE reservations SET status = ?, holds_slot = 0, updated_at = ? WHERE id = ?`).bind(status, now, r.id),
        audit(d, 'admin', 'cancel', r.id, { from: r.status, to: status, reason: body.reason || null, notify: !!body.notify }),
      ]);
      if (body.notify) await sendLogged(env, d, r, 'customer_canceled', r.email, M.customerCanceled(r, String(body.reason || '').slice(0, 500)), env.CONTACT_TO);
      return json({ ok: true, status });
    }
    case 'refund_pending':
    case 'refunded': {
      if (!['CONFIRMED', 'PAYMENT_EXCEPTION', 'REFUND_PENDING', 'CANCELED'].includes(r.status)) return fail(`Not possible from ${r.status}`);
      const status = body.action === 'refunded' ? 'REFUNDED' : 'REFUND_PENDING';
      await d.batch([d.prepare(`UPDATE reservations SET status = ?, holds_slot = 0, updated_at = ? WHERE id = ?`).bind(status, now, r.id), audit(d, 'admin', body.action, r.id, { from: r.status, note: body.reason || null })]);
      return json({ ok: true, status });
    }
    case 'note': {
      await d.batch([d.prepare(`UPDATE reservations SET admin_note = ?, updated_at = ? WHERE id = ?`).bind(String(body.note || '').slice(0, 2000), now, r.id), audit(d, 'admin', 'note', r.id)]);
      return json({ ok: true });
    }
    case 'move_date': {
      const date = String(body.date || '');
      if (!isDate(date) || date < localToday()) return fail('Choose a future date.');
      if (date !== r.date && cutoffPassed(date)) return fail(ADMIN_CUTOFF);
      if (!r.holds_slot || !['CONFIRMED', 'AWAITING_PAYMENT', 'AWAITING_PAYMENT_VERIFICATION', 'HELD'].includes(r.status)) return fail(`Not possible from ${r.status}`);
      try {
        await d.batch([
          d.prepare(`UPDATE reservations SET date = ?, slot = 0, updated_at = ? WHERE id = ?`).bind(date, now, r.id),
          audit(d, 'admin', 'move_date', r.id, { from: r.date, to: date }),
        ]);
      } catch (e) { if (/UNIQUE/i.test(String(e))) return fail('That boat already has a booking on the new date (use “Record second trip” if you can do two).'); throw e; }
      return json({ ok: true });
    }
    case 'operator_ref': {
      // booking evidence (2026-12-19): optional service-provider reference, typed by the owner only (no customer UI).
      // Only on bookings that have an evidence row (from 2026-12-19); older bookings are never backfilled (use the note).
      const v = String(body.operator_ref ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 80) || null;
      const ok = await d.prepare(`UPDATE booking_consents SET operator_ref = ?, updated_at = ? WHERE reservation_id = ? RETURNING reservation_id`).bind(v, now, r.id).first();
      if (!ok) return fail('No booking evidence record for this booking (made before 2026-12-19): use the note instead.');
      await audit(d, 'admin', 'operator_ref', r.id, { operator_ref: v }).run();
      return json({ ok: true });
    }
    case 'resend_confirmation': {
      if (r.status !== 'CONFIRMED') return fail('Only confirmed bookings');
      if (!r.email) return fail('No customer email on this booking');
      // double click / second tab guard (2026-11-27): one resend per booking every 2 minutes — the claim is one conditional INSERT
      const m = M.customerDepositReceipt(r);
      const claim = await d.prepare(`INSERT INTO email_log (reservation_id, kind, recipient, subject, status, at, body)
          SELECT ?1, 'customer_deposit_receipt_resend', ?2, ?3, 'sending', ?4, ?5
          WHERE NOT EXISTS (SELECT 1 FROM email_log WHERE reservation_id = ?1 AND kind = 'customer_deposit_receipt_resend' AND at > ?6 AND status NOT LIKE 'failed%' AND status NOT LIKE 'rejected%')
          RETURNING id`).bind(r.id, r.email, m.subject, now, m.text, new Date(Date.now() - 120e3).toISOString()).first<{ id: number }>();
      if (!claim) return fail('The receipt was just sent (less than 2 minutes ago). Check the Emails list below before sending again.');
      const res = await M.sendEmail(env, r.email, m.subject, m.text, m.html, env.CONTACT_TO);
      await d.prepare(`UPDATE email_log SET status = ?, at = ? WHERE id = ?`).bind(res.dryRun ? 'dry_run' : res.ok ? 'sent' : `failed_${res.status ?? 0}`, nowIso(), claim.id).run();
      await audit(d, 'admin', 'resend_deposit_receipt', r.id, { result: res.dryRun ? 'dry_run' : res.ok ? 'sent' : 'failed' }).run();
      return res.ok ? json({ ok: true }) : fail('The email could not be sent. It is listed in “Needs action”; try again later.');
    }
  }
  return json({ ok: false, error: 'Unknown action' }, 400);
}

/** Owner override: record an approved SECOND trip for a boat/date that already has a booking.
 * Never confirms by itself — the customer must still pay the deposit (Stripe) or the owner must verify it (Wise),
 * and the usual confirmation emails go out only then. The existing booking (slot 0) is never touched. */
async function secondTrip(request: Request, env: BEnv, d: D1Database, b: Record<string, any>) {
  const fail = (error: string) => json({ ok: false, error }, 400);
  if (b.confirm !== 'SECOND TRIP') return fail('Type SECOND TRIP to confirm that you personally checked a second trip is possible.');
  const boat = (await boats(d)).find((x) => x.id === b.boat);
  if (!boat) return fail('Choose a boat');
  const date = String(b.date || ''), hours = Number(b.hours), people = Number(b.people);
  const total = priceOf(boat, hours); // approved price for that boat and duration (never typed by hand)
  const str = (k: string, max: number) => String(b[k] ?? '').trim().slice(0, max);
  const f = { first: str('fname', 80), last: str('lname', 80), email: str('email', 120).toLowerCase(), phone: str('phone', 40), message: str('message', 5000) || '(second trip recorded by the owner)' };
  if (!isDate(date) || date < localToday()) return fail('Choose a future date');
  if (cutoffPassed(date)) return fail(ADMIN_CUTOFF);
  if (total == null) return fail(`Boat #${boat.number} offers ${durationsOf(boat).join(' or ')}-hour trips only.`);
  if (!f.first || !f.last || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.email) || (f.phone.match(/\d/g) || []).length < 6) return fail('Customer name, valid email and phone are required');
  if (!Number.isInteger(people) || people < 1 || people > boat.capacity) return fail(`People: 1–${boat.capacity}`);
  if (b.payment !== 'stripe' && b.payment !== 'wise') return fail('Payment method?');
  if (b.payment === 'stripe' && !cardPaymentsOn(env)) return fail('Card payments are temporarily unavailable: choose Wise.');
  const first = await d.prepare(`SELECT status FROM reservations WHERE boat_id = ? AND date = ? AND slot = 0 AND holds_slot = 1`).bind(boat.id, date).first<{ status: string }>();
  if (!first) return fail('This boat has no booking on that date: the customer can book online normally (no override needed).');
  const s = await getSettings(d);
  const max = await d.prepare(`SELECT COALESCE(MAX(slot), 0) m FROM reservations WHERE boat_id = ? AND date = ? AND holds_slot = 1`).bind(boat.id, date).first<{ m: number }>();
  const slot = (max?.m ?? 0) + 1;
  const id = newId(), ref = newRef(), token = newToken(), now = nowIso();
  const fee = b.payment === 'stripe' ? chargeCents(boat.deposit_usd, s.card_provision_pct) - boat.deposit_usd * 100 : 0;
  const u = new URL(request.url);
  const isTest = isStagingEnv(env, u) || (env.STRIPE_SECRET_KEY || '').includes('_test_') ? 1 : 0;
  try {
    await d.batch([
      d.prepare(`INSERT INTO reservations (id, ref, token, boat_id, date, hours, slot, holds_slot, hold_expires_at, status, payment_method, total_usd, deposit_usd, balance_usd,
        fee_cents, charge_cents, first_name, last_name, email, phone, people, message, consent_at, terms_version, lang, is_test, source, created_at, updated_at)
        VALUES (?,?,?,?,?,?,?,1,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,NULL,'en',?,'override',?,?)`)
        .bind(id, ref, token, boat.id, date, hours, slot, new Date(Date.now() + s.override_hold_hours * 3600e3).toISOString(), b.payment === 'stripe' ? 'AWAITING_PAYMENT' : 'AWAITING_PAYMENT_VERIFICATION',
          b.payment, total, boat.deposit_usd, total - boat.deposit_usd, fee, boat.deposit_usd * 100 + fee, f.first, f.last, f.email, f.phone, people, f.message, now, isTest, now, now),
      audit(d, 'admin', 'second_trip_override', id, { boat: boat.id, date, hours, slot, existing_status: first.status, payment: b.payment, total }),
      // booking evidence (2026-12-19): recorded by the owner — the customer saw no booking page: no texts presented, no acceptance
      // (consent_at above = record time; terms_version NULL). Wise: transfer instructions are issued now.
      consentInsert(d, { reservationId: id, via: 'owner_second_trip', pageLang: null, at: now, paymentInitiated: b.payment === 'wise' }),
    ]);
  } catch (e) { if (/UNIQUE/i.test(String(e))) return json({ ok: false, error: 'Conflict, please retry' }, 409); throw e; }
  const r = (await loadRes(d, 'r.id = ?', id)) as Res;
  const payUrl = `${u.origin}/api/booking/pay?ref=${ref}&t=${token}`;
  // Wise second trip: the Wise instructions (a card payment link would be wrong for a Wise booking)
  const sent = b.notify === false ? false : b.payment === 'wise'
    ? (await sendOnce(env, d, r, 'customer_wise_pending', r.email, M.customerWisePending(r, `${u.origin}/book-now/confirmation?ref=${ref}&t=${token}`), env.CONTACT_TO)) === 'sent'
    : await sendLogged(env, d, r, 'customer_payment_request', r.email, M.customerPaymentRequest(r, payUrl), env.CONTACT_TO);
  return json({ ok: true, id, ref, slot, status: r.status, payUrl, emailSent: sent, statusUrl: `${u.origin}/book-now/confirmation?ref=${ref}&t=${token}` });
}

/** Telephone booking by the owner (about one minute): boat, duration, date, customer, how the deposit is paid.
 * Same rules as the website: valid boat/duration only (Boat #1 = 6 h), approved price, one trip per boat per day
 * (a booked day needs the explicit SECOND TRIP override instead). Payment options:
 *  - stripe: the customer gets a card payment link (card deposit = ceil(deposit / 0.925), payment provision included in the card price); CONFIRMED only after the verified webhook;
 *  - wise: date held, the owner confirms after checking Wise (like online Wise bookings);
 *  - received: the owner already has the deposit (cash, Wise, …) and types VERIFIED → CONFIRMED + emails now. */
async function phoneBooking(request: Request, env: BEnv, d: D1Database, b: Record<string, any>) {
  const fail = (error: string, status = 400) => json({ ok: false, error }, status);
  const boat = (await boats(d)).find((x) => x.id === b.boat) as Boat | undefined;
  if (!boat || !boat.active) return fail('Choose a boat');
  const date = String(b.date || ''), hours = Number(b.hours), people = Number(b.people);
  const total = priceOf(boat, hours);
  if (total == null) return fail(`Boat #${boat.number} offers ${durationsOf(boat).join(' or ')}-hour trips only.`);
  if (!isDate(date) || date < localToday()) return fail('Choose a future date');
  if (cutoffPassed(date)) return fail(ADMIN_CUTOFF, 409);
  const str = (k: string, max: number) => String(b[k] ?? '').trim().slice(0, max);
  const f = { first: str('fname', 80), last: str('lname', 80), email: str('email', 120).toLowerCase(), phone: str('phone', 40), message: str('message', 5000) || '(telephone booking)' };
  if (!f.first || (f.phone.match(/\d/g) || []).length < 6) return fail('Customer first name and phone are required');
  if (f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.email)) return fail('Email address looks wrong (leave it empty if the customer has none)');
  if ((b.payment === 'stripe' || b.payment === 'wise') && !f.email) return fail('An email is needed to send the payment instructions (or choose "deposit already received").');
  if (!Number.isInteger(people) || people < 1 || people > boat.capacity) return fail(`People: 1–${boat.capacity}`);
  if (!['stripe', 'wise', 'received'].includes(b.payment)) return fail('How is the deposit paid?');
  if (b.payment === 'stripe' && !cardPaymentsOn(env)) return fail('Card payments are temporarily unavailable: choose Wise or "deposit already received".');
  let amountCents = 0;
  if (b.payment === 'received') {
    if (b.confirm !== 'VERIFIED') return fail('Type VERIFIED to confirm you have received the deposit.');
    amountCents = Math.round(Number(b.amount) * 100);
    if (!Number.isFinite(amountCents) || amountCents < boat.deposit_usd * 100) return fail(`Amount received must be at least the deposit (${boat.deposit_usd} USD).`);
  }
  const s = await getSettings(d);
  // normal availability rules (blocked day, already booked); the 15:00-day-before deadline is checked above (applies to the owner too)
  const state = (await dayStates(d, boat.id, date, date))[date];
  if (state === 'blocked') return fail('This day is blocked for this boat (unblock it in the calendar first).', 409);
  if (state === 'booked' || state === 'pending') return fail(`${BOOKED_MSG} Use “Record second trip” if you have personally checked that a second trip is possible.`, 409);
  if (state === 'closed') return fail('Date beyond the booking window.', 409);
  const method = b.payment === 'received' ? 'other' : b.payment;
  const fee = method === 'stripe' ? chargeCents(boat.deposit_usd, s.card_provision_pct) - boat.deposit_usd * 100 : 0;
  const id = newId(), ref = newRef(), token = newToken(), now = nowIso();
  const status = method === 'other' ? 'CONFIRMED' : method === 'stripe' ? 'AWAITING_PAYMENT' : 'AWAITING_PAYMENT_VERIFICATION';
  const holdH = method === 'wise' ? s.wise_hold_hours : s.override_hold_hours;
  const u = new URL(request.url);
  const isTest = isStagingEnv(env, u) || (env.STRIPE_SECRET_KEY || '').includes('_test_') ? 1 : 0;
  try {
    const stmts = [
      d.prepare(`INSERT INTO reservations (id, ref, token, boat_id, date, hours, slot, holds_slot, hold_expires_at, status, payment_method, total_usd, deposit_usd, balance_usd,
        fee_cents, charge_cents, first_name, last_name, email, phone, people, message, consent_at, terms_version, lang, is_test, source, created_at, updated_at)
        VALUES (?,?,?,?,?,?,0,1,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,NULL,'en',?,'phone',?,?)`)
        .bind(id, ref, token, boat.id, date, hours, method === 'other' ? null : new Date(Date.now() + holdH * 3600e3).toISOString(), status, method,
          total, boat.deposit_usd, total - boat.deposit_usd, fee, boat.deposit_usd * 100 + fee, f.first, f.last, f.email, f.phone, people, f.message, now, isTest, now, now),
      audit(d, 'admin', 'phone_booking', id, { boat: boat.id, date, hours, payment: b.payment }),
      // booking evidence (2026-12-19): telephone booking — no page shown, no simulated customer acceptance (consent_at above =
      // record time, terms_version NULL). "Deposit received": verified by the owner now (VERIFIED + amount) → confirmed.
      consentInsert(d, { reservationId: id, via: 'owner_phone', pageLang: null, at: now, paymentInitiated: method !== 'stripe', verifiedBy: method === 'other' ? 'owner_received' : undefined, confirmed: method === 'other' }),
    ];
    if (method === 'other') {
      stmts.push(d.prepare(`INSERT INTO payments (reservation_id, provider, amount_cents, currency, status, external_id, created_at) VALUES (?, 'other', ?, 'usd', 'verified', ?, ?)`).bind(id, amountCents, str('payRef', 100) || 'received by owner', now));
      stmts.push(audit(d, 'admin', 'deposit_verified', id, { amount_cents: amountCents, how: str('payRef', 100) || null }));
    }
    await d.batch(stmts);
  } catch (e) { if (/UNIQUE/i.test(String(e))) return fail(BOOKED_MSG, 409); throw e; }
  const r = (await loadRes(d, 'r.id = ?', id)) as Res;
  const payUrl = `${u.origin}/api/booking/pay?ref=${ref}&t=${token}`;
  let emailSent = false;
  if (method === 'other') {
    await notifyConfirmed(env, d, id); // owner record + customer confirmation (if an email was given)
    emailSent = !!f.email;
  } else if (method === 'stripe') emailSent = await sendLogged(env, d, r, 'customer_payment_request', r.email, M.customerPaymentRequest(r, payUrl), env.CONTACT_TO);
  else emailSent = (await sendOnce(env, d, r, 'customer_wise_pending', r.email, M.customerWisePending(r, `${u.origin}/book-now/confirmation?ref=${ref}&t=${token}`), env.CONTACT_TO)) === 'sent';
  return json({ ok: true, id, ref, status, total, deposit: boat.deposit_usd, balance: total - boat.deposit_usd, payUrl: method === 'stripe' ? payUrl : null, emailSent });
}

async function readiness(env: BEnv, d: D1Database, u: URL) {
  const e = env as BEnv & { TURNSTILE_SECRET?: string; SITE_ENV?: string; BOOKING_LIVE?: string };
  const tables = (await d.prepare(`SELECT name FROM sqlite_master WHERE type IN ('table','index') ORDER BY name`).all<{ name: string }>()).results.map((r) => r.name);
  const need = ['meta', 'boats', 'prices', 'settings', 'blocked_dates', 'reservations', 'payments', 'payment_events', 'audit_log', 'email_log', 'rate_limits', 'res_active_slot', 'res_stripe_session', 'balance_policy_acceptances', 'review_optout', 'booking_consents'];
  const blocks = (await d.prepare(`SELECT boat_id, date, reason FROM blocked_dates WHERE reason LIKE 'MANUAL BOOKING%' ORDER BY date`).all<{ boat_id: string; date: string; reason: string }>()).results;
  const counts = await d.prepare(`SELECT (SELECT COUNT(*) FROM reservations) reservations, (SELECT COUNT(*) FROM payments) payments, (SELECT COUNT(*) FROM reservations WHERE is_test = 1) test_reservations`).first();
  const prices = (await d.prepare(`SELECT b.number n, p.hours h, p.price_usd price, b.deposit_usd deposit FROM prices p JOIN boats b ON b.id = p.boat_id WHERE p.price_usd IS NOT NULL ORDER BY b.number, p.hours`).all<{ n: number; h: number; price: number; deposit: number }>()).results;
  const s = await getSettings(d);
  // Stripe (read-only)
  const k = e.STRIPE_SECRET_KEY || '';
  const keyType = !k ? 'missing' : /^(sk|rk)_live_/.test(k) ? `${k.slice(0, 2)}_live` : /^(sk|rk)_test_/.test(k) ? `${k.slice(0, 2)}_test` : 'unknown format';
  const stripe: Record<string, unknown> = { keyType, mode: stripeModeOf(e), BOOKING_LIVE: e.BOOKING_LIVE === 'approved' ? 'approved' : e.BOOKING_LIVE ? 'set (not "approved")' : 'not set',
    webhookSecret: !e.STRIPE_WEBHOOK_SECRET ? 'missing' : e.STRIPE_WEBHOOK_SECRET.startsWith('whsec_') ? 'set (whsec_)' : 'set (unexpected format)' };
  if (k) {
    const get = (path: string) => fetch(`https://api.stripe.com${path}`, { headers: { authorization: `Bearer ${k}` } }).then(async (r) => ({ status: r.status, j: (await r.json().catch(() => ({}))) as any })).catch(() => ({ status: 0, j: {} as any }));
    const a = await get('/v1/account');
    stripe.account = a.status === 200 ? { idLast4: String(a.j.id || '').slice(-4), country: a.j.country, currency: a.j.default_currency, chargesEnabled: a.j.charges_enabled, payoutsEnabled: a.j.payouts_enabled, name: a.j.settings?.dashboard?.display_name || a.j.business_profile?.name || null } : `not readable (HTTP ${a.status}${a.j?.error?.type ? ', ' + a.j.error.type : ''})`;
    const w = await get('/v1/webhook_endpoints?limit=20');
    const want = ['checkout.session.completed', 'checkout.session.async_payment_succeeded', 'checkout.session.expired', 'checkout.session.async_payment_failed', 'charge.refunded'];
    stripe.webhooks = w.status === 200 ? (w.j.data || []).map((x: any) => ({ url: x.url, status: x.status, livemode: x.livemode, forThisSite: x.url === 'https://fish-cabo.com/api/stripe/webhook',
      missingEvents: (x.enabled_events || []).includes('*') ? [] : want.filter((ev) => !(x.enabled_events || []).includes(ev)), extraEvents: (x.enabled_events || []).filter((ev: string) => ev !== '*' && !want.includes(ev)).length })) : `not readable (HTTP ${w.status})`;
  }
  // Resend (read-only: a sending-only key answers "restricted" = valid)
  let resend = 'missing';
  if (e.RESEND_API_KEY) {
    const r = await fetch('https://api.resend.com/domains', { headers: { authorization: `Bearer ${e.RESEND_API_KEY}` } }).catch(() => null);
    const j: any = r ? await r.json().catch(() => ({})) : {};
    resend = !r ? 'unreachable' : r.ok ? `valid (full access); fish-cabo.com: ${((j.data || []).find((x: any) => x.name === 'fish-cabo.com') || {}).status || 'not found'}` : /restricted/i.test(`${j.name} ${j.message}`) ? 'valid (sending access)' : `rejected (${j.name || r.status})`;
  }
  const from = e.CONTACT_FROM || '';
  const fromAddr = (from.match(/<([^<>\s@]+@[^<>\s@]+)>\s*$/) || [])[1] || '';
  return {
    host: u.hostname, SITE_ENV: e.SITE_ENV || '(not set)', productionRules: isProductionEnv(e, u), publicBookingOpen: bookingOpen(e), cardPaymentsAllowedByConfig: cardEnabled(e), cardPaymentsActive: cardPaymentsOn(e),
    database: { tablesAndIndexesOk: need.every((n) => tables.includes(n)), missing: need.filter((n) => !tables.includes(n)), manualBlocks: blocks.map((b) => `Boat #${Number(b.boat_id.slice(5))} ${b.date}`), ...counts },
    prices: prices.map((p) => `#${p.n} ${p.h}h $${p.price} (deposit $${p.deposit})`), settings: { card_provision_pct: s.card_provision_pct, wise_hold_hours: s.wise_hold_hours, booking_deadline: '15:00 America/Mazatlan, day before' },
    ADMIN_PASSWORD: e.ADMIN_PASSWORD ? 'set' : 'missing', TURNSTILE_SECRET: e.TURNSTILE_SECRET ? 'set' : 'missing',
    CONTACT_TO: e.CONTACT_TO || 'missing', CONTACT_FROM: !from ? 'missing' : { name: from.replace(/<[^>]*>\s*$/, '').trim(), address: fromAddr || 'invalid format' },
    RESEND_API_KEY: resend, adminLinkInOwnerEmails: adminUrl(e), stripe,
    paypal: { mode: paypalMode(e), allowedByConfig: paypalEnabled(e), checkoutActive: paypalPaymentsOn(e), feePctOnDeposit: s.paypal_fee_pct,
      clientId: e.PAYPAL_CLIENT_ID ? 'set' : 'missing', clientSecret: e.PAYPAL_CLIENT_SECRET ? 'set' : 'missing', webhookId: e.PAYPAL_WEBHOOK_ID ? 'set' : 'missing',
      PAYPAL_ENV: e.PAYPAL_ENV === 'live' || e.PAYPAL_ENV === 'sandbox' ? e.PAYPAL_ENV : e.PAYPAL_ENV ? 'set (unexpected value)' : 'not set',
      PAYPAL_LIVE: e.PAYPAL_LIVE === 'approved' ? 'approved' : e.PAYPAL_LIVE ? 'set (not "approved")' : 'not set', databaseReady: await paypalSchemaReady(d) },
    googleCalendar: await gcalStatus(e as any).catch((err) => ({ error: String(err).slice(0, 200) })),
    twoFactor: { ...(await status2fa(d)), emergencyBypass: twoFaBypassed(env) },
  };
}
