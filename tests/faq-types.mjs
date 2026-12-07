// FAQ "What types of fishing trips can we book?" (owner 2026-11-10): standard 6/8-hour charters on /book-now (Boat #1: 6 h only);
// tournaments / custom private charters / extended trips → contact form or chat assistant first (2026-12-01: no WhatsApp link). Usage: node tests/faq-types.mjs [base]
import { readFileSync, existsSync } from 'node:fs';
const BASE = process.argv[2] || 'http://127.0.0.1:8787';
const results = []; const t = (n, ok, i = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${!ok && i ? ' — ' + i : ''}`); };
const Q = '<h4>What types of fishing trips can we book?</h4>';
const ansOf = (h) => { const i = h.indexOf(Q); return i < 0 ? '' : h.slice(i, h.indexOf('<h4>', i + 10)); };
const page = await (await fetch(BASE + '/cabo-fishing-faq')).text();
const a = ansOf(page), txt = a.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
t('question kept; standard charters = 6 or 8 hours depending on the boat, booked on /book-now', !!a && /Standard fishing charters are available for 6 or 8 hours, depending on the boat selected/.test(txt) && /<a href="\/book-now">Book Now<\/a>/.test(a));
t('Boat #1 exception stated (6-hour trips only), other boats 6 h + 8 h', /Boat #1 offers 6-hour \(3\/4-day\) trips only, and our other boats offer private 6-hour \(3\/4-day\) and 8-hour \(full-day\) trips/.test(txt));
const boats = await (await fetch(BASE + '/api/booking/boats')).json();
t('…matches the booking system (boat-01 = [6], boats 02–10 = [6,8])', JSON.stringify(boats.boats.find((b) => b.id === 'boat-01').durations) === '[6]' && boats.boats.filter((b) => b.id !== 'boat-01').every((b) => JSON.stringify(b.durations) === '[6,8]'));
t('tournaments, custom private charters, extended trips, special arrangements → contact first; then the official booking and deposit process', /For tournament fishing, custom private fishing charters, extended trips, or special arrangements, please contact us/.test(txt) && /These trips are not available as standard options on our online booking form\. Please contact us first to discuss your requirements and pricing\. Once the details are agreed upon, we will guide you through our official booking and deposit process\./.test(txt) && !/not priced or booked/.test(txt));
t('links: /contact form + chat assistant (opens the site chat), no WhatsApp link, no mailto/email', /<a href="\/contact">contact form<\/a>/.test(a) && /<a href="\/contact" data-efc-chat-open>chat assistant<\/a>/.test(a) && !/wa\.me/.test(page) && !/mailto:/i.test(page));
t('keywords kept: 6-hour (3/4-day), 8-hour (full-day), private, fishing charters, inshore/offshore, Fishing Boats link', /6-hour \(3\/4-day\)/.test(txt) && /8-hour \(full-day\)/.test(txt) && /private/.test(txt) && /fishing charters/.test(txt) && /inshore fishing or offshore sportfishing/.test(txt) && /href="https:\/\/fish-cabo\.com\/fishing-boats">Fishing Boats/.test(a));
// 2026-12-06: the comparison used frozen snapshots of 10 Nov 2026 (/tmp/base, /tmp/prodnew), so every later approved FAQ edit
// (audit 1 Dec: FAQPage schema, deadline answer; parity 2 Dec) made it fail. It now compares the production build of the
// current production commit (BASEDIST) with the production build of the change under test (NEWDIST).
const OLDD = process.env.BASEDIST || '/tmp/base/dist';
const NEW = process.env.NEWDIST || '/tmp/prodnew';
if (existsSync(OLDD + '/cabo-fishing-faq.html') && existsSync(NEW + '/cabo-fishing-faq.html')) {
  const old = readFileSync(OLDD + '/cabo-fishing-faq.html', 'utf8'), neu = readFileSync(NEW + '/cabo-fishing-faq.html', 'utf8');
  const meta = (h) => (h.match(/<title>[\s\S]*?<\/title>|<meta [^>]*>|<link rel="canonical"[^>]*>|<script type="application\/ld\+json">[\s\S]*?<\/script>|<h1[\s\S]*?<\/h1>/g) || []).join('|');
  t('production build: title, meta, canonical, JSON-LD (FAQPage included), H1 identical to current production', meta(old) === meta(neu));
  const nv = (h) => h.replace(/efc-chat\.js\?v=[a-z0-9]+/g, ''); // cache-busting hash of the chat script (same normalisation as faq-boat10)
  t('production build: every other question/answer unchanged', nv(old.replace(ansOf(old), '')) === nv(neu.replace(ansOf(neu), '')));
}
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
