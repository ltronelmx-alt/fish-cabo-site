// POST /api/gsc-notify — called ONLY by the GitHub Action .github/workflows/google-search-console.yml (Google Search Console
// follow-up of new Fishing Reports / Fishing Logs). Same identity check as /api/publish-notify: a short-lived GitHub Actions
// OIDC token, signed by GitHub, restricted to this repository, the main branch, THAT workflow file and its own audience.
// It only sends an email to contact@fish-cabo.com:
//   kind "indexed" → "Google indexed: <article>" (indexation confirmed by the Search Console URL Inspection API)
//   kind "problem" → "Google Search Console — problem" (a problem that persisted over several runs)
// Only fish-cabo.com Fishing Report URLs are accepted; the text is plain, length-limited. Nothing else is changed.
import type { Env } from './index';
import { verifyOidc, send } from './notify';

const AUDIENCE = 'fish-cabo-gsc-notify';
const WORKFLOW = 'ltronelmx-alt/fish-cabo-site/.github/workflows/google-search-console.yml@refs/heads/main';
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const clean = (s: unknown, n: number) => String(s ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').slice(0, n);

export async function gscNotify(request: Request, env: Env & { NOTIFY_TEST_JWKS?: string }) {
  if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);
  const url = new URL(request.url);
  const local = url.hostname === '127.0.0.1' || url.hostname === 'localhost';
  const jwks = local && env.NOTIFY_TEST_JWKS ? JSON.parse(env.NOTIFY_TEST_JWKS) : undefined; // test keys: local dev server only
  try {
    await verifyOidc((request.headers.get('authorization') || '').replace(/^Bearer\s+/i, ''), jwks, { audience: AUDIENCE, workflow: WORKFLOW });
  } catch (e) {
    return json({ ok: false, error: 'unauthorized', ...(local ? { detail: (e as Error).message } : {}) }, 401); // no detail outside local tests
  }
  let body: { kind?: string; items?: { url?: string; title?: string; note?: string }[]; detail?: string; runUrl?: string; test?: boolean };
  try { body = await request.json(); } catch { return json({ ok: false, error: 'bad json' }, 400); }
  const items = (body.items || [])
    .filter((i) => typeof i?.url === 'string' && /^https:\/\/fish-cabo\.com\/fishing-reports\/[a-z0-9-]{3,160}$/.test(i.url))
    .slice(0, 20)
    .map((i) => ({ url: i.url as string, title: clean(i.title, 160), note: clean(i.note, 200) }));
  const runUrl = /^https:\/\/github\.com\/ltronelmx-alt\/fish-cabo-site\/actions\/runs\/\d+$/.test(body.runUrl || '') ? body.runUrl! : '';
  const tag = body.test ? '[TEST] ' : '';
  if (body.kind === 'indexed' && items.length) {
    const text = [
      `${tag}Google has indexed ${items.length === 1 ? 'a new article' : `${items.length} new articles`} of ${'https://fish-cabo.com'}:`, '',
      ...items.flatMap((i) => [`• ${i.title || i.url}`, `  ${i.url}`, i.note ? `  ${i.note}` : '', '']),
      'Confirmed by the Google Search Console URL Inspection API (verdict PASS).',
      runUrl ? `Workflow run: ${runUrl}` : '',
    ].filter((l, k, a) => !(l === '' && a[k - 1] === '')).join('\n');
    return send(env, `${tag}✅ Google indexed: ${items.map((i) => i.title || i.url).join(' · ').slice(0, 150)}`, text, local);
  }
  if (body.kind === 'problem') {
    const text = [
      `${tag}Google Search Console follow-up of the Fishing Reports needs attention.`, '',
      `Problem: ${clean(body.detail, 600) || 'unknown'}`, '',
      ...items.flatMap((i) => [`• ${i.title || i.url}`, `  ${i.url}`, i.note ? `  ${i.note}` : '']),
      '', 'This email is sent only after the problem persisted over several runs. The website itself is not affected.',
      runUrl ? `Details: ${runUrl}` : '',
    ].join('\n');
    return send(env, `${tag}⚠️ Google Search Console — problem`, text, local);
  }
  return json({ ok: false, error: 'nothing to send' }, 400);
}
