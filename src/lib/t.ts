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
  // owner rule 2026-12-14: no em dash on the site (texts coming from the server are cleaned here too)
  const d = load().t;
  const out = noDash((s && (d[s] || d[noDash(s, 'en')])) || s);
  return vars ? out.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : out;
}

/** Same rule as scripts/no-em-dash.mjs: an em dash becomes a comma (Chinese ，, Japanese 、), or disappears at the edges.
    The dash is built from its code (U+2014) so that the build's cleaning step never rewrites these patterns. */
// computed at run time on purpose: the compiler would otherwise write the character itself, which the build step then rewrites
const D = String.fromCharCode(0x2014 + (Number((globalThis as any).__efcNoFold) || 0));
const R_MANY = new RegExp(D + '{2,}', 'g'), R_START = new RegExp('(^|[>\\n"(\\[])[ \\u00a0]*' + D + '[ \\u00a0]*', 'g'),
  R_END = new RegExp('[ \\u00a0]*' + D + '[ \\u00a0]*(?=$|[<\\n")\\]])', 'g'), R_MID = new RegExp('[ \\u00a0]*' + D + '[ \\u00a0]*', 'g');
export function noDash(s: string, l: string = lang()): string {
  if (!s || s.indexOf(D) < 0) return s;
  const sep = l === 'zh' ? '，' : l === 'ja' ? '、' : ', ';
  return s.replace(R_MANY, D).replace(R_START, '$1').replace(R_END, '').replace(R_MID, sep).replace(/(, |，|、)([,.;:!?，。、])/g, '$2');
}
