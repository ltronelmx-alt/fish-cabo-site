// Owner phone notification (ntfy) — local proof with a mock ntfy server on :8796 (no network, nothing sent).
// wrangler dev must run with the tests/booking.mjs variables + OWNER_ALERT_PROVIDER:ntfy
// OWNER_ALERT_NTFY_TOPIC:efc-test-topic-0123456789abcdefXYZ OWNER_ALERT_URL:http://127.0.0.1:8796
// Usage: PERSIST=/tmp/wpbX node tests/owner-alert.mjs
import http from 'node:http';
const BASE = 'http://127.0.0.1:8787', TOPIC = 'efc-test-topic-0123456789abcdefXYZ';
let fails = 0; const t = (n, ok, i = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${!ok && i ? ' — ' + i : ''}`); };
const got = [];
let first429 = true; // 2026-12-02: the first publish answers 429 (shared-IP limit) → the Worker must retry once after Retry-After
const srv = http.createServer((q, r) => { let b = ''; q.on('data', (c) => (b += c)); q.on('end', () => { if (first429) { first429 = false; r.writeHead(429, { 'retry-after': '1' }); return r.end('{"code":42901,"error":"limit reached: too many requests"}'); } got.push({ path: q.url, h: q.headers, body: b }); r.writeHead(200, { 'content-type': 'application/json' }); r.end('{"id":"x"}'); }); }).listen(8796);
const H = { 'content-type': 'application/json', 'x-efc-admin': '1', origin: BASE };
let r = await fetch(BASE + '/api/admin/login', { method: 'POST', headers: H, body: JSON.stringify({ password: 'test-admin-pass' }) });
const cookie = (r.headers.get('set-cookie') || '').split(';')[0];
const adm = async (p, b) => { const x = await fetch(BASE + '/api/admin/' + p, { method: 'POST', headers: { ...H, cookie }, body: JSON.stringify(b) }); return [x.status, await x.json().catch(() => ({}))]; };
let [s, j] = await adm('test-alert', { urgent: false });
t('admin test (normal): after one 429 + Retry-After, the retry succeeds — email path called + 1 push to the secret topic', s === 200 && j.email?.ok === true && j.push?.ok === true && got.length === 1 && got[0].path === '/' + TOPIC, JSON.stringify(j));
t('normal push: priority 4, ASCII title, sound tag', got[0]?.h.priority === '4' && /^TEST - New confirmed booking$/.test(got[0]?.h.title) && /fishing_pole/.test(got[0]?.h.tags));
[s, j] = await adm('test-alert', { urgent: true });
t('admin test (URGENT): priority 5 (max) + urgent title + rotating_light tag', got[1]?.h.priority === '5' && /URGENT - BOOKING FOR TOMORROW 6:30 AM/.test(got[1]?.h.title) && /rotating_light/.test(got[1]?.h.tags), JSON.stringify(got[1]?.h));
t('access token sent as Authorization: Bearer (per-account limit, not the shared IP)', got.every((g) => g.h.authorization === 'Bearer tk_testtoken0123456789'));
t('push body carries no customer email/phone', !got.some((g) => /@example|\+1 555/.test(g.body)));
srv.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
