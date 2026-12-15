// Cloudflare FREE plan daily quota watch (owner order 2026-12-14, no paid service). Runs from the hourly cron.
// Alerts the owner (email + ntfy push) at 50 %, 75 % and 90 % of each free daily quota, for the whole Cloudflare
// account (the free limits are per ACCOUNT) and for this Worker / its D1 database. Once per UTC day per metric per threshold.
//
// Limits (verified 2026-12-14 in the official docs):
// - Workers requests: 100,000/day on Workers Free, reset 00:00 UTC (then error 1027)
//     https://developers.cloudflare.com/workers/platform/limits/
// - D1: 5 million rows read/day, 100,000 rows written/day, reset 00:00 UTC; queries FAIL when exceeded since 2026-09-01
//     https://developers.cloudflare.com/d1/platform/pricing/
//     https://developers.cloudflare.com/changelog/post/2026-09-01-d1-free-tier-limit-enforcement/
// - Workers AI: 10,000 neurons/day (https://developers.cloudflare.com/workers-ai/platform/pricing/) — NOT WATCHED: no
//   GraphQL dataset for neurons is documented (the pricing page points to the Workers AI dashboard only). Not guessed.
// GraphQL datasets/fields (https://api.cloudflare.com/client/v4/graphql, "Account Analytics: Read" token):
// - workersInvocationsAdaptive { sum { requests } dimensions { scriptName } }, filter datetime_geq/datetime_leq/scriptName
//     https://developers.cloudflare.com/analytics/graphql-api/tutorials/querying-workers-metrics/
// - d1AnalyticsAdaptiveGroups { sum { rowsRead rowsWritten } dimensions { databaseId } }, filter date_geq/date_leq
//     https://developers.cloudflare.com/d1/observability/metrics-analytics/
// - token: https://developers.cloudflare.com/analytics/graphql-api/getting-started/authentication/api-token-auth/
//
// Inactive unless the secret CF_ANALYTICS_TOKEN and the variable CF_ACCOUNT_ID exist. One GraphQL POST per run.
// D1: one read (dedupe rows + last snapshot, one primary-key range), one snapshot write per run, one write per alert sent.
// Never logs or sends the token, the ntfy topic or any secret. Never throws.
import { sendEmail } from './booking/emails';
import { ownerAlertMode, ntfyTopic, type AlertEnv } from './booking/owner-alert';
import { db, type BEnv } from './booking/core';

export type QuotaEnv = AlertEnv & {
  DB?: D1Database;
  CF_ANALYTICS_TOKEN?: string; // secret (read-only Account Analytics token)
  CF_ACCOUNT_ID?: string; // variable (32 hex characters)
  CF_GRAPHQL_URL?: string; // local tests only: ignored when SITE_ENV=production
  CF_QUOTA_SCRIPT?: string; // optional: Worker name (default fish-cabo)
  CF_QUOTA_D1_ID?: string; // optional: D1 database id (default: the production database in wrangler.jsonc)
  RESEND_API_KEY?: string; CONTACT_TO?: string; CONTACT_FROM?: string; RESEND_API_BASE?: string;
};

export const LIMITS = { workers_requests: 100_000, d1_rows_read: 5_000_000, d1_rows_written: 100_000 } as const;
type Metric = keyof typeof LIMITS;
const LABEL: Record<Metric, string> = { workers_requests: 'Workers requests', d1_rows_read: 'D1 rows read', d1_rows_written: 'D1 rows written' };
const THRESHOLDS = [50, 75, 90] as const;
const PROD_D1_ID = '80275ccc-e82f-4ccd-ba5f-fc947bbc481d'; // public id already in wrangler.jsonc
const SNAP_KEY = 'quota_snapshot';
const MIN_INTERVAL_MS = 50 * 60e3; // at most one GraphQL query per hour

const graphqlUrl = (env: QuotaEnv) => (env.SITE_ENV !== 'production' && /^http:\/\/127\.0\.0\.1:\d+\//.test(env.CF_GRAPHQL_URL || '') ? env.CF_GRAPHQL_URL! : 'https://api.cloudflare.com/client/v4/graphql');
const isMock = (env: QuotaEnv) => graphqlUrl(env) !== 'https://api.cloudflare.com/client/v4/graphql';
const fmt = (n: number) => Math.round(n).toLocaleString('en-US');

export type QuotaSnapshot = {
  at: string; day: string; script: string; d1DatabaseId: string;
  account: Record<Metric, number>; worker: Record<Metric, number>; limits: typeof LIMITS;
  pct: { account: Record<Metric, number>; worker: Record<Metric, number> };
  notWatched: string[];
};

function query(acc: string, day: string, start: string, end: string) {
  // values are inlined (validated formats only: 32-hex account id, ISO date/time built here)
  return `{ viewer { accounts(filter: { accountTag: "${acc}" }) {
  workers: workersInvocationsAdaptive(limit: 10000, filter: { datetime_geq: "${start}", datetime_leq: "${end}" }) { sum { requests } dimensions { scriptName } }
  d1: d1AnalyticsAdaptiveGroups(limit: 10000, filter: { date_geq: "${day}", date_leq: "${day}" }) { sum { rowsRead rowsWritten } dimensions { databaseId } }
} } }`;
}

async function push(env: QuotaEnv, title: string, body: string, priority: 3 | 4 | 5): Promise<boolean> {
  if (ownerAlertMode(env) !== 'ntfy') return false;
  const u = env.OWNER_ALERT_URL || '';
  const base = (/^https:\/\//.test(u) || (env.SITE_ENV !== 'production' && /^http:\/\/127\.0\.0\.1:\d+\/?$/.test(u))) ? u.replace(/\/+$/, '') : 'https://ntfy.sh';
  const token = String(env.OWNER_ALERT_NTFY_TOKEN || '').replace(/\s+/g, '');
  const r = await fetch(`${base}/${ntfyTopic(env)}`, {
    method: 'POST',
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), Title: title.replace(/[^\x20-\x7E]/g, '-'), Priority: String(priority), Tags: priority === 5 ? 'rotating_light,chart_with_upwards_trend' : 'chart_with_upwards_trend' },
    body,
  }).catch(() => null);
  return !!r?.ok;
}

/** Hourly: fetch today's (UTC) usage, store the snapshot, alert once per day/metric/scope/threshold. Never throws. */
export async function quotaWatch(env: QuotaEnv): Promise<void> {
  try {
    const token = String(env.CF_ANALYTICS_TOKEN || '').trim(), acc = String(env.CF_ACCOUNT_ID || '').trim();
    if (!token || !acc || !env.DB) return; // not configured: no request at all
    if (!/^[0-9a-f]{32}$/i.test(acc)) { console.log('quota watch: CF_ACCOUNT_ID has an unexpected format'); return; }
    const d = await db(env as BEnv); // meta table guaranteed (schema check is cached per isolate)
    const now = new Date(), day = now.toISOString().slice(0, 10);
    const prefix = `quota_alert:${day}:`;
    // the only read: today's dedupe rows + the last snapshot (primary-key lookups)
    const { results } = await d.prepare(`SELECT k, v FROM meta WHERE (k >= ?1 AND k < ?2) OR k = ?3`).bind(prefix, `quota_alert:${day};`, SNAP_KEY).all<{ k: string; v: string }>();
    const done = new Set(results.filter((r) => r.k !== SNAP_KEY).map((r) => r.k));
    const last = results.find((r) => r.k === SNAP_KEY);
    if (last && !isMock(env)) { try { if (now.getTime() - Date.parse(JSON.parse(last.v).at) < MIN_INTERVAL_MS) return; } catch {} }

    const res = await fetch(graphqlUrl(env), {
      method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ query: query(acc, day, `${day}T00:00:00Z`, now.toISOString().replace(/\.\d+Z$/, 'Z')) }),
    }).catch(() => null);
    const j: any = res ? await res.json().catch(() => null) : null;
    const a = j?.data?.viewer?.accounts?.[0];
    if (!res?.ok || !a || (Array.isArray(j?.errors) && j.errors.length)) {
      // status + first GraphQL error message only (never the token or the request)
      console.log('quota watch: GraphQL query failed', res?.status ?? 0, String(j?.errors?.[0]?.message || '').slice(0, 160));
      return;
    }
    const script = env.CF_QUOTA_SCRIPT || 'fish-cabo', dbId = env.CF_QUOTA_D1_ID || PROD_D1_ID;
    const num = (x: unknown) => (Number.isFinite(Number(x)) ? Number(x) : 0);
    const account: Record<Metric, number> = { workers_requests: 0, d1_rows_read: 0, d1_rows_written: 0 };
    const worker: Record<Metric, number> = { workers_requests: 0, d1_rows_read: 0, d1_rows_written: 0 };
    for (const g of a.workers || []) { const n = num(g?.sum?.requests); account.workers_requests += n; if (g?.dimensions?.scriptName === script) worker.workers_requests += n; }
    for (const g of a.d1 || []) {
      const rr = num(g?.sum?.rowsRead), rw = num(g?.sum?.rowsWritten);
      account.d1_rows_read += rr; account.d1_rows_written += rw;
      if (g?.dimensions?.databaseId === dbId) { worker.d1_rows_read += rr; worker.d1_rows_written += rw; }
    }
    const pctOf = (o: Record<Metric, number>) => Object.fromEntries((Object.keys(LIMITS) as Metric[]).map((m) => [m, Math.round((o[m] / LIMITS[m]) * 1000) / 10])) as Record<Metric, number>;
    const snap: QuotaSnapshot = {
      at: now.toISOString(), day, script, d1DatabaseId: dbId, account, worker, limits: LIMITS, pct: { account: pctOf(account), worker: pctOf(worker) },
      notWatched: ['Workers AI neurons (10,000/day): no documented GraphQL dataset — check the Workers AI dashboard'],
    };
    await d.prepare(`INSERT INTO meta (k, v) VALUES (?1, ?2) ON CONFLICT(k) DO UPDATE SET v = ?2`).bind(SNAP_KEY, JSON.stringify(snap)).run();

    let cleaned = false;
    for (const scope of ['account', 'worker'] as const) {
      for (const m of Object.keys(LIMITS) as Metric[]) {
        const used = snap[scope][m], pct = (used / LIMITS[m]) * 100;
        for (const t of THRESHOLDS) {
          const k = `${prefix}${scope}:${m}:${t}`;
          if (pct < t || done.has(k)) continue;
          const who = scope === 'account' ? 'account' : m === 'workers_requests' ? `Worker ${script}` : `D1 database of ${script}`;
          const subject = `Cloudflare free quota ${t}% — ${LABEL[m]} (${who})`;
          const text = [
            `${LABEL[m]} today (UTC ${day}), ${scope === 'account' ? 'whole Cloudflare account (all projects)' : who}: ${fmt(used)} of ${fmt(LIMITS[m])} free per day (${Math.floor(pct)}%).`,
            `Measured at ${snap.at.slice(11, 16)} UTC. The free quota resets at 00:00 UTC.`,
            m === 'workers_requests' ? 'At 100%, Workers on the account answer with Cloudflare error 1027 until the reset.' : 'At 100%, D1 queries on the account FAIL until the reset (bookings and the dashboard stop working).',
            'Free limits are shared by every Worker and D1 database on the Cloudflare account.',
            'Latest figures: /booking-admin → Settings (or GET /api/admin/quota).',
          ].join('\n');
          const html = `<pre style="font:14px/1.5 sans-serif;white-space:pre-wrap">${text.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!))}</pre>`;
          let sent = false;
          if (env.CONTACT_TO) sent = (await sendEmail(env, env.CONTACT_TO, subject, text, html).catch(() => ({ ok: false }))).ok;
          if (await push(env, subject, text, t === 50 ? 3 : t === 75 ? 4 : 5)) sent = true;
          if (!sent) { console.log('quota watch: alert not delivered', scope, m, t); continue; } // retried next hour
          if (!cleaned) { cleaned = true; await d.prepare(`DELETE FROM meta WHERE k >= 'quota_alert:' AND k < ?1`).bind(prefix).run(); } // older days
          await d.prepare(`INSERT INTO meta (k, v) VALUES (?1, ?2) ON CONFLICT(k) DO NOTHING`).bind(k, snap.at).run();
        }
      }
    }
  } catch (e) {
    console.log('quota watch error', String((e as Error)?.message || e).slice(0, 160));
  }
}

/** Last stored snapshot (admin, read-only). */
export async function quotaSnapshot(d: D1Database): Promise<QuotaSnapshot | null> {
  const r = await d.prepare(`SELECT v FROM meta WHERE k = ?1`).bind(SNAP_KEY).first<{ v: string }>();
  try { return r ? JSON.parse(r.v) : null; } catch { return null; }
}
