// Google review request after a trip (owner GO 2026-12-22, option B validated by SECURITY MASTER under conditions).
// ONE email per reservation (sendOnce, kind REVIEW_KIND), the day after the trip date, from 9:00 AM Los Cabos time, only when:
//  - the reservation is CONFIRMED (a canceled, refunded, expired or moved trip never qualifies; a moved trip uses its new date),
//    is not a test, has an email, and its trip date was yesterday (or the day before, catch-up after an outage);
//  - the customer was presented a privacy notice that includes purpose i) "ask for your feedback on your trip"
//    (booking_consents.privacy_version from privacy:2026-12; no row = booking before 2026-12-19 = never contacted);
//  - the email address did not unsubscribe (review_optout, SHA-256 of the lowercased address only, no address stored).
// Same text and the same official Google link for every customer: no incentive, no filtering of unhappy guests, no data in the
// review link. Unsubscribe: signed link to a confirmation page (POST), so a mail scanner opening the link changes nothing.
// Production only; the local test harness (mock Resend on 127.0.0.1) is the single exception (tests/review-request.mjs).
import { sendOnce, audit, RES_COLS } from './core';
import { reviewRequestEmail } from './emails';
import type { Res } from './emails';
import { tl, langOf } from './i18n';
import { localToday, addDays, sha256Hex, hmacHex, safeEqual, nowIso, clockNow, TZ, esc, rateLimit } from './util';

export const REVIEW_KIND = 'customer_review_request';
export const GOOGLE_REVIEW_URL = 'https://g.page/r/CVkU9WoXqp_DEBM/review'; // official Business Profile "write a review" link (src/data/site.ts)
const MIN_PRIVACY = 'privacy:2026-12'; // first privacy notice with purpose i) (feedback on the trip)
const SEND_FROM_HOUR = 9; // local time: never an email in the middle of the night
type Env = { SITE_ENV?: string; RESEND_API_BASE?: string; CONTACT_TO?: string };

const localMock = (env: Env) => env.SITE_ENV !== 'production' && /^http:\/\/127\.0\.0\.1:\d+$/.test(env.RESEND_API_BASE || '');
export const reviewSendingAllowed = (env: Env) => env.SITE_ENV === 'production' || localMock(env);
const localHour = (ts = clockNow()) => Number(new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', hourCycle: 'h23' }).format(new Date(ts)));
export const emailHash = (email: string) => sha256Hex(`efc-review-optout|${String(email || '').trim().toLowerCase()}`);
const optoutSig = (r: { id: string; token: string }) => hmacHex(r.token, `review-optout|${r.id}`);
export async function optoutUrl(base: string, r: { id: string; token: string }) {
  return `${base}/api/booking/review-optout?r=${encodeURIComponent(r.id)}&s=${await optoutSig(r)}`;
}

/** Hourly job: send the due review requests. Returns the number of emails accepted by the provider. */
export async function sendReviewRequests(env: Env, d: D1Database, base = 'https://fish-cabo.com'): Promise<number> {
  if (!reviewSendingAllowed(env)) return 0;
  if (!localMock(env) && localHour() < SEND_FROM_HOUR) return 0;
  const yesterday = addDays(localToday(), -1);
  const { results } = await d.prepare(`SELECT ${RES_COLS} FROM reservations r JOIN boats b ON b.id = r.boat_id
     WHERE r.status = 'CONFIRMED' AND r.is_test = 0 AND r.email IS NOT NULL AND r.email <> ''
       AND r.date BETWEEN ? AND ?
       AND EXISTS (SELECT 1 FROM booking_consents c WHERE c.reservation_id = r.id AND c.privacy_version IS NOT NULL AND c.privacy_version >= ?)
       AND NOT EXISTS (SELECT 1 FROM email_log e WHERE e.reservation_id = r.id AND e.kind = ? AND (e.status IN ('sent', 'dry_run') OR e.status LIKE 'rejected%'))
     LIMIT 20`).bind(addDays(yesterday, -1), yesterday, MIN_PRIVACY, REVIEW_KIND).all<Res>();
  let sent = 0;
  for (const r of results) {
    const out = await d.prepare(`SELECT 1 FROM review_optout WHERE email_sha256 = ?`).bind(await emailHash(r.email)).first();
    if (out) continue;
    const m = reviewRequestEmail(r, GOOGLE_REVIEW_URL, await optoutUrl(base, r));
    if ((await sendOnce(env as never, d, r, REVIEW_KIND, r.email, m, env.CONTACT_TO)) === 'sent') sent++;
  }
  return sent;
}

const page = (lang: string, title: string, body: string, status = 200) => new Response(`<!doctype html><html lang="${langOf(lang)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0 16px;background:#f4f1ea;font:16px/1.55 Arial,Helvetica,sans-serif;color:#111"><main style="max-width:560px;margin:40px auto;background:#fff;padding:28px 24px;border-radius:12px">
<p style="font-weight:700;letter-spacing:.04em;margin:0 0 14px">EXOTIC FISH CABO</p><h1 style="font-size:21px;margin:0 0 14px">${esc(title)}</h1>${body}</main></body></html>`,
  { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff',
    'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'" } });

/** GET: confirmation page with one button. POST: records the opt-out (hash of the address only). Never reveals the address. */
export async function apiReviewOptout(request: Request, d: D1Database): Promise<Response> {
  const u = new URL(request.url);
  const form = request.method === 'POST' ? await request.formData().catch(() => null) : null;
  const id = String(form?.get('r') ?? u.searchParams.get('r') ?? '').slice(0, 64);
  const s = String(form?.get('s') ?? u.searchParams.get('s') ?? '').slice(0, 128);
  const ip = request.headers.get('cf-connecting-ip') || 'local';
  if (!(await rateLimit(d, `review-optout:${ip}`, 20, 3600))) return page('en', 'Too many requests', '<p>Please try again in an hour, or write to <a href="mailto:contact@fish-cabo.com">contact@fish-cabo.com</a>.</p>', 429);
  const r = id ? await d.prepare(`SELECT id, token, email, lang FROM reservations WHERE id = ?`).bind(id).first<{ id: string; token: string; email: string; lang: string | null }>() : null;
  const valid = !!r && !!s && safeEqual(s, await optoutSig(r));
  const lang = r?.lang || 'en';
  if (!valid) return page('en', 'Link not valid', '<p>This link is not valid. To stop receiving review requests, simply reply to our email or write to <a href="mailto:contact@fish-cabo.com">contact@fish-cabo.com</a>.</p>');
  if (request.method === 'POST') {
    const h = await emailHash(r!.email);
    await d.prepare(`INSERT INTO review_optout (email_sha256, at) VALUES (?, ?) ON CONFLICT(email_sha256) DO NOTHING`).bind(h, nowIso()).run();
    await audit(d, 'customer', 'review_optout', r!.id).run();
    return page(lang, tl(lang, 'You will not receive review requests from us any more.'), `<p>${esc(tl(lang, 'Thank you. If you change your mind, you can always write to us at contact@fish-cabo.com.'))}</p>`);
  }
  return page(lang, tl(lang, 'Stop review requests'), `<p>${esc(tl(lang, 'Click the button below to stop receiving review requests from Exotic Fish Cabo.'))}</p>
<form method="post" action="/api/booking/review-optout"><input type="hidden" name="r" value="${esc(r!.id)}"><input type="hidden" name="s" value="${esc(s)}">
<button type="submit" style="min-height:44px;padding:0 20px;font:600 16px Arial,Helvetica,sans-serif;background:#111;color:#fff;border:0;border-radius:8px;cursor:pointer">${esc(tl(lang, 'Stop review requests'))}</button></form>`);
}
