# Japanese (ja) translation: independent review (2026-12-14)

Scope: 5,546 keys of `source.json` that are present in `ja.json`. None of the existing files were edited. The fixes are in `review-fixes.json` (13 keys). Every fix keeps the same HTML tags and attributes as the current value.

## 1. Automatic checks (all keys)

**Numbers (digits, full-width digits, $ amounts, times, lb, ft, %, years)**
- No real mismatch.
- 61 segments were flagged and then cleared. They were artefacts of the check: date ranges such as 「11月1日」, "an hour" written as 「1時間」, "Quad 300HP" written as 「300馬力4基」, "show #1" written as 「第1回」, and 38ft added to make the subject explicit.
- 6:30 AM always appears as 午前6時30分. 3:00 PM always appears as 午後3時. Every segment that says "day before" has 前日.
- HTML tags and placeholders are identical everywhere. Only the translated `title`, `alt` and `aria-label` values differ.

**Forbidden content**
- No captain or crew name, and no owner first name.
- "Lalo" (captain) and the TV guests appear only on `cabo-fishing-videos/v/can-tv-fishing-show-1`, which is the allowed exception.
- Guest names (Brooke, Noah, Cameron…) are customers, not crew.
- No phone number or e-mail that the English lacks.
- 「カジキマグロ」 is never used. Marlin names are correct everywhere: blue = クロカジキ, black = シロカジキ, striped = マカジキ.

**Key facts: no contradicting wording found**
- "From $350" (6 h) and "from $600" (8 h) are always per boat (1隻あたり). The only 「1人あたり」 is the FAQ question "per person or per boat?".
- Departure is only from Puerto Los Cabos Marina. Every Cabo San Lucas sentence is negative (「出航することはありません」).
- Licence and live bait: 「含まれておらず／含まれません…マリーナにて現金で」.
- Roosterfish: always released (「必ずキャッチ＆リリース」 / 「キャッチ＆リリースのみ」).
- Marlin release: 「強く推奨…義務ではありません」 in all 19 segments.
- No refunds: 「返金されません」. Bad weather leads to rescheduling, otherwise a voucher (「日程変更…できない場合はバウチャー」).

**Segments left in English**
- None by mistake.
- The Latin-script segments that remain are allowed: boat product names, tournament names, place names, reviewer names, the address and the Plus Code.

**Keys outside the source**
- `ja.json` has 17 orphan keys that are not in `source.json`. One of them, 0a8c09be81f8ba, is a translation of the owner's first-person paragraph.
- 3 source keys have no JA value: the staging notice, a story paragraph, and the owner's first-person paragraph. The same 3 are missing in FR and DE, so this looks deliberate.

## 2. Human review (902 segments)

Reviewed: every title, meta, h1, and every segment whose first page is index, book-now, cabo-fishing-faq, fishing-charters or fishing-charter-cost. The `ld` segments that only join already-reviewed HTML were checked automatically.

**Overall**
- The meaning is accurate, the Japanese is natural, and です/ます is consistent. No plain-form sentence was found in the visitor-facing text; the only exceptions are two marketing taglines, 「体験しよう！」 and 「お見逃しなく。」.
- The GUIDE vocabulary is applied: 貸切釣りチャーター, 沖釣り/ディープシーフィッシング, 前金/残金, 今すぐ予約, 料金を見る, and the species table.

**Clear errors fixed in `review-fixes.json`**
- **Gordo Banks names were transliterated.** The GUIDE says to keep them in Latin letters, but 9 segments used インナー・ゴルド / アウター・ゴルド. Restored to Inner Gordo / Outer Gordo in: 59ab9b03ab8afb, 4ba74ad51bf037 (meta), c14f21be315aca, 2b2f795a84b7be, f90d35cbe59273, 3956423697edb9, 0f4f823a6713c7, d14fedb65b2805, 10ed254b9e7dd6.
- **Baja California Sur was transliterated** with no Latin form. Restored in c94370968340b8, b6ca52fe52ad3a and 54a1b58ecb9b51. Two other segments write バハ・カリフォルニア・スル（Baja California Sur）; they were left as they are.
- **babd34d2ec51ea (FAQ):** the link text ran straight on from 「完全版チェックリスト」. Added 「」 around the link, as the `ld` version already does.

**Suggestions, not errors (left for the owner)**
- **Place-name spelling in titles and metas is mixed:**
  - サンホセデルカボ
  - San José del Cabo
  - San Jose del Cabo, without the accent: dorado, el-25, family and the boat pages
  - サン・ホセ・デル・カボ in 7f3d49e1794d98
  - カボ・サン・ルーカス
  - Pick one form: the GUIDE form サンホセデルカボ in titles and H1.
- 「ロスカボス」 / 「カボ」 is also used in body text and link labels, beyond the first mention that the GUIDE allows. It is harmless.
- **Index H1** 73fbd5cc111e07 reads 「釣りチャーター／サンホセデルカボ発」 ("from"), while the English says "in". 「サンホセデルカボの釣りチャーター」 would be closer, but it is acceptable.
- b1a9b22442c979 (h1) has 「Cameron の」 without さん, while every other report title uses さん.
- Tag pages use 根魚釣り, while the rest of the site uses 底物釣り for "bottom fishing".
- The FAQ species list has 「シイラ（マヒマヒ）」. The GUIDE's first-mention form is シイラ（ドラド、マヒマヒ）.
- Hurricane names are written in katakana (ハリケーン・ポロ, ジュヌビエーブ). They are not on the GUIDE list, so this is fine.

**English source issues (translated faithfully, but worth a look)**
- 956d520041656a: "Live bait costs and inclusions depend on the selected charter" contradicts "live bait not included".
- The roosterfish metas disagree on the season: one says "May–June", the other "May–July".
- f306cf6378e81d: "20% of any winnings is paid to the crew". The JA makes the guest the payer (お支払いいただきます). Confirm that this is what is meant.

## 3. Legal pages: back-translation (189 segments, terms and privacy)

I back-translated every segment from Japanese to English myself and compared each clause. Covered: amounts, deadlines, minors' age (18), refund and no-show rules, weather leading to reschedule or voucher, captain's discretion, liability and waiver, the indemnity carve-out for EFC's own negligence, governing law and courts, attorneys' fees, entire agreement, ARCO rights, retention, transfers, cookies and image rights.

**Result:** no change of meaning, no added protection and no softened wording.

Minor points:
- 「データ管理者」 is used for "data controller" (LFPDPPP *responsable*).
- 「要配慮個人データ」 is used for "sensitive personal data". It is a term from Japanese law, but the meaning is correct.
- 「取消権（削除）」 is a literal rendering of ARCO *Cancelación*.
- The JA notice 「この翻訳は便宜上提供するものです」 drops "only". This is harmless.

**Needs a Mexican lawyer (an AI translation is not legally certified)**
1. **Terms §2, §5, §6, §7, §8** are US-style waiver clauses:
   - "as is" with no warranty of seaworthiness
   - assumption of risk of death or injury
   - release that covers EFC's *own negligence*
   - covenant not to sue
   - These may be unenforceable or abusive in a consumer adhesion contract under Mexican consumer law (LFPC/PROFECO) and the Civil Code. The translation reproduces them exactly.
2. **Terms §12** says Spanish prevails, but no Spanish version is published. The privacy notice says English prevails. The two governing-language rules conflict.
3. **Terms §10** says weather "will not be refunded" yet "will be rescheduled / voucher". The voucher has no expiry or terms, and "within the same fiscal year" is ambiguous (fiscal or calendar year?).
4. **Privacy** says "Services intended for adults", while the Terms allow minors with a guardian.
   - Health data such as allergies is sensitive data under LFPDPPP and may need express consent.
   - Confirm the references and the authority after the 2025 LFPDPPP reform.
5. **Image use:** the privacy notice lets a guest opt out by simple request, while the Terms require a written request. The two need to be aligned.
6. **"Rental Agreement and Liability Waiver contained herein"** is not identified as a separate document.
