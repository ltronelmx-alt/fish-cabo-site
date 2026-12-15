# ZH (Simplified Chinese) translation: independent review, 2026-12-14

Scope: 5,546 keys that are in both source.json and zh.json. This review is AI work. It is not a certified translation and not legal advice.

## Fixes proposed: `review-fixes.json` (99 keys; HTML tags checked, identical)
| Issue | Keys | Fix |
|---|---|---|
| Roosterfish written **鸡鱼** (or 鸡鱼（公鸡鱼）). GUIDE says 公鸡鱼, and 178 other segments already use it. In mainland usage 鸡鱼 is also the grunt (三线鸡鱼), so the term is ambiguous. | 72 | → 公鸡鱼 |
| **大型游钓** is explicitly banned by the GUIDE | 15 | → 深海海钓 / 大物海钓 (activity), 大型远洋鱼(种) / 远海大型鱼种 (fish) |
| "Cabo" on its own written **卡沃** in the calendar, licence and reports pages, but 卡波 in 136 other places (and in 卡波圣卢卡斯) | 12 | → 卡波 |
| "the owner personally sends your confirmation" rendered **船东** (= shipowner, which could mean a partner boat's owner) | 2 (a5297a725df265, b372e5597d468f) | → 老板 |

## 1. Automatic checks
- **Numbers** ($ amounts, times, lb, ft, °F/°C, %, years, months): no real mismatches. The only flags are benign: 321264db95772e adds the year 2026, 8f8352d908b7c1 has "an hour" → 1小时, and 25c158ce0139a3 is a month table. 5ac96507063911 has a stray "5" in the **English source** ("leopard grouper5Mixed"), which the ZH correctly drops. Fix the EN.
- **Names / contacts**: no captain or crew names and no owner first name. The only names are guests and reviewers that also appear in the EN (Suzy & Mike, Chloe Turner…). No extra phone numbers or e-mails.
- **Key facts** (checked on every segment that carries them): "$350起 / $600起", 每船/按船计价，而非按人; 出海前一天下午3点（Los Cabos当地时间）截止; 上午6:30; departure only from Puerto Los Cabos (CSL marina explicitly excluded); licence and live bait 不包含、在码头以现金支付; roosterfish always released; marlin 强烈鼓励放生，但不强制; no refunds, weather → reschedule, otherwise voucher. **I found no contradicting wording.**
- **Script**: OpenCC t2s finds only 鰤 (36×, in 黄尾鰤, the GUIDE term; the GB form 𫚕 is rarely supported by fonts). Keep it.
- **Left in English**: 55 segments have no Chinese characters, and all of them are correct: boat product names, fishing-ground and hotel names, tournament names, reviewer names.

## 2. Human review (all title/meta segments + book-now, FAQ, fishing-charters, index, cost pages)
Meaning is accurate and the Chinese reads naturally (mainland usage). SEO terms follow the GUIDE: 包船海钓, 深海海钓, 鲯鳅（鬼头刀）, 刺鲅. Apart from the fixes above, these points are not fixed because they are style or owner decisions:
- **Place names**: the GUIDE allows 圣何塞德尔卡沃 (San José del Cabo) in titles, H1 and first mentions. In practice, 31 titles use 圣何塞德尔卡沃 without the Latin name, and 45 metas plus about 58 body segments use the Chinese name beyond the first mention. This reads fine and helps Chinese SEO, but it goes further than the GUIDE allows. The owner should decide.
- **Billfish** is translated three ways (长嘴鱼类 / 旗鱼类 / 枪鱼): see 6243aa7467a384, b3b581c01f7d1d, 139a7e59e1045d. 旗鱼 alone means sailfish. Suggest 长嘴鱼类 throughout.
- 34c2cf67460f58 has a double colon (对比文章：运动钓鱼：…). It is cosmetic.
- The privacy-policy `<title>` adds "私人钓鱼包船", which is not in the EN. It is harmless.
- **EN source issue**: meta 38bdf896b7f94c says "deep sea fishing adventure in Cabo San Lucas". This conflicts with the departure-only-from-Puerto-Los-Cabos rule. Fix the EN, then retranslate.

## 3. Legal pages (terms-conditions, privacy-policy: 112 + 77 segments)
I back-translated every clause into English and compared it with the source. **I found no change of meaning** in amounts, deadlines, the deposit and balance rules, refunds, weather/voucher, captain's discretion, assumption of risk, waiver, covenant not to sue, indemnity (including the carve-out for EFC's own negligence regarding minors), damage liability, image rights, ARCO rights, retention, transfers, governing law or fees. The wording is literal and does not soften anything.

**A Mexican lawyer needs to check these points (issues in the source, not the translation):**
1. **Prevailing language.** Terms §12 says Spanish prevails, but no Spanish version is published. The privacy notice says English prevails. The ZH legal notice (legal-notices.json) also writes 如有**歧义** ("ambiguity") for "discrepancy". 如有**不一致** would be correct (not changed: that file is outside zh.json).
2. **Refunds.** §10 lists "bad weather" among the cases with no refund and then says weather leads to a reschedule or voucher. The ZH keeps both. The voucher terms (validity, transfer) are undefined, and "same **fiscal year**" (财政年度) is ambiguous.
3. **Waivers.** §2 and §5–8 contain broad waivers, including for EFC's own negligence, a covenant not to sue and an "as is" seaworthiness disclaimer. These may be unenforceable under Mexican consumer law (LFPC/PROFECO) and maritime safety rules.
4. **Minors.** §9 has the parent sign away the minor's claims. Whether that is enforceable depends on the jurisdiction.
5. **Privacy.** The policy cites the LFPDPPP and "the competent authority". Check it against the 2025 LFPDPPP reform (INAI was dissolved) and the formal *aviso de privacidad* requirements.

## Other findings
- zh.json has 17 **orphan keys** that are not in source.json. Among them, af79fc21410e99 names a captain ("Raul") and 0a8c09be81f8ba is a first-person bio ("船长兼老板"). They appear to be stale versions of rewritten EN segments. Delete them so they can never be published. The same orphans exist in the other languages.
- 3 source keys have no ZH translation: b994c23fdfd9d8 (staging notice), d8654feca4b9d4 (TV show narrative, now unnamed "the captain"), adea5ac2271094.
