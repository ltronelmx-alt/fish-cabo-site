// Balance payment policy (OWNER RULE, definitive, 2026-12-14 — after a guest paid his balance to the Wise account).
// Stripe and Wise are for the DEPOSIT only. The remaining balance is paid in cash directly to the captain on the fishing
// day. No additional payment by Stripe, Wise, card or bank transfer without prior written approval. An unauthorized
// balance payment MAY lead to the cancellation of the trip (Terms & Conditions) — on the owner's decision only: nothing
// automatic (no automatic cancellation, refund, status change or forfeiture).
// Owner update 2026-12-14 (presentation): calm, reassuring wording in the booking flow, e-mails and chat; the strict
// cancellation sentence lives in the Terms & Conditions only.
// Single source of the English wording, shared by /book-now (Astro), the confirmation page and the Worker (proof of
// acceptance: the version id + the SHA-256 of BALANCE_POLICY_CLAUSE are stored with each new reservation).
// Changing the checkbox sentence = a NEW version id (old acceptances keep the version they were given under).
export const BALANCE_POLICY_VERSION = 'balance-cash-2026-12-14b';

/** Text of the mandatory checkbox (exact owner wording). Its SHA-256 is stored with the acceptance. */
export const BALANCE_POLICY_CLAUSE = 'I understand and agree to pay the remaining balance in cash directly to my captain on the day of my fishing trip.';

/** "Payment information" block of the payment step (exact owner wording). Reused by the reassurance block, the
 * confirmation page, the customer e-mails and the chat, so the same reviewed translation is used everywhere. */
export const BALANCE_POLICY_TITLE = 'Payment information';
export const BALANCE_POLICY_CASH = 'Your deposit secures your fishing trip. The remaining balance is payable in cash directly to your captain on the day of your trip.';
export const BALANCE_POLICY_NO_EXTRA = 'Please do not send additional payments via Wise, Stripe or bank transfer without our prior written approval.';
/** Deposit-only sentence (Stripe Checkout, Wise instructions). */
export const BALANCE_POLICY_DEPOSIT_ONLY = 'Online payments by Stripe or Wise are for the deposit only.';
export const BALANCE_POLICY_BRING = 'Please make sure you bring enough cash for the balance.';
/** Terms & Conditions only (exact owner wording) — requires the owner's lawyer review. */
export const BALANCE_POLICY_TERMS_RISK = 'Unauthorized payments of the remaining balance may result in the cancellation of the fishing trip.';
