// Owner rule (14 Dec 2026): no em dash (—) anywhere on the site, in every language.
// Runs last in the build, on the finished dist/ files, so the source texts and the translation dictionaries keep their
// keys. Visible text, attributes, titles, JSON-LD, the page dictionaries and the scripts' texts are all cleaned with the
// same rule; titles use " | ", text uses a comma (Chinese "，", Japanese "、"). Client code (src/lib/t.ts, efc-chat.js)
// cleans server texts the same way at display time.
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
const DIST = 'dist';
const ESC = /\\u2014/gi;
export function clean(s, lang = 'en', title = false) {
  if (!s || !/[—]|\\u2014/i.test(s)) return s;
  s = s.replace(ESC, '—');
  const sep = title ? ' | ' : lang === 'zh' ? '，' : lang === 'ja' ? '、' : ', ';
  const cjk = lang === 'zh' || lang === 'ja';
  s = s.replace(/—{2,}/g, '—');
  s = s.replace(/(^|[>\n"(\[])[  ]*—[  ]*/g, '$1');            // dash opening a text: dropped
  s = s.replace(/[  ]*—[  ]*(?=$|[<\n")\]])/g, '');               // dash closing a text: dropped
  s = s.replace(/[  ]*—[  ]*/g, cjk && !title ? sep : sep);
  s = s.replace(/(, |，|、| \| )([,.;:!?，。、])/g, '$2').replace(/([,，、]) ?\1/g, '$1');
  return s;
}
const walk = (d, out = []) => { for (const n of readdirSync(d)) { const p = join(d, n); statSync(p).isDirectory() ? walk(p, out) : out.push(p); } return out; };
const files = walk(DIST);
const reJson = (txt, fn) => { const j = JSON.parse(txt); return JSON.stringify(fn(j)).replace(/</g, '\\u003c'); };
const deep = (v, lang, keysToo) => {
  if (typeof v === 'string') return clean(v, lang);
  if (Array.isArray(v)) return v.map((x) => deep(x, lang, keysToo));
  if (v && typeof v === 'object') { const o = {}; for (const [k, x] of Object.entries(v)) o[keysToo ? clean(k, 'en') : k] = deep(x, lang, keysToo); return o; }
  return v;
};
let n = 0;
for (const f of files) {
  if (f.endsWith('.html')) {
    let h = readFileSync(f, 'utf8'); if (!/—|\\u2014/i.test(h)) continue;
    const lang = (h.match(/<html[^>]*\blang="([a-z]{2})/i)?.[1] || 'en').toLowerCase();
    const keep = [];
    h = h.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (m, attrs, body) => {
      if (/application\/ld\+json/.test(attrs)) { try { body = reJson(body, (j) => deep(j, lang, false)); } catch { body = clean(body, lang); } }
      else if (/id="efc-i18n"/.test(attrs)) { try { body = reJson(body, (j) => ({ ...j, t: Object.fromEntries(Object.entries(j.t || {}).map(([k, v]) => [clean(k, 'en'), clean(v, lang)])) })); } catch { /* left as is */ } }
      else if (/application\/json/.test(attrs)) { try { body = reJson(body, (j) => deep(j, lang, false)); } catch { /* left */ } }
      keep.push(`<script${attrs}>${body}</script>`); return `\u0000S${keep.length - 1}\u0000`;
    });
    h = h.replace(/<style\b[\s\S]*?<\/style>/gi, (m) => { keep.push(m); return `\u0000S${keep.length - 1}\u0000`; });
    h = h.replace(/<title>([\s\S]*?)<\/title>/i, (m, t) => `<title>${clean(t, lang, true)}</title>`);
    h = h.replace(/<meta\b[^>]*>/gi, (m) => /(og:title|twitter:title|itemprop="name")/.test(m) ? m.replace(/content="([^"]*)"/, (x, c) => `content="${clean(c, lang, true)}"`) : m);
    h = h.replace(/>([^<]*)</g, (m, t) => `>${clean(t, lang)}<`).replace(/="([^"]*—[^"]*)"/g, (m, v) => `="${clean(v, lang)}"`);
    h = h.replace(/\u0000S(\d+)\u0000/g, (m, i) => keep[+i]);
    writeFileSync(f, h); n++;
  } else if (f.endsWith('.xml')) {
    // sitemap image titles: same rule as page titles
    const s = readFileSync(f, 'utf8'); if (/\u2014/.test(s)) { writeFileSync(f, s.replace(/>([^<]*\u2014[^<]*)</g, (m, t) => `>${clean(t, 'en', true)}<`)); n++; }
  } else if (f.endsWith('deploy-info.json')) {
    // the publication check (publish-notify.yml, unchanged) looks for each report title inside its page: same cleaning
    writeFileSync(f, JSON.stringify(deep(JSON.parse(readFileSync(f, 'utf8')), 'en', false), null, 2)); n++;
  } else if (/\/js\/chat\/[a-z]+\.json$/.test(f)) {
    const lang = f.match(/([a-z]+)\.json$/)[1];
    writeFileSync(f, JSON.stringify(Object.fromEntries(Object.entries(JSON.parse(readFileSync(f, 'utf8'))).map(([k, v]) => [clean(k, 'en'), typeof v === 'string' ? clean(v, lang) : v])))); n++;
  } else if (/\.(js|txt|webmanifest)$/.test(f) && !f.includes('/admin/')) {
    const s = readFileSync(f, 'utf8'); if (s.includes('—')) { writeFileSync(f, s.replace(/[ \u00a0]*\u2014[ \u00a0]*/g, ', ')); /* scripts: only the em dash character itself (texts in strings and comments); escapes and code untouched */ n++; }
  }
}
// proof: nothing left in any page, script or dictionary
let left = 0; for (const f of walk(DIST)) if (/\.(html|js|json|txt|xml)$/.test(f) && !f.includes('/admin/')) { const s = readFileSync(f, 'utf8'); left += (s.match(f.endsWith('.js') ? /—/g : /—|\\u2014/gi) || []).length; }
console.log(`no-em-dash: ${n} files cleaned, ${left} em dash left`);
if (left) process.exit(1);
