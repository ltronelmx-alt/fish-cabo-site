# Review request — message template (owner sends it himself)

Audit 2026-12-01, CRO-010. Free, manual, no automation: **nothing is ever sent automatically by the website or the
booking system.** The owner copies the message below into WhatsApp or his own email, the day after a trip, to guests
who actually fished with Exotic Fish Cabo.

## Rules (Google and Tripadvisor policies + site rules)
- Send it to **every** guest after a trip, not only to the ones you think are happy (no "review gating").
- No discount, gift, free trip or any reward in exchange for a review, and never ask for "5 stars".
- Never write a review yourself, for a friend, or from a partner business; never ask staff or family to review.
- Do not send it to a guest who asked not to be contacted.
- Displayed reviews on the homepage are still updated by hand (docs/REVIEWS-QUARTERLY-UPDATE.md): 5-star excerpts only,
  verbatim, no affiliated authors (see the `excluded` list in src/data/reviews.json).

## Links
- One page with both buttons (best for WhatsApp and for the printed QR card): **https://fish-cabo.com/review**
  (noindex, not in the menu or the sitemap; `Ctrl/Cmd + P` on that page prints only the QR card).
- Google, direct: https://g.page/r/CVkU9WoXqp_DEBM/review
- Tripadvisor, direct: https://www.tripadvisor.com/UserReviewEdit-g152516-d9569970-Exotic_Fish_Cabo_Sportfishing_Charter-San_Jose_del_Cabo_Los_Cabos_Baja_California.html
  (open it once yourself to check it lands on the Exotic Fish Cabo review form; Tripadvisor may ask the guest to sign in).

## WhatsApp version (short)
```
Hi [First name], thank you for fishing with Exotic Fish Cabo yesterday! If you have a minute, an honest review
helps other anglers plan their trip: https://fish-cabo.com/review
Thanks again, and tight lines! — The Exotic Fish Cabo team
```

## Email version
```
Subject: Thank you for fishing with Exotic Fish Cabo

Hi [First name],

Thank you for joining us on [date] from Puerto Los Cabos Marina — we hope you enjoyed your day on the water.

If you have a minute, we would really appreciate an honest review of your trip. It helps other anglers choose
the right charter, and it helps us improve.

Leave a review (Google or Tripadvisor): https://fish-cabo.com/review

If anything was not right, simply reply to this message — we read every answer.

Thank you again, and we hope to see you back on the water.

The Exotic Fish Cabo team
fish-cabo.com · WhatsApp +52 624 122 3506
```

## Printed card (optional, free)
Open https://fish-cabo.com/review on a computer, print (only the QR card prints), cut it out and keep it on the boat or
at the marina welcome point. The QR code points to fish-cabo.com/review, so one card works for both platforms.
