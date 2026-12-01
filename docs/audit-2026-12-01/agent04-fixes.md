# Agent 04 — THE CLOSER: audit 2026-12-01 fixes (conversion & credibility)

Branch `wt/closer` from 7c3ff8b. Static server port 8904. Proofs: `/tmp/audit/fix-04/` (screenshots, `proof.json`,
`integ.json`, build logs, scripts in `scripts/`, extracted page text in `w/txt0/`).
Integration requests (files I do not own): `docs/audit-2026-12-01/agent04-integration.md` (R1–R4).
Review message template: `docs/audit-2026-12-01/review-request-template.md`.

## Files changed on this branch
| File | Change |
|---|---|
| `src/components/BookingReassurance.astro` (new) | CRO-003 reassurance block for /book-now (full + compact variants), facts only, no amounts |
| `src/pages/review.astro` (new) | `/review`: noindex page for real guests — Google + Tripadvisor review buttons + printable QR (uqr, build-time SVG) |
| `src/data/reviews.json` | `writeReviewUrl` added for Google and Tripadvisor (used by /review). Displayed reviews untouched |
| `docs/audit-2026-12-01/*` (new) | this report, integration requests, review request template |

Not touched: book-now.astro (agent 03), content pages, worker/**, prices, launch.json, Terms.

## Build & tests
- `npm run build` exit 0 (staging, `build2.log`) and with `SITE_ENV=production PUBLIC_SITE_ENV=production` exit 0
  (`build-prod.log`). Production build: `dist/review.html` has exactly one `<meta name="robots" content="noindex, nofollow">`,
  `grep -c review dist/sitemap.xml` = 0, robots.txt unchanged.
- Playwright on my static server (`scripts/proof.cjs`, `scripts/integ.cjs`), 390 and 1440 px: 0 page errors,
  no horizontal overflow on /book-now with the component integrated.
- The scratch page used for the component proof (`src/pages/zz-rs-scratch.astro`) was deleted before commit; the
  temporary integration in book-now.astro was reverted (`git status` clean for that file). Copy kept in
  `/tmp/audit/fix-04/scripts/zz-rs-scratch.astro.txt`.
- Not run (need ports 8787/8788 — coordinator): booking*, chat*, layout, qa, reviews.mjs browser part. Note for the
  coordinator: qa.mjs walks dist, so it will count one more route (`/review`); `tests/reviews.mjs` data checks are
  unaffected (only `writeReviewUrl` added).

---

## Anomalies

| ID | Initial problem | Fix done | Files | Before → after proof | Test | Status | Blocker |
|---|---|---|---|---|---|---|---|
| CRO-001 | Deposit/balance only shown at step 6, after the contact details | None (deliberate owner choice, documented at the top of book-now.astro: "NO deposits in this page's HTML or JS"; consolidated audit: "P2, ta décision"). Step order unchanged. The compact note now says at step 4 that the balance is paid in cash on the day (no amounts) | — | — | — | NOT-FIXED-by-rule (owner choice) | Owner decision |
| CRO-002 | PayPal announced then "not yet available" | None (documented owner choice, `PAYPAL_PAYMENTS_ENABLED:false`; no PayPal activation allowed). The new component does not mention PayPal | — | — | — | NOT-FIXED-by-rule | Owner decision |
| CRO-003 (UI) | Weather protection only in Terms §10; step 6 says only "Deposits are not refunded" | `BookingReassurance` component: weather policy exactly as Terms §10 (reschedule → otherwise voucher; other cancellations/no-shows not refunded; link /terms-conditions §10), included / not included, payment (Stripe + Apple/Google Pay +6%, Wise no fee, balance cash, no ATM), 6:30 AM at Puerto Los Cabos Marina, team member welcomes guests. Integration request R1 (step 6 full block, step 4 compact note after the price, optional step-6 condition line) | BookingReassurance.astro; R1 | Before: /book-now text has 0 occurrences of "reschedul"/"voucher" (`pg.py` on txt0). After (temporary integration): `integ-step6-390/1440.png`, `integ-step4-390/1440.png`; `integ.json` compact note `display:none` before SHOW MY PRICE, `grid` after | Playwright OK, no overflow | PARTIAL → FIXED once R1 is merged | Coordinator applies R1 |
| CRO-003 (Terms) | §10 contradictory | Not edited (rule). Exact ambiguity + proposed wording below (§A) | — | — | — | BLOCKED-owner | Owner/legal approval |
| CRO-004 | "15 years" testimonial shown twice (Google + Tripadvisor) | Done by coordinator (Google copy moved to `excluded`). Verified: text not altered (`git diff d749d85 7c3ff8b -- src/data/reviews.json`: block moved verbatim) | reviews.json (coordinator) | dist/index.html "loyal client of Exotic for over 15 years" 2 → **1**; rendered non-clone cards with that text: **1** (Agnès B, Tripadvisor). Text identical to the source | proof.json | FIXED (duplicate). The "15 years" vs "Since 2014" contradiction remains once (verbatim review, cannot be edited) | Owner: keep, or choose another verified excerpt of that review |
| CRO-005 | Review signed "Cabo Casita Keeper" (affiliated business) | Done by coordinator (moved to `excluded`). Verified | reviews.json (coordinator) | "Cabo Casita Keeper" in dist/index.html: **0**; in any rendered `.rv-name`: **0** (390/1440). Remaining occurrences only on /contact (owner-preserved CCK block, docs/CCK-POPUP-PRESERVE.md) | proof.json | FIXED | — |
| CRO-006 | Extras not priced | No amounts published (owner decision). Component lists them as "Not included". Finding: the owner's own confirmation template (worker/booking/emails.ts `customerConfirmed`) already gives guests amounts for license and live bait — owner can authorise showing them | — | — | — | BLOCKED-owner | Amounts authorisation |
| CRO-007 | 5 boat pages "Contact … for current pricing" | Wording provided to agent 01 (R2) | — | 5 pages confirmed: 29 ft, 35 ft, 37 ft, 38 ft, 44 ft | — | Handed to agent 01 | — |
| CRO-008 | No in-content /book-now CTA on content pages | Wording provided to agent 01 (R2) | — | — | — | Handed to agent 01 | — |
| CRO-009 | Mobile "WhatsApp" button opens the site chat | None (documented owner choice 2026-11-11). Wording note in R2 | — | — | — | NOT-FIXED-by-rule | Owner decision |
| CRO-010 | No review count / rating | Public counts: WebFetch of the official Tripadvisor listing and the Google g.page link → `URL_NOT_ON_ALLOWLIST`; 2 WebSearch queries did not return the listings → counts NOT read, nothing invented. Built a free solicitation system for real guests: `/review` (noindex), template doc, printable QR | review.astro, reviews.json, review-request-template.md | `review-page-390/1440.png`, `review-page-print.png` (only the QR card prints). Google link `https://g.page/r/CVkU9WoXqp_DEBM/review` (same as the existing footer "LEAVE A REVIEW"; the g.page id decodes to CID 0xc39faa176af51459 = the listing in reviews.json). Tripadvisor `UserReviewEdit-g152516-d9569970-…` (standard form URL for the listing id; not fetchable from here) | proof.json | PARTIAL: system FIXED; count/rating BLOCKED-access | Owner reads count + rating on both platforms with a date (no schema markup) and clicks the Tripadvisor link once |
| CRO-011 | No safety / licence information | Nothing invented. Only verifiable text on the site today: Terms §9 "will provide appropriate safety equipment (life jackets, etc.)" and "comply with all applicable Mexican maritime safety laws". Owner must supply (§C) | — | — | — | BLOCKED-owner | Facts from owner |
| CRO-012…023 | (see audit §5) | Outside this mission's list (CRO-001…011). Cross-refs: CRO-019/H1 contrast and CRO-014/022 → agent 03; CRO-013/018/021 → agent 01; CRO-017/020/023 → owner + agents 01/02; CRO-016 (confirmation delay) owner decision | — | — | — | Not in scope | — |
| SEO-019 / About page | Stock photos; About-page credibility | Cross-reference only: agent 01 (SEO-019), agent 02 (About/SEO-011) | — | — | — | Not mine | — |

### Task 6 — public business information consistency
Name: "Exotic Fish Cabo" everywhere in visible text (variants only in URLs/handles/legal caps). Departure point: no
page presents Cabo San Lucas as departure; about 30 statements (pages + Fishing Logs) explicitly say departures are NOT from Cabo San Lucas.
Time: 6:30 AM on every page that states a time; no other time found. Payment: Stripe/Wise/cash consistent; PayPal
dead-end = CRO-002. Contradictions C1–C5 with locations: integration R3 (main one: 25 pages say extras "vary by
charter" vs "not included"). None is in a file I own.

### Task 7 — payment provision check (read-only, nothing changed)
- **No 7.5% rule exists anywhere in this repo** (code, data, docs, tests): `grep -F "7.5" / "7,5" / "0.075"` over
  *.ts, *.astro, *.mjs, *.js, *.md, json data → 0 hits; "provision" only appears in the Terms ("No provision of this
  agreement…").
- What is applied today: a **checkout surcharge of 6%**, **on the deposit only**, for card (Stripe, incl. Apple/Google
  Pay) and PayPal. Source: `worker/booking/schema.ts` default settings `stripe_fee_pct: '6'`, `paypal_fee_pct: '6'`
  (editable in /booking-admin, range 0–20); computed in `pricing.ts cardChargeCents` / `paypal.ts paypalChargeCents`
  = round(deposit × 100 × 1.06); applied in `core.ts` apiSummary / apiReserve / createCheckout (Stripe line item
  "Deposit $D + 6% card processing fee") and `admin.ts` (manual bookings). Wise: no fee (charge = deposit).
  Balance = total − deposit, paid in cash on the day, no fee. The public/quoted total price does not change with
  the payment method.
- Where shown to the customer: /book-now intro ("Deposit by card (Stripe, +6% processing fee), PayPal (+6%) or Wise (no
  fee)"), payment options, quote note (step 4), summary lines "Card processing fee (6% of the deposit)" / "Total
  charged now" (step 6), Stripe Checkout line item, receipt emails, confirmation page.
- Resulting amounts (formula, no prices published): customer pays electronically 1.06 × deposit (card/PayPal) or
  1.00 × deposit (Wise), plus (total − deposit) in cash. The owner receives 1.06 × deposit minus Stripe's own fee
  (Stripe's rate is not in the repo). Over the 19 boat/duration combinations, the deposit is 14.3%–36.4% of the
  total, so the 6% surcharge equals **0.86%–2.18% of the charter price**.
- Gap with the owner's statement ("7.5% included in the public price, limited to electronically collected amounts,
  no checkout surcharge"): the code does the opposite on two points — it **adds** a 6% surcharge at checkout, and
  includes no provision in the price. Changing this is a pricing decision (forbidden for agents).

---

## A. Terms §10 — ambiguity and proposed wording (owner/legal to approve; Terms NOT edited)
Current bullet 2 (src/data/original/terms-conditions.json, §10): "No deposit or payment will be refunded in case of a
cancelled trip by you, no‑show, **bad weather**, seasickness, poor fishing results, or other circumstances beyond the
control of EXOTIC FISH CABO. If a trip cannot take place because of bad weather or a port closure, it will be
rescheduled; if rescheduling is not possible, a voucher will be issued for a future trip."
Ambiguities:
1. "bad weather" is listed among non-refundable cases, then the next sentence gives a weather remedy: a reader can
   think weather gives nothing back.
2. "bad weather" is undefined: who decides (port authority closure vs captain's decision vs guest's preference)?
3. Bullet 4 "credits or rescheduling options are offered solely at EXOTIC FISH CABO's discretion" vs the next paragraph
   "In cases of exceptional rescheduling, the trip must absolutely be completed within the same fiscal year": is the
   **weather voucher** also limited to the same fiscal year? Is there a validity period?
4. Bullet 1 of §5 (captain returns early for safety → no refund) vs weather reschedule: a trip cut short by weather
   is not covered either way.
Proposed wording (English; the Spanish version prevails per §12, so it must be mirrored):
> **Weather and port closures.** If the port captain closes the port, or if our captain decides before departure that
> sea or weather conditions make the trip unsafe, your trip will be rescheduled to another available date. If
> rescheduling is not possible, you will receive a voucher for a future trip of the same value, valid until
> [OWNER: date / period]. Deposits and payments are not refunded in cash in these cases.
> **Other cancellations.** No deposit or payment is refunded if you cancel, do not show up, or for seasickness, poor
> fishing results, or a trip shortened by the captain for safety reasons once it has started.

## B. Recommended CTA wording (CRO-007/008) — see integration R2
"CHECK PRICE & AVAILABILITY" (boat pages), "CHECK AVAILABILITY & BOOK ONLINE" (content pages), "BOOK ONLINE"
(/contact), "ASK ON WHATSAPP" (secondary, only if it opens WhatsApp).

## C. Safety & licence facts the owner must supply (CRO-011) — nothing published until he does
- Operating permit / tourism-service registration of the business (name of permit, issuing authority) — only if it
  exists and he agrees to show it.
- Captain licensing in general terms (e.g. "captains hold [type] licences") — no names.
- Safety equipment actually on every boat (life jackets incl. children's sizes, radio, first-aid kit…).
- Insurance: Terms §2 says the company "does not provide medical, travel, or accident insurance of any kind"; say
  whether boats carry any passenger/liability cover, or keep silent.
- Public review count + average rating on Google and Tripadvisor, with the date read (CRO-010).

---

## Scores (same grids as the original audit, internal, not official)
Conditional = counted only if integration R1 is merged; everything else is already on this branch or the coordinator's.

| Conversion | Before | After | Why |
|---|---|---|---|
| A Offer in 5 s | 7/10 | 7/10 | unchanged (agent 03/01) |
| B Value proposition | 5/10 | 5/10 | unchanged |
| C Boats & prices | 10/15 | 10/15 | unchanged (CRO-007/013 with agent 01) |
| D CTAs | 6/10 | 6/10 | wording ready, not applied by me |
| E Funnel | 14/20 | 14/20 | step order unchanged (owner choice) |
| F Objections at decision time | 7/15 | 11/15 (conditional) | weather policy, inclusions, payment, meeting time at steps 4 and 6; extras still unpriced, no legitimacy facts |
| G Mobile | 7/10 | 7/10 | unchanged |
| H Upsell | 2/5 | 2/5 | unchanged |
| I Measurement | 3/5 | 3/5 | new `data-track` events only on the new links |
| **Total** | **61** | **65** (61 without R1) | |

| Credibility | Before | After | Why |
|---|---|---|---|
| 1 Authentic reviews | 15/20 | 16/20 | 4+4 linked authentic reviews; solicitation system for real guests; still no count/rating (blocked) |
| 2 Consistency | 8/15 | 10/15 | duplicate removed; "15 years" still once (verbatim); extras "vary" vs "not included" (C1); PayPal dead end |
| 3 Independence | 6/10 | 9/10 | affiliated review removed from display; CCK block on /contact kept by owner decision (it is an ad, not a testimonial) |
| 4 Real photos | 13/15 | 13/15 | unchanged (SEO-019 agent 01) |
| 5 Price/fee/terms transparency | 11/15 | 12/15 (conditional) | weather policy visible before paying; extras unpriced; Terms §10 still ambiguous |
| 6 Operator legitimacy | 6/15 | 6/15 | nothing verifiable supplied yet |
| 7 Contact | 7/10 | 7/10 | unchanged |
| **Total** | **66** | **73** (72 without R1) | |

## Owner decisions (only information he has)
1. Terms §10: approve the clearer wording (§A), voucher validity period, Spanish version.
2. Extras (CRO-006): may the site show the amounts he already gives guests in his confirmation message (license per
   angler, live bait range)? And confirm extras are never included (to fix the 25 "vary by charter" pages, C1).
3. Payment provision: his "7.5% included in the price, no surcharge" rule does not exist in the code; today it is
   +6% on the deposit at checkout (card/PayPal). Keep as is, or decide a pricing change (agents may not do it).
4. CRO-010: read and send the current review count + rating on Google and Tripadvisor (with date); click-test the
   Tripadvisor review link on /review once.
5. CRO-011: safety/licence/insurance facts (§C).
6. CRO-004: keep the Agnès "over 15 years" excerpt (verbatim, once) or pick another verified excerpt of the same review.
7. CRO-001 / CRO-002 / CRO-009: confirm the documented choices stay (deposit at step 6, PayPal shown inactive,
   "WhatsApp" button opening the chat).
