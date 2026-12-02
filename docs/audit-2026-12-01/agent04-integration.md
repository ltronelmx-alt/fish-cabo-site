# Agent 04 (Closer) — integration requests for files I do not own

Branch `wt/closer`. Each request: file · exact anchor (must match once) · change. Nothing below touches prices,
the booking engine, worker/**, the order of the booking steps, or any H1. Tested: the 3 edits of request R1 were
applied temporarily in my worktree, built, rendered and screenshot (proof: /tmp/audit/fix-04/integ-step4-*.png,
integ-step6-*.png, integ.json: compact note hidden before SHOW MY PRICE, visible after, no horizontal overflow at
390 and 1440 px), then reverted — book-now.astro is unchanged on my branch.

---

## R1 — CRO-003: reassurance block in /book-now (owner: agent 03) — PRIORITY

File: `src/pages/book-now.astro`

**R1.a — import** (frontmatter). Anchor:
```
import BookingHelp from '../components/BookingHelp.astro';
```
Insert right after it:
```
import BookingReassurance from '../components/BookingReassurance.astro';
```

**R1.b — step 6, the moment the customer decides to pay (main insertion point).** Anchor (inside `#s-pay`):
```
          <div class="bk-sum" id="sum"></div>
```
Insert right after it (so the block sits between the amounts summary and "Booking and cancellation conditions",
just above the PAY DEPOSIT & BOOK button):
```
          <BookingReassurance />
```

**R1.c — step 4, right under the price (secondary insertion point).** Anchor (inside `#s-price`):
```
          <div class="bk-quote" id="quote" hidden aria-live="polite"></div>
```
Insert right after it:
```
          <BookingReassurance variant="compact" />
```
The compact note is hidden by CSS while `#quote` is hidden (`#quote[hidden] ~ .rs-compact`), so it appears only
together with the price, with no JavaScript change. If agent 03 moves `#quote`, keep the note as a following sibling.

**R1.d — optional, recommended: make the step-6 condition line consistent with Terms §10.** Anchor:
```
              <li>Deposits are not refunded if you cancel or do not show up.</li>
```
Replace with:
```
              <li>Deposits are not refunded if you cancel or do not show up. If bad weather or a port closure prevents your trip, it is rescheduled, or you receive a voucher for a future trip if rescheduling is not possible (<a href="/terms-conditions" target="_blank" rel="noopener">Terms &amp; Conditions</a>, section 10).</li>
```

Not requested on purpose: CRO-001 (deposit shown before the details step) is a deliberate owner choice documented
at the top of book-now.astro ("NO deposits in this page's HTML or JS") — reported only.

---

## R2 — CRO-007 / CRO-008: CTA wording for agent 01 (content pages, via src/data/content-edits.json)

Wording only (English, short, truthful, no amounts). Use the existing `.btn` / OBtn styles, link `/book-now` (or the
pre-filled `/book-now?boat=boat-NN` on a boat page).

| Where | Replace / add | Recommended wording |
|---|---|---|
| 5 boat pages with "Contact Exotic Fish Cabo for current pricing and availability." (29 ft, 35 ft, 37 ft, 38 ft, 44 ft) | replace that sentence | **"See your exact price and live availability online — choose your date, then tap SHOW MY PRICE."** Button: **CHECK PRICE & AVAILABILITY** |
| Species pages, Fishing Logs, /cabo-san-lucas-fishing-charters, /puerto-los-cabos-fishing (end of content) | add a closing line + button | **"Ready to fish? Pick your boat and date and see your price online — before giving any personal details. Private charters from Puerto Los Cabos Marina, 6:30 AM."** Button: **CHECK AVAILABILITY & BOOK ONLINE** |
| /contact (above the form) | add | **"Already know your date? See live availability and your price online."** Button: **BOOK ONLINE** · form title suggestion: **"Ask us a question"** |
| Secondary link next to any of the above | optional | **ASK ON WHATSAPP** (opens wa.me — do not label a button "WhatsApp" if it opens the site chat, CRO-009) |

Do NOT use: "Book now and save", "only X left", "best price", "guaranteed catch", "full refund".

---

## R3 — business-information consistency (task 6), for agent 01/02 (content) — decide with the owner

Built pages checked with `/tmp/audit/fix-04/w/pg.py` on extracted text (`/tmp/audit/fix-04/w/txt0/`).
Name (Exotic Fish Cabo), departure point (Puerto Los Cabos Marina — no page presents Cabo San Lucas as a departure
point) and departure time (6:30 AM: 0 other times found on any page) are consistent. Contradictions found:

| # | What | Where (dist page → source) | Proposed fix |
|---|---|---|---|
| C1 | Extras: brief/owner fact = license, live bait, food, other drinks, transportation **not included**; 25 pages say they "**vary by charter** / must be confirmed before booking" (implies some charters include them). The owner's own confirmation template (worker/booking/emails.ts `customerConfirmed`) asks guests to bring cash for license and live bait. | index / cabo-fishing (FAQ), cabo-fishing-faq, contact, deep-sea-fishing-cabo, deep-sea-fishing-charters, family-fishing-charters…, fishing-boats + 9 boat pages, dorado/tuna/wahoo/marlin/roosterfish, gordo-banks, puerto-los-cabos-fishing, fishing-charters (src/data/original/*.json; full list /tmp/audit/fix-04/c1-pages.txt) | Owner confirms; then one consistent sentence everywhere: "Bottled water and soft drinks are included. Fishing license, live bait, food, other beverages and transportation are not included." (no amounts unless the owner authorises them — CRO-006) |
| C2 | "Water and snacks if not included in your package" (what to bring) vs "Bottled water and soft drinks are included" | family-fishing-charters-san-jose-del-cabo (original JSON) | "Snacks, and extra water if you like" |
| C3 | "Cabo San Lucas boasts deep drop-offs just miles from the marina" — reads as if trips leave Cabo San Lucas | deep-sea-fishing-cabo (original JSON) | "Los Cabos has deep drop-offs just a few miles from Puerto Los Cabos Marina" |
| C4 | Payment methods: PayPal announced at the top of /book-now and selectable, then "not yet available" (CRO-002, documented owner choice, `PAYPAL_PAYMENTS_ENABLED: false`) | book-now (agent 03 / owner) | Owner decision only |
| C5 | /fishing-charters testimonials "Tracy W." / "Katie B." without source (CRO-020) | src/data/original/fishing-charters.json | Owner: add the source link if it exists, otherwise replace with linked reviews |

Not contradictions (checked): "Bring cash for the balance, the license, the bait, and the tip — there's no ATM…"
(fishing-guide-for-newbies) agrees with the not-included list; FAQ "contact us first… pricing" applies only to
tournaments/custom trips.

---

## R4 — docs/REVIEWS-QUARTERLY-UPDATE.md (coordinator)

Anchor: `4. Compare with the current \`reviews.json\`. Replace the entries, keep **newest first**, and keep **exactly 5 per platform**.`
Replace "keep **exactly 5 per platform**" by: "keep **5 per platform minus the reviews listed in `excluded`**; never
re-add an excluded review id (owner decisions 2026-12-01, CRO-004/CRO-005) and keep the `writeReviewUrl` fields".
(tests/reviews.mjs already implements this rule.)
