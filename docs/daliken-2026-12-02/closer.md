# Closer (trust & conversion) — 2026-12-02 (fast mode)

Scope: trust signals and commercial conversion vs "the competitor" (a San José del Cabo charter operator, same marina).
Competitor facts read on its public homepage on 2026-12-02 (WebFetch); its links are kept out of the site and are
referred to here only as "competitor homepage / cancellation page / safety page / payments page / book-now page".

## 1. Competitor trust/conversion advantages (facts, homepage)

| # | Competitor has | We have | Gap fixable by us now? |
|---|---|---|---|
| C1 | Star ratings per platform shown (Tripadvisor / Google / a marketplace) + Travelers' Choice and marketplace awards | Verified 5-star review carousels (Google, Tripadvisor) on the homepage, no aggregate rating | No — no invented ratings/counts/awards. Owner action: if wanted, show the official platform rating badge/widget. |
| C2 | Detailed cancellation page (7-day deposit refund, free date change, port closure = new date or refund) | Terms §10: weather/port closure → reschedule or voucher; deposits not refunded | Policy is an owner decision. Ours is stated clearly on /book-now (step 6). |
| C3 | Dedicated "Safety on board" page (VHF radio, safety kit, life jackets incl. child sizes, trained crew) | No safety facts published | No — no established safety facts. Owner action: confirm equipment list (life jackets incl. kids, VHF, first-aid) to publish. |
| C4 | Extras priced publicly (license, live bait, fish vacuum-pack, hotel pickup), tip guidance | License & live bait not included, paid cash at the marina, amounts not published (CRO-006) | No — amounts are an owner decision. |
| C5 | Inclusions list incl. fuel, ice, filleting at the dock | Rods, reels, basic tackle, bottled water & soft drinks | No — fuel/ice/filleting not established facts. Owner action: confirm if included. |
| C6 | Payments page (cards, Apple Pay, PCI-DSS processor statement) | Stripe card / Apple Pay / Google Pay, or Wise; balance in cash | Partly already covered (BookingReassurance "Paying your deposit"). |
| C7 | Check-in time 15–20 min before 6:30 departure; hotel pickup option | 6:30 AM, Puerto Los Cabos Marina | No — no check-in time/pickup established. |
| C8 | Named captains with years of experience, founder named | Collective "experienced local captain & crew" | Not a weakness — owner's definitive choice. |
| C9 | Public phone/WhatsApp + office hours | CHAT WITH US (chatbot), contact form | Not applicable — site rule (no public WhatsApp/phone). |

Our advantages: in business since 2014 (vs 2016), 10 private boats 23–44 ft (vs 9), exact price + live availability
online before personal details (SHOW MY PRICE), bookings open until 3:00 PM the day before, own on-site checkout.

## 2. Changes (src/components/BookingReassurance.astro only)

- Full block (step 6 /book-now, just above the PAY button): new full-width first item "Who you are booking with" —
  since 2014, 10 private boats 23–44 ft, experienced local captain and crew (collective), roosterfish catch-and-release,
  links to our verified Google and Tripadvisor review pages (URLs read from src/data/reviews.json; no rating/count).
- "Not included" line: states that the fishing license and live bait are paid in cash at the marina (no amounts).
- "On the day": adds the 3:00 PM day-before booking deadline.
- Compact note (step 4, visible only after SHOW MY PRICE): adds "fishing license and live bait not included, paid in cash at the marina".
- Not touched: Reviews.astro, reviews.json, prices, booking logic, pages/metadata, chatbot.

## 3. Owner actions
C1 official rating widget (optional) · C3 confirm safety equipment list · C5 confirm fuel/ice/fish cleaning · C4 extras amounts (CRO-006).
