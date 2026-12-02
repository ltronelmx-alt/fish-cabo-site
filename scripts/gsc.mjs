// Google Search Console follow-up of new Fishing Reports / Fishing Logs — official Search Console API only
// (sitemaps.submit + urlInspection.index.inspect). NEVER the Google Indexing API (reserved by Google to job postings
// and livestream videos). Run by .github/workflows/google-search-console.yml, 24/7, independent of the owner's computer.
//
//   node scripts/gsc.mjs <state.json>
//
// Credentials: env GSC_ACCESS_TOKEN = short-lived token from Workload Identity Federation (no key at all). Fallback only:
// GSC_SERVICE_ACCOUNT_JSON (GitHub secret, never printed, never written to disk).
// Persistent state (URLs seen, sitemap submissions, indexation status, pending emails) lives in <state.json>,
// kept between runs by the workflow (GitHub Actions cache). If the state is ever lost, the next run rebuilds a
// baseline silently (no email flood) and goes on.
//
// What one run does:
//  1. Reads https://fish-cabo.com/deploy-info.json (production) → every published Fishing Report / Fishing Log.
//  2. New article(s) since the last run → submits https://fish-cabo.com/sitemap.xml (sitemaps.submit) once.
//  3. Inspects the articles that are not indexed yet (URL Inspection API), within a strict daily budget
//     (Google: 2,000 inspections/day and 600/min per site → we use at most 150/day, 1 call/second).
//  4. Email to contact@fish-cabo.com (through /api/gsc-notify) ONLY when Google confirms a new indexation, or when a
//     problem persists (API failing 3 runs in a row; a new article still not indexed 14 days after publication).
import { createSign } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync, mkdirSync, appendFileSync } from 'node:fs';
import { dirname } from 'node:path';

const STATE_FILE = process.argv[2] || '.gsc-state/state.json';
const TEST = process.env.GSC_TEST === '1';
const local = (u) => /^http:\/\/127\.0\.0\.1:\d+$/.test(u || '');
// Test overrides are honoured only when they point to a local mock server.
const pick = (env, def) => (TEST && local(process.env[env]) ? process.env[env] : def);
const SITE = pick('GSC_SITE_BASE', 'https://fish-cabo.com');
const TOKEN_URL = pick('GSC_TOKEN_BASE', 'https://oauth2.googleapis.com') + '/token';
const WM = pick('GSC_WM_BASE', 'https://www.googleapis.com') + '/webmasters/v3';
const SC = pick('GSC_SC_BASE', 'https://searchconsole.googleapis.com') + '/v1';
const NOTIFY = pick('GSC_NOTIFY_BASE', 'https://fish-cabo.com') + '/api/gsc-notify';
const PROPERTY = 'sc-domain:fish-cabo.com';
const SITEMAP = 'https://fish-cabo.com/sitemap.xml';
const PUBLIC = 'https://fish-cabo.com';
const DAY_BUDGET = 150; // URL inspections per Mazatlan day (Google allows 2,000)
const RUN_BUDGET = 60;
const ALERT_AFTER_DAYS = 14;
const FAIL_RUNS_BEFORE_ALERT = 3;
const runUrl = process.env.GITHUB_RUN_ID ? `https://github.com/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}` : '';
const testMail = process.env.GSC_TEST_EMAIL === 'true';

const now = new Date();
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mazatlan' }).format(now);
const log = [];
const say = (s) => { log.push(s); console.log(s); };
const sleep = (ms) => new Promise((r) => setTimeout(r, TEST ? 0 : ms));

let state = { version: 1, articles: {}, failRuns: 0, problemNotified: false, inspectionsByDay: {}, pendingMail: [] };
if (existsSync(STATE_FILE)) { try { state = { ...state, ...JSON.parse(readFileSync(STATE_FILE, 'utf8')) }; } catch { say('state: unreadable, rebuilding a baseline'); } }
const baseline = !Object.keys(state.articles).length;
const save = () => { mkdirSync(dirname(STATE_FILE), { recursive: true }); writeFileSync(STATE_FILE, JSON.stringify(state, null, 1)); };

async function googleToken() {
  // Preferred (production): short-lived access token obtained by the workflow through Workload Identity Federation —
  // GitHub's OIDC identity is exchanged with Google, so NO key exists anywhere (nothing secret in the public repo).
  if (process.env.GSC_ACCESS_TOKEN) { say('google: signed in through Workload Identity Federation (no stored key)'); return process.env.GSC_ACCESS_TOKEN; }
  const raw = process.env.GSC_SERVICE_ACCOUNT_JSON;
  if (!raw) throw new Error('no Google credentials (Workload Identity Federation step failed or GSC_SERVICE_ACCOUNT_JSON not set)');
  let sa; try { sa = JSON.parse(raw); } catch { throw new Error('GSC_SERVICE_ACCOUNT_JSON is not valid JSON'); }
  if (!sa.client_email || !sa.private_key) throw new Error('GSC_SERVICE_ACCOUNT_JSON has no client_email/private_key');
  const t = Math.floor(Date.now() / 1000);
  const b = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const data = `${b({ alg: 'RS256', typ: 'JWT' })}.${b({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/webmasters', aud: 'https://oauth2.googleapis.com/token', iat: t, exp: t + 3600 })}`;
  const jwt = `${data}.${createSign('RSA-SHA256').update(data).sign(sa.private_key).toString('base64url')}`;
  const r = await fetch(TOKEN_URL, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error(`Google sign-in refused (HTTP ${r.status} ${j.error || ''})`);
  if (process.env.GITHUB_ACTIONS) console.log(`::add-mask::${j.access_token}`);
  say(`google: signed in as service account ${sa.client_email.replace(/^(.{4}).*(@.*)$/, '$1…$2')}`);
  return j.access_token;
}

async function api(token, method, url, body) {
  const r = await fetch(url, { method, headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  let j = {}; try { j = text ? JSON.parse(text) : {}; } catch {}
  return { status: r.status, ok: r.ok, j };
}

async function notify(kind, items, detail) {
  if (TEST && !process.env.GSC_NOTIFY_TOKEN) return { ok: true, dry: true };
  let token = process.env.GSC_NOTIFY_TOKEN;
  if (!token) {
    const { ACTIONS_ID_TOKEN_REQUEST_URL: u, ACTIONS_ID_TOKEN_REQUEST_TOKEN: k } = process.env;
    if (!u || !k) return { ok: false, error: 'no GitHub identity token (id-token permission missing)' };
    token = (await fetch(`${u}&audience=fish-cabo-gsc-notify`, { headers: { authorization: `bearer ${k}` } }).then((r) => r.json())).value;
  }
  const r = await fetch(NOTIFY, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ kind, items, detail, runUrl, test: testMail }) });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok && j.ok !== false, status: r.status, ...j };
}

async function main() {
  // 1. Published articles (production build only)
  const info = await fetch(`${SITE}/deploy-info.json?t=${Date.now()}`, { headers: { 'cache-control': 'no-cache' } }).then((r) => r.json());
  if (info.mode !== 'production') throw new Error(`deploy-info is not a production build (${info.mode})`);
  const fresh = [];
  for (const r of info.reports || []) {
    const url = `${PUBLIC}/fishing-reports/${r.slug}`;
    if (!state.articles[url]) {
      state.articles[url] = { title: r.title, date: r.date, firstSeen: now.toISOString(), baseline, indexed: false, checks: 0 };
      if (!baseline) fresh.push(url);
    }
  }
  say(`articles: ${Object.keys(state.articles).length} known, ${baseline ? 'baseline run (first run or state lost — no alert emails)' : `${fresh.length} new`}`);

  const token = await googleToken();

  // 2. Sitemap submission when something new was published (and once on a baseline run)
  if (fresh.length || baseline || state.sitemapRetry) {
    const r = await api(token, 'PUT', `${WM}/sites/${encodeURIComponent(PROPERTY)}/sitemaps/${encodeURIComponent(SITEMAP)}`);
    if (!r.ok) { state.sitemapRetry = true; throw new Error(`sitemap submission refused (HTTP ${r.status} ${r.j?.error?.message || ''})`); }
    state.sitemapRetry = false; state.lastSitemapSubmit = now.toISOString();
    for (const u of fresh) state.articles[u].sitemapSubmittedAt = now.toISOString();
    say(`sitemap: ${SITEMAP} submitted to Google (HTTP ${r.status})${fresh.length ? ` for ${fresh.length} new article(s)` : ''}`);
  }

  // 3. Indexation follow-up within the budget. New articles every run for 3 days, then once a day.
  const usedToday = state.inspectionsByDay[today] || 0;
  let budget = Math.min(RUN_BUDGET, DAY_BUDGET - usedToday);
  const due = Object.entries(state.articles).filter(([, a]) => {
    if (a.indexed) return false;
    if (!a.lastCheck) return true;
    const age = (now - new Date(a.firstSeen)) / 864e5, since = (now - new Date(a.lastCheck)) / 36e5;
    return age < 3 ? since >= 1 : since >= 23;
  }).sort((x, y) => (x[1].lastCheck || '').localeCompare(y[1].lastCheck || '') || (y[1].date || '').localeCompare(x[1].date || ''));
  const newlyIndexed = [];
  let inspected = 0;
  for (const [url, a] of due) {
    if (budget <= 0) { say(`inspection: daily/run budget reached, ${due.length - inspected} left for the next run`); break; }
    const r = await api(token, 'POST', `${SC}/urlInspection/index:inspect`, { inspectionUrl: url, siteUrl: PROPERTY });
    budget--; inspected++; state.inspectionsByDay[today] = (state.inspectionsByDay[today] || 0) + 1;
    if (r.status === 429) { say('inspection: Google quota reached (HTTP 429) — stopping, will continue next run'); break; }
    if (!r.ok) throw new Error(`URL inspection refused (HTTP ${r.status} ${r.j?.error?.message || ''})`);
    const s = r.j?.inspectionResult?.indexStatusResult || {};
    a.lastCheck = now.toISOString(); a.checks = (a.checks || 0) + 1; a.lastCoverage = s.coverageState || s.verdict || 'unknown'; a.lastCrawl = s.lastCrawlTime || a.lastCrawl;
    if (s.verdict === 'PASS') {
      a.indexed = true; a.indexedAt = now.toISOString();
      if (!(a.baseline && a.checks === 1)) newlyIndexed.push({ url, title: a.title, note: `${a.lastCoverage}${s.lastCrawlTime ? ` — crawled ${s.lastCrawlTime.slice(0, 10)}` : ''}` });
    } else if (!a.baseline && !a.alerted && (now - new Date(a.firstSeen)) / 864e5 >= ALERT_AFTER_DAYS) {
      a.alerted = true;
      state.pendingMail.push({ kind: 'problem', detail: `Article published ${ALERT_AFTER_DAYS}+ days ago and still not indexed by Google.`, items: [{ url, title: a.title, note: `Search Console: ${a.lastCoverage}` }] });
    }
    say(`inspect: ${url.replace(PUBLIC, '')} → ${a.indexed ? 'INDEXED' : 'not indexed'} (${a.lastCoverage})`);
    await sleep(1100);
  }
  if (newlyIndexed.length) state.pendingMail.push({ kind: 'indexed', items: newlyIndexed });
  for (const d of Object.keys(state.inspectionsByDay)) if (d < new Date(now - 10 * 864e5).toISOString().slice(0, 10)) delete state.inspectionsByDay[d];
  state.failRuns = 0; state.problemNotified = false; state.lastOk = now.toISOString(); state.lastError = null;
}

let fatal = null;
try { await main(); } catch (e) {
  fatal = e;
  state.failRuns = (state.failRuns || 0) + 1; state.lastError = String(e.message || e).slice(0, 300);
  say(`ERROR (${state.failRuns} run(s) in a row): ${state.lastError}`);
  if (state.failRuns >= FAIL_RUNS_BEFORE_ALERT && !state.problemNotified) {
    state.problemNotified = true;
    state.pendingMail.push({ kind: 'problem', detail: `Google Search Console API failed ${state.failRuns} runs in a row: ${state.lastError}`, items: [] });
  }
}
// Manual proof of the email path (workflow_dispatch "test_email"): one [TEST] email about an article Google has indexed.
if (testMail) {
  const [url, a] = Object.entries(state.articles).find(([, x]) => x.indexed) || [];
  if (url) state.pendingMail.push({ kind: 'indexed', items: [{ url, title: a.title, note: `[TEST] ${a.lastCoverage}` }] });
}
// Emails: sent once; kept and retried on the next run if sending failed.
const keep = [];
for (const m of state.pendingMail) {
  const r = await notify(m.kind, m.items, m.detail).catch((e) => ({ ok: false, error: String(e) }));
  say(`email (${m.kind}): ${r.ok ? (r.dry ? 'dry-run' : 'sent') : `NOT sent (${r.status || ''} ${r.error || ''}) — retried next run`}`);
  if (!r.ok) keep.push(m);
}
state.pendingMail = keep;
state.lastRun = now.toISOString();
save();
const pending = Object.values(state.articles).filter((a) => !a.indexed).length;
say(`summary: ${Object.keys(state.articles).length} articles, ${Object.keys(state.articles).length - pending} indexed, ${pending} not indexed yet, inspections today ${state.inspectionsByDay[today] || 0}/${DAY_BUDGET}`);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, '### Google Search Console\n```\n' + log.join('\n') + '\n```\n');
// A failing run does not fail the workflow (GitHub would email on every single failure): the owner is emailed by
// /api/gsc-notify only when the problem persists (3 runs in a row). The error stays visible as a warning in the run.
if (fatal && process.env.GITHUB_ACTIONS) console.log(`::warning::Google Search Console: ${state.lastError}`);
process.exit(fatal && TEST ? 1 : 0);
