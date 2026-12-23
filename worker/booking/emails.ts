// Transactional emails (Resend, already used by the contact form). Plain text + simple HTML.
// Owner rule (2026-11-06): the business receives ONE email per booking, only once it is CONFIRMED and paid
// Second trips the same day are requested through the site chat / contact form (REQUEST AVAILABILITY) and recorded by the owner (admin override).
// Public boat references use the boat number and size only ("Boat #3 (27 ft)") — never vessel or captain names.
// Never for pending/abandoned/canceled/expired/failed attempts. Only exception: money received for a booking that
// could not be confirmed (PAYMENT_EXCEPTION) — the owner must act (refund or move the date).
import { cardProvisionUsd } from './pricing';
import { esc, usd, usdCents, longDate, localDateTime, localToday, addDays } from './util';
import { tl, longDateIn, localDateTimeIn } from './i18n';
/** Owner 2026-12-01 (§6): subject/first line of the owner notification for a confirmed booking for tomorrow. */
export const URGENT_TOMORROW = 'URGENT — NEW BOOKING FOR TOMORROW — DEPARTURE 6:30 AM';

export type Res = {
  id: string; ref: string; token: string; boat_id: string; boat_name: string; boat_number: number; boat_size_ft: number; payment_ref?: string | null; payment_amount_cents?: number | null; payment_at?: string | null; terms_version?: string | null; date: string; hours: number; status: string;
  payment_method: 'stripe' | 'wise' | 'paypal' | 'other'; total_usd: number; deposit_usd: number; balance_usd: number; fee_cents: number; charge_cents: number;
  first_name: string; last_name: string; email: string; phone: string; people: number; message: string; slot: number;
  hold_expires_at: string | null; is_test: number; created_at: string; updated_at: string;
  source: 'online' | 'phone' | 'override'; holds_slot: number; stripe_session_id: string | null; stripe_payment_intent: string | null;
  owner_notified_at: string | null; customer_notified_at: string | null; admin_note: string | null; lang: string | null; consent_at: string;
};
type Env = { RESEND_API_KEY?: string; CONTACT_TO?: string; CONTACT_FROM?: string; SITE_ENV?: string; RESEND_API_BASE?: string };
// Local tests only: a mock Resend on 127.0.0.1, never honoured by a production Worker.
const resendBase = (env: Env) => (env.SITE_ENV !== 'production' && /^http:\/\/127\.0\.0\.1:\d+$/.test(env.RESEND_API_BASE || '') ? env.RESEND_API_BASE! : 'https://api.resend.com');

// Card payment provision (owner, 2026-12-01): for a card (Stripe) booking fee_cents is the provision (whole dollars) on the
// deposit, INCLUDED in the card price — never a fee added at checkout. total_usd stays the base (Wise) price, balance unchanged.
const isCard = (r: Res) => r.payment_method === 'stripe';
const cardPrice = (r: Res) => r.total_usd + Math.round(r.fee_cents) / 100; // card price = total + provision
const provPct = (r: Res) => (cardProvisionUsd(r.deposit_usd, 7.5) * 100 === r.fee_cents ? '7.5% ' : ''); // label only (internal assumption, not Stripe's rate)
const B = (r: Res, lang?: string | null) => tl(lang, 'Boat #{n} ({size} ft)', { n: r.boat_number, size: r.boat_size_ft });
const PAY = (r: Res, lang?: string | null) => (r.payment_method === 'stripe' ? tl(lang, 'Card via Stripe') : r.payment_method === 'wise' ? 'Wise' : r.payment_method === 'paypal' ? 'PayPal' : tl(lang, 'Received directly (verified by the owner)'));
export const ADMIN_URL = 'https://fish-cabo.com/booking-admin';
export const WISE_PAY_URL = 'https://wise.com/pay/me/loict92'; // the Wise link already published on every boat page
const WHATSAPP = '+52 624 122 3506';
/* Balance payment policy (owner rule 2026-12-14; calm wording, owner update the same day) — same sentences as
 * src/lib/balance-policy.ts (tests/balance-policy.mjs checks they stay identical). Written as literals so that
 * scripts/i18n/emails.mjs collects them for translation. No threat wording in customer e-mails (Terms only). */
const P_CASH = (lang?: string | null) => tl(lang, 'Your deposit secures your fishing trip. The remaining balance is payable in cash directly to your captain on the day of your trip.');
const P_NO_EXTRA = (lang?: string | null) => tl(lang, 'Please do not send additional payments via Wise, Stripe or bank transfer without our prior written approval.');
const P_BRING = (lang?: string | null) => tl(lang, 'Please make sure you bring enough cash for the balance.');
const P_DEPOSIT_ONLY = (lang?: string | null) => tl(lang, 'Online payments by Stripe or Wise are for the deposit only.');
const P_AMOUNT = (lang: string | null | undefined, r: Res) => tl(lang, 'Cash to bring for the balance: {amount}', { amount: usd(r.balance_usd) });
/** Payment information paragraph: exact balance, cash to the captain, bring enough cash, no additional payment. */
const policyLines = (r: Res, deposit = false) => [...(deposit ? [P_DEPOSIT_ONLY(r.lang)] : []), P_CASH(r.lang), P_AMOUNT(r.lang, r), P_BRING(r.lang), P_NO_EXTRA(r.lang)];
const policyText = (r: Res, deposit = false) => `${tl(r.lang, 'Payment information')}\n${policyLines(r, deposit).join('\n')}`;
const policyHtml = (r: Res, deposit = false) => `<div style="margin:16px 0;padding:12px 14px;background:#f4f1ea;border-left:5px solid #111"><p style="margin:0 0 6px;font-weight:700">${esc(tl(r.lang, 'Payment information'))}</p>${policyLines(r, deposit).map((x) => `<p style="margin:0 0 4px">${esc(x)}</p>`).join('')}</div>`;

export async function sendEmail(env: Env, to: string, subject: string, text: string, html: string, replyTo?: string, headers?: Record<string, string>): Promise<{ ok: boolean; dryRun?: boolean; status?: number }> {
  if (!env.RESEND_API_KEY) return { ok: true, dryRun: true }; // local tests / unconfigured: nothing is sent (callers record it)
  const r = await fetch(`${resendBase(env)}/emails`, {
    method: 'POST',
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: env.CONTACT_FROM || 'Exotic Fish Cabo <onboarding@resend.dev>', to: [to], subject, text, html, ...(replyTo ? { reply_to: replyTo } : {}), ...(headers ? { headers } : {}) }),
  }).catch(() => null);
  return { ok: !!r?.ok, status: r?.status };
}

const wrap = (title: string, body: string, foot = 'Exotic Fish Cabo · Puerto Los Cabos Marina, San José del Cabo, B.C.S., Mexico · fish-cabo.com', lang = 'en') => `<!doctype html><html${lang !== 'en' ? ` lang="${lang}"` : ''}><body style="margin:0;background:#f4f1ea;font-family:Arial,Helvetica,sans-serif;color:#111">
<div style="max-width:600px;margin:0 auto;padding:24px"><div style="background:#111;color:#fff;padding:18px 22px;border-radius:12px 12px 0 0;font-weight:700;letter-spacing:.04em">EXOTIC FISH CABO</div>
<div style="background:#fff;padding:24px 22px;border-radius:0 0 12px 12px"><h1 style="font-size:20px;margin:0 0 16px">${esc(title)}</h1>${body}</div>
<p style="font-size:12px;color:#666;text-align:center;margin-top:16px">${esc(foot)}</p></div></body></html>`;
const table = (rows: [string, string][]) => `<table style="width:100%;border-collapse:collapse;font-size:14px">${rows.map(([k, v]) => `<tr><td style="padding:7px 8px;border-bottom:1px solid #eee;color:#555;width:42%">${esc(k)}</td><td style="padding:7px 8px;border-bottom:1px solid #eee;font-weight:600">${esc(v)}</td></tr>`).join('')}</table>`;
const lines = (rows: [string, string][]) => rows.map(([k, v]) => `${k}: ${v}`).join('\n');
const test = (r: Res) => (r.is_test ? '[TEST] ' : '');

function tripRows(r: Res, lang?: string | null): [string, string][] {
  const L = (s: string, v?: Record<string, string | number>) => tl(lang, s, v);
  return [
    [L('Booking reference'), r.ref],
    [L('Boat'), B(r, lang)],
    [L('Fishing date'), lang ? longDateIn(lang, r.date) : longDate(r.date)],
    [L('Trip duration'), L('{h} HOURS', { h: r.hours })],
    [L('Total charter price'), isCard(r) ? L('{amount} (card price)', { amount: usd(cardPrice(r)) }) : usd(r.total_usd)],
    isCard(r) ? [L('Deposit paid online by card'), usdCents(r.charge_cents)]
      : [L('Deposit'), usd(r.deposit_usd) + (r.fee_cents ? L(' + {fee} PayPal processing fee', { fee: usdCents(r.fee_cents) }) : '')],
    [L('Remaining balance'), usd(r.balance_usd)],
    [L('Payment method'), PAY(r, lang)],
  ];
}
function customerRows(r: Res): [string, string][] {
  return [
    ['First name', r.first_name], ['Last name', r.last_name], ['Email', r.email], ['Phone', r.phone],
    ['Date', r.date], ['People aboard', String(r.people)], ['Duration', r.hours === 6 ? '3/4 day (6 hours)' : 'Full day (8 hours)'],
    ['Boat', B(r)], ['Message', r.message],
  ];
}

const DUR = (h: number) => `${h} HOURS`; // owner rule: trip duration always spelled out, never derived from the deposit

/** ONE owner email per verified deposit (all contact-form fields + booking details). Duration and the customer's
 * email address come first: the owner sends the official confirmation personally (owner decision 2026-11-08). */
export function ownerConfirmed(r: Res, adminUrl = ADMIN_URL) {
  const email = r.email || '(no email given)';
  const card = r.payment_method === 'stripe' || r.payment_method === 'paypal'; // stripe: deposit + provision (included in the card price); paypal (inactive): deposit + fee
  const received = r.payment_amount_cents ?? null; // what the payment record actually shows (Stripe amount_total or the amount the owner verified)
  const rows: [string, string][] = [
    ['TRIP DURATION', `${DUR(r.hours)} (${r.hours === 6 ? '3/4 day' : 'full day'})`],
    ['CUSTOMER EMAIL', email],
    ['Customer', `${r.first_name} ${r.last_name}`.trim()],
    ['Phone / WhatsApp', r.phone || '(not given)'],
    ['Status', 'CONFIRMED — deposit verified'],
    ['Booking reference', r.ref],
    ['Boat', B(r)],
    ['Fishing date', longDate(r.date)],
    ['Departure time', '6:30 AM — Puerto Los Cabos Marina'],
    ['People aboard', String(r.people)],
    ['Special requests / notes', r.message || '(none)'],
    ['Total charter price', isCard(r) ? `${usd(r.total_usd)} base — card price paid by the customer ${usd(cardPrice(r))}` : usd(r.total_usd)],
    ['Required deposit', usdCents(r.deposit_usd * 100)],
    ['Deposit verified', card ? usdCents(r.deposit_usd * 100) : received != null ? usdCents(received) : '(amount not recorded)'],
    r.payment_method === 'paypal' ? ['PayPal processing fee', usdCents(r.fee_cents)]
      : isCard(r) ? [`Payment provision ${provPct(r)}included`, `${usdCents(r.fee_cents)} (covers card processing; your net deposit ${usdCents(r.deposit_usd * 100)})`]
      : ['Payment provision', 'none (no card processing)'],
    ['Total charged to the customer', card ? (received != null ? usdCents(received) : usdCents(r.charge_cents)) : received != null ? usdCents(received) : '(amount not recorded)'],
    ['Remaining balance (cash on the fishing day)', usd(r.balance_usd)],
    ['Payment method', PAY(r)],
    ['Payment status', 'VERIFIED'],
    ['Verified at', r.payment_at ? localDateTime(r.payment_at) : '(not recorded)'],
    ['Transaction reference', r.payment_ref || r.stripe_payment_intent || '(not recorded)'],
    ['Booked via', r.source === 'online' ? 'Website' : r.source === 'phone' ? 'Owner (telephone booking)' : 'Owner (authorised second trip)'],
  ];
  // owner 2026-12-01: a confirmed booking for TOMORROW (Los Cabos date when the email is built) is flagged as urgent
  const urgent = r.date === addDays(localToday(), 1) ? `${URGENT_TOMORROW} — ` : '';
  const subject = `${test(r)}${urgent}✅ CONFIRMED ${r.ref} — ${DUR(r.hours)} — Boat #${r.boat_number}, ${r.date}`;
  const text = `${test(r)}${urgent ? URGENT_TOMORROW + '\n\n' : ''}New CONFIRMED booking (deposit verified)\n\nTRIP DURATION: ${DUR(r.hours)}\nCUSTOMER EMAIL: ${email}\n\nThe customer received an automatic deposit receipt only. Send your official confirmation email personally.\n\n${lines(rows)}\n\nCustomer (contact form fields)\n${lines(customerRows(r))}\n\nManage: ${adminUrl}`;
  const mail = r.email ? `<a href="mailto:${esc(r.email)}" style="color:#111">${esc(r.email)}</a>` : esc(email);
  const html = wrap('New confirmed booking — deposit verified', `${urgent ? `<p style="font-size:20px;font-weight:800;margin:0 0 10px;padding:12px 14px;background:#fde2e2;border-left:5px solid #c00">${esc(URGENT_TOMORROW)}</p>` : ''}<p style="font-size:22px;font-weight:800;margin:0 0 10px;padding:12px 14px;background:#fff3e0;border-left:5px solid #fb7704">TRIP DURATION: ${DUR(r.hours)}</p><p style="font-size:18px;font-weight:700;margin:0 0 6px;padding:12px 14px;background:#f4f1ea;border-left:5px solid #111;user-select:all">CUSTOMER EMAIL: ${mail}</p><p style="margin:0 0 16px;font-size:13px;color:#555">The customer received an automatic deposit receipt only. Send your official confirmation email personally.</p>${table(rows)}<h2 style="font-size:16px;margin:22px 0 8px">Customer</h2>${table(customerRows(r))}<p style="margin-top:20px"><a href="${esc(adminUrl)}" style="color:#111">Open the booking dashboard</a></p>`);
  return { subject, text, html };
}

/** Owner alert as soon as a customer chooses Wise (owner request 2026-11-09). The deposit is NOT verified and the
 * booking is NOT confirmed; the separate ✅ CONFIRMED email still follows the owner's manual verification. */
export function ownerWisePending(r: Res, adminUrl = ADMIN_URL) {
  const email = r.email || '(no email given)';
  const deadline = r.hold_expires_at ? localDateTime(r.hold_expires_at) : '(not set)';
  const warn = 'Payment has NOT been verified. This booking is NOT confirmed.';
  const rows: [string, string][] = [
    ['Status', 'WISE — PENDING PAYMENT (not verified, not confirmed)'],
    ['Booking reference', r.ref],
    ['CUSTOMER EMAIL', email],
    ['Customer', `${r.first_name} ${r.last_name}`.trim()],
    ['Phone / WhatsApp', r.phone || '(not given)'],
    ['Boat', B(r)],
    ['Fishing date', longDate(r.date)],
    ['TRIP DURATION', DUR(r.hours)],
    ['Total charter price', usd(r.total_usd)],
    ['Expected Wise deposit', usd(r.deposit_usd)],
    ['Remaining balance (cash on the fishing day)', usd(r.balance_usd)],
    ['Verify the payment before', `${deadline} (24-hour hold; the date is released automatically after that)`],
  ];
  const subject = `${test(r)}⏳ WISE — PENDING PAYMENT ${r.ref} — ${DUR(r.hours)} — Boat #${r.boat_number}, ${r.date}`;
  const text = `${test(r)}WISE — PENDING PAYMENT\n\n${warn}\nCheck your Wise account for ${usd(r.deposit_usd)} with the reference ${r.ref}, then mark it verified in the booking dashboard before ${deadline}.\n\n${lines(rows)}\n\nCustomer (contact form fields)\n${lines(customerRows(r))}\n\nBooking dashboard: ${adminUrl}`;
  const html = wrap('WISE — PENDING PAYMENT', `<p style="font-size:18px;font-weight:800;margin:0 0 10px;padding:12px 14px;background:#fff3e0;border-left:5px solid #fb7704">${esc(warn)}</p><p style="margin:0 0 16px">Check your Wise account for <b>${esc(usd(r.deposit_usd))}</b> with the reference <b>${esc(r.ref)}</b>, then mark it verified in the booking dashboard before <b>${esc(deadline)}</b>.</p>${table(rows)}<h2 style="font-size:16px;margin:22px 0 8px">Customer</h2>${table(customerRows(r))}<p style="margin-top:20px"><a href="${esc(adminUrl)}" style="color:#111">Open the booking dashboard</a></p>`);
  return { subject, text, html };
}

/** Owner notice when an unpaid Wise booking expires (owner request 2026-11-09). Sent once, with the customer notice. */
export function ownerWiseExpired(r: Res, adminUrl = ADMIN_URL) {
  const deadline = r.hold_expires_at ? localDateTime(r.hold_expires_at) : '(not recorded)';
  const warn = 'No payment was verified. The booking has expired and the date has been released (it is available again for booking).';
  const rows: [string, string][] = [
    ['Status', 'EXPIRED — no payment verified, date released'],
    ['Booking reference', r.ref],
    ['Customer', `${r.first_name} ${r.last_name}`.trim()],
    ['CUSTOMER EMAIL', r.email || '(no email given)'],
    ['Phone / WhatsApp', r.phone || '(not given)'],
    ['Boat', B(r)],
    ['Fishing date', longDate(r.date)],
    ['TRIP DURATION', DUR(r.hours)],
    ['Expected Wise deposit', usd(r.deposit_usd)],
    ['Expired at (payment deadline)', deadline],
  ];
  const subject = `${test(r)}WISE — EXPIRED ${r.ref} — DATE RELEASED`;
  const text = `${test(r)}WISE — EXPIRED — DATE RELEASED\n\n${warn}\nThe customer has been told by email that the date was released. If the deposit arrives later, you can still confirm it from the booking dashboard while the date is free.\n\n${lines(rows)}\n\nBooking dashboard: ${adminUrl}`;
  const html = wrap('WISE — EXPIRED — DATE RELEASED', `<p style="font-size:17px;font-weight:800;margin:0 0 10px;padding:12px 14px;background:#fee2e2;border-left:5px solid #b42318">${esc(warn)}</p><p style="margin:0 0 16px">The customer has been told by email that the date was released. If the deposit arrives later, you can still confirm it from the booking dashboard while the date is free.</p>${table(rows)}<p style="margin-top:20px"><a href="${esc(adminUrl)}" style="color:#111">Open the booking dashboard</a></p>`);
  return { subject, text, html };
}

/** Automatic customer email after a verified deposit (owner decision 2026-11-08): a deposit RECEIPT only.
 * No meeting time, no marina directions, not the official confirmation (Loïc sends that one personally). */
export function customerDepositReceipt(r: Res) {
  const L = (s: string, v?: Record<string, string | number>) => tl(r.lang, s, v);
  const received = r.payment_method === 'stripe'
    ? L('{amount} (paid online by card)', { amount: usdCents(r.charge_cents) })
    : r.payment_method === 'paypal'
      ? L('{amount} (PayPal payment of {charged} including the {fee} PayPal processing fee)', { amount: usdCents(r.deposit_usd * 100), charged: usdCents(r.charge_cents), fee: usdCents(r.fee_cents) })
      : usdCents(r.deposit_usd * 100);
  const rows: [string, string][] = [
    [L('Booking reference'), r.ref],
    [L('Boat'), L('Boat #{n}', { n: r.boat_number })],
    [L('Trip date'), longDateIn(r.lang, r.date)],
    [L('Trip duration'), L('{h} hours', { h: r.hours })],
    [L('Total charter price'), isCard(r) ? L('{amount} (card price)', { amount: usd(cardPrice(r)) }) : usd(r.total_usd)],
    [L('Deposit received'), received],
    [L('Remaining balance'), usd(r.balance_usd)],
  ];
  const p1 = L('Thank you for your deposit. Your booking has been received and your fishing date has been reserved.');
  const p2 = L('Our team will personally send you a separate official booking confirmation email, including your departure time, meeting point, marina directions, and all necessary information for your fishing trip.');
  const p3 = L('Please wait for this personal confirmation email before making your way to the marina.');
  const dear = L('Dear {name},', { name: r.first_name }), q = L('Questions? WhatsApp {phone} or {url}', { phone: WHATSAPP, url: 'https://fish-cabo.com/contact' });
  const pol = policyText(r); // owner rule 2026-12-14 — no payment details of any kind in this receipt (never Wise details)
  const text = `${dear}\n\n${p1}\n\n${lines(rows)}\n\n${pol}\n\n${p2}\n\n${p3}\n\n${q}\n\nExotic Fish Cabo`;
  const qHtml = esc(L('Questions? WhatsApp {phone} or {url}', { phone: WHATSAPP })).replace('{url}', '<a href="https://fish-cabo.com/contact">fish-cabo.com/contact</a>');
  const html = wrap(L('Deposit received'), `<p>${esc(dear)}</p><p>${esc(p1)}</p>${table(rows)}${policyHtml(r)}<p style="margin-top:18px">${esc(p2)}</p><p><strong>${esc(p3)}</strong></p><p>${qHtml}</p><p>Exotic Fish Cabo</p>`, 'Exotic Fish Cabo · San José del Cabo, B.C.S., Mexico · fish-cabo.com', r.lang || 'en'); // no marina in the receipt (meeting point comes from Loïc)
  return { subject: `${test(r)}${L('Exotic Fish Cabo — Deposit Received')}`, text, html };
}

export const MARINA_URL = 'https://maps.app.goo.gl/CXbVM7vW1abnT1cbA';
/** Owner's official customer confirmation (wording kept exactly; only the bracketed values are replaced).
 * NOT sent automatically any more (owner decision 2026-11-08): Loïc sends it personally. Kept as the reference text,
 * shown pre-filled in /booking-admin so he can copy it. Protected by tests/fixtures/customer-confirmation-template.txt. */
export function customerConfirmed(r: Res) {
  const amount = `$${r.balance_usd.toLocaleString('en-US')}`;
  const text = `Dear ${r.first_name},

We're excited to confirm your fishing trip on ${longDate(r.date)}  a ${r.hours}-hour trip on our ${r.boat_size_ft} ft boat. Can't wait to get you out on the water!

A few quick tips before your trip:
- Bring sunscreen, a hat, and light layers, mornings on the water can be cool before the sun's fully up
- If you're prone to seasickness, consider taking motion sickness medication about an hour before departure
- Feel free to bring snacks and water, though we'll have some on board too

Logistics:
Please arrive at 6:30am at Puerto Los Cabos marina. Save this location now so it's easy to find on the day:Marina Location: ${MARINA_URL}

Once there, just ask for TORO, my partner, he'll be waiting to greet you and get you set up.

One practical note: there's no ATM at the marina, so please bring the following in cash to save time on trip day:
- Remaining balance: ${amount} USD
- Fishing license (if applicable): $20 USD/person over 12
- Live bait: $20-40 USD depending on target species

Bringing it all at once means more time fishing and less time running back into town.

We can't wait to have you aboard for an unforgettable day!

Best regards,
Loïc`;
  const html = `<!doctype html><html><body style="margin:0;padding:24px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#111"><div style="max-width:620px;white-space:pre-wrap">${esc(text).replace(esc(MARINA_URL), `<a href="${MARINA_URL}">${MARINA_URL}</a>`)}</div></body></html>`;
  return { subject: `${test(r)}Your Fishing Trip Confirmation – Exotic Fish Cabo`, text, html };
}

export function customerWisePending(r: Res, statusUrl?: string) {
  // statusUrl (2026-12-14): booking created by the owner — the guest first confirms the payment information on the status
  // page (mandatory balance-policy checkbox), which then shows the Wise link; the e-mail itself carries no payment link.
  const L = (s: string, v?: Record<string, string | number>) => tl(r.lang, s, v);
  const amount = usd(r.deposit_usd);
  const intro = L('Hi {name}, we have reserved {boat} on {date} for you while we wait for your Wise deposit.', { name: r.first_name, boat: B(r, r.lang), date: longDateIn(r.lang, r.date) });
  const steps = [
    statusUrl ? L('1. Open your booking page, confirm the payment information, then pay {amount} with Wise: {url}', { amount, url: statusUrl }) : L('1. Pay {amount} with Wise: {url}', { amount, url: WISE_PAY_URL }),
    L('2. Write your booking reference {ref} in the payment note.', { ref: r.ref }),
    L('3. Once we have verified the payment, you receive a deposit receipt by email, and our team then personally sends your official booking confirmation.'),
    L('The date is held until {until} (24 hours). After that it is released.', { until: localDateTimeIn(r.lang, r.hold_expires_at!) }),
  ].join('\n');
  const pol = policyText(r, true);
  return {
    subject: `${test(r)}${L('Complete your deposit with Wise — {ref}', { ref: r.ref })}`,
    text: `${intro}\n\n${pol}\n\n${steps}\n\n${lines(tripRows(r, r.lang))}`,
    html: wrap(L('Complete your deposit with Wise'), `<p>${esc(intro)}</p>${policyHtml(r, true)}<p style="white-space:pre-line">${esc(steps)}</p><p><a href="${statusUrl || WISE_PAY_URL}" style="display:inline-block;background:#111;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:700">${esc(statusUrl ? L('Open your booking page') : L('Pay {amount} with Wise', { amount }))}</a></p>${table(tripRows(r, r.lang))}`, undefined, r.lang || 'en'),
  };
}

/** Second trip recorded by the owner (admin override): the customer still has to pay the deposit; nothing is confirmed yet. */
export function customerPaymentRequest(r: Res, payUrl: string) {
  const L = (s: string, v?: Record<string, string | number>) => tl(r.lang, s, v);
  const intro = L('Good news {name}: we can take you out on {boat} on {date} ({h} hours). Pay your deposit to confirm the booking — the date is held for you until {until}.', { name: r.first_name, boat: B(r, r.lang), date: longDateIn(r.lang, r.date), h: r.hours, until: localDateTimeIn(r.lang, r.hold_expires_at!) });
  const pay = r.payment_method === 'stripe'
    ? L('Pay your {amount} deposit by card (Apple Pay & Google Pay accepted): {url}', { amount: usdCents(r.charge_cents), url: payUrl })
    : L('Pay {amount} with Wise: {url} — write {ref} in the payment note.', { amount: usd(r.deposit_usd), url: WISE_PAY_URL, ref: r.ref });
  const btn = r.payment_method === 'stripe' ? payUrl : WISE_PAY_URL;
  const rec = L('You receive a deposit receipt by email once the deposit is received.');
  const pol = policyText(r, true);
  return { subject: `${test(r)}${L('Your date is available — pay your deposit ({ref})', { ref: r.ref })}`, text: `${intro}\n\n${pol}\n\n${pay}\n${rec}\n\n${lines(tripRows(r, r.lang))}`, html: wrap(L('Your date is available'), `<p>${esc(intro)}</p>${policyHtml(r, true)}<p><a href="${btn}" style="display:inline-block;background:#111;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:700">${esc(L('Pay the deposit'))}</a></p><p>${esc(pay)}</p><p>${esc(rec)}</p>${table(tripRows(r, r.lang))}`, undefined, r.lang || 'en') };
}

export function customerCanceled(r: Res, reason: string) {
  const L = (s: string, v?: Record<string, string | number>) => tl(r.lang, s, v);
  const intro = L('Hi {name}, your booking {ref} ({boat}, {date}) has been canceled.', { name: r.first_name, ref: r.ref, boat: B(r, r.lang), date: longDateIn(r.lang, r.date) }) + ' ' + L(reason);
  const q = L('Questions? WhatsApp {phone}.', { phone: WHATSAPP });
  return { subject: `${test(r)}${L('Booking canceled — {ref}', { ref: r.ref })}`, text: `${intro}\n${q}`, html: wrap(L('Booking canceled'), `<p>${esc(intro)}</p><p>${esc(q)}</p>`, undefined, r.lang || 'en') };
}

export function customerWiseExpired(r: Res) {
  const L = (s: string, v?: Record<string, string | number>) => tl(r.lang, s, v);
  const intro = L('Hi {name}, we did not receive your Wise deposit for {ref} within 24 hours, so the date has been released. If you already paid, reply to this email with your Wise receipt and we will sort it out.', { name: r.first_name, ref: r.ref });
  return { subject: `${test(r)}${L('Reservation released — {ref}', { ref: r.ref })}`, text: intro, html: wrap(L('Reservation released'), `<p>${esc(intro)}</p>`, undefined, r.lang || 'en') };
}

/** Exceptions only (payment received for a date that is no longer available, etc.) — needs owner action. */
/** A SECOND card payment arrived for a booking that is already CONFIRMED (two payment tabs, or a Stripe expiry that
 * failed). The booking keeps its date and status; only the extra charge needs the owner's attention (Fort Knox, 2026-12-13). */
export function ownerDuplicatePayment(r: Res, details: string, adminUrl = ADMIN_URL) {
  // owner rule 2026-12-14: Stripe / Wise = deposit only, balance in cash to the captain. An extra payment may be an
  // unauthorized balance payment: the owner decides (cancel or not, refund or not). Nothing is changed automatically.
  const head = 'ACTION REQUIRED — possible unauthorized balance payment — owner decision required, nothing was changed automatically. A second card payment was received for a booking that is ALREADY CONFIRMED. The booking, its status and its date are unchanged, and no automatic refund was made. Under the balance payment policy (deposit only by Stripe / Wise; balance in cash directly to the captain on the fishing day), you decide whether to refund the extra payment in Stripe and whether the trip is maintained.';
  const rows: [string, string][] = [['CUSTOMER EMAIL', r.email || '(no email given)'], ['Status', `${r.status} — unchanged, date still held`], ['Original payment', r.stripe_payment_intent || r.payment_ref || '(see Stripe)'], ...tripRows(r), ...customerRows(r)];
  return { subject: `${test(r)}⚠️ ACTION REQUIRED — duplicate payment on confirmed booking (possible unauthorized balance payment) — ${r.ref}`, text: `${head}\n\n${details}\n\n${lines(rows)}\n\n${adminUrl}`, html: wrap('ACTION REQUIRED — duplicate payment', `<p style="padding:12px 14px;background:#fef3c7;border-left:5px solid #b45309;font-weight:700">${esc(head)}</p><p><strong>${esc(details)}</strong></p>${table(rows)}<p><a href="${esc(adminUrl)}">${esc(adminUrl)}</a></p>`) };
}

export function ownerException(r: Res, problem: string, adminUrl = ADMIN_URL) {
  const head = 'ACTION REQUIRED — money was received but this booking is NOT confirmed. The customer has NOT received a deposit receipt. No automatic refund was made: refund the customer or offer another date yourself.';
  const rows: [string, string][] = [['CUSTOMER EMAIL', r.email || '(no email given)'], ['Status', `${r.status} — NOT CONFIRMED`], ['Payment reference', r.payment_ref || r.stripe_payment_intent || '(see Stripe)'], ...tripRows(r), ...customerRows(r)];
  return { subject: `${test(r)}⚠️ ACTION REQUIRED — payment received, booking NOT confirmed — ${r.ref}`, text: `${head}\n\n${problem}\n\n${lines(rows)}\n\n${adminUrl}`, html: wrap('ACTION REQUIRED — booking NOT confirmed', `<p style="padding:12px 14px;background:#fee2e2;border-left:5px solid #b42318;font-weight:700">${esc(head)}</p><p><strong>${esc(problem)}</strong></p>${table(rows)}<p><a href="${esc(adminUrl)}">${esc(adminUrl)}</a></p>`) };
}

/** Google review request, the day after the trip (owner GO 2026-12-22; worker/booking/review.ts decides who receives it).
 * Same text and the same official link for every customer: no incentive, no request for a rating, no filtering. */
export function reviewRequestEmail(r: Res, googleUrl: string, optoutUrl: string) {
  const L = (s: string, v?: Record<string, string | number>) => tl(r.lang, s, v);
  const hi = L('Hi {name},', { name: r.first_name });
  const thanks = L('Thank you for fishing with Exotic Fish Cabo. If you have a minute, an honest Google review helps other anglers plan their trip:');
  const honest = L('Every honest review is welcome, whatever your experience. Nothing is offered in exchange.');
  const reply = L('You can also reply to this email with any question or concern: we read every answer.');
  const bye = L('Thanks again, and tight lines!');
  const team = L('The Exotic Fish Cabo team');
  const why = L('You receive this email once per trip because you fished with us on {date}.', { date: longDateIn(r.lang, r.date) });
  const stop = L('To stop receiving review requests from us:');
  const button = L('Leave a Google review');
  const text = `${hi}\n\n${thanks}\n${googleUrl}\n\n${honest}\n${reply}\n\n${bye}\n${team}\n\n${why}\n${stop} ${optoutUrl}`;
  const html = wrap(L('How was your fishing trip?'), `<p>${esc(hi)}</p><p>${esc(thanks)}</p>
<p style="margin:18px 0"><a href="${esc(googleUrl)}" style="display:inline-block;background:#111;color:#fff;text-decoration:none;font-weight:700;padding:13px 20px;line-height:20px;border-radius:8px">${esc(button)}</a></p>
<p>${esc(honest)}</p><p>${esc(reply)}</p><p>${esc(bye)}<br>${esc(team)}</p>
<p style="font-size:12px;color:#666;margin-top:22px">${esc(why)} ${esc(stop)} <a href="${esc(optoutUrl)}" style="color:#666">${esc(L('Unsubscribe'))}</a></p>`, undefined, r.lang || 'en');
  // RFC 8058 one-click unsubscribe (mail clients POST "List-Unsubscribe=One-Click" to this URL; review.ts reads r/s from the query)
  return { subject: `${test(r)}${L('How was your fishing trip with Exotic Fish Cabo?')}`, text, html, headers: { 'List-Unsubscribe': `<${optoutUrl}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } };
}
