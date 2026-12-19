// EXOTIC International (owner GO 2026-12-13): shared helpers for the six-language build.
// English stays the source of truth: the English pages are built by Astro exactly as before, then each translated
// page is GENERATED from the built English HTML by replacing its text segments with reviewed translations
// (i18n/<lang>.json). One architecture, one data source, one booking system; translations are stored once per
// unique English segment (header, footer, CTAs and repeated sentences are translated a single time).
import { createHash } from 'node:crypto';
import { parse } from 'node-html-parser';

export const SITE = 'https://fish-cabo.com';
export const LANGS = [
  { code: 'fr', hreflang: 'fr', html: 'fr', og: 'fr_FR', native: 'Français', stripe: 'fr' },
  { code: 'de', hreflang: 'de', html: 'de', og: 'de_DE', native: 'Deutsch', stripe: 'de' },
  { code: 'zh', hreflang: 'zh-Hans', html: 'zh-Hans', og: 'zh_CN', native: '简体中文', stripe: 'zh' },
  { code: 'hi', hreflang: 'hi', html: 'hi', og: 'hi_IN', native: 'हिन्दी', stripe: 'auto' },
  { code: 'ja', hreflang: 'ja', html: 'ja', og: 'ja_JP', native: '日本語', stripe: 'ja' },
];
export const EN = { code: 'en', hreflang: 'en', html: 'en-US', og: 'en_US', native: 'English' };
export const ALL = [EN, ...LANGS];

// Pages that are never translated (private tools, staging-only pages).
export const SKIP_PAGE = (rel) => /^(admin\/|booking-admin|404\.html$|google[0-9a-f]+\.html$|d74706d7e26ba1d352181d85c748023c|terminos-y-condiciones\.html$|aviso-de-privacidad\.html$)/.test(rel) || /^(fr|de|zh|hi|ja)\//.test(rel);

// A segment = the inner HTML of a "leaf block" (an element with text and no block-level child).
const BLOCK = new Set(['address', 'article', 'aside', 'blockquote', 'details', 'dialog', 'dd', 'div', 'dl', 'dt', 'fieldset', 'figcaption', 'figure', 'footer', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hr', 'li', 'main', 'nav', 'ol', 'p', 'pre', 'section', 'table', 'tbody', 'thead', 'tfoot', 'tr', 'td', 'th', 'ul', 'summary', 'label', 'button', 'select', 'option', 'caption', 'legend', 'picture', 'body', 'html', 'head', 'template', 'menu', 'time']);
const NEVER = new Set(['script', 'style', 'noscript', 'svg', 'code', 'template', 'textarea', 'iframe', 'object']);
export const TRANSLATED_ATTRS = ['alt', 'title', 'aria-label', 'placeholder', 'data-label', 'aria-description'];

export const norm = (s) => s.replace(/\s+/g, ' ').trim();
export const hasWords = (s) => /\p{L}/u.test(s.replace(/<[^>]+>/g, '').replace(/&[a-z#0-9]+;/gi, ''));
export const keyOf = (text) => createHash('sha1').update(text).digest('hex').slice(0, 14);

/** Text that must never be translated: brand, URLs, e-mail addresses, numbers/prices only, codes. */
const BRANDS = /^(Exotic Fish Cabo|EXOTIC FISH CABO|EXOTIC FISH-CABO|Fish Cabo|Exotic|aryawebdesign|Tripadvisor|Google|YouTube|Facebook|Instagram|WhatsApp|Wise|Stripe|PayPal|Apple Pay|Google Pay|FishBase|NOAA|English|Español|Français|Deutsch|简体中文|हिन्दी|日本語|EN|ES|FR)$/i; // language names stay in their own language
// Addresses and place names are never translated (identical in every language): each comma-separated part is a known
// place, a street of the marina address or a postal code.
const PLACES = new Set(['san josé del cabo', 'san jose del cabo', 'baja california sur', 'b.c.s.', 'bcs', 'mexico', 'méxico', 'los cabos', 'cabo san lucas', 'puerto los cabos', 'puerto los cabos marina', 'la playa', 'bd tiburón', 'blvd mar de cortez', 'la paz']);
const isAddress = (plain) => plain.split(/\s*[,·]\s*/).every((p) => !p || PLACES.has(p.toLowerCase()) || /^\d{4,6}$/.test(p));
export const translatable = (t) => {
  const plain = norm(t.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' '));
  if (!plain || !hasWords(plain)) return false;
  if (BRANDS.test(plain) || isAddress(plain)) return false;
  if (/^(https?:\/\/|www\.|\/|mailto:|tel:)/i.test(plain) || /^#\S*$/.test(plain)) return false; // 2026-12-14: "## Chapter 1", "#3 · …" sentences are text; a lone "#anchor" is not
  if (/^[\w.+-]+@[\w-]+\.[\w.]+$/.test(plain)) return false;
  if (/^[\d\s$€.,:;%/+–—\-#×xX()hHmM]+$/.test(plain)) return false; // numbers, prices, times
  return true;
};

// leaf = no block-level or non-text element anywhere inside (an icon <svg> inside a link makes its text a separate segment)
const isLeaf = (el) => !el.childNodes.some((c) => c.nodeType === 1 && (BLOCK.has(c.rawTagName?.toLowerCase()) || NEVER.has(c.rawTagName?.toLowerCase()) || c.getAttribute?.('translate') === 'no' || c.hasAttribute?.('data-i18n-skip') || !isLeaf(c)));
const skipped = (el) => {
  for (let e = el; e; e = e.parentNode) {
    if (!e.rawTagName) continue;
    const tag = e.rawTagName.toLowerCase();
    if (NEVER.has(tag)) return true;
    if (e.getAttribute?.('translate') === 'no' || e.hasAttribute?.('data-i18n-skip')) return true;
  }
  return false;
};

/** Collect every translatable item of one built page. Items: { kind, key, text, apply(translated) }. */
export function collect(root) {
  const items = [];
  const add = (kind, text, apply, el = null) => { const t = norm(text); if (translatable(t)) items.push({ kind, key: keyOf(t), text: t, apply, el }); };
  // <title>, meta descriptions, Open Graph / Twitter text
  const title = root.querySelector('head > title');
  if (title) add('title', title.innerHTML, (v) => title.set_content(v));
  for (const m of root.querySelectorAll('meta')) {
    const n = (m.getAttribute('name') || m.getAttribute('property') || '').toLowerCase();
    if (['description', 'og:title', 'og:description', 'og:image:alt', 'twitter:title', 'twitter:description', 'twitter:image:alt'].includes(n)) add('meta', m.getAttribute('content') || '', (v) => m.setAttribute('content', v));
  }
  // body text blocks
  const walk = (el) => {
    for (const c of el.childNodes) {
      if (c.nodeType === 3) { // loose text next to block children
        const raw = c.rawText; if (hasWords(raw)) { const lead = raw.match(/^\s*/)[0], trail = raw.match(/\s*$/)[0]; add('html', raw, (v) => { c._rawText = lead + v + trail; }, el); }
        continue;
      }
      if (c.nodeType !== 1) continue;
      const tag = c.rawTagName?.toLowerCase();
      if (!tag || NEVER.has(tag) || c.getAttribute('translate') === 'no' || c.hasAttribute('data-i18n-skip')) continue;
      for (const a of TRANSLATED_ATTRS) if (c.hasAttribute(a)) add('attr', c.getAttribute(a), (v) => c.setAttribute(a, v), c);
      if (isLeaf(c) && tag !== 'head') { const h = c.innerHTML; if (hasWords(h)) add('html', h, (v) => c.set_content(v), c); }
      else walk(c);
    }
  };
  const body = root.querySelector('body'); if (body) walk(body);
  // text directly inside block containers next to block children (rare): wrap-free handling — collected as text nodes
  // JSON-LD: translate human-readable fields, never ids, URLs, types, prices, dates
  for (const s of root.querySelectorAll('script[type="application/ld+json"]')) {
    let data; try { data = JSON.parse(s.innerHTML); } catch { continue; }
    const KEYS = new Set(['name', 'description', 'headline', 'text', 'caption', 'abstract', 'alternativeHeadline', 'disambiguatingDescription', 'serviceType']); // place names (areaServed, address) are never translated
    const refs = [];
    const visit = (o) => {
      if (Array.isArray(o)) return o.forEach(visit);
      if (!o || typeof o !== 'object') return;
      const isEntity = /#(business|website)$/.test(o['@id'] || '') || ['LocalBusiness', 'Organization', 'WebSite'].includes(o['@type']);
      for (const [k, v] of Object.entries(o)) {
        if (typeof v === 'string' && KEYS.has(k) && !(isEntity && k === 'name') && !(['Place', 'PostalAddress', 'City', 'State', 'Country', 'AdministrativeArea', 'GeoCoordinates'].includes(o['@type']) && k === 'name')) refs.push([o, k, v]);
        else if (typeof v === 'object') visit(v);
      }
    };
    visit(data);
    for (const [o, k, v] of refs) add('ld', v, (tv) => { o[k] = tv; s.set_content(JSON.stringify(data).replace(/</g, '\\u003c')); }); // never closes the <script> (Fort Knox 2026-12-14)
    items.push({ kind: 'ld-root', key: null, text: null, apply: null, script: s, data });
  }
  return items.filter((x) => x.kind !== 'ld-root');
}

export const parseHtml = (html) => parse(html, { comment: true, blockTextElements: { script: true, noscript: true, style: true, pre: true } });

/** Structural check of a translated segment: exactly the same tags (names AND every attribute, in the same order) —
 * so a translation can never add an attribute (on*, style…), a comment or a link (Fort Knox 2026-12-14). */
export function sameStructure(en, tr) {
  // text attributes (aria-label, alt, title, placeholder) may be translated; every other attribute must be identical,
  // and the attribute NAMES and order must be the same for every tag
  const TXT = /^(aria-label|alt|title|placeholder)$/i;
  const sig = (h) => [...h.matchAll(/<(\/?)([a-z0-9-]+)((?:\s+[^\s=>\/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>|<[^>]*>/gi)].map((m) => {
    if (!m[2]) return 'RAW:' + m[0];
    const attrs = [...(m[3] || '').matchAll(/([^\s=>\/]+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s>]+))?/g)].map(([, n, v]) => (TXT.test(n) ? n.toLowerCase() : `${n.toLowerCase()}=${v ?? ''}`));
    return `${m[1]}${m[2].toLowerCase()}[${attrs.join(' ')}]${m[4]}`;
  }).join('\u0000');
  const cnt = (h, c) => h.split(c).length - 1; // an unclosed "<img … onerror=…" has no '>' and would escape sig()
  return sig(en) === sig(tr) && cnt(en, '<') === cnt(tr, '<') && cnt(en, '>') === cnt(tr, '>') && !/<!--/.test(tr.replace(/<!--[\s\S]*?-->/g, (c) => (en.includes(c) ? '' : c)));
}
/** Any segment: a plain-text one (title, meta, attribute, JSON-LD, text) may not bring markup that its English has not. */
export const safeSegment = (kind, en, tr) => (kind === 'html' ? sameStructure(en, tr) : (tr.split('<').length === en.split('<').length && tr.split('>').length === en.split('>').length));
