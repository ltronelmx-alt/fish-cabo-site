# Hindi (hi.json) — independent review, 2026-12-14

Scope: 5,546 source keys, 5,546 present in hi.json except 3 (see below). Fixes proposed: `review-fixes.json` (3 keys).
Overall verdict: **high quality**. Facts, numbers, prices, times and policies are faithfully rendered; Hindi is natural,
standard, not over-Sanskritised (except the legal pages, which are formal by design).

## 1. Automatic checks (all keys)
| Check | Result |
|---|---|
| Number multiset (digits, $, times, lb, ft, %, years) | **0 real mismatches**. The 20 raw hits were `&#39;` entities in the English (19) and "Our 3 friends" → "तीनों दोस्त" on the exception page (OK). No Devanagari digits used (consistent). |
| HTML tags / attributes / order, `{placeholders}` | 0 differences |
| Captain/crew names, owner first name | None added. "Lalo" appears only on `can-tv-fishing-show-1` (allowed exception, present in English). Guest names in fishing reports are in the English too. |
| Phone / e-mail not in English | None |
| From $350 (6 h) / $600 (8 h) per boat | OK everywhere; no "प्रति व्यक्ति" except "per boat, not per person" |
| Bookings close 3:00 PM Los Cabos time, day before | OK ("एक दिन पहले दोपहर 3:00 बजे (Los Cabos स्थानीय समय)") — no contradicting wording |
| Meeting/departure 6:30 AM | OK ("सुबह 6:30 बजे"); never PM |
| Departure only Puerto Los Cabos Marina | OK; all Cabo San Lucas mentions say "does not depart from" |
| Licence + live bait not included, cash at marina, no ATM | OK |
| Roosterfish always released; marlin release encouraged, not mandatory | OK ("अनिवार्य नहीं है"); no positive "mandatory" wording |
| No refunds; weather/port closure → reschedule, else voucher | OK, consistent across book-now, FAQ, cost page, T&C |
| Segments left in English | Only proper names (boat product names, tournament names, places, reviewer names). Minor: "Mexico" kept in Latin in 16 segments (e.g. `9a659688e78f88`, "Baja California Sur, Mexico") — should be "मेक्सिको"; "California" in reviewer locations. Cosmetic. |

Other findings
- 3 source keys missing from hi.json (still pending in `chunk-01.json`): `b994c23fdfd9d8` (book-now staging notice), `d8654feca4b9d4`, `adea5ac2271094`.
- 17 stale keys in hi.json not in source.json (unused). Some use non-GUIDE spellings ("सैन होसे **देल** काबो", "काबो **सैन** लुकास") — harmless while unused; delete or align if ever reused.
- Unit style: "lb" rendered sometimes as "पाउंड", sometimes kept "lb" (both correct; inconsistent).

## 2. Human review (titles, metas, H1s, book-now, FAQ, fishing-charters, index, cost page — ~850 segments)
Meaning: no errors found on the key commercial pages. Book-now flow, deposit/Wise/Stripe wording, weather policy, FAQ
answers and cost page are exact.

Fixed (review-fixes.json)
- `7dace2c2853eb8` (title): "(fishing charter)" tacked onto "पिता और पुत्र" → moved to a sensible position ("(mahi-mahi fishing)").
- `330d7665ce2623` (title): "(fishing charter)" at the end after "पैकिंग चेकलिस्ट" → placed after "काबो फिशिंग चार्टर".
- `751c4bc347419a` (book-now price guide): "यात्राएँ इतने से:" is unnatural → "यात्राओं की शुरुआती कीमत:".

Not fixed, for the owner (SEO / style)
- **Place-name strategy is inconsistent in titles/H1**: some use "सैन होसे डेल काबो (San José del Cabo)", others only Latin "San Jose del Cabo" (e.g. home-adjacent: book-now, FAQ, videos, family, boats 23/26 ft). Suggest one rule: Devanagari + Latin in parentheses in every title/H1.
- The "(fishing charter)/(fishing report)" suffix is appended after the place name in ~16 titles (e.g. "…| San José del Cabo (fishing report)"), which reads as if it described the place. Acceptable but not elegant.
- "Cabo" vs "काबो" mixed in titles (tag pages use "काबो फिशिंग रिपोर्ट", main pages "Cabo फिशिंग").
- `da05af3998bdfb` title adds "| निजी डीप सी फिशिंग" (not in English) — SEO addition, no false fact.
- `8a16900a4f03eb` home badge "SINCE 2014" → "स्थापना 2014" (= "founded 2014"). "2014 से" is exact, but the two-span layout puts the word before the year; left unchanged.
- Hurricane naming mixed: "तूफ़ान पोलो" vs "हरिकेन Genevieve".
- English-source issues seen during review (translation is faithful): `deep-sea-fishing-cabo.html` meta/H1 present Cabo San Lucas as the trip base ("Deep Sea Fishing Cabo San Lucas – Experience the Marlin Capital"); roosterfish best season "May–June" vs "May to July" in two metas on the same page.

## 3. Legal pages (terms-conditions 77 segments, privacy-policy 112 segments)
Method: independent back-translation of every Hindi segment into English and clause-by-clause comparison
(amounts, deadlines, responsibilities, cancellations, refunds, liability, data rights).

Result: **no change of meaning found.** All obligations, exclusions, "including but not limited to", waiver/release
lists, covenant not to sue, indemnity (incl. the carve-out for EXOTIC FISH CABO's own negligence for minors), no-refund
list, weather → reschedule/voucher, force majeure, "credits at our discretion… refunds not guaranteed", 18-year age
threshold, written-consent requirements, image-rights opt-out (written request / before the Tour), ARCO rights,
international transfers, retention and "at your own risk" are reproduced literally. Back-translation samples:
- `28cfbc76e2203a` → "No advance or payment will be refunded in case of trip cancellation by you, no-show, bad weather, seasickness, weak fishing results… If a trip cannot happen due to bad weather or port closure it will be rescheduled; if not possible, a voucher…" = EN.
- `71057773282b6d` → "…such decisions are entirely at the captain's discretion and do not give you a right to a refund." = EN.
- `ef95933f25d2b8` → "The official language… is Spanish. The English translation is provided only for convenience… Spanish version prevails." = EN.

Points needing a human (Mexican) lawyer — the AI translation is **not legally certified**
1. `8b471cf832796e` "same fiscal year" → "उसी वित्तीय वर्ष": an Indian reader understands वित्तीय वर्ष as April–March; the Mexican *ejercicio fiscal* is the calendar year. The English is ambiguous too — define it (e.g. "calendar year") in the source, then retranslate.
2. Language hierarchy conflict: T&C §12 says Spanish prevails but no Spanish version is published; the privacy notice says English prevails (legal-notices.json is already marked "owner decision pending").
3. Enforceability under Mexican law (English and Hindi alike): blanket waiver incl. the operator's own negligence (`ad39f5aee871e2`, `c30ded7f913ef1`), "as is / no seaworthiness warranty" (`cdfe838912fd31`), covenant not to sue, and no-refund clauses in consumer contracts (LFPC/PROFECO, Código Civil limits on waiving liability for wilful misconduct/gross negligence).
4. `a18191f3033d81` "Refunds are not guaranteed" (softer) vs "No deposit or payment will be refunded" (`28cfbc76e2203a`) — internal inconsistency in the English, reproduced faithfully.
5. Style only: `c30ded7f913ef1` (long release sentence) is grammatically heavy in Hindi ("…को … से त्याग करते हैं, मुक्त करते हैं और उन्मुक्त करते हैं"); meaning intact, a legal translator could smooth it.
