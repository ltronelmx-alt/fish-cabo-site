# Pricing rule change — card payment provision 7.5 % (owner, 2026-12-01)

**Rule.** The former "+6 % card processing fee added at checkout on the deposit" is replaced by a **7.5 % payment provision INCLUDED in the card price**, computed only on the amount collected electronically through Stripe (card, Apple Pay, Google Pay) — the deposit — and rounded **up** to the whole dollar. The balance (cash on the day) never carries it.

- provision = ceil(7.5 % × deposit): deposit 100→8, 200→15, 300→23, 400→30, 500→38, 1000→75 (integer arithmetic, `worker/booking/pricing.ts` `cardProvisionUsd`)
- card price = total + provision · charged online by card = deposit + provision · balance cash = total − deposit (unchanged)
- Wise: price = total, deposit = deposit, no provision (unchanged)
- No fee line anywhere: SHOW MY PRICE shows the card price first, with the Wise price next to it ("$815 USD · or $800 USD by Wise bank transfer (no card processing)"). The summary shows "Total charter price (card price | Wise price)", "Deposit", "Paid online now", "Balance in cash on the day".
- Lead prices "From $350" / "From $600" and the $–$$$$ scale are untouched (they remain true as Wise/base prices).
- PayPal (inactive, `PAYPAL_PAYMENTS_ENABLED` false): logic unchanged (paypal_fee_pct 6 % on the deposit). Public wording is now only "PayPal — currently unavailable"; its fee line is shown only once the PayPal account is connected. **Owner decision before PayPal activation:** align PayPal with the card rule (provision included) or keep its fee.

## The 19 combinations (Stripe's own fees ignored)

"Owner receives" = everything the customer pays (online + cash). Owner's base nets are unchanged: deposit base and balance identical; the provision (instead of the old 6 %) is what covers card processing.

| Boat | Hours | Total (base) | Deposit | OLD card: charged online (deposit + 6 %) | OLD card: customer total | Provision ceil(7.5 % × deposit) | NEW card price | NEW charged online (card) | Balance cash (unchanged) | Wise price / Wise deposit (unchanged) | Owner receives, card — before | Owner receives, card — after | Owner receives, Wise (before = after) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| #1 | 6 h | $350 | $100 | $106.00 | $356.00 | $8 | $358 | $108.00 | $250 | $350 / $100 | $356.00 | $358.00 | $350 |
| #2 | 6 h | $550 | $200 | $212.00 | $562.00 | $15 | $565 | $215.00 | $350 | $550 / $200 | $562.00 | $565.00 | $550 |
| #2 | 8 h | $600 | $200 | $212.00 | $612.00 | $15 | $615 | $215.00 | $400 | $600 / $200 | $612.00 | $615.00 | $600 |
| #3 | 6 h | $680 | $200 | $212.00 | $692.00 | $15 | $695 | $215.00 | $480 | $680 / $200 | $692.00 | $695.00 | $680 |
| #3 | 8 h | $800 | $200 | $212.00 | $812.00 | $15 | $815 | $215.00 | $600 | $800 / $200 | $812.00 | $815.00 | $800 |
| #4 | 6 h | $640 | $200 | $212.00 | $652.00 | $15 | $655 | $215.00 | $440 | $640 / $200 | $652.00 | $655.00 | $640 |
| #4 | 8 h | $800 | $200 | $212.00 | $812.00 | $15 | $815 | $215.00 | $600 | $800 / $200 | $812.00 | $815.00 | $800 |
| #5 | 6 h | $1,500 | $300 | $318.00 | $1,518.00 | $23 | $1,523 | $323.00 | $1,200 | $1,500 / $300 | $1,518.00 | $1,523.00 | $1,500 |
| #5 | 8 h | $1,800 | $300 | $318.00 | $1,818.00 | $23 | $1,823 | $323.00 | $1,500 | $1,800 / $300 | $1,818.00 | $1,823.00 | $1,800 |
| #6 | 6 h | $1,400 | $400 | $424.00 | $1,424.00 | $30 | $1,430 | $430.00 | $1,000 | $1,400 / $400 | $1,424.00 | $1,430.00 | $1,400 |
| #6 | 8 h | $1,600 | $400 | $424.00 | $1,624.00 | $30 | $1,630 | $430.00 | $1,200 | $1,600 / $400 | $1,624.00 | $1,630.00 | $1,600 |
| #7 | 6 h | $1,600 | $400 | $424.00 | $1,624.00 | $30 | $1,630 | $430.00 | $1,200 | $1,600 / $400 | $1,624.00 | $1,630.00 | $1,600 |
| #7 | 8 h | $1,900 | $400 | $424.00 | $1,924.00 | $30 | $1,930 | $430.00 | $1,500 | $1,900 / $400 | $1,924.00 | $1,930.00 | $1,900 |
| #8 | 6 h | $2,700 | $500 | $530.00 | $2,730.00 | $38 | $2,738 | $538.00 | $2,200 | $2,700 / $500 | $2,730.00 | $2,738.00 | $2,700 |
| #8 | 8 h | $3,000 | $500 | $530.00 | $3,030.00 | $38 | $3,038 | $538.00 | $2,500 | $3,000 / $500 | $3,030.00 | $3,038.00 | $3,000 |
| #9 | 6 h | $3,000 | $500 | $530.00 | $3,030.00 | $38 | $3,038 | $538.00 | $2,500 | $3,000 / $500 | $3,030.00 | $3,038.00 | $3,000 |
| #9 | 8 h | $3,500 | $500 | $530.00 | $3,530.00 | $38 | $3,538 | $538.00 | $3,000 | $3,500 / $500 | $3,530.00 | $3,538.00 | $3,500 |
| #10 | 6 h | $4,500 | $1,000 | $1,060.00 | $4,560.00 | $75 | $4,575 | $1,075.00 | $3,500 | $4,500 / $1,000 | $4,560.00 | $4,575.00 | $4,500 |
| #10 | 8 h | $5,000 | $1,000 | $1,060.00 | $5,060.00 | $75 | $5,075 | $1,075.00 | $4,000 | $5,000 / $1,000 | $5,060.00 | $5,075.00 | $5,000 |

Wise bookings: identical before and after (total / deposit / balance). Card bookings: customer pays provision − 6 %·deposit more than before ($2–$15); the old fee had cents, the new provision is whole dollars.

## Settings and migration

- New D1 setting **`card_provision_pct` = '7.5'** (`schema.ts` DEFAULT_SETTINGS). `seed()` runs `INSERT OR IGNORE` for every default setting on the first request of each Worker instance, so the **production D1 (which only has `stripe_fee_pct=6`) gets `card_provision_pct=7.5` automatically after deploy, with no manual step**, and an owner edit is never overwritten.
- `cardProvisionMigration()` (schema.ts, meta key `migration:card-provision-7.5-2026-12-01`) records the change ONCE in the audit log (`pricing_rule_card_provision`, with the former `stripe_fee_pct` value). Verified locally on a database created by the previous code (3b68ba8): before `stripe_fee_pct=6` only → after: `card_provision_pct=7.5`, one audit entry, `/api/booking/boats` `cardProvisionPct: 7.5`.
- **`stripe_fee_pct` is kept for history only, unused for any price**; it is no longer editable in /booking-admin (validation range moved to `card_provision_pct` [0–20], input step 0.1). Readiness shows `card_provision_pct`.
- Stripe Checkout `unit_amount` = `reservations.charge_cents` = (deposit + provision) × 100; the webhook amount check and the "Amount mismatch" exception compare with that same value. `fee_cents` stores the provision (owner email + admin show it).

## API

- `/api/booking/quote`: `total` (Wise/base), `cardTotal`, `cardProvisionPct` — still one combination per answer, no deposit, no grid.
- `/api/booking/summary`: `total, deposit, balance, cardProvisionPct, cardProvisionCents, cardTotal, cardDeposit, cardChargeCents, wiseChargeCents` (+ PayPal fields unchanged). `cardFeePct` / `cardFeeCents` removed.
- `/api/booking/status`: adds `price` (card price for a card booking, else total).
- `/api/booking/boats`: `stripeFeePct` → `cardProvisionPct`.

## Wording replaced

| Where | Before | After |
|---|---|---|
| /book-now intro (line 44, card on) | Deposit by card (Stripe, +6% processing fee), PayPal (+6% processing fee) or Wise (no fee). | Deposit by card (Stripe — Apple Pay & Google Pay accepted) or Wise bank transfer (lower price, no card processing). PayPal is currently unavailable. |
| /book-now intro (Wise-only) | Deposit by Wise (no fee) or PayPal (+6% processing fee). Card payments are temporarily unavailable. | Deposit by Wise bank transfer (no card processing). Card payments are temporarily unavailable; PayPal is currently unavailable. |
| /book-now card option | Card via Stripe (+6% processing fee) + "Apple Pay & Google Pay accepted" | Card via Stripe + the existing bk-wallets line "Apple Pay & Google Pay accepted" (label and wallets line together read "Card via Stripe — Apple Pay & Google Pay accepted" without repeating it twice) |
| /book-now Wise option | Wise (no processing fee) | Wise bank transfer (lower price, no card processing) |
| /book-now PayPal option | PayPal (+6% processing fee) | PayPal — currently unavailable (plain "PayPal" once connected) |
| Quote (SHOW MY PRICE) | Total charter price: $800 USD · "Card and PayPal payments carry a 6% processing fee on the deposit; Wise has no fee." | Total charter price: $815 USD · or $800 USD by Wise bank transfer (no card processing) · "Card price (Stripe — Apple Pay & Google Pay accepted); paying the deposit by Wise bank transfer gives the lower Wise price." |
| Summary | Card processing fee (6% of the deposit) / Processing fee None (Wise) / Total charged now / Remaining balance (cash on the fishing day) | no fee line · Total charter price (card price / Wise price) · Deposit · Paid online now · Balance in cash on the day |
| Confirmation page | Deposit $200 USD + $12.00 USD card fee | Charter price (card price) $815 USD · Deposit $215.00 USD online by card · Remaining balance $600 USD in cash on the fishing day |
| BookingReassurance | …Apple Pay & Google Pay accepted (+6% processing fee on the deposit) / Wise bank transfer — no processing fee | …Apple Pay & Google Pay accepted / Wise bank transfer — lower price, no card processing |
| Stripe Checkout line description | Deposit $200 + 6% card processing fee | Deposit for your private charter (card price) — balance $600 in cash on the fishing day |
| Customer emails (tripRows, receipt) | Deposit $200 + $12.00 card processing fee · card payment of $212.00 including the $12.00 processing fee | Total charter price $815 USD (card price) · Deposit paid online by card $215.00 · Deposit received $215.00 USD (paid online by card) |
| Payment-request email | Pay $212.00 by card (deposit $200 + 6% card fee) | Pay your $215.00 USD deposit by card (Apple Pay & Google Pay accepted) |
| Owner email | Total charter price $800 · Card processing fee $12.00 (Wise: Card processing fee none) | Total charter price: $800 USD base — card price paid by the customer $815 USD · **Payment provision 7.5% included: $15.00 USD (covers card processing; your net deposit $200.00 USD)** (Wise: Payment provision none (no card processing)) |
| Admin | Card (Stripe, +6%) · Send a card payment link (Stripe, +6%) · setting "Card fee (%)" · booking detail "+ $12.00 card fee" | Card (Stripe — card price, payment provision included) · Send a card payment link (Stripe — card price, payment provision included) · setting "Card payment provision on the deposit (%, included in the card price)" · "+ payment provision $15.00 (included in the card price: $815.00)" |
| Chat EN/FR/ES (paypalYes, paymentDesc, bookingSteps, pre-launch paymentDesc) | card via Stripe (+6% processing fee) / Wise (no fee) · +6 % de frais / sans frais · +6 % de comisión / sin comisión · "— 6% fee" | card via Stripe (Apple Pay, Google Pay) / Wise (no card processing, lower price) · (Apple Pay, Google Pay) / Wise (sans frais de carte, prix plus bas) · (Apple Pay, Google Pay) / Wise (sin procesamiento de tarjeta, precio más bajo) · "— card price / prix carte / precio con tarjeta". Wise-only texts unchanged. |
| /about-exotic-fish-cabo | card through Stripe (+6% processing fee), Apple Pay or Google Pay through Stripe, or Wise bank transfer without fee | card, Apple Pay or Google Pay through Stripe (card price), or Wise bank transfer (lower price, no card processing) |
| /fishing-charter-cost-san-jose-del-cabo | …through Stripe, with a 6% processing fee on the deposit. / Wise bank transfer with no processing fee | …through Stripe, at the card price shown on Book Now (nothing is added at checkout). / Wise bank transfer at the lower Wise price (no card processing) |
| FAQ (cabo-fishing-faq, existing GEO-008 content edit updated in place) | card through Stripe (+6% processing fee), … Wise bank transfer without fee. | card, Apple Pay or Google Pay through Stripe (card price), or Wise bank transfer (lower price, no card processing). |
| 10 boat pages (src/data/original via content-edits.json, 30 entries) | Book via Stripe (6% processing fee) / Book via Paypal (6% processing fee) / Book via Wise (No processing fee) | Book via Stripe — card price, Apple Pay & Google Pay accepted / Book via PayPal (currently unavailable) / Book via Wise (lower price, no card processing) (these legacy blocks are not rendered in the open build) |
| launch.json `_doc_paypal` | deposit + 6% PayPal processing fee on the deposit only | fee logic unchanged and inactive; public wording only "currently unavailable"; owner to align with the card rule before activation |

## Files changed

worker/booking/pricing.ts, schema.ts, core.ts, admin.ts, admin-page.ts, emails.ts · src/pages/book-now.astro, src/pages/book-now/confirmation.astro, src/components/BookingReassurance.astro, src/pages/about-exotic-fish-cabo.astro, src/pages/fishing-charter-cost-san-jose-del-cabo.astro · public/js/efc-chat.js · src/data/content-edits.json, src/data/original/cabo-fishing-faq.json + 10 src/data/original/fishing-boats/*.json, src/data/launch.json · scripts/render-emails.ts + regenerated docs/email-samples/*, docs/chat-results.json (regenerated by tests/chat.mjs) · tests/booking.mjs, booking-ui.mjs, booking-ux.mjs, catalogue.mjs, paypal.mjs, launch-switch.mjs, chat.mjs.

## Tests (local, wrangler dev :8787 + mock Stripe :8788, fresh D1 per suite)

| Suite | Result | Note |
|---|---|---|
| booking.mjs | 398/398 | 19 combinations: quote (total + cardTotal), summary (card price, online, balance, Wise), Stripe amount_total, reservation fee/charge cents, owner/customer emails, second-trip link 53800 ¢ |
| booking-ui.mjs | 38/38 | exact summary strings (card and Wise); test now waits for the real status heading (a timing race made it read "Checking your booking…" once) |
| booking-ux.mjs | 31/31 | after booking-ui on the same DB |
| booking-links.mjs / MOBILE=1 | 15/15 · 15/15 | blocks seeded with /tmp/seedblk.mjs |
| chat.mjs | 101/101 | + new check: no "+6 %" wording in the bot source |
| chat-assist.mjs | 16/16 | |
| catalogue.mjs | 14/15 | the single FAIL ("/book-now HTML: no dollar amount at all", PriceScale) is pre-existing: identical on 3b68ba8 (11/12) |
| launch-switch.mjs | 34/36 | 2 FAILs (header BOOK NOW links) pre-existing: identical on 3b68ba8 (34/36). Run from a temporary copy on port 8785 with `--local` (8793 used by another agent) |
| paypal.mjs off / on | 28/28 · 28/28 | on a DB with existing bookings (migration snapshot check needs rows) |
| admin-wise.mjs | 16/16 | |
| notify.mjs | 10/12 | 2 FAILs pre-existing: identical on 3b68ba8 |
| email-retry.mjs | 23/23 | temporary copy on port 8780 with `--local` |
| paypal-unit / env-unit / totp-unit (tsx) | 11/11 · 20/20 · 7/7 | |
| scripts/verify-original.py | OK | |

Note for the coordinator: `scripts/apply_content_edits.py` is not idempotent for some earlier entries (re-running it duplicates text on family-fishing-charters, 23ft-panga, 26ft-super-panga and the FAQ). The pricing edits were therefore applied to the original JSON once, exactly (30 boat lines + 1 FAQ line); verify-original.py accepts them.
