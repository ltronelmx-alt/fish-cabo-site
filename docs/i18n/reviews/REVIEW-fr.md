# FR translation — independent review (2026-12-14)

Scope: `i18n/fr.json` vs `i18n/source.json`, rules from `i18n/GUIDE.md`. `fr.json` has not been edited. The proposed corrections are in `review-fixes.json` (14 keys). Each one keeps the same HTML tags and attributes as the current French value (checked by script).

## 1. Automatic checks (all 5,546 source keys that have a French value; 3 source keys have no French value, as `report.json` already shows)

| Check | Result |
|---|---|
| (a) Numbers ($, times, lb, ft, %, years, dates) | 36 segments flagged. 27 are false positives: `&#39;` entities, "6 or 8 hour" → "6 ou 8 h", "2-hour, 45-minute" → "2 h 45", an EN typo "grouper5" (5ac96507063911), "3 friends" → "trois amis" (6e6475a84caf30). **8 are real** (see issue 2). 1 is a paraphrase: 9e62db70a73b7b "mid to upper 60s" → "65 à 69 °F" (acceptable, no fix). |
| (b) href/src in html segments | 0 differences. |
| (c) Forbidden content | No captain, crew or owner name was added. The French uses no person name that the English does not have. The only crew name ("Lalo") is on the allowed page `can-tv-fishing-show-1`. Owner references are generic ("le propriétaire"). No new phone number or e-mail address. |
| (d) Business facts | Price is per boat (8 explicit "par bateau, et non par personne"). "From $350 / $600" is correct in all 48 mentions. "15 h … la veille" is correct (14 segments). "6 h 30" is correct. "aucun départ … marina de Cabo San Lucas" is correct. Licence and live bait are "non inclus … en espèces à la marina" (43 segments checked, 0 problems). Roosterfish are always released. Marlin release is "vivement encouragée mais non obligatoire" (36 segments, 0 say "obligatoire" by mistake). No refunds; weather or port closure leads to a reschedule, otherwise a voucher (13 segments, correct). **No contradicting wording found.** |
| Truncation (FR < 75 % of EN length) | 1 hit, a natural short rendering (26468e7ddf9d6f). OK. |

## 2. Issues found → fixes proposed

1. **"dorade" used alone for dorado** (in French "dorade" means sea bream; the GUIDE forbids it). It appears in meta, title and SEO text. Replaced by "coryphène":
   `86b53b7cf11487` (title fish-species), `e8e08feccdaedd`, `2ee0ca162ddb47`, `3c61039b4b7cee`, `b1b085f5894fed` (meta).
   (139 other mentions say "dorade coryphène". That is an accepted French name, so it was left alone. For consistency with the GUIDE you could later change them to "coryphène (dorado, mahi-mahi)".)
2. **Thousands written with an English comma**, which a French reader would take as a decimal ("$1,599" reads as 1.599 USD). Changed to a non-breaking space, as already done on the cost page (a4ebdc9fbd67ff):
   `751c4bc347419a` (book-now price guide), plus the tournament entry fees `c3281845016529`, `0b7963f69f1c7e`, `f654ae0ad9dfaa`, `8c7ccb6431a6a4`, `35dba5949920b0`, `fb5551b3e74ecd`.
   Note: the GUIDE says to keep USD amounts "as written". This fix changes only the separator, never the amount or the "$".
3. **Unnatural title** `34b0f30ccc2a73` (deep-sea-fishing-charters): "Pêche en haute mer privée" → "Sorties privées de pêche en haute mer | San José del Cabo". This matches the page's H1.
4. **Legal meaning change** `1dfa2549c19134` (privacy §6): EN says providers "are expected to" process data only on our instructions. The French said "sont tenus de" ("are required to"), which promises more than the English. Changed to "sont censés".

Minor points, not fixed (style only):
- The "$" position is not the same everywhere ("$350", "350 $", "350 $ USD"; "350 $ USD" says the currency twice).
- Some fishing-report titles and H1s keep "San Jose" without the accent, because the English source has no accent there.
- "Pêche en tournoi" and "Pêche de tournoi" are both used.
- "thazard-bâtard" and "wahoo" alternate in titles.

## 3. Human review (meaning, native French, SEO)
- Read: 127 titles, 141 meta, 184 H1/heading segments, 436 unique segments from book-now, cabo-fishing-faq, fishing-charters, index and fishing-charter-cost.
- The quality is good. The meaning is faithful, the French reads as native, and the SEO terms from the GUIDE are used ("sortie de pêche (privée)", "pêche en haute mer", "pêche au gros", "compte rendu / journal de pêche", "poisson-coq", "thon albacore").
- The only errors are the ones listed in section 2.
- Source-side note for the owner, not a translation error: `38bdf896b7f94c` (meta) and `295cfc649e30b9` (H1) on deep-sea-fishing-cabo say "Deep sea fishing **in Cabo San Lucas**, marlin capital…". This can make readers think trips leave from Cabo San Lucas. The French copies the English faithfully.

## 4. Legal pages — back-translation (terms-conditions 77 segments, privacy-policy 112 segments; all were back-translated into English and compared clause by clause)
**Verdict: OK, with one difference, now fixed (privacy §6, see issue 4).**
- Amounts, deadlines, the no-refund rule, the weather/port-closure reschedule-or-voucher rule, the force-majeure clause, the waiver, the covenant not to sue, the indemnity, the minors clause, image rights, governing law, attorneys' fees and the entire-agreement clause match the English.
- The ARCO rights, legal bases, retention, transfers and security clauses also match.
- Nothing was added, softened or left out.
- The notices in `legal-notices.json` (fr) also match their English versions.

Points for a human (Mexican) lawyer to validate:
1. **Terms §12 / legal notice:** the Terms say Spanish is the official, prevailing language and that "an English translation is provided". That text now appears on a French page, and **no Spanish version is published**. The question of which version prevails is unresolved.
2. Common-law ideas with no exact French or Mexican civil-law equivalent:
   - "wrongful death" → "décès injustifié"
   - "covenant not to sue" → "engagement de ne pas poursuivre"
   - "hold harmless" → "tenir indemne"
   - "legal, equitable … action" → "action … en équité"
   - "as is, with all faults" → "en l'état, avec tous ses défauts"
   - "successors and assigns" → "ayants droit / cessionnaires"
3. "rescinded" (§14) → "résiliée". "Résilier" means ending a contract from now on; "annulée" or "révoquée" may fit better. A lawyer should choose.
4. The enforceability of these clauses under Mexican consumer law should be checked:
   - the broad waiver of liability, including for the operator's own negligence and for death or injury (§§2, 5, 6, 7)
   - the "no refund even for bad weather" sentence, which sits right next to the reschedule-or-voucher promise (§10)
   - the one-sided attorneys'-fee clause (§13)
   The applicable rules include LFPC art. 90 on abusive clauses and Profeco rules. This is a question about the source text, not the translation.
5. §10 "same fiscal year" ("même exercice fiscal"): it is not clear whose fiscal year is meant, or whether it is the calendar year.
6. §9 minors: what parents can waive on a minor's behalf under Mexican law and under the law of the guest's home country.
7. Privacy:
   - The LFPDPPP was replaced by a new law in March 2025 and the INAI was dissolved. Check the law's current name and which "competent data-protection authority" now applies.
   - The policy has no full identity or address for the data controller and no ARCO response times. The Mexican "aviso de privacidad" may legally require both.
   - Consent by "continuing to use" the site (§13) and transfers "acknowledged" by use (§7) need checking.

An AI translation is never legally certified. The French legal pages are convenience translations, and a qualified lawyer must validate them before anyone relies on them.
