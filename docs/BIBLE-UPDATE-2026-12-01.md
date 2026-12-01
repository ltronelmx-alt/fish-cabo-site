## 0. UPDATES OF 2026-12-01 — override the older sections below wherever they conflict

**Status:** built and tested on the staging branch `fix/audit-360-corrections` (PR #26). They become production rules **only after the owner's explicit GO**. Until then, production still runs the older rules described below.

- **Booking deadline (replaces "24 hours before departure"):** online bookings close at **3:00 PM (Los Cabos time, America/Mazatlan) the day before** the trip (departure 6:30 AM, so the minimum lead is 15 h 30). This is enforced on the server and applies to the calendar, prices, reservations, checkout, Stripe webhook, Wise, the chatbot, the contact form and **admin manual bookings**. There are no exceptions and no last-minute manual bookings. Public sentence: "Bookings close at 3:00 PM (Los Cabos local time) the day before your fishing trip." The `min_lead_hours` setting is retired. Other 24-hour rules (for example the Wise 24-hour hold) are unchanged.
- **Late requests:** "Bookings for tomorrow are now closed. Our daily booking deadline is 3:00 PM, Los Cabos local time. Please select the following day or another available date. We look forward to taking you fishing!" The site then offers the day after tomorrow, or the next date that is really available. It never offers to contact the owner.
- **No public WhatsApp:** every former public WHATSAPP button (mobile bar, the "Questions?" help buttons, REQUEST AVAILABILITY, FAQ link…) is labelled **CHAT WITH US** and opens the existing chatbot, with the same place and design. No public wa.me link and no owner phone number appear on public pages. WhatsApp stays only for **confirmed customers** (deposit receipt, status page, cancellation email). The phone number remains only in invisible structured data (pending owner decision D5).
- **Chatbot filtering (server-side, EN/FR/ES):** for tomorrow after 3:00 PM, the chatbot refuses politely and offers another date. It never gives the number, a WhatsApp link or the contact link, never forwards a message, never sends a notification, and never offers an exception or direct payment. The chatbot's look (green) is unchanged.
- **Card payment provision 7.5% (replaces "+6% card fee"):**
  - provision = ceil(7.5% × deposit) in whole dollars, included in the card price shown from SHOW MY PRICE, with no surcharge at checkout;
  - card price = total + provision; charged online = deposit + provision; balance in cash = total − deposit (unchanged);
  - Wise pays the base price with no provision (for example "$815 · or $800 by Wise bank transfer");
  - "From $350 / $600" and the $–$$$$ scale are unchanged;
  - setting `card_provision_pct` = 7.5 (`stripe_fee_pct` is kept for history only);
  - PayPal stays inactive. Its future rule (provision or 6%) is an owner decision.
- **Owner notifications:**
  - the confirmation email is sent once after verified payment, with the departure time 6:30 AM, and the subject "URGENT — NEW BOOKING FOR TOMORROW — DEPARTURE 6:30 AM" when the trip is tomorrow;
  - the private WhatsApp notification is **NOT operational**: the hook (`worker/booking/owner-alert.ts`) is ready but disabled while the owner chooses a provider with no Meta dependency (Telegram, ntfy… see docs/CUTOFF-15H.md).
- **Audit 360° (1 Dec):**
  - no captain names on the 2 video pages;
  - the Cabo Casita Keeper review and the duplicate "15 years" Google review are removed from display (kept under `excluded` in reviews.json);
  - the CCK popup is removed and must not be restored, while the CCK block on /contact is kept;
  - Fishing Logs lock: any competitor/marketplace name or non-owned outbound link blocks the build (`tests/report-lock.mjs`);
  - new pages: /about-exotic-fish-cabo (no founder first name), /fishing-charter-cost-san-jose-del-cabo, /san-jose-del-cabo-vs-cabo-san-lucas-fishing, /review (noindex);
  - tag pages are noindex,follow;
  - extras: licence and live bait are "not included, paid in cash at the marina". Their **amounts are not published** until the owner validates them.
- **Verified road distances from the marina (Google Maps, 1 Dec 2026):** Cabo San Lucas Marina ≈ 38 km / 45 min; Los Cabos International Airport ≈ 18 km / 30 min.
- **Owner rules confirmed 1 Dec:** never publish the founder's first name; keep the chatbot's current green; no extras amounts without approval.

---

