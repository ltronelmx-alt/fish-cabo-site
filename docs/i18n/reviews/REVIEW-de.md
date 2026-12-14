# German (DE) translation — independent review (2026-12-14)

Scope: `i18n/source.json` (5,549 keys) vs `i18n/de.json` (5,563 keys). 5,546 source keys are translated.
Reviewer did not translate. `de.json` was not modified.

## Coverage notes
- 3 source keys are missing from de.json and still pending in `work/de/chunk-01.json`: `b994c23fdfd9d8` (staging notice),
  `d8654feca4b9d4` (TV-show story), `adea5ac2271094` (newbies intro).
- 17 keys in de.json no longer exist in source.json. These old keys include the owner's first name
  (`0a8c09be81f8ba` "Mein Name ist Loïc…", `6d21998ceda858` "Loïc – CEO"). They are harmless only if the build ignores
  keys that are not in the source. Remove them at the next cleanup.
- No `__legal_notice` key in de.json. The DE notices are in `legal-notices.json`. Note: the Terms notice says Spanish
  prevails, while GUIDE.md says English prevails (see the legal section).

## 1. Automatic checks (all 5,546 keys)
- (a) Numbers: 0 real mismatches. 7 flagged segments are all valid: "3/4-day" → "Dreivierteltag", "3 friends" →
  "drei Freunde", "Aug 31–Sep 6, 2026" → "31.8.–6.9.2026". 12 h → 24 h times (3:00 PM → 15:00 Uhr) are consistent.
- HTML tags: 0 mismatches in order or attributes. No changed href or src.
- (b) Forbidden content: no captain, crew or owner name in any live key. Lalo, Simon and Carlos appear only on
  can-tv-fishing-show-1 (the allowed exception). The other names (Mike, Jean-Luc, Pierre, Chloe Turner, Alan, Suzy, and so on)
  are customers and are also in the English. "Toro" is used only as a fish name (jack crevalle). No added phone number or e-mail.
- (c) Business facts. All 26 segments with "3:00 PM" keep 15:00 Uhr, the day before ("am Tag vor…") and the local time
  (Ortszeit Los Cabos). All segments with 6:30 keep the time. "pro Boot, nicht pro Person" is always correct. Licence
  and live bait are "nicht enthalten … in bar in der Marina". The departure is always Puerto Los Cabos Marina (never
  Cabo San Lucas). Roosterfish are always C&R. No-refund, reschedule and voucher wording is correct everywhere.
  "Tiefseeangeln" is never used. One fact nuance was fixed (see Fixes).

## 2. Human review (≈850 segments)
Reviewed: 127 titles, 141 meta, about 127 H1, and every segment whose first page is book-now, cabo-fishing-faq,
fishing-charters, index or fishing-charter-cost. The quality is high: the meaning is faithful, the German is natural with
consistent "Sie", and the GUIDE vocabulary (Angeltour/Angelcharter, Hochseeangeln, Küstenangeln, Goldmakrele,
Gelbflossen-Thun, Fangbericht, Angel-Logbuch) is used. Titles are 31–67 characters, with no truncation. Style points only (no fix needed):
- Some H1s with two names use a colloquial genitive ("Suzy und Mikes", "Josh und Monicas", "Shaun und Alanas").
  This is acceptable.
- Wording varies between "Bull-Mahi-Mahi" and "Bullen-Mahi-Mahi", and between "Angelführer" and "Angel-Ratgeber" in titles.
  "Angelführer" can also mean a person (a guide).
- `3cc26739f6a687` (review quote): "einen riesigen 70-Pfünder plus" is awkward. A better wording is "einen riesigen Fisch mit über 70 Pfund".
- `5b460f9a2ba649`: "Stars der Tiefsee" is allowed (it is not "Tiefseeangeln"), but "Stars der Hochsee" fits the SEO line better.
- "Buchungen schließen um 15:00 Uhr" is understandable. "Buchungsschluss ist um 15:00 Uhr" is more idiomatic (the cost page already uses it).

## Fixes (`review-fixes.json`, 4 keys)
`b81cb7992014f1`, `7d1bd8af4f9501`, `54b98c9e243e26`, `5204b0991c3032` (marlin release): "ist aber im Rahmen der geltenden
Vorschriften nicht verpflichtend" makes "within applicable regulations" apply to "not mandatory". It then reads as a claim
that the regulations do not require release. It now reads "ist aber nicht verpflichtend – stets im Rahmen der geltenden
Vorschriften", which matches the English and the owner rule. The tags are unchanged.

## 3. Legal pages: back-translation result
All 77 Terms segments and all 112 Privacy segments were back-translated into English and compared clause by clause.
**No change of meaning was found.** Amounts, the deposit and balance trigger, the no-refund list, the weather and port-closure reschedule or voucher rule,
"exceptional rescheduling within the same fiscal year", the minors clauses, the waiver, the covenant not to sue, indemnity,
the prevailing-party fees, Mexican law and courts, the Spanish-prevails clause, ARCO rights, retention and transfers are all
rendered faithfully. Minor items:
- Privacy §13: "Maßgeblich ist die jeweils aktuellste Version" adds the word "authoritative". The legal effect is the same.
- Privacy §6: "Wir dürfen sie ausschließlich weitergeben an" means "we are permitted to share only with". This is acceptable.

## Points for a human lawyer (an AI translation is not legally certified)
1. Language clause: Terms §12 says Spanish is the official version, but no Spanish version is published. The DE text
   also says "Eine englische Übersetzung wird … bereitgestellt", which is confusing on a German page. The Terms notice
   (Spanish prevails) and GUIDE.md (English prevails) also disagree.
2. Targeting German or EU consumers: a German-language site may count as "directing activities" to the EU
   (Rome I Art. 6, Brussels Ia Art. 17–18). Mandatory consumer law of the customer's country may then apply. In that case
   the blanket waivers (no warranty "wie besehen", waiver of claims for own negligence, death or injury, covenant not to sue,
   the choice of Mexican courts, all payments non-refundable) are likely void or unenforceable (for example §§ 307, 309 Nr. 7 BGB).
   Mexican LFPC/PROFECO rules on adhesion contracts and refunds also need checking.
3. Common-law terms without a German or Mexican equivalent: "wrongful death" ("Tod durch fremdes Verschulden"),
   "equitable action" ("auf Billigkeitsrecht gestützte"), "covenant not to sue", "indemnify, defend and hold harmless",
   "assigns" ("Zessionare"), "Rental Agreement" ("Mietvertrag": a crewed charter is not a rental under German law).
4. Terms §10 lists "bad weather" as non-refundable and then guarantees a reschedule or voucher. This is consistent but
   ambiguous. "Same fiscal year" does not say whose fiscal year (in Mexico it is the calendar year).
5. Privacy: if GDPR Art. 3(2) applies, the notice lacks the controller's address or domicile (also required for an LFPDPPP
   aviso de privacidad), an EU representative (Art. 27), the right to complain to an EU authority, and portability. Consent
   by use ("by using our websites you accept") and "you provide data at your own risk" are not valid GDPR mechanisms.
6. Image rights: opt-out consent by participation (Terms §11, Privacy §11) may not meet GDPR or KUG consent standards
   for EU guests.
