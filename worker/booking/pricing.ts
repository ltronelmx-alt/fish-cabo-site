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
//   charged online (card) = ceil(deposit / (1 − 7.5 %))   (owner formula 2026-12-01: net deposit fully preserved)
//   provision             = charged online − deposit
//   card price            = balance + charged online = total + provision
//   balance (cash)        = total − deposit          (unchanged)
//   Wise price            = total, Wise deposit = deposit (no provision)
export const CARD_PROVISION_DEFAULT_PCT = 7.5;

/** Online deposit charged by card (whole USD), grossed up so that the owner still NETS the full deposit after an assumed
 * proportional processing cost of pct % (owner 2026-12-01: deposit_charged = ceil(deposit_net / 0.925) at 7.5 %).
 * 7.5 % is an internal assumption, not Stripe's official rate. Integer arithmetic (basis points), no float drift:
 * deposit 100→109, 200→217, 300→325, 400→433, 500→541, 1000→1082 at 7.5 %. */
export const cardDepositUsd = (depositUsd: number, pct: number) => {
  const bp = Math.round(pct * 100); // 7.5 % → 750 basis points
  return Math.ceil((depositUsd * 10000) / (10000 - bp));
};

/** Card payment provision for a deposit, in whole USD = grossed-up card deposit − net deposit (100→9, 200→17, 1000→82 at 7.5 %). */
export const cardProvisionUsd = (depositUsd: number, pct: number) => cardDepositUsd(depositUsd, pct) - depositUsd;

/** Card (Stripe) charge for a deposit, in cents: deposit + provision (whole dollars). */
export const cardChargeCents = (depositUsd: number, pct: number) => (depositUsd + cardProvisionUsd(depositUsd, pct)) * 100;
