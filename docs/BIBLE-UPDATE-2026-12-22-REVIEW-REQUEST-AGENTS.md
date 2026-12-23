# Bible update 2026-12-22: Google review request + mandatory specialist agents

## 1. Automatic Google review request (owner GO 2026-12-22, option B)
- Module: `worker/booking/review.ts`, hourly cron (`cron()` in core.ts), kind `customer_review_request` in `email_log`.
- Who: reservations `CONFIRMED`, `is_test = 0`, with an email, trip date yesterday (or the day before, catch-up), and a
  `booking_consents.privacy_version >= privacy:2026-12` (the privacy notice that lists purpose i) "ask for your feedback on
  your trip"; introduced in commit 4f71340, every served version since contains it). Phone bookings and owner second trips
  have no privacy record: they never get the automatic email (the owner can share /review himself).
- When: from 9:00 AM Los Cabos time, once per reservation (sendOnce, bounded retries).
- What: same text and the same official link `https://g.page/r/CVkU9WoXqp_DEBM/review` for everyone, 6 languages, no incentive,
  no rating request, no filtering of unhappy guests (Google policy). No em dash.
- Unsubscribe: signed link (HMAC with the reservation token) to a confirmation page; GET changes nothing (mail scanners), POST
  records it. RFC 8058 headers `List-Unsubscribe` + `List-Unsubscribe-Post` (one click in Gmail / Apple Mail). Table
  `review_optout` (migration M4) keeps only a SHA-256 of the lowercased address with a fixed public prefix (pseudonymisation, not a secret salt) and a date. The opt-out route is handled
  before the booking-open gate, so it works even if online booking is closed.
- Production only (`SITE_ENV=production`); the local test harness with a mock Resend on 127.0.0.1 is the single exception.
- Operating rule for the owner: a trip that did not take place must be canceled or moved in /booking-admin the same day,
  otherwise the customer receives the review request the next morning.
- Tests: `node tests/review-request.mjs` (22 checks), `npx tsx tests/review-unit.ts` (6 checks).
- Privacy section 5: not changed (SECURITY MASTER: section 3 already lets the customer refuse purpose i) at any time and
  section 5 gives a withdrawal channel; mention the unsubscribe link at the next legal revision, 7 languages, non blocking).

## 2. Specialist agents: mandatory and permanent (owner rule 2026-12-22)
- Agents (plugin `web-agents`, account upload): SEO MASTER, GEO MASTER, PERFORMANCE & UX MASTER, THE CLOSER,
  SECURITY MASTER, LA POLICE (read-only, veto). SOCIAL MEDIA MASTER is run in Claude Duet (not installed here).
- Every agent whose domain is touched is invoked for real (Agent tool, typed `web-agents:*`); never replaced silently by the
  main model's own analysis; no unnecessary invocation when its domain is not touched.
- Every development report has a section **AGENTS MOBILISÉS**: agent, what it checked, verdict, and the agents not mobilised
  with the reason. A mention without a real invocation is reported as NON VÉRIFIÉE.
- Agent conclusions based on cached or indirect sources are re-checked live before acting (2026-12-22: GEO MASTER read a
  stale cached robots.txt; production was checked live and conforms).
- Codex: excluded. Kimi: independent read-only audits only, when mobilised.
- This rule survives session, environment, model and developer changes (see AGENTS.md at the repository root).
