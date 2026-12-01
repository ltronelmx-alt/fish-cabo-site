// PRIVATE owner WhatsApp notification for each CONFIRMED booking (owner brief 2026-12-01 §6–§7) — HOOK ONLY.
//
// STATUS: NOT OPERATIONAL. No provider is configured and none may be until the owner validates one
// (docs/CUTOFF-15H.md §5 lists the candidates). Owner rules: no Meta integration, no WhatsApp Business / Cloud API,
// no paid service without his approval, no unofficial bot on his own WhatsApp number.
//
// What the hook already guarantees (so a validated provider only has to be plugged into `deliver()`):
// - called server-side only, from notifyConfirmed() (core.ts), i.e. after the payment was verified (Stripe webhook,
//   PayPal capture, owner "VERIFIED" for Wise / telephone bookings) — never for a refused or pending request;
// - at most once per booking (atomic claim in email_log, kind 'owner_whatsapp'; no new table);
// - retries: failed attempts are retried by the hourly job (core.ts cron), max OWNER_ALERT_MAX_ATTEMPTS, 3-day window;
// - logging: every attempt (and the 'disabled' state) is written to email_log and visible in /booking-admin;
// - email alert to the owner if the WhatsApp notification fails (kind 'owner_whatsapp_failed', once per booking);
// - the confirmed booking is never touched by this module (a notification failure never cancels anything).
import type { Res } from './emails';
import { usd, usdCents, longDate, nowIso, localToday, addDays } from './util';
import { URGENT_TOMORROW } from './emails';

export type AlertEnv = { OWNER_ALERT_PROVIDER?: string; OWNER_ALERT_URL?: string; OWNER_ALERT_TOKEN?: string; SITE_ENV?: string; CONTACT_TO?: string };
export const OWNER_ALERT_KIND = 'owner_whatsapp';
export const OWNER_ALERT_MAX_ATTEMPTS = 5;

/** 'off' until the owner validates a provider and its secrets are installed. 'webhook' = generic HTTPS POST (JSON)
 * to OWNER_ALERT_URL (the adapter for the validated provider). 'mock' = local tests only (127.0.0.1 URL, never production). */
export function ownerAlertMode(env: AlertEnv): 'off' | 'webhook' | 'mock' {
  const p = (env.OWNER_ALERT_PROVIDER || '').trim();
  const url = env.OWNER_ALERT_URL || '';
  if (p === 'mock' && env.SITE_ENV !== 'production' && /^http:\/\/127\.0\.0\.1:\d+\//.test(url)) return 'mock';
  if (p === 'webhook' && /^https:\/\//.test(url) && !!env.OWNER_ALERT_TOKEN) return 'webhook';
  return 'off';
}

/** Short WhatsApp text with the §6 fields (reference, customer + contact, date, 6:30 departure, boat, people, duration,
 * amount paid, balance, payment status) — URGENT first line for a booking for tomorrow. */
export function ownerAlertText(r: Res): string {
  const paid = r.payment_amount_cents != null ? usdCents(r.payment_amount_cents) : usdCents(r.charge_cents);
  const urgent = r.date === addDays(localToday(), 1);
  return [
    ...(urgent ? [URGENT_TOMORROW, ''] : []),
    `${r.is_test ? '[TEST] ' : ''}NEW CONFIRMED BOOKING ${r.ref}`,
    `Customer: ${`${r.first_name} ${r.last_name}`.trim()} — ${r.phone || 'no phone'} — ${r.email || 'no email'}`,
    `Date: ${longDate(r.date)} — departure 6:30 AM`,
    `Boat #${r.boat_number} (${r.boat_size_ft} ft) — ${r.people} people — ${r.hours} hours`,
    `Paid: ${paid} — balance ${usd(r.balance_usd)} cash on the day`,
    `Payment status: VERIFIED (${r.payment_method})`,
  ].join('\n');
}

async function deliver(env: AlertEnv, text: string, r: Res): Promise<{ ok: boolean; status: number }> {
  const mode = ownerAlertMode(env);
  if (mode === 'off') return { ok: false, status: 0 };
  const res = await fetch(env.OWNER_ALERT_URL!, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(env.OWNER_ALERT_TOKEN ? { authorization: `Bearer ${env.OWNER_ALERT_TOKEN}` } : {}) },
    body: JSON.stringify({ ref: r.ref, text }),
  }).catch(() => null);
  return { ok: !!res?.ok, status: res?.status ?? 0 };
}

type SendOnce = (env: any, d: D1Database, r: Res, kind: string, to: string, m: { subject: string; text: string; html: string }, replyTo?: string) => Promise<'sent' | 'failed' | 'skipped'>;

/** Private WhatsApp notification of a CONFIRMED booking (once; retried by the cron; email alert on failure). */
export async function notifyOwnerWhatsApp(env: AlertEnv, d: D1Database, r: Res, sendOnce: SendOnce): Promise<'sent' | 'failed' | 'skipped' | 'disabled'> {
  if (r.status !== 'CONFIRMED') return 'skipped';
  const text = ownerAlertText(r);
  const subject = text.split('\n')[0];
  if (ownerAlertMode(env) === 'off') {
    // recorded once so the dashboard shows that the WhatsApp notification is NOT operational for this booking
    await d.prepare(`INSERT INTO email_log (reservation_id, kind, recipient, subject, status, at, body)
        SELECT ?1, ?2, 'whatsapp:not-configured', ?3, 'disabled', ?4, ?5 WHERE NOT EXISTS (SELECT 1 FROM email_log WHERE reservation_id = ?1 AND kind = ?2)`)
      .bind(r.id, OWNER_ALERT_KIND, subject, nowIso(), text).run();
    return 'disabled';
  }
  const stale = new Date(Date.now() - 10 * 60e3).toISOString();
  const claim = await d.prepare(`INSERT INTO email_log (reservation_id, kind, recipient, subject, status, at, body)
      SELECT ?1, ?2, 'whatsapp:owner', ?3, 'sending', ?4, ?5
      WHERE NOT EXISTS (SELECT 1 FROM email_log WHERE reservation_id = ?1 AND kind = ?2 AND (status = 'sent' OR (status = 'sending' AND at > ?6)))
        AND (SELECT COUNT(*) FROM email_log WHERE reservation_id = ?1 AND kind = ?2 AND (status LIKE 'failed%' OR status = 'sending')) < ?7
      RETURNING id`).bind(r.id, OWNER_ALERT_KIND, subject, nowIso(), text, stale, OWNER_ALERT_MAX_ATTEMPTS).first<{ id: number }>();
  if (!claim) return 'skipped';
  const res = await deliver(env, text, r);
  await d.prepare(`UPDATE email_log SET status = ?, at = ? WHERE id = ?`).bind(res.ok ? 'sent' : `failed_${res.status}`, nowIso(), claim.id).run();
  if (res.ok) return 'sent';
  console.log('owner whatsapp alert failed', r.ref, res.status);
  // email alert to the owner (once per booking): the booking stays CONFIRMED whatever happens here
  if (env.CONTACT_TO) {
    const body = `The private WhatsApp notification for booking ${r.ref} could not be delivered (status ${res.status}). It will be retried automatically.\n\nThe booking itself is CONFIRMED and unchanged.\n\n${text}`;
    await sendOnce(env, d, r, 'owner_whatsapp_failed', env.CONTACT_TO, { subject: `WhatsApp notification failed — ${r.ref}`, text: body, html: `<pre style="font:14px/1.5 sans-serif;white-space:pre-wrap">${body.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!))}</pre>` }, r.email || undefined);
  }
  return 'failed';
}
