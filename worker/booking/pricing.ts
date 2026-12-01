// AUTHORITATIVE booking prices (owner-approved, 2026-11-08). SERVER-SIDE ONLY.
// Never import this file from src/ (pages, components, client scripts): the full grid must not reach the public HTML/JS.
// All amounts in whole USD. Deposit is fixed per boat, whatever the duration. Balance = total − deposit (cash on the day).
// null = duration NOT offered for that boat (Boat #1 = 6 hours only) → exactly 19 valid boat/duration combinations.
// These values seed the D1 database; after the first deploy the owner can adjust them in /booking-admin (with history).

export type BoatPrice = { deposit: number; 6: number | null; 8: number | null };

export const PRICING: Record<string, BoatPrice> = {
  'boat-01': { 6: 350, 8: null, deposit: 100 },
  'boat-02': { 6: 550, 8: 600, deposit: 200 },
  'boat-03': { 6: 680, 8: 800, deposit: 200 },
  'boat-04': { 6: 640, 8: 800, deposit: 200 },
  'boat-05': { 6: 1500, 8: 1800, deposit: 300 },
  'boat-06': { 6: 1400, 8: 1600, deposit: 400 },
  'boat-07': { 6: 1600, 8: 1900, deposit: 400 },
  'boat-08': { 6: 2700, 8: 3000, deposit: 500 },
  'boat-09': { 6: 3000, 8: 3500, deposit: 500 },
  'boat-10': { 6: 4500, 8: 5000, deposit: 1000 },
};

// CARD PAYMENT PROVISION (owner, 2026-12-01 — replaces the former "+6 % card processing fee added at checkout").
// A provision of card_provision_pct (7.5 %) of the DEPOSIT — the only amount collected electronically through Stripe
// (card, Apple Pay, Google Pay) — is INCLUDED in the card price, rounded UP to the whole dollar. The balance (cash on the
// day) never carries it, so the owner's nets are unchanged: deposit base and balance = total − deposit stay the same.
//   card price            = total + provision
//   charged online (card) = deposit + provision
//   balance (cash)        = total − deposit          (unchanged)
//   Wise price            = total, Wise deposit = deposit (no provision)
export const CARD_PROVISION_DEFAULT_PCT = 7.5;

/** Card payment provision for a deposit, in whole USD: ceil(pct % × deposit). Integer arithmetic (no float drift):
 * deposit 100→8, 200→15, 300→23, 400→30, 500→38, 1000→75 at 7.5 %. */
export const cardProvisionUsd = (depositUsd: number, pct: number) => Math.ceil(Math.round(depositUsd * pct * 100) / 10000);

/** Card (Stripe) charge for a deposit, in cents: deposit + provision (whole dollars). */
export const cardChargeCents = (depositUsd: number, pct: number) => (depositUsd + cardProvisionUsd(depositUsd, pct)) * 100;
