// Production-only guard of the Google review request (worker/booking/review.ts). Usage: npx tsx tests/review-unit.ts
import { reviewSendingAllowed } from '../worker/booking/review';
const c = [
  [{ SITE_ENV: 'production' }, true],
  [{ SITE_ENV: 'staging' }, false],
  [{}, false],
  [{ SITE_ENV: 'staging', RESEND_API_BASE: 'https://api.resend.com' }, false],
  [{ SITE_ENV: 'staging', RESEND_API_BASE: 'http://127.0.0.1:8793' }, true],
  [{ SITE_ENV: 'staging', RESEND_API_BASE: 'http://127.0.0.1.evil.com:80' }, false],
] as const;
let ok = 0; for (const [e, want] of c) { const got = reviewSendingAllowed(e as never); console.log(got === want ? 'PASS' : 'FAIL', JSON.stringify(e), got); if (got === want) ok++; }
console.log(`${ok}/${c.length} passed`); process.exit(ok === c.length ? 0 : 1);
