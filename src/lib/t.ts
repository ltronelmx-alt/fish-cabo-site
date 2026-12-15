// EXOTIC International (2026-12-13): translation of text created by client-side JavaScript.
// Translated pages (/fr/ /de/ /zh/ /hi/ /ja/) carry <script type="application/json" id="efc-i18n">{"lang","t"}</script>,
// injected by scripts/i18n/render.mjs from i18n/js-strings.json + i18n/<lang>.json. English pages have no such script, so
// t() returns the English string unchanged (placeholders filled) and lang() returns 'en'.
// Every literal passed to t('…') is collected by scripts/i18n/js-strings.mjs: keep the English text a plain literal.
type Dict = { lang: string; t: Record<string, string> };
let dict: Dict | null = null;
const load = (): Dict => {
  if (dict) return dict;
  dict = { lang: 'en', t: {} };
  try {
    const el = typeof document !== 'undefined' ? document.getElementById('efc-i18n') : null;
    if (el?.textContent) {
      const j = JSON.parse(el.textContent);
      if (j && typeof j === 'object') dict = { lang: typeof j.lang === 'string' && j.lang ? j.lang : 'en', t: j.t && typeof j.t === 'object' ? j.t : {} };
    }
  } catch { /* malformed dictionary: English */ }
  return dict;
};

/** Page language code: en (default), fr, de, zh, hi, ja. */
export const lang = (): string => load().lang;

/** BCP 47 locale for dates and numbers on this page (English stays en-US). */
const LOCALES: Record<string, string> = { en: 'en-US', fr: 'fr-FR', de: 'de-DE', zh: 'zh-CN', hi: 'hi-IN', ja: 'ja-JP' };
export const locale = (): string => LOCALES[lang()] || 'en-US';

/** Translated text (or the English text), then {name} placeholders replaced by vars. */
export function t(s: string, vars?: Record<string, string | number>): string {
  const out = (s && load().t[s]) || s;
  return vars ? out.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : out;
}
