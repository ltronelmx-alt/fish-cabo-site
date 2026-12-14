# Cloudflare free-quota alerts

Owner order 2026-12-14, no paid service. Code: `worker/quota-watch.ts` (hourly cron `17 * * * *`). Test: `node tests/quota-watch.mjs`.

## What is watched

Once per hour the Worker sends ONE read-only query to the Cloudflare GraphQL Analytics API and computes today's (UTC) usage,
for the **whole Cloudflare account** (all projects share the free limits) and for **this Worker** (`fish-cabo`) / its D1 database.

| Metric | Free limit / day (reset 00:00 UTC) | At 100 % | Source |
|---|---|---|---|
| Workers requests | 100,000 | error 1027 | https://developers.cloudflare.com/workers/platform/limits/ |
| D1 rows read | 5,000,000 | D1 queries fail (since 2026-09-01) | https://developers.cloudflare.com/d1/platform/pricing/ · https://developers.cloudflare.com/changelog/post/2026-09-01-d1-free-tier-limit-enforcement/ |
| D1 rows written | 100,000 | D1 queries fail | same |
| Workers AI neurons | 10,000 | AI calls fail | https://developers.cloudflare.com/workers-ai/platform/pricing/ — **NOT watched**: no GraphQL dataset for neurons is documented. Check the Workers AI dashboard. |

GraphQL datasets: `workersInvocationsAdaptive` (`sum.requests`, by `scriptName`) —
https://developers.cloudflare.com/analytics/graphql-api/tutorials/querying-workers-metrics/ ;
`d1AnalyticsAdaptiveGroups` (`sum.rowsRead`, `sum.rowsWritten`, by `databaseId`) —
https://developers.cloudflare.com/d1/observability/metrics-analytics/

Alerts at **50 %, 75 %, 90 %**, once per UTC day per metric, scope and threshold:
- email to `CONTACT_TO` (same sender as the other owner notices), subject e.g. `Cloudflare free quota 75% — Workers requests (account)`;
- ntfy push if configured: priority 3 (50 %), 4 (75 %), 5 (90 %).

Latest figures: `/booking-admin` → Settings ("Free quotas" line) or `GET /api/admin/quota` (admin session).
Cost: one D1 read + one D1 write per hour, plus one write per alert sent. Nothing secret is ever logged or sent.

## Switch it on (owner, about 5 minutes)

Nothing runs until both settings exist. Do NOT put them in `wrangler.jsonc` (public repository).

1. **Create the token** (verified in https://developers.cloudflare.com/analytics/graphql-api/getting-started/authentication/api-token-auth/):
   Cloudflare dashboard → **Account API tokens** → **Create Token** → **Custom token** → **Get started** →
   Token name `fish-cabo quota watch` → Permissions: **Account** / **Account Analytics** / **Read** → limit it to your account
   only (resource drop-downs: *to confirm on screen*; the doc's example shows "Zone Resources") → **Continue to summary** →
   **Create Token** → copy it (shown once).
   The user-token path (**My Profile → API Tokens → Create Token**) should give the same custom-token form — *to confirm on screen*.
2. **Install it**: Workers & Pages → **fish-cabo** → **Settings** → **Variables and Secrets** (*labels to confirm on screen*):
   - add a **Secret** `CF_ANALYTICS_TOKEN` = the token;
   - add a **Text variable** `CF_ACCOUNT_ID` = your Account ID (32 characters, shown on the account home / Workers overview page).
   `keep_vars` is on in `wrangler.jsonc`, so later deploys keep them.
3. Next hour (minute 17): `/booking-admin` → Settings shows the "Free quotas" line.

Optional variables: `CF_QUOTA_SCRIPT` (Worker name, default `fish-cabo`), `CF_QUOTA_D1_ID` (D1 id, default the production database).

## Free built-in Cloudflare notices (checked 2026-12-14)

- **D1 daily limit reached**: Cloudflare emails the account holders when the D1 daily limit is reached (at 100 %, not before) —
  changelog 2026-09-01 above. Nothing to enable.
- **Weekly summary** (Notifications → Web Analytics): available on all plans, but it is a Web Analytics traffic summary, not a quota alert.
- **Usage Based Billing** notification: Professional plan or higher / pay-as-you-go only — not available on Free.
- A "Workers weekly usage summary" notification was **not found** in the official list
  (https://developers.cloudflare.com/notifications/notification-available/) — *to confirm on screen* (Notifications → Add).
- The Workers limits page mentions no warning before the 100,000-request limit — hence this watch.
