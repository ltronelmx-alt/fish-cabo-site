// Booking engine: availability, reservations, Stripe Checkout (test mode until the owner approves live), Wise, webhook.
//
// Owner rules (2026-11-06):
// - ONE automatically confirmed trip per boat per calendar day (6 h or 8 h), America/Mazatlan dates.
// - Boat already booked that day → "REQUEST AVAILABILITY" opens the site chat assistant (2026-12-01: no public WhatsApp);
//   no deposit, no automatic second trip. Only the owner can record a second trip (admin override, see admin.ts).
// - Prices (2026-11-08): server-side only (pricing.ts → D1). The public API returns ONE quote at a time (SHOW MY PRICE),
//   never the grid. Boat #1 = 6 hours only (19 valid combinations).
// - Card (Stripe, 2026-12-01) = card price incl. a payment provision: card deposit = ceil(deposit / 0.925) so the net deposit is preserved (pricing.ts); Wise = deposit, 24 h hold, manual verification.
// - Booking deadline (owner 2026-12-01): 15:00 America/Mazatlan the day before the trip (departure 6:30), server clock only,
//   no exception — see util.ts cutoffPassed() and docs/CUTOFF-15H.md.
// - Owner email ONLY once the deposit is verified and the booking CONFIRMED (deduplicated).
// Concurrency: the unique index (boat_id, date, slot) WHERE holds_slot = 1 guarantees one holder per slot.
import { ensureSchema, getSettings } from './schema';
import { json, nowIso, newId, newRef, newToken, hmacHex, sha256Hex, safeEqual, rateLimit, localToday, localTs, isDate, addDays, cutoffPassed, firstBookableDate, CUTOFF_MSG, CUTOFF_RULE, hostOf } from './util';
import { cardChargeCents, cardProvisionUsd } from './pricing';
import { ensurePaypalSchema } from './schema';
import { paypalMode, paypalPaymentsOn, paypalChargeCents, createPaypalOrder, cancelPaypal, wirePaypal, type PayPalEnv } from './paypal';
import * as M from './emails';
import { tl, pathIn, langOf } from './i18n';
import { notifyOwnerWhatsApp, OWNER_ALERT_KIND, type AlertEnv } from './owner-alert';
import type { Res } from './emails';
import { BALANCE_POLICY_VERSION, BALANCE_POLICY_CLAUSE } from '../../src/lib/balance-policy';
import { consentInsert, consentPaymentInitiated, consentPaid, pageLangOf } from './consent';
import { sendReviewRequests } from './review';

export interface BEnv extends PayPalEnv, AlertEnv {
  DB?: D1Database;
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  STRIPE_API_BASE?: string; // local tests only (honoured on localhost/127.0.0.1 only)
  BOOKING_LIVE?: string; // must be "approved" (set by the owner) before a live Stripe key is accepted
  ADMIN_PASSWORD?: string;
  TURNSTILE_SECRET?: string;
  RESEND_API_KEY?: string;
  CONTACT_TO?: string;
  CONTACT_FROM?: string;
  SITE_ENV?: string; // "production" (top-level vars) | "staging" (previews.vars) — see envmode.ts
  SITE_URL?: string; // staging only: trusted origin used for the /booking-admin link in owner emails
  RESEND_API_BASE?: string; // local tests only (honoured off production, on 127.0.0.1 only)
}

export const HOLDING = ['HELD', 'AWAITING_PAYMENT', 'AWAITING_PAYMENT_VERIFICATION'] as const;
const TEST_TURNSTILE_SECRET = '1x0000000000000000000000000000000AA'; // Cloudflare's public test secret (pairs with test site key 1x00000000000000000000AA)
import { isProductionHost, isProductionEnv, isStagingEnv, isLocalHost as isLocal, adminUrl, bookingOpen, cardEnabled, turnstileHostOk } from './envmode';
export { isProductionHost, isProductionEnv, isStagingEnv, adminUrl, bookingOpen, cardEnabled };
/** Terms & Privacy versions presented with the booking form ("Last updated" dates of the published pages), stored in
 * reservations.terms_version when the request is created. Since 2026-12-19 the full evidence (language of the page,
 * SHA-256 of each text, acceptance only once the deposit is verified) is in booking_consents (consent.ts). */
export const TERMS_VERSION = 'terms:2026-12;privacy:2026-12';
/** Public boat reference: "Boat #3 (27 ft)" — boat numbers and sizes only, never vessel or captain names. */
export const boatLabel = (r: { boat_number: number; boat_size_ft: number }) => `Boat #${r.boat_number} (${r.boat_size_ft} ft)`;

export type Boat = { id: string; number: number; name: string; slug: string; url: string; size_ft: number; capacity: number; deposit_usd: number; active: number; p6: number | null; p8: number | null };
export const priceOf = (b: Boat, hours: number) => (hours === 6 ? b.p6 : hours === 8 ? b.p8 : null);
export const durationsOf = (b: Boat) => ([6, 8] as const).filter((h) => priceOf(b, h) != null);

export async function db(env: BEnv) {
  if (!env.DB) throw new Error('DB binding missing');
  await ensureSchema(env.DB);
  if (paypalMode(env) !== 'off') await ensurePaypalSchema(env.DB); // once PayPal credentials are installed (never before)
  return env.DB;
}

export async function boats(d: D1Database): Promise<Boat[]> {
  const { results } = await d.prepare(
    `SELECT b.*, (SELECT price_usd FROM prices WHERE boat_id = b.id AND hours = 6) p6, (SELECT price_usd FROM prices WHERE boat_id = b.id AND hours = 8) p8
     FROM boats b ORDER BY number`,
  ).all<Boat>();
  return results;
}

/** Release every hold that has expired (also run by the hourly cron). */
const EXPIRING = `holds_slot = 1 AND status IN ('HELD','AWAITING_PAYMENT','AWAITING_PAYMENT_VERIFICATION') AND hold_expires_at IS NOT NULL AND hold_expires_at < ?1`;
/** Release holds whose deadline has passed (never before it). One atomic batch: the audit entry is written for exactly
 * the rows that this UPDATE expires, so a booking is expired — and logged — once, whoever runs the sweep first. */
export const sweep = (d: D1Database, now = nowIso()) => [
  d.prepare(`INSERT INTO audit_log (at, actor, action, reservation_id, details)
             SELECT ?1, 'system', 'hold_expired', id, json_object('ref', ref, 'payment', payment_method, 'deadline', hold_expires_at,
               'reason', CASE WHEN payment_method = 'wise' THEN 'No Wise deposit verified before the 24-hour deadline; date released.'
                              WHEN payment_method = 'paypal' THEN 'PayPal payment not completed before the hold deadline; date released.'
                              ELSE 'Card payment not completed before the hold deadline; date released.' END)
             FROM reservations WHERE ${EXPIRING}`).bind(now),
  d.prepare(`UPDATE reservations SET holds_slot = 0, status = 'EXPIRED', updated_at = ?1 WHERE ${EXPIRING}`).bind(now),
];
export const runSweep = (d: D1Database, now = nowIso()) => d.batch(sweep(d, now));

export const audit = (d: D1Database, actor: string, action: string, reservationId: string | null, details: unknown = null) =>
  d.prepare(`INSERT INTO audit_log (at, actor, action, reservation_id, details) VALUES (?, ?, ?, ?, ?)`).bind(nowIso(), actor, action, reservationId, details == null ? null : JSON.stringify(details));

export const RES_COLS = `r.*, b.name boat_name, b.number boat_number, b.size_ft boat_size_ft,
  (SELECT external_id FROM payments p WHERE p.reservation_id = r.id AND p.status IN ('paid','verified') ORDER BY p.id DESC LIMIT 1) payment_ref,
  (SELECT amount_cents FROM payments p WHERE p.reservation_id = r.id AND p.status IN ('paid','verified') ORDER BY p.id DESC LIMIT 1) payment_amount_cents,
  (SELECT created_at FROM payments p WHERE p.reservation_id = r.id AND p.status IN ('paid','verified') ORDER BY p.id DESC LIMIT 1) payment_at`;
export async function loadRes(d: D1Database, where: string, ...args: unknown[]): Promise<Res | null> {
  return d.prepare(`SELECT ${RES_COLS} FROM reservations r JOIN boats b ON b.id = r.boat_id WHERE ${where}`).bind(...args).first<Res>();
}

// ---------- availability ----------
export type DayState = 'available' | 'booked' | 'pending' | 'blocked' | 'too_soon' | 'past' | 'closed';
export async function dayStates(d: D1Database, boatId: string, from: string, to: string): Promise<Record<string, DayState>> {
  const s = await getSettings(d);
  const today = localToday();
  const lastDay = addDays(today, s.booking_window_days);
  const [blocked, taken] = await Promise.all([
    d.prepare(`SELECT date FROM blocked_dates WHERE boat_id IN (?, '*') AND date BETWEEN ? AND ?`).bind(boatId, from, to).all<{ date: string }>(),
    d.prepare(`SELECT date, status FROM reservations WHERE boat_id = ? AND slot = 0 AND holds_slot = 1 AND date BETWEEN ? AND ?
               AND (status = 'CONFIRMED' OR hold_expires_at IS NULL OR hold_expires_at >= ?)`).bind(boatId, from, to, nowIso()).all<{ date: string; status: string }>(),
  ]);
  const bl = new Set(blocked.results.map((r) => r.date));
  const tk = new Map(taken.results.map((r) => [r.date, r.status]));
  const out: Record<string, DayState> = {};
  for (let day = from; day <= to; day = addDays(day, 1)) {
    if (day < today) out[day] = 'past';
    else if (day > lastDay) out[day] = 'closed';
    else if (bl.has(day)) out[day] = 'blocked';
    else if (tk.has(day)) out[day] = tk.get(day) === 'CONFIRMED' ? 'booked' : 'pending';
    else if (cutoffPassed(day)) out[day] = 'too_soon'; // 15:00 Los Cabos time the day before (replaces the 24 h notice)
    else out[day] = 'available';
  }
  return out;
}

/** Public catalogue: boats, capacities and the durations offered. NO prices and NO deposits (see apiQuote). */
export async function apiBoats(env: BEnv) {
  const d = await db(env);
  const s = await getSettings(d);
  return json({
    ok: true,
    cardPayments: cardPaymentsOn(env), // false → the page shows 'Card payments temporarily unavailable' (Wise only)
    paypalPayments: paypalPaymentsOn(env), // false → PayPal stays a listed option; choosing it explains checkout is not yet available
    cardProvisionPct: s.card_provision_pct, bookingDeadline: '15:00 America/Mazatlan, the day before the trip', firstBookable: firstBookableDate(), wiseHoldHours: s.wise_hold_hours, today: localToday(), lastMonth: addDays(localToday(), s.booking_window_days).slice(0, 7), timezone: 'America/Mazatlan',
    boats: (await boats(d)).map((b) => ({ id: b.id, number: b.number, sizeFt: b.size_ft, capacity: b.capacity, durations: durationsOf(b), bookable: !!b.active && durationsOf(b).length > 0 })),
  });
}

/** SHOW MY PRICE: one quote for one boat + duration + date. Discreet anti-scraping: same-origin browser request
 * (custom header), per-IP limits, no price grid anywhere. A person can still read prices one by one — that is accepted. */
export async function apiQuote(request: Request, env: BEnv) {
  if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);
  const o = request.headers.get('origin');
  if (!o || hostOf(o) !== new URL(request.url).host || request.headers.get('x-efc-quote') !== '1') return json({ ok: false, error: 'Forbidden' }, 403);
  const body = (await request.json().catch(() => ({}))) as { boat?: string; hours?: number | string; date?: string };
  const boatId = String(body.boat || ''), hours = Number(body.hours), date = String(body.date || '');
  if (!/^boat-\d{2}$/.test(boatId) || (hours !== 6 && hours !== 8) || !isDate(date)) return json({ ok: false, error: 'Please choose a boat, a trip duration and a date.' }, 400);
  const d = await db(env);
  const ip = request.headers.get('cf-connecting-ip') || 'local';
  // generous for real customers (comparing every boat and both durations takes 19 quotes), tight for bulk collection
  if (!(await rateLimit(d, `quote:h:${ip}`, 40, 3600)) || !(await rateLimit(d, `quote:d:${ip}`, 120, 86400))) {
    await audit(d, 'system', 'quote_rate_limited', null, { ip: ip.replace(/[\d]+$/, 'x') }).run();
    return json({ ok: false, error: 'You have checked many prices in a short time. Please try again later.' }, 429);
  }
  const boat = (await boats(d)).find((b) => b.id === boatId);
  if (!boat || !boat.active) return json({ ok: false, error: 'This boat is not available online. Please contact us.' }, 404);
  const total = priceOf(boat, hours);
  if (total == null) return json({ ok: false, code: 'DURATION', error: `Boat #${boat.number} offers ${durationsOf(boat).map((h) => h + '-hour').join(' or ')} trips only.` }, 409);
  const late = cutoffJson(date); if (late) return late;
  const state = (await dayStates(d, boat.id, date, date))[date];
  if (state !== 'available') return json({ ok: false, code: 'UNAVAILABLE', error: UNAVAILABLE_MSG }, 409);
  const s = await getSettings(d);
  // total = Wise / base price; cardTotal = card price (7.5 % payment provision on the deposit included, owner 2026-12-01)
  return json({ ok: true, boat: boat.id, number: boat.number, hours, date, total, cardTotal: total + cardProvisionUsd(boat.deposit_usd, s.card_provision_pct), cardProvisionPct: s.card_provision_pct });
}

/** Deposit + amounts for the final payment summary (asked only after the customer accepted the quote). */
export async function apiSummary(request: Request, env: BEnv) {
  if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);
  const o = request.headers.get('origin');
  if (!o || hostOf(o) !== new URL(request.url).host || request.headers.get('x-efc-quote') !== '1') return json({ ok: false, error: 'Forbidden' }, 403);
  const body = (await request.json().catch(() => ({}))) as { boat?: string; hours?: number | string };
  const d = await db(env);
  const ip = request.headers.get('cf-connecting-ip') || 'local';
  if (!(await rateLimit(d, `quote:h:${ip}`, 40, 3600))) return json({ ok: false, error: 'Please try again later.' }, 429);
  const boat = (await boats(d)).find((b) => b.id === String(body.boat || ''));
  const total = boat ? priceOf(boat, Number(body.hours)) : null;
  if (!boat || total == null) return json({ ok: false, error: 'Please choose a boat and a trip duration.' }, 400);
  const s = await getSettings(d);
  const prov = cardProvisionUsd(boat.deposit_usd, s.card_provision_pct); // card payment provision, on the DEPOSIT only, included in the card price
  const card = cardChargeCents(boat.deposit_usd, s.card_provision_pct);
  const pp = paypalChargeCents(boat.deposit_usd, s.paypal_fee_pct); // PayPal (inactive): logic unchanged — fee on the DEPOSIT only, balance unchanged
  return json({ ok: true, total, deposit: boat.deposit_usd, balance: total - boat.deposit_usd, cardProvisionPct: s.card_provision_pct, cardProvisionCents: prov * 100, cardTotal: total + prov, cardDeposit: boat.deposit_usd + prov, cardChargeCents: card, wiseChargeCents: boat.deposit_usd * 100,
    paypalFeePct: s.paypal_fee_pct, paypalFeeCents: pp - boat.deposit_usd * 100, paypalChargeCents: pp, paypalPayments: paypalPaymentsOn(env) });
}

/** Public calendar (owner decision 2026-11-08): only "available" / "unavailable" — never why (booked, pending,
 * blocked, too soon), never a past month, never counts or identities. The owner sees everything in /booking-admin. */
export async function apiAvailability(request: Request, env: BEnv) {
  const u = new URL(request.url);
  const boatId = u.searchParams.get('boat') || '';
  const today = localToday();
  const month = u.searchParams.get('month') || today.slice(0, 7);
  if (!/^boat-\d{2}$/.test(boatId) || !/^\d{4}-\d{2}$/.test(month)) return json({ ok: false, error: 'Bad request' }, 400);
  const d = await db(env);
  const s = await getSettings(d);
  const lastMonth = addDays(today, s.booking_window_days).slice(0, 7);
  if (month < today.slice(0, 7) || month > lastMonth) return json({ ok: false, error: 'This month cannot be booked online.' }, 400);
  const ip = request.headers.get('cf-connecting-ip') || 'local';
  if (!(await rateLimit(d, `avail:${ip}`, 90, 3600))) return json({ ok: false, error: 'Too many requests. Please try again later.' }, 429);
  if (!(await d.prepare(`SELECT 1 FROM boats WHERE id = ? AND active = 1`).bind(boatId).first())) return json({ ok: false, error: 'Unknown boat' }, 404);
  const from = `${month}-01` < today ? today : `${month}-01`; // nothing before today is ever computed or returned
  const end = addDays(new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 1)).toISOString().slice(0, 10), -1);
  const states = await dayStates(d, boatId, from, end);
  const days: Record<string, 'available' | 'unavailable'> = {};
  for (const [day, st] of Object.entries(states)) days[day] = st === 'available' ? 'available' : 'unavailable';
  return json({ ok: true, boat: boatId, month, today, days });
}

/* ---------- booking options (2026-11-27): one engine for /book-now, the site assistant and the team link tool ----------
 * Same rules as apiQuote/apiReserve: boat active, duration offered (Boat #1 = 6 h), people ≤ min(capacity, 10),
 * day 'available' in dayStates (confirmed + live holds + manual blocks + 15:00-day-before deadline + window). Never a price, never a reason. */
export type Sel = { date: string; hours: number; people: number | null; boat: string | null };
export type SelError = { code: 'DATE' | 'DURATION' | 'PEOPLE' | 'BOAT'; field: string; error: string };
/** Normalise a selection; returns the valid part plus one error per invalid field (other fields are kept). */
export function parseSel(p: { date?: unknown; hours?: unknown; people?: unknown; boat?: unknown }): { sel: Partial<Sel>; errors: SelError[] } {
  const sel: Partial<Sel> = {}, errors: SelError[] = [];
  const rawBoat = String(p.boat ?? '').trim();
  if (rawBoat) { const b = /^\d{1,2}$/.test(rawBoat) ? `boat-${rawBoat.padStart(2, '0')}` : rawBoat; if (/^boat-\d{2}$/.test(b)) sel.boat = b; else errors.push({ code: 'BOAT', field: 'boat', error: 'Unknown boat.' }); }
  const rawDate = String(p.date ?? '').trim();
  if (rawDate) { if (isDate(rawDate)) sel.date = rawDate; else errors.push({ code: 'DATE', field: 'date', error: 'This date is not valid.' }); }
  const rawH = String(p.hours ?? '').trim();
  if (rawH) { const h = Number(rawH); if (h === 6 || h === 8) sel.hours = h; else errors.push({ code: 'DURATION', field: 'hours', error: 'Trips last 6 or 8 hours.' }); }
  const rawP = String(p.people ?? '').trim();
  if (rawP) { const n = Number(rawP); if (Number.isInteger(n) && n >= 1 && n <= 10) sel.people = n; else errors.push({ code: 'PEOPLE', field: 'people', error: 'Our boats take 1 to 10 people.' }); }
  return { sel, errors };
}
const fitsGroup = (b: Boat, people: number | null) => people == null || people <= Math.min(b.capacity, 10);
export type OptionBoat = { id: string; number: number; sizeFt: number; capacity: number };
export async function findOptions(d: D1Database, sel: { date: string; hours: number; people: number | null; boat: string | null }, maxDates = 4) {
  const list = (await boats(d)).filter((b) => b.active);
  const s = await getSettings(d);
  const today = localToday(), last = addDays(today, s.booking_window_days);
  const out = { date: sel.date, hours: sel.hours, people: sel.people, preferred: null as null | { id: string; number: number; available: boolean; fits: boolean; offersDuration: boolean },
    boats: [] as OptionBoat[], nextDates: [] as string[], nextDatesFor: null as string | null, dateState: 'ok' as 'ok' | 'past' | 'closed' };
  if (sel.date < today) out.dateState = 'past'; else if (sel.date > last) out.dateState = 'closed';
  const match = (b: Boat) => durationsOf(b).includes(sel.hours as 6 | 8) && fitsGroup(b, sel.people);
  const pref = sel.boat ? list.find((b) => b.id === sel.boat) : undefined;
  if (out.dateState === 'ok') {
    for (const b of list.filter(match)) if ((await dayStates(d, b.id, sel.date, sel.date))[sel.date] === 'available') out.boats.push({ id: b.id, number: b.number, sizeFt: b.size_ft, capacity: b.capacity });
  }
  if (pref) out.preferred = { id: pref.id, number: pref.number, available: out.boats.some((x) => x.id === pref.id), fits: fitsGroup(pref, sel.people), offersDuration: durationsOf(pref).includes(sel.hours as 6 | 8) };
  // nothing on that date: the next bookable dates — for the chosen boat when it suits the request, otherwise for any matching boat
  const others = out.boats.filter((x) => x.id !== pref?.id);
  if (!others.length && !(out.preferred?.available)) {
    const from = sel.date < today ? today : sel.date, to = addDays(from, 90) > last ? last : addDays(from, 90);
    const pool = pref && match(pref) ? [pref] : list.filter(match);
    out.nextDatesFor = pref && match(pref) ? pref.id : null;
    const found = new Set<string>();
    for (const b of pool) {
      const st = await dayStates(d, b.id, from, to);
      for (const [day, v] of Object.entries(st)) if (v === 'available' && day !== sel.date) found.add(day);
    }
    out.nextDates = [...found].sort().slice(0, maxDates);
  }
  return out;
}
/** GET /api/booking/options?date=YYYY-MM-DD&hours=6|8&people=N[&boat=boat-NN] — public, no price. */
export async function apiOptions(request: Request, env: BEnv) {
  const u = new URL(request.url);
  const { sel, errors } = parseSel({ date: u.searchParams.get('date'), hours: u.searchParams.get('hours'), people: u.searchParams.get('people'), boat: u.searchParams.get('boat') });
  if (!sel.date && !errors.some((e) => e.field === 'date')) errors.push({ code: 'DATE', field: 'date', error: 'Please choose a date.' });
  if (!sel.hours && !errors.some((e) => e.field === 'hours')) errors.push({ code: 'DURATION', field: 'hours', error: 'Please choose 6 or 8 hours.' });
  if (errors.length) return json({ ok: false, errors }, 400);
  const d = await db(env);
  const ip = request.headers.get('cf-connecting-ip') || 'local';
  if (!(await rateLimit(d, `avail:${ip}`, 90, 3600))) return json({ ok: false, error: 'Too many requests. Please try again later.' }, 429);
  if (sel.boat && !(await d.prepare(`SELECT 1 FROM boats WHERE id = ? AND active = 1`).bind(sel.boat).first())) return json({ ok: false, errors: [{ code: 'BOAT', field: 'boat', error: 'Unknown boat.' }] }, 400);
  const o = await findOptions(d, { date: sel.date!, hours: sel.hours!, people: sel.people ?? null, boat: sel.boat ?? null });
  return json({ ok: true, today: localToday(), ...o });
}

/** Booking deadline reached (owner 2026-12-01): tomorrow after 15:00 → the exact owner wording; today → the rule.
 * Always with the first date that is still open (the page / chat offer it with direct calendar access). */
export function cutoffInfo(date: string) {
  const today = localToday();
  if (!isDate(date) || date < today || !cutoffPassed(date)) return null;
  return { code: 'CUTOFF' as const, error: date === addDays(today, 1) ? CUTOFF_MSG : `Bookings for this date are closed. ${CUTOFF_RULE} Please select another available date. We look forward to taking you fishing!`, firstBookable: firstBookableDate() };
}
export const cutoffJson = (date: string, field?: string) => { const c = cutoffInfo(date); return c ? json({ ok: false, ...c, ...(field ? { field } : {}) }, 409) : null; };

/** Public wording for any date that cannot be booked online (never says why). */
export const UNAVAILABLE_MSG = 'This date is not available online for this boat. A trip may still be possible upon request — please contact us to check availability.';
export const PAYPAL_UNAVAILABLE_MSG = 'PayPal checkout is not yet available. Please choose Card via Stripe or Wise to pay your deposit — your booking details are kept.';
/** Balance payment policy (owner rule 2026-12-14): the checkbox of the payment step was not ticked (or an old page sent another version). */
export const BALANCE_POLICY_MSG = 'Please confirm that you will pay the remaining balance in cash directly to your captain on the day of your fishing trip: tick the box just above the payment button.';
export const BOOKED_MSG = 'This boat already has a booking on your selected date. A second trip may be possible upon request. Please contact us to check availability.';

// ---------- balance payment policy (owner rule 2026-12-14) ----------
/** The request carries the explicit acceptance of the CURRENT clause (checkbox balance_policy=accepted + its version id). */
export const policyAccepted = (v: { get(k: string): unknown }) => String(v.get('balance_policy') ?? '') === 'accepted' && String(v.get('balance_policy_version') ?? '') === BALANCE_POLICY_VERSION;
/** Proof of acceptance (no IP, no user agent): reservation, UTC time, language, clause version, SHA-256 of the English clause. */
export async function policyStmt(d: D1Database, reservationId: string, lang: string, via: 'booking_form' | 'status_page', at = nowIso()) {
  return d.prepare(`INSERT INTO balance_policy_acceptances (reservation_id, accepted, accepted_at, lang, clause_version, text_sha256, via) VALUES (?, 1, ?, ?, ?, ?, ?) ON CONFLICT(reservation_id) DO NOTHING`)
    .bind(reservationId, at, langOf(lang), BALANCE_POLICY_VERSION, await sha256Hex(BALANCE_POLICY_CLAUSE), via);
}
export type PolicyRow = { accepted: number; accepted_at: string; lang: string; clause_version: string; text_sha256: string; via: string };
export const policyOf = (d: D1Database, reservationId: string) =>
  d.prepare(`SELECT accepted, accepted_at, lang, clause_version, text_sha256, via FROM balance_policy_acceptances WHERE reservation_id = ? AND accepted = 1`).bind(reservationId).first<PolicyRow>();
const policyRefused = () => json({ ok: false, code: 'BALANCE_POLICY', field: 'balance_policy', error: BALANCE_POLICY_MSG }, 400);

// ---------- reservation ----------
/** Turnstile (final booking step only, never before the price). fish-cabo.com: the real secret is REQUIRED.
 * Other hosts (local, *.workers.dev previews) use Cloudflare's public test pair, so the check still runs end-to-end. */
async function human(request: Request, env: BEnv, token: string) {
  const u = new URL(request.url);
  const prod = isProductionEnv(env, u); // SITE_ENV=production enforces the real check on every hostname (audit B2)
  if (prod && !env.TURNSTILE_SECRET) return false;
  if (!prod && isLocal(u)) return true; // no network in local tests
  const secret = prod ? env.TURNSTILE_SECRET! : TEST_TURNSTILE_SECRET;
  const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST', body: new URLSearchParams({ secret, response: token, remoteip: request.headers.get('cf-connecting-ip') || '' }),
  }).then((x) => x.json() as Promise<{ success: boolean; hostname?: string }>).catch(() => ({ success: false, hostname: undefined }));
  return !!r.success && turnstileHostOk(prod, r.hostname);
}

// Fort Knox 2026-12-13: an Origin header is REQUIRED (every browser sends it on a POST; its absence means a script).
function sameOrigin(request: Request) {
  const o = request.headers.get('origin');
  if (!o) return false;
  try { return new URL(o).host === new URL(request.url).host; } catch { return false; }
}

export const chargeCents = cardChargeCents;

/** Stripe key gate: a live key is refused unless the owner set BOOKING_LIVE=approved. */
/** Card payments can actually be taken: allowed by configuration AND a usable Stripe key (test off-production, live+approved in production). */
export const cardPaymentsOn = (env: BEnv) => cardEnabled(env) && ['test', 'live'].includes(stripeMode(env));
export function stripeMode(env: BEnv): 'test' | 'live' | 'off' | 'blocked' {
  const k = env.STRIPE_SECRET_KEY || '';
  if (!k) return 'off';
  // production never sends a real customer to a Stripe test checkout (owner, 2026-11-09): a test key there = card payments off
  if (k.startsWith('sk_test_') || k.startsWith('rk_test_')) return env.SITE_ENV === 'production' ? 'blocked' : 'test';
  if ((k.startsWith('sk_live_') || k.startsWith('rk_live_')) && env.BOOKING_LIVE === 'approved') return 'live';
  return 'blocked';
}

export async function apiReserve(request: Request, env: BEnv) {
  if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);
  if (!sameOrigin(request)) return json({ ok: false, error: 'Forbidden' }, 403);
  const u = new URL(request.url);
  let fd: FormData;
  try { fd = await request.formData(); } catch { return json({ ok: false, error: 'Invalid form' }, 400); }
  if (String(fd.get('website') ?? '').length) return json({ ok: false, error: 'Invalid form' }, 400); // honeypot
  const d = await db(env);
  const ip = request.headers.get('cf-connecting-ip') || 'local';
  if (!(await rateLimit(d, `reserve:${ip}`, 8, 3600))) return json({ ok: false, error: 'Too many attempts. Please try again later.' }, 429);

  const get = (k: string, max = 200) => String(fd.get(k) ?? '').trim().slice(0, max);
  const f = {
    firstName: get('fname', 80), lastName: get('lname', 80), email: get('email', 120).toLowerCase() /* new bookings only */, phone: get('phone', 40), date: get('date', 10),
    people: Number(get('people', 3)), hours: Number(get('duration', 2)), boatId: get('boat', 10), message: get('message', 5000),
    payment: get('payment', 10), lang: langOf(get('lang', 5)), // only a supported language code is stored (EXOTIC International 2026-12-13)
    pageLang: pageLangOf(get('page_lang', 5)), // language of the PAGE displayed (booking evidence 2026-12-19); missing/unknown → null (never guessed)
  };
  const err = (error: string, field?: string, status = 400) => json({ ok: false, error, field }, status);
  if (!f.firstName || !f.lastName) return err('Please enter your first and last name.', 'fname');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.email)) return err('Please enter a valid email address.', 'email');
  if (!/^[+()\-.\s\d]{6,40}$/.test(f.phone) || (f.phone.match(/\d/g) || []).length < 6) return err('Please enter a valid phone number.', 'phone');
  if (!isDate(f.date)) return err('Please choose a date.', 'date');
  if (f.hours !== 6 && f.hours !== 8) return err('Please choose a trip duration.', 'duration');
  if (f.payment !== 'stripe' && f.payment !== 'wise' && f.payment !== 'paypal') return err('Please choose a payment method.', 'payment');
  // PayPal is a permanent option; until the owner's account is connected and authorised no PayPal order can be created
  if (f.payment === 'paypal' && !paypalPaymentsOn(env)) return json({ ok: false, code: 'PAYPAL_UNAVAILABLE', field: 'payment', error: PAYPAL_UNAVAILABLE_MSG }, 503);
  // No checkbox (owner, 2026-11-08): the statement next to the pay button says completing the booking = acceptance.
  // The versions presented and the time are recorded with the reservation (terms_version, consent_at) and, with the
  // hashes of the texts of the page language, in booking_consents; the acceptance itself (booking_consents.accepted_at)
  // is recorded only once the deposit is received and verified (2026-12-19).
  // Balance payment policy (owner rule 2026-12-14): the separate, mandatory checkbox must be ticked for EVERY deposit
  // method. Checked before Turnstile and before anything is written: no hold, no Stripe session, no Wise instructions.
  if (!policyAccepted(fd)) return policyRefused();
  if (!(await human(request, env, String(fd.get('cf-turnstile-response') ?? '')))) return err('Verification failed. Please try again.', undefined, 403);

  const boat = (await boats(d)).find((b) => b.id === f.boatId);
  if (!boat || !boat.active) return err('Please choose a boat.', 'boat');
  const total = priceOf(boat, f.hours);
  if (total == null) return err(`Boat #${boat.number} offers ${durationsOf(boat).map((h) => h + '-hour').join(' or ')} trips only.`, 'duration', 400);
  if (!Number.isInteger(f.people) || f.people < 1 || f.people > Math.min(boat.capacity, 10)) return err(`This boat takes up to ${boat.capacity} people.`, 'people');
  if (f.payment === 'stripe') {
    const m = stripeMode(env);
    if (m === 'off' || m === 'blocked' || !cardEnabled(env)) return err('Card payments temporarily unavailable. Please choose Wise.', 'payment', 503);
  }

  const late = cutoffJson(f.date, 'date'); if (late) return late; // server clock, whatever the page or an old session says
  const s = await getSettings(d);
  const state = (await dayStates(d, boat.id, f.date, f.date))[f.date];
  if (state !== 'available') return json({ ok: false, code: 'UNAVAILABLE', field: 'date', error: UNAVAILABLE_MSG }, 409);

  const id = newId(), ref = newRef(), token = newToken(), now = nowIso();
  const fee = f.payment === 'stripe' ? chargeCents(boat.deposit_usd, s.card_provision_pct) - boat.deposit_usd * 100 // card payment provision (fee_cents)
    : f.payment === 'paypal' ? paypalChargeCents(boat.deposit_usd, s.paypal_fee_pct) - boat.deposit_usd * 100 : 0;
  const holdMs = f.payment === 'stripe' ? s.stripe_hold_minutes * 60e3 : f.payment === 'paypal' ? s.paypal_hold_minutes * 60e3 : s.wise_hold_hours * 3600e3;
  const isTest = isStagingEnv(env, u) || (f.payment === 'paypal' ? paypalMode(env) === 'sandbox' : stripeMode(env) === 'test') ? 1 : 0;
  if (f.payment === 'paypal') await ensurePaypalSchema(d);
  try {
    await d.batch([
      ...sweep(d, now),
      d.prepare(`INSERT INTO reservations (id, ref, token, boat_id, date, hours, slot, holds_slot, hold_expires_at, status, payment_method,
        total_usd, deposit_usd, balance_usd, fee_cents, charge_cents, first_name, last_name, email, phone, people, message, consent_at, terms_version, lang,
        is_test, source, created_at, updated_at) VALUES (?,?,?,?,?,?,0,1,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'online',?,?)`)
        .bind(id, ref, token, boat.id, f.date, f.hours, new Date(Date.now() + holdMs).toISOString(), f.payment === 'wise' ? 'AWAITING_PAYMENT_VERIFICATION' : 'HELD', f.payment,
          total, boat.deposit_usd, total - boat.deposit_usd, fee, boat.deposit_usd * 100 + fee, f.firstName, f.lastName, f.email, f.phone, f.people, f.message, now, TERMS_VERSION, f.lang, isTest, now, now),
      audit(d, 'customer', 'reserve', id, { payment: f.payment, boat: boat.id, date: f.date, hours: f.hours, terms_presented: TERMS_VERSION, page_lang: f.pageLang, balance_policy: BALANCE_POLICY_VERSION }),
      await policyStmt(d, id, f.lang, 'booking_form', now), // same atomic batch: no reservation without its proof of acceptance
      consentInsert(d, { reservationId: id, via: 'booking_form', pageLang: f.pageLang, at: now, paymentInitiated: f.payment === 'wise' }), // evidence row (Wise: instructions issued now)
    ]);
  } catch (e) {
    if (/UNIQUE/i.test(String(e))) return json({ ok: false, code: 'UNAVAILABLE', field: 'date', error: UNAVAILABLE_MSG }, 409);
    throw e;
  }
  const r = (await loadRes(d, 'r.id = ?', id))!;
  const statusUrl = `${u.origin}/book-now/confirmation?ref=${ref}&t=${token}`;
  if (f.payment === 'wise') {
    await sendOnce(env, d, r, 'customer_wise_pending', r.email, M.customerWisePending(r), env.CONTACT_TO);
    await notifyWisePending(env, d, r);
    return json({ ok: true, ref, redirect: statusUrl });
  }
  if (f.payment === 'paypal') {
    const o = await createPaypalOrder(env, d, r, u.origin);
    if (!o.ok) {
      await d.batch([
        d.prepare(`UPDATE reservations SET status = 'EXPIRED', holds_slot = 0, updated_at = ? WHERE id = ?`).bind(nowIso(), id),
        audit(d, 'system', 'paypal_order_failed', id, { status: o.status }),
      ]);
      return err('PayPal checkout is temporarily unavailable. Please try again, or choose Card via Stripe or Wise — your booking details are kept.', 'payment', 502);
    }
    return json({ ok: true, ref, t: token, redirect: o.url });
  }
  const sess = await createCheckout(env, d, r, u.origin);
  if (!sess.ok) {
    await d.batch([
      d.prepare(`UPDATE reservations SET status = 'EXPIRED', holds_slot = 0, updated_at = ? WHERE id = ?`).bind(nowIso(), id),
      audit(d, 'system', 'stripe_session_failed', id, { status: sess.status }),
    ]);
    return err('Card payment is temporarily unavailable. Please try again or choose Wise.', 'payment', 502);
  }
  return json({ ok: true, ref, t: token, redirect: sess.url }); // t = this customer's own status token (lets the page retry cleanly after a "back" from Stripe)
}

// ---------- Stripe ----------
function stripeBase(env: BEnv, origin: string) {
  const o = new URL(origin);
  return env.STRIPE_API_BASE && isLocal(o) && !isProductionEnv(env, o) ? env.STRIPE_API_BASE : 'https://api.stripe.com';
}
async function stripe(env: BEnv, origin: string, path: string, params: Record<string, string>, idem?: string) {
  const r = await fetch(`${stripeBase(env, origin)}${path}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, 'content-type': 'application/x-www-form-urlencoded', ...(idem ? { 'idempotency-key': idem } : {}) },
    body: new URLSearchParams(params),
  }).catch(() => null);
  const body = r ? await r.json().catch(() => ({})) : {};
  return { ok: !!r?.ok, status: r?.status ?? 0, body: body as Record<string, any> };
}

/** Creates a Stripe Checkout session for the card deposit (deposit + payment provision = r.charge_cents) and links it to the reservation (status AWAITING_PAYMENT). */
export async function createCheckout(env: BEnv, d: D1Database, r: Res, origin: string): Promise<{ ok: boolean; url?: string; status?: number }> {
  // Balance payment policy (owner 2026-12-14) / Fort Knox: a session is only ever created for the DEPOSIT of a booking that
  // is still payable — never once the deposit is confirmed (CONFIRMED / REFUND_PENDING / REFUNDED / …), never once any
  // payment is recorded for it, never without the customer's acceptance of the cash-balance rule. Checked BEFORE Stripe is called.
  if (!['HELD', 'AWAITING_PAYMENT'].includes(r.status) || !r.holds_slot || r.payment_method !== 'stripe') return { ok: false, status: 409 };
  if (await d.prepare(`SELECT 1 FROM payments WHERE reservation_id = ? AND status IN ('paid', 'verified') LIMIT 1`).bind(r.id).first()) {
    await audit(d, 'system', 'stripe_session_refused', r.id, { reason: 'payment already recorded' }).run();
    return { ok: false, status: 409 };
  }
  if (!(await policyOf(d, r.id))) return { ok: false, status: 400 };
  const s = await getSettings(d);
  const expires = Math.floor(Date.now() / 1000) + Math.max(30, s.stripe_hold_minutes - 4) * 60; // Stripe minimum: 30 min
  const back = `ref=${r.ref}&t=${r.token}`;
  const res = await stripe(env, origin, '/v1/checkout/sessions', {
    mode: 'payment',
    'payment_method_types[0]': 'card',
    'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': 'usd',
    'line_items[0][price_data][unit_amount]': String(r.charge_cents),
    'line_items[0][price_data][product_data][name]': tl(r.lang, 'Deposit — {boat}, {date}, {h}-hour trip — {ref}', { boat: boatLabel(r), date: r.date, h: r.hours, ref: r.ref }),
    'line_items[0][price_data][product_data][description]': tl(r.lang, 'Booking deposit for your private charter, paid to Exotic Fish Cabo (card price). Remaining balance {amount}: payable in cash directly to your captain on the day of your trip.', { amount: `$${r.balance_usd} USD` }),
    // owner rule 2026-12-14: the same information next to Stripe's pay button (custom_text.submit.message, max 1200 characters)
    'custom_text[submit][message]': `${tl(r.lang, 'Online payments by Stripe or Wise are for the deposit only.')} ${tl(r.lang, 'Your deposit secures your fishing trip. The remaining balance is payable in cash directly to your captain on the day of your trip.')} ${tl(r.lang, 'Please do not send additional payments via Wise, Stripe or bank transfer without our prior written approval.')}`,
    // EXOTIC International 2026-12-13: Stripe Checkout in the customer's language (Hindi is not offered by Stripe → auto)
    ...(langOf(r.lang) !== 'en' ? { locale: ({ fr: 'fr', de: 'de', zh: 'zh', ja: 'ja' } as Record<string, string>)[langOf(r.lang)] || 'auto' } : {}),
    customer_email: r.email,
    client_reference_id: r.ref,
    'metadata[ref]': r.ref,
    'metadata[reservation_id]': r.id,
    'metadata[trip_duration_hours]': String(r.hours),
    'metadata[boat]': `Boat #${r.boat_number}`,
    'metadata[fishing_date]': r.date,
    'payment_intent_data[metadata][ref]': r.ref,
    'payment_intent_data[metadata][trip_duration_hours]': String(r.hours),
    'payment_intent_data[metadata][boat]': `Boat #${r.boat_number}`,
    'payment_intent_data[metadata][fishing_date]': r.date,
    'payment_intent_data[description]': `Exotic Fish Cabo deposit ${r.ref}`,
    success_url: `${origin}${pathIn(r.lang, '/book-now/confirmation')}?${back}`,
    cancel_url: `${origin}${pathIn(r.lang, '/book-now/canceled')}?${back}`,
    expires_at: String(expires),
  }, `${r.id}-${Date.now() >> 16}`);
  if (!res.ok || !res.body.id || !res.body.url) return { ok: false, status: res.status };
  const hold = new Date(Math.max(Date.parse(r.hold_expires_at || nowIso()), (expires + 5 * 60) * 1000)).toISOString();
  // Fort Knox 2026-12-13: the new session is linked ONLY if the booking is still payable; otherwise it is expired at once
  // and no payment URL is returned (no second payment can start on a booking that changed meanwhile).
  const linked = await d.prepare(`UPDATE reservations SET stripe_session_id = ?, status = 'AWAITING_PAYMENT', hold_expires_at = ?, updated_at = ? WHERE id = ? AND holds_slot = 1 AND status IN ('HELD','AWAITING_PAYMENT') AND stripe_session_id IS ? RETURNING id`) // 2026-12-14: a parallel /pay cannot replace a session linked meanwhile
    .bind(res.body.id, hold, nowIso(), r.id, r.stripe_session_id ?? null).first();
  if (!linked) {
    await stripe(env, origin, `/v1/checkout/sessions/${res.body.id}/expire`, {});
    await audit(d, 'system', 'stripe_session_discarded', r.id, { session: res.body.id }).run();
    return { ok: false, status: 409 };
  }
  await d.batch([audit(d, 'system', 'stripe_session_created', r.id, { session: res.body.id }), consentPaymentInitiated(d, r.id)]);
  return { ok: true, url: res.body.url };
}

async function verifyStripeSig(secret: string, payload: string, header: string) {
  const parts = Object.fromEntries(header.split(',').map((p) => p.split('=') as [string, string]).filter((p) => p.length === 2)) as Record<string, string>;
  const sigs = header.split(',').filter((p) => p.startsWith('v1=')).map((p) => p.slice(3));
  const t = Number(parts.t);
  if (!t || !sigs.length || Math.abs(Date.now() / 1000 - t) > 300) return false;
  const expected = await hmacHex(secret, `${t}.${payload}`);
  return sigs.some((s) => safeEqual(s, expected));
}

export async function apiStripeWebhook(request: Request, env: BEnv, ctx?: ExecutionContext) {
  if (request.method !== 'POST') return json({ ok: false }, 405);
  if (!env.STRIPE_WEBHOOK_SECRET) return json({ ok: false, error: 'not configured' }, 503);
  const payload = await request.text();
  if (!(await verifyStripeSig(env.STRIPE_WEBHOOK_SECRET, payload, request.headers.get('stripe-signature') || ''))) return json({ ok: false, error: 'bad signature' }, 400);
  let ev: { id: string; type: string; livemode?: boolean; data: { object: Record<string, any> } };
  try { ev = JSON.parse(payload); } catch { return json({ ok: false }, 400); }
  const d = await db(env);
  const ins = await d.prepare(`INSERT INTO payment_events (id, provider, type, result, received_at) VALUES (?, 'stripe', ?, 'processing', ?) ON CONFLICT(id) DO NOTHING RETURNING id`)
    .bind(ev.id, ev.type, nowIso()).first();
  if (!ins) return json({ ok: true, duplicate: true }); // Stripe retry of an event already handled
  try {
    const result = await handleStripeEvent(env, d, ev, new URL(request.url).origin);
    await d.prepare(`UPDATE payment_events SET result = ?, reservation_id = ? WHERE id = ?`).bind(result.result, result.reservationId ?? null, ev.id).run();
    return json({ ok: true, result: result.result });
  } catch (e) {
    await d.prepare(`DELETE FROM payment_events WHERE id = ?`).bind(ev.id).run(); // let Stripe retry
    console.log('webhook error', String(e));
    return json({ ok: false }, 500);
  }
}

async function handleStripeEvent(env: BEnv, d: D1Database, ev: { type: string; livemode?: boolean; data: { object: Record<string, any> } }, origin: string): Promise<{ result: string; reservationId?: string }> {
  const o = ev.data.object;
  if (ev.livemode && stripeMode(env) !== 'live') return { result: 'ignored_livemode' };
  if (ev.type === 'charge.refunded') {
    const r = await loadRes(d, 'r.stripe_payment_intent = ?', o.payment_intent);
    if (!r) return { result: 'unknown_payment' };
    const full = o.amount_refunded >= o.amount;
    await d.batch([
      d.prepare(`UPDATE reservations SET status = ?, holds_slot = CASE WHEN ? THEN 0 ELSE holds_slot END, updated_at = ? WHERE id = ?`).bind(full ? 'REFUNDED' : r.status, full ? 1 : 0, nowIso(), r.id),
      d.prepare(`INSERT INTO payments (reservation_id, provider, amount_cents, currency, status, external_id, created_at) VALUES (?, 'stripe', ?, ?, 'refunded', ?, ?)`).bind(r.id, -o.amount_refunded, o.currency, o.id, nowIso()),
      audit(d, 'stripe', full ? 'refunded' : 'partially_refunded', r.id, { amount_refunded: o.amount_refunded }),
    ]);
    return { result: full ? 'refunded' : 'partial_refund', reservationId: r.id };
  }
  if (!['checkout.session.completed', 'checkout.session.async_payment_succeeded', 'checkout.session.expired', 'checkout.session.async_payment_failed'].includes(ev.type)) return { result: 'ignored' };
  const r = await loadRes(d, 'r.stripe_session_id = ?', o.id) || (o.metadata?.reservation_id ? await loadRes(d, 'r.id = ? AND r.ref = ?', o.metadata.reservation_id, o.metadata.ref) : null);
  if (!r) return { result: 'unknown_session' };

  if (ev.type === 'checkout.session.expired' || ev.type === 'checkout.session.async_payment_failed') {
    // only the current session counts (a newer payment link may exist); never touches a confirmed booking
    const upd = await d.prepare(`UPDATE reservations SET status = 'EXPIRED', holds_slot = 0, updated_at = ? WHERE id = ? AND stripe_session_id = ? AND status IN ('HELD','AWAITING_PAYMENT') AND source = 'online' RETURNING id`)
      .bind(nowIso(), r.id, o.id).first();
    await audit(d, 'stripe', ev.type === 'checkout.session.expired' ? 'session_expired' : 'payment_failed', r.id, { session: o.id, released: !!upd }).run();
    return { result: upd ? 'released' : 'noop', reservationId: r.id };
  }

  if (o.payment_status !== 'paid') return { result: 'not_paid_yet', reservationId: r.id };
  if (['CONFIRMED', 'REFUND_PENDING', 'REFUNDED', 'PAYMENT_EXCEPTION'].includes(r.status) && r.stripe_payment_intent === o.payment_intent) return { result: 'already_processed', reservationId: r.id };
  const now = nowIso();
  await d.prepare(`INSERT INTO payments (reservation_id, provider, amount_cents, currency, status, external_id, created_at) VALUES (?, 'stripe', ?, ?, 'paid', ?, ?)`)
    .bind(r.id, o.amount_total, o.currency, o.payment_intent || o.id, now).run();

  // Fort Knox 2026-12-13: a booking that is already settled (CONFIRMED / refund in progress / refunded) is NEVER downgraded
  // by a second payment: it keeps its status, its date (holds_slot) and its original Stripe session/payment. The extra
  // charge is recorded above and the owner is alerted to refund it.
  if (['CONFIRMED', 'REFUND_PENDING', 'REFUNDED', 'PAYMENT_EXCEPTION'].includes(r.status)) { // 2026-12-14: + PAYMENT_EXCEPTION (one alert per extra payment)
    await audit(d, 'stripe', 'duplicate_payment', r.id, { session: o.id, payment_intent: o.payment_intent, amount_total: o.amount_total }).run();
    if (env.CONTACT_TO) await sendOnce(env, d, r, `owner_duplicate_${o.payment_intent || o.id}`, env.CONTACT_TO, M.ownerDuplicatePayment(r, `Extra payment ${o.payment_intent || o.id}: ${(Number(o.amount_total) / 100).toFixed(2)} ${String(o.currency).toUpperCase()} (Checkout session ${o.id}).`, adminUrl(env)), r.email || undefined);
    return { result: 'duplicate_payment', reservationId: r.id };
  }
  // signed webhook + paid: the deposit is received and verified (booking evidence), even when the booking cannot be confirmed
  const problem = async (msg: string) => { await consentPaid(d, r.id, 'stripe_webhook', false, now).run(); return markException(env, d, r, msg, { session: o.id, payment_intent: o.payment_intent, amount_total: o.amount_total }); };
  if (o.amount_total !== r.charge_cents || String(o.currency).toLowerCase() !== 'usd') return problem(`Amount mismatch: received ${o.amount_total} ${o.currency}, expected ${r.charge_cents} usd.`);
  if (r.stripe_session_id !== o.id) await d.prepare(`UPDATE reservations SET stripe_session_id = ? WHERE id = ?`).bind(o.id, r.id).run();

  // normal case: the reservation still holds its slot
  let ok = await d.prepare(`UPDATE reservations SET status = 'CONFIRMED', stripe_payment_intent = ?, hold_expires_at = NULL, updated_at = ?
                            WHERE id = ? AND holds_slot = 1 AND status IN ('HELD','AWAITING_PAYMENT') RETURNING id`).bind(o.payment_intent, now, r.id).first();
  if (!ok && (r.status === 'EXPIRED' || r.status === 'CANCELED')) {
    // late payment: the hold was released — take the slot back only if it is still free and the date is not blocked.
    // Booking deadline (2026-12-01): a released hold is NOT revived after 15:00 the day before (no new last-minute
    // booking) → payment exception: the owner refunds or moves the date (docs/CUTOFF-15H.md, owner decision D2).
    if (cutoffPassed(r.date)) return problem('Deposit received after the reservation had expired and after the booking deadline (3:00 PM Los Cabos time the day before the trip). The booking was NOT confirmed. Please refund the customer or offer another date.');
    const blocked = await d.prepare(`SELECT 1 FROM blocked_dates WHERE boat_id IN (?, '*') AND date = ?`).bind(r.boat_id, r.date).first();
    if (!blocked) {
      try {
        ok = await d.prepare(`UPDATE reservations SET status = 'CONFIRMED', holds_slot = 1, stripe_payment_intent = ?, hold_expires_at = NULL, updated_at = ?
                              WHERE id = ? AND holds_slot = 0 RETURNING id`).bind(o.payment_intent, now, r.id).first();
      } catch (e) { if (!/UNIQUE/i.test(String(e))) throw e; ok = null; }
    }
    if (!ok) return problem('Deposit received after the reservation had expired, and the date is no longer available. Please refund the customer or offer another date.');
    await audit(d, 'stripe', 'late_payment_confirmed', r.id).run();
  }
  if (!ok) return problem(`Payment received for a booking in status ${r.status}.`);
  await d.batch([audit(d, 'stripe', 'confirmed', r.id, { payment_intent: o.payment_intent, amount: o.amount_total }), consentPaid(d, r.id, 'stripe_webhook', true, now)]);
  await notifyConfirmed(env, d, r.id);
  return { result: 'confirmed', reservationId: r.id };
}

async function markException(env: BEnv, d: D1Database, r: Res, problem: string, details: unknown) {
  // 2026-12-14 (SECURITY MASTER P1): a booking confirmed meanwhile by a concurrent webhook is NEVER downgraded or released:
  // the payment is treated as an extra payment (owner alert, nothing changed automatically).
  const changed = await d.prepare(`UPDATE reservations SET status = 'PAYMENT_EXCEPTION', holds_slot = 0, updated_at = ? WHERE id = ? AND status NOT IN ('CONFIRMED','REFUND_PENDING','REFUNDED') RETURNING id`).bind(nowIso(), r.id).first();
  if (!changed) {
    const cur = (await loadRes(d, 'r.id = ?', r.id))!;
    const x = (details || {}) as { payment_intent?: string; session?: string; amount_total?: number };
    await audit(d, 'stripe', 'duplicate_payment', r.id, { problem, details }).run();
    if (env.CONTACT_TO) await sendOnce(env, d, cur, `owner_duplicate_${x.payment_intent || x.session || 'unknown'}`, env.CONTACT_TO, M.ownerDuplicatePayment(cur, `Extra payment ${x.payment_intent || x.session || ''}: ${problem}`, adminUrl(env)), cur.email || undefined);
    return { result: 'duplicate_payment', reservationId: r.id };
  }
  await audit(d, 'system', 'payment_exception', r.id, { problem, details }).run();
  const fresh = (await loadRes(d, 'r.id = ?', r.id))!;
  if (env.CONTACT_TO) await sendOnce(env, d, fresh, 'owner_exception', env.CONTACT_TO, M.ownerException(fresh, problem, adminUrl(env)), fresh.email || undefined);
  return { result: 'payment_exception', reservationId: r.id };
}

// ---------- emails ----------
export async function sendLogged(env: BEnv, d: D1Database, r: Res | null, kind: string, to: string, m: { subject: string; text: string; html: string }, replyTo?: string) {
  const res = await M.sendEmail(env, to, m.subject, m.text, m.html, replyTo);
  await d.prepare(`INSERT INTO email_log (reservation_id, kind, recipient, subject, status, at, body) VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .bind(r?.id ?? null, kind, to, m.subject, res.dryRun ? 'dry_run' : res.ok ? 'sent' : `failed_${res.status ?? 0}`, nowIso(), m.text).run();
  return res.ok;
}

/* Once-only notifications with bounded retries (pre-launch audit B3, 2026-11-09). No new table or column: email_log
 * is the record. Statuses: 'sending' (claimed, in flight) → 'sent' | 'dry_run' (accepted / nothing configured) |
 * 'failed_<http status>' (transient: retried by the hourly job) | 'rejected_<http status>' (permanent 4xx: never retried).
 * One (reservation, kind) is sent at most once: the claim is a single conditional INSERT, so two runs at the same time
 * cannot both send. A 'sending' row older than 10 minutes (worker stopped mid-send) counts as a failed attempt. */
export const EMAIL_MAX_ATTEMPTS = 5;
export const EMAIL_RETRY_WINDOW_MS = 3 * 864e5;
const PERMANENT = (status?: number) => !!status && status >= 400 && status < 500 && status !== 408 && status !== 429;
export async function sendOnce(env: BEnv, d: D1Database, r: Res, kind: string, to: string, m: { subject: string; text: string; html: string; headers?: Record<string, string> }, replyTo?: string): Promise<'sent' | 'failed' | 'skipped'> {
  const stale = new Date(Date.now() - 10 * 60e3).toISOString();
  const claim = await d.prepare(`INSERT INTO email_log (reservation_id, kind, recipient, subject, status, at, body)
      SELECT ?1, ?2, ?3, ?4, 'sending', ?5, ?6
      WHERE NOT EXISTS (SELECT 1 FROM email_log WHERE reservation_id = ?1 AND kind = ?2
                          AND (status IN ('sent', 'dry_run') OR status LIKE 'rejected%' OR (status = 'sending' AND at > ?7)))
        AND (SELECT COUNT(*) FROM email_log WHERE reservation_id = ?1 AND kind = ?2 AND (status LIKE 'failed%' OR status = 'sending')) < ?8
      RETURNING id`).bind(r.id, kind, to, m.subject, nowIso(), m.text, stale, EMAIL_MAX_ATTEMPTS).first<{ id: number }>();
  if (!claim) return 'skipped';
  const res = await M.sendEmail(env, to, m.subject, m.text, m.html, replyTo, m.headers);
  const status = res.dryRun ? 'dry_run' : res.ok ? 'sent' : `${PERMANENT(res.status) ? 'rejected' : 'failed'}_${res.status ?? 0}`;
  await d.prepare(`UPDATE email_log SET status = ?, at = ? WHERE id = ?`).bind(status, nowIso(), claim.id).run();
  return res.ok ? 'sent' : 'failed';
}

/** "WISE — PENDING PAYMENT" alert to the owner, at most once per booking (sent at creation, retried by the hourly job). */
export async function notifyWisePending(env: BEnv, d: D1Database, r: Res) {
  if (!env.CONTACT_TO || r.payment_method !== 'wise') return;
  await sendOnce(env, d, r, 'owner_wise_pending', env.CONTACT_TO, M.ownerWisePending(r, adminUrl(env)), r.email || undefined);
}

/** Owner notification + customer deposit receipt, each sent at most once (atomic claim; released again if the send fails → retried by the cron). */
export async function notifyConfirmed(env: BEnv, d: D1Database, id: string) {
  const r = await loadRes(d, `r.id = ? AND r.status = 'CONFIRMED'`, id);
  if (!r) return;
  if (env.CONTACT_TO && (await d.prepare(`UPDATE reservations SET owner_notified_at = ? WHERE id = ? AND owner_notified_at IS NULL RETURNING id`).bind(nowIso(), id).first())) {
    if (!(await sendLogged(env, d, r, 'owner_confirmed', env.CONTACT_TO, M.ownerConfirmed(r, adminUrl(env)), r.email || undefined)))
      await d.prepare(`UPDATE reservations SET owner_notified_at = NULL WHERE id = ?`).bind(id).run();
  }
  // 2nd private owner notification (WhatsApp) — hook only, NOT operational until the owner validates a provider (owner-alert.ts)
  await notifyOwnerWhatsApp(env, d, r, sendOnce).catch((e) => console.log('owner whatsapp hook error', String(e)));
  if (r.email && await d.prepare(`UPDATE reservations SET customer_notified_at = ? WHERE id = ? AND customer_notified_at IS NULL RETURNING id`).bind(nowIso(), id).first()) {
    // automatic customer email = deposit RECEIPT only; the official confirmation is sent personally by the owner
    if (!(await sendLogged(env, d, r, 'customer_deposit_receipt', r.email, M.customerDepositReceipt(r), env.CONTACT_TO)))
      await d.prepare(`UPDATE reservations SET customer_notified_at = NULL WHERE id = ?`).bind(id).run();
  }
}

// ---------- customer status / checkout return ----------
async function byRefToken(d: D1Database, ref: string, token: string) {
  if (!/^EFC-[A-Z0-9]{6}$/.test(ref) || !/^[a-f0-9]{48}$/.test(token)) return null;
  const r = await loadRes(d, 'r.ref = ?', ref);
  return r && safeEqual(r.token, token) ? r : null;
}

export async function apiStatus(request: Request, env: BEnv) {
  const u = new URL(request.url);
  const d = await db(env);
  await runSweep(d);
  const r = await byRefToken(d, u.searchParams.get('ref') || '', u.searchParams.get('t') || '');
  if (!r) return json({ ok: false, error: 'Booking not found' }, 404);
  const policy = await policyOf(d, r.id);
  // Wise payment details only while the Wise DEPOSIT is awaited, and only once the cash-balance rule is accepted (never for a
  // confirmed / refunded / expired booking: owner rule 2026-12-14 — a guest had paid his balance to the Wise account)
  const wiseOpen = r.payment_method === 'wise' && r.status === 'AWAITING_PAYMENT_VERIFICATION' && !!policy;
  return json({
    ok: true, ref: r.ref, status: r.status, policyAccepted: !!policy, policyVersion: BALANCE_POLICY_VERSION, boat: boatLabel(r), date: r.date, hours: r.hours, people: r.people, firstName: r.first_name,
    total: r.total_usd, deposit: r.deposit_usd, balance: r.balance_usd, chargeCents: r.charge_cents, feeCents: r.fee_cents, payment: r.payment_method,
    price: r.payment_method === 'stripe' ? r.total_usd + r.fee_cents / 100 : r.total_usd, // the customer's price: card price (provision included) or Wise price
    instructionsEmailed: wiseOpen ? !!(await d.prepare(`SELECT 1 FROM email_log WHERE reservation_id = ? AND kind IN ('customer_wise_pending','customer_wise_pending_resend') AND status = 'sent'`).bind(r.id).first()) : null,
    holdExpiresAt: r.hold_expires_at, wiseUrl: wiseOpen ? M.WISE_PAY_URL : null, test: !!r.is_test,
    canPay: r.payment_method === 'stripe' && r.status === 'AWAITING_PAYMENT' && !!r.hold_expires_at && Date.parse(r.hold_expires_at) > Date.now() && !cutoffPassed(r.date),
  });
}

/** Customer left Stripe Checkout: release the date right away (online bookings only) and expire the session. */
export async function apiCancelCheckout(request: Request, env: BEnv) {
  if (request.method !== 'POST' || !sameOrigin(request)) return json({ ok: false }, 405);
  const { ref = '', t = '' } = (await request.json().catch(() => ({}))) as { ref?: string; t?: string };
  const d = await db(env);
  const r = await byRefToken(d, ref, t);
  if (!r) return json({ ok: false }, 404);
  if (r.source !== 'online' || !['HELD', 'AWAITING_PAYMENT'].includes(r.status)) return json({ ok: true, status: r.status });
  const u = new URL(request.url);
  if (r.payment_method === 'paypal') return cancelPaypal(env, d, r, u.origin);
  if (r.stripe_session_id) {
    const x = await stripe(env, u.origin, `/v1/checkout/sessions/${r.stripe_session_id}/expire`, {});
    // already paid/complete → leave it to the webhook
    if (!x.ok && x.body?.error?.code !== 'checkout_session_expired' && !/expired/i.test(String(x.body?.error?.message ?? ''))) return json({ ok: true, status: r.status, pending: true });
  }
  await d.batch([
    d.prepare(`UPDATE reservations SET status = 'CANCELED', holds_slot = 0, updated_at = ? WHERE id = ? AND status IN ('HELD','AWAITING_PAYMENT')`).bind(nowIso(), r.id),
    audit(d, 'customer', 'checkout_canceled', r.id),
  ]);
  return json({ ok: true, status: 'CANCELED' });
}

/** Payment link for a booking that is still held (second trip recorded by the owner, or a retry). */
export async function apiPay(request: Request, env: BEnv) {
  const u = new URL(request.url);
  const d = await db(env);
  await runSweep(d);
  const r = await byRefToken(d, u.searchParams.get('ref') || '', u.searchParams.get('t') || '');
  const back = (msg: string) => Response.redirect(`${u.origin}/book-now/confirmation?ref=${encodeURIComponent(u.searchParams.get('ref') || '')}&t=${encodeURIComponent(u.searchParams.get('t') || '')}&m=${msg}`, 303);
  if (!r) return back('notfound');
  if (r.payment_method !== 'stripe' || r.status !== 'AWAITING_PAYMENT' || !r.holds_slot) return back('nopay');
  // owner rule 2026-12-14: no payment link without the customer's acceptance of the cash-balance rule — the status page
  // shows the rule and the checkbox first (POST /api/booking/accept-policy), then comes back here. No session is created.
  if (!(await policyOf(d, r.id))) return back('policy');
  if (cutoffPassed(r.date)) return back('closed'); // no NEW payment session after the deadline (an open one may still finish before it expires)
  const m = stripeMode(env);
  if (m === 'off' || m === 'blocked' || !cardEnabled(env)) return back('unavailable');
  if (!(await rateLimit(d, `pay:${r.id}`, 10, 3600))) return back('later');
  if (r.stripe_session_id) {
    // only one open session at a time. Fort Knox 2026-12-13: if the old session cannot be expired (already paid, or
    // Stripe unreachable), NO new session is created — that is what made a second payment possible.
    const x = await stripe(env, u.origin, `/v1/checkout/sessions/${r.stripe_session_id}/expire`, {});
    if (!x.ok && !/only.*open|expired|status.*expired/i.test(String(x.body?.error?.message || ''))) return back('later');
    if (!x.ok && /complete/i.test(String(x.body?.error?.message || ''))) return back('later');
  }
  const s = await createCheckout(env, d, r, u.origin);
  return s.ok ? Response.redirect(s.url!, 303) : back('unavailable');
}

/** POST /api/booking/accept-policy {ref, t, balance_policy: 'accepted', balance_policy_version, lang} — the customer of a
 * booking that has no acceptance yet (deposit link or Wise instructions sent by the owner for a phone booking / second trip)
 * accepts the cash-balance rule on the status page, before any deposit payment. Only while the deposit is still awaited;
 * never changes the booking itself. Idempotent (the first acceptance is kept). */
export async function apiAcceptPolicy(request: Request, env: BEnv) {
  if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);
  if (!sameOrigin(request)) return json({ ok: false, error: 'Forbidden' }, 403);
  const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const get = { get: (k: string) => b[k] };
  if (!policyAccepted(get)) return policyRefused();
  const d = await db(env);
  const ip = request.headers.get('cf-connecting-ip') || 'local';
  if (!(await rateLimit(d, `policy:${ip}`, 20, 3600))) return json({ ok: false, error: 'Too many attempts. Please try again later.' }, 429);
  const r = await byRefToken(d, String(b.ref || ''), String(b.t || ''));
  if (!r) return json({ ok: false, error: 'Booking not found' }, 404);
  if (!r.holds_slot || !['HELD', 'AWAITING_PAYMENT', 'AWAITING_PAYMENT_VERIFICATION'].includes(r.status)) return json({ ok: false, code: 'NOT_PAYABLE', error: 'This booking does not need a deposit payment.' }, 409);
  if (!(await policyOf(d, r.id))) await d.batch([await policyStmt(d, r.id, String(b.lang || r.lang || 'en'), 'status_page'), audit(d, 'customer', 'balance_policy_accepted', r.id, { version: BALANCE_POLICY_VERSION, via: 'status_page' })]);
  return json({ ok: true });
}

// ---------- cron ----------
export async function cron(env: BEnv) {
  const summary = { expired: 0, customerExpiryEmails: 0, ownerExpiryEmails: 0, confirmationRetries: 0, emailRetries: 0, reviewRequests: 0 };
  if (!env.DB) return summary;
  const d = await db(env);
  const sw = await runSweep(d);
  summary.expired = (sw[1] as any)?.meta?.changes ?? 0;
  const since = new Date(Date.now() - EMAIL_RETRY_WINDOW_MS).toISOString();
  const failedOf = (kinds: string) => `EXISTS (SELECT 1 FROM email_log e WHERE e.reservation_id = r.id AND e.kind IN (${kinds}) AND (e.status LIKE 'failed%' OR e.status = 'sending'))`;
  // Wise reservations released after the deadline (by this job or by any earlier request): customer + owner notices,
  // each once (sendOnce). Candidates = not processed yet, or processed with a failed notice still to retry.
  const { results: expired } = await d.prepare(`SELECT ${RES_COLS} FROM reservations r JOIN boats b ON b.id = r.boat_id
     WHERE r.status = 'EXPIRED' AND r.payment_method = 'wise' AND r.updated_at > ?
       AND (r.expiry_notified_at IS NULL OR ${failedOf("'customer_wise_expired','owner_wise_expired'")}) LIMIT 20`).bind(since).all<Res>();
  for (const r of expired) {
    if (r.email && (await sendOnce(env, d, r, 'customer_wise_expired', r.email, M.customerWiseExpired(r), env.CONTACT_TO)) === 'sent') summary.customerExpiryEmails++;
    if (env.CONTACT_TO && (await sendOnce(env, d, r, 'owner_wise_expired', env.CONTACT_TO, M.ownerWiseExpired(r, adminUrl(env)), r.email || undefined)) === 'sent') summary.ownerExpiryEmails++;
    await d.prepare(`UPDATE reservations SET expiry_notified_at = ? WHERE id = ? AND expiry_notified_at IS NULL`).bind(nowIso(), r.id).run();
  }
  // Wise still awaiting verification (before its deadline): retry the customer instructions / owner alert that FAILED
  const { results: pending } = await d.prepare(`SELECT ${RES_COLS} FROM reservations r JOIN boats b ON b.id = r.boat_id
     WHERE r.status = 'AWAITING_PAYMENT_VERIFICATION' AND r.payment_method = 'wise' AND r.created_at > ? AND r.hold_expires_at > ?
       AND ${failedOf("'customer_wise_pending','owner_wise_pending'")} LIMIT 20`).bind(since, nowIso()).all<Res>();
  for (const r of pending) {
    if (r.email && (await sendOnce(env, d, r, 'customer_wise_pending', r.email, M.customerWisePending(r), env.CONTACT_TO)) === 'sent') summary.emailRetries++;
    if (r.source === 'online' && env.CONTACT_TO && (await sendOnce(env, d, r, 'owner_wise_pending', env.CONTACT_TO, M.ownerWisePending(r, adminUrl(env)), r.email || undefined)) === 'sent') summary.emailRetries++;
  }
  // "ACTION REQUIRED" (payment received, booking NOT confirmed) that failed: retried with the recorded problem
  const { results: exc } = await d.prepare(`SELECT ${RES_COLS} FROM reservations r JOIN boats b ON b.id = r.boat_id
     WHERE r.status = 'PAYMENT_EXCEPTION' AND r.updated_at > ? AND ${failedOf("'owner_exception'")} LIMIT 20`).bind(since).all<Res>();
  for (const r of exc) {
    const a = await d.prepare(`SELECT details FROM audit_log WHERE reservation_id = ? AND action = 'payment_exception' ORDER BY id DESC LIMIT 1`).bind(r.id).first<{ details: string }>();
    let problem = 'Payment received but the booking could not be confirmed. Check the booking dashboard.';
    try { problem = JSON.parse(a?.details || '{}').problem || problem; } catch {}
    if (env.CONTACT_TO && (await sendOnce(env, d, r, 'owner_exception', env.CONTACT_TO, M.ownerException(r, problem, adminUrl(env)), r.email || undefined)) === 'sent') summary.emailRetries++;
  }
  // confirmation emails whose delivery failed earlier
  const { results: unsent } = await d.prepare(`SELECT id FROM reservations WHERE status = 'CONFIRMED' AND (owner_notified_at IS NULL OR (customer_notified_at IS NULL AND email <> '')) AND updated_at > ? LIMIT 20`)
    .bind(new Date(Date.now() - 3 * 864e5).toISOString()).all<{ id: string }>();
  for (const { id } of unsent) { await notifyConfirmed(env, d, id); summary.confirmationRetries++; }
  // private owner WhatsApp notifications that failed (hook; does nothing while no provider is configured)
  const { results: waFailed } = await d.prepare(`SELECT DISTINCT r.id FROM reservations r JOIN email_log e ON e.reservation_id = r.id AND e.kind = ?
     WHERE r.status = 'CONFIRMED' AND r.updated_at > ? AND (e.status LIKE 'failed%' OR (e.status = 'sending' AND e.at < ?))
       AND NOT EXISTS (SELECT 1 FROM email_log s WHERE s.reservation_id = r.id AND s.kind = ? AND s.status = 'sent') LIMIT 20`)
    .bind(OWNER_ALERT_KIND, since, new Date(Date.now() - 10 * 60e3).toISOString(), OWNER_ALERT_KIND).all<{ id: string }>();
  for (const { id } of waFailed) { const r = await loadRes(d, `r.id = ? AND r.status = 'CONFIRMED'`, id); if (r) await notifyOwnerWhatsApp(env, d, r, sendOnce); }
  // Google review request the day after the trip (owner GO 2026-12-22): once per reservation, production only (review.ts)
  try { summary.reviewRequests = await sendReviewRequests(env, d, env.SITE_ENV === 'production' ? 'https://fish-cabo.com' : (env.SITE_URL || 'https://fish-cabo.com')); } catch (e) { console.log('review requests', String(e)); }
  // housekeeping (free-plan friendly)
  await d.prepare(`DELETE FROM rate_limits WHERE window_start < ?`).bind(Math.floor(Date.now() / 1000) - 86400).run();
  return summary;
}

// PayPal module shares the booking helpers (no duplicated confirmation logic)
wirePaypal({ db, loadRes, audit, markException, notifyConfirmed, byRefToken, boatLabel });
