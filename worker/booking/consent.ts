// Booking evidence (2026-12-19): table booking_consents (schema.ts M3), ONE row per new reservation, never backfilled
// (no row = booking made before this table existed: "not recorded"). Separate table: the reservations table, its columns
// and the one-time PayPal rebuild (schema.ts ensurePaypalSchema) are untouched.
//
// What is recorded, and when:
//   created_at            request created (POST /api/booking/reserve, or the owner records a phone booking / second trip)
//   presented_lang + the version and SHA-256 of the Terms, Privacy, acceptance line and balance checkbox sentence that the
//                         booking page of THAT language served (src/data/legal-versions.json, generated at build) —
//                         booking_form only; NULL for owner bookings (the customer saw no page)
//   payment_initiated_at  a payment channel was opened for the customer: Stripe Checkout session or PayPal order linked;
//                         Wise transfer instructions issued (at creation)
//   payment_verified_at   the deposit is received AND verified: signed Stripe webhook (paid), PayPal capture read back
//                         server-side, or the owner's explicit Wise / "deposit received" verification (payment_verified_by)
//   accepted_at           ONLY via='booking_form' and ONLY at payment_verified_at ("by paying your deposit…"): an abandoned,
//                         expired or canceled payment never becomes an acceptance. Owner bookings: always NULL.
//   confirmed_at          the booking became CONFIRMED
//   operator_ref          optional short free text typed later by the owner in /booking-admin (no customer UI)
// stage = the furthest step reached: request_created → payment_initiated → payment_verified → confirmed.
// Data minimisation: no IP, no user agent, no bank or card data. Quotas: 1 INSERT per reservation + at most 2-3 UPDATEs
// (each guarded so a repeated call writes nothing).
import LEGAL from '../../src/data/legal-versions.json';
import { nowIso } from './util';

export const PAGE_LANGS = ['en', 'fr', 'de', 'zh', 'hi', 'ja'] as const;
export type ConsentVia = 'booking_form' | 'owner_phone' | 'owner_second_trip';
export type VerifiedBy = 'stripe_webhook' | 'paypal_capture' | 'owner_wise_check' | 'owner_received';
type Doc = { version: string | null; sha256: Record<string, string> };
const L = LEGAL as unknown as Record<'terms' | 'privacy' | 'acceptance_line' | 'balance_clause', Doc>;
const X = LEGAL as unknown as { spanish_reference?: { terms?: { sha256: string | null }; privacy?: { sha256: string | null } }; legal_entity?: { id: string; sha256: string } };
/** Contracting entity + Spanish contractual texts in force at build time (same for every way of booking). */
const pinned = () => ({ terms_es_sha256: X.spanish_reference?.terms?.sha256 ?? null, privacy_es_sha256: X.spanish_reference?.privacy?.sha256 ?? null, legal_entity_id: X.legal_entity?.id ?? null, legal_entity_sha256: X.legal_entity?.sha256 ?? null });

/** Language of the page the customer saw (client field page_lang), white-listed; anything else = unknown (null). */
export const pageLangOf = (v: unknown) => { const s = String(v ?? '').trim().toLowerCase(); return (PAGE_LANGS as readonly string[]).includes(s) ? s : null; };

/** Versions + hashes of the texts served in that language (manifest generated at build). */
export function presented(lang: string | null) {
  const h = (d: Doc) => (lang && d?.sha256?.[lang]) || null;
  return {
    presented_lang: lang,
    terms_version: lang ? L.terms?.version ?? null : null, terms_sha256: h(L.terms),
    privacy_version: lang ? L.privacy?.version ?? null : null, privacy_sha256: h(L.privacy),
    acceptance_line_version: lang ? L.acceptance_line?.version ?? null : null, acceptance_line_sha256: h(L.acceptance_line),
    balance_clause_sha256_presented: h(L.balance_clause),
  };
}

/** INSERT of the evidence row (to put in the SAME batch as the reservation). */
export function consentInsert(d: D1Database, o: { reservationId: string; via: ConsentVia; pageLang: string | null; at: string; paymentInitiated?: boolean; verifiedBy?: VerifiedBy; confirmed?: boolean }) {
  const p = o.via === 'booking_form' ? presented(o.pageLang) : presented(null);
  const stage = o.confirmed ? 'confirmed' : o.verifiedBy ? 'payment_verified' : o.paymentInitiated ? 'payment_initiated' : 'request_created';
  return d.prepare(`INSERT INTO booking_consents (reservation_id, via, stage, presented_lang, terms_version, terms_sha256, privacy_version, privacy_sha256,
      acceptance_line_version, acceptance_line_sha256, balance_clause_sha256_presented, created_at, payment_initiated_at, payment_verified_at, payment_verified_by,
      accepted_at, confirmed_at, updated_at, terms_es_sha256, privacy_es_sha256, legal_entity_id, legal_entity_sha256) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(reservation_id) DO NOTHING`)
    .bind(o.reservationId, o.via, stage, p.presented_lang, p.terms_version, p.terms_sha256, p.privacy_version, p.privacy_sha256,
      p.acceptance_line_version, p.acceptance_line_sha256, p.balance_clause_sha256_presented, o.at,
      o.paymentInitiated ? o.at : null, o.verifiedBy ? o.at : null, o.verifiedBy ?? null,
      o.verifiedBy && o.via === 'booking_form' ? o.at : null, o.confirmed ? o.at : null, o.at,
      ...Object.values((() => { const q = pinned(); return { a: o.via === 'booking_form' ? q.terms_es_sha256 : null, b: o.via === 'booking_form' ? q.privacy_es_sha256 : null, c: q.legal_entity_id, d: q.legal_entity_sha256 }; })()));
}

/** A payment channel was opened (Stripe session / PayPal order). Writes only the first time. */
export const consentPaymentInitiated = (d: D1Database, reservationId: string, at = nowIso()) =>
  d.prepare(`UPDATE booking_consents SET stage = 'payment_initiated', payment_initiated_at = ?1, updated_at = ?1 WHERE reservation_id = ?2 AND stage = 'request_created'`).bind(at, reservationId);

/** Deposit received AND verified (signed Stripe webhook / PayPal capture / owner verification), optionally confirmed.
 * accepted_at is set here and only here, and only for a booking made on the booking form. First values are kept. */
export const consentPaid = (d: D1Database, reservationId: string, by: VerifiedBy, confirmed: boolean, at = nowIso()) =>
  d.prepare(`UPDATE booking_consents SET
      payment_verified_at = COALESCE(payment_verified_at, ?1), payment_verified_by = COALESCE(payment_verified_by, ?2),
      accepted_at = CASE WHEN via = 'booking_form' THEN COALESCE(accepted_at, ?1) ELSE NULL END,
      confirmed_at = CASE WHEN ?3 = 1 THEN COALESCE(confirmed_at, ?1) ELSE confirmed_at END,
      stage = CASE WHEN ?3 = 1 OR stage = 'confirmed' THEN 'confirmed' ELSE 'payment_verified' END, updated_at = ?1
    WHERE reservation_id = ?4 AND (payment_verified_at IS NULL OR (?3 = 1 AND confirmed_at IS NULL))`).bind(at, by, confirmed ? 1 : 0, reservationId);

export type ConsentRow = { via: string; stage: string; presented_lang: string | null; terms_version: string | null; terms_sha256: string | null; privacy_version: string | null; privacy_sha256: string | null;
  acceptance_line_version: string | null; acceptance_line_sha256: string | null; balance_clause_sha256_presented: string | null; created_at: string; payment_initiated_at: string | null;
  payment_verified_at: string | null; payment_verified_by: string | null; accepted_at: string | null; confirmed_at: string | null; operator_ref: string | null;
  terms_es_sha256?: string | null; privacy_es_sha256?: string | null; legal_entity_id?: string | null; legal_entity_sha256?: string | null };
export const consentOf = (d: D1Database, reservationId: string) => d.prepare(`SELECT * FROM booking_consents WHERE reservation_id = ?`).bind(reservationId).first<ConsentRow>();
