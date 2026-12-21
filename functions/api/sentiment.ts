/**
 * POST /api/sentiment: the debate page's "Share your opinion" form
 * (site/src/lib/share-opinion.ts). A Cloudflare Pages Function, deployed
 * with the site by `wrangler pages deploy` in build.yml. The logic lives in
 * packages/data/src/sentiment-api.ts; this file is the Cloudflare wiring.
 *
 * Settings (Cloudflare Pages → Settings → Variables and secrets):
 *   GITHUB_APP_ID, GITHUB_APP_PRIVATE_KEY  the App that opens the pull requests
 *   GITHUB_REPO                            owner/name (default ncoelho/bipwatch)
 *   TURNSTILE_SECRET                       Turnstile's secret key
 *   X_BEARER_TOKEN                         optional: paid X API, for the reader's picture
 *   SENTIMENT_KV                           optional KV binding: per-IP rate limit
 *   SENTIMENT_DRY_RUN = "1"                check and answer, but open nothing
 */
import { installationToken, openEntryPr } from '../../packages/data/src/github-app.ts';
import { SENTIMENT_MESSAGE, handleSentiment, parseSentimentRequest, type SentimentDebate, type SentimentResponse } from '../../packages/data/src/sentiment-api.ts';
import { fetchXPost } from '../../packages/data/src/x-post.ts';
import { fetchXAvatar } from '../../packages/data/src/x-user.ts';

interface KV {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void>;
}
interface Env {
  ASSETS: { fetch: (req: Request | string) => Promise<Response> };
  GITHUB_APP_ID?: string;
  GITHUB_APP_PRIVATE_KEY?: string;
  GITHUB_REPO?: string;
  TURNSTILE_SECRET?: string;
  X_BEARER_TOKEN?: string;
  SENTIMENT_KV?: KV;
  SENTIMENT_DRY_RUN?: string;
}
interface Ctx { request: Request; env: Env }

/** Tries per IP per hour; checks and submits count alike. */
const PER_HOUR = 20;

const json = (body: SentimentResponse | { ok: false; error: string; message: string }, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

async function limited(env: Env, ip: string): Promise<boolean> {
  if (!env.SENTIMENT_KV) return false;
  const key = `rl:${ip}:${new Date().toISOString().slice(0, 13)}`;
  const n = Number((await env.SENTIMENT_KV.get(key)) ?? 0);
  if (n >= PER_HOUR) return true;
  await env.SENTIMENT_KV.put(key, String(n + 1), { expirationTtl: 3700 });
  return false;
}

export async function onRequestPost({ request, env }: Ctx): Promise<Response> {
  // Only the site's own pages post here.
  const origin = request.headers.get('origin');
  if (origin && new URL(origin).host !== new URL(request.url).host) return json({ ok: false, error: 'bad-request', message: SENTIMENT_MESSAGE['bad-request'] }, 403);
  const ip = request.headers.get('cf-connecting-ip') ?? 'unknown';
  if (await limited(env, ip)) return json({ ok: false, error: 'rate-limited', message: 'Too many tries from here. Wait a while and try again.' }, 429);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    body = null;
  }
  const req = parseSentimentRequest(body);
  if (!req) return json({ ok: false, error: 'bad-request', message: SENTIMENT_MESSAGE['bad-request'] }, 400);

  const dry = env.SENTIMENT_DRY_RUN === '1';
  if (req.mode === 'submit' && !dry && !(env.GITHUB_APP_ID && env.GITHUB_APP_PRIVATE_KEY && env.TURNSTILE_SECRET))
    return json({ ok: false, error: 'failed', message: "Sharing isn't switched on here yet." }, 503);
  const repo = env.GITHUB_REPO ?? 'ncoelho/bipwatch';

  const res = await handleSentiment(req, {
    debate: async (slug) => {
      const r = await env.ASSETS.fetch(new URL(`/api/debates/${slug}/sentiment.json`, request.url).toString());
      return r.ok ? ((await r.json()) as SentimentDebate) : null;
    },
    post: (id, handle) => fetchXPost(id, handle),
    ...(env.X_BEARER_TOKEN
      ? {
          avatar: async (handle: string) => {
            const a = await fetchXAvatar(handle, env.X_BEARER_TOKEN!);
            if (!a.ok) console.error('sentiment: X picture lookup failed:', a.error);
            return a.ok ? a.avatar : null;
          },
        }
      : {}),
    human: async (token) => {
      if (dry && !env.TURNSTILE_SECRET) return true;
      const form = new FormData();
      form.append('secret', env.TURNSTILE_SECRET!);
      form.append('response', token);
      form.append('remoteip', ip);
      const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form });
      return r.ok && ((await r.json()) as { success?: boolean }).success === true;
    },
    open: dry
      ? null
      : async (pr) => {
          const token = await installationToken({ appId: env.GITHUB_APP_ID!, privateKey: env.GITHUB_APP_PRIVATE_KEY!, repo });
          return openEntryPr(token, repo, { ...pr, labels: ['public-sentiment', 'auto-accept'] });
        },
    log: (e) => console.error('sentiment: opening the pull request failed:', e instanceof Error ? e.message : e),
  });
  return json(res, res.ok ? 200 : res.error === 'unavailable' || res.error === 'failed' ? 503 : 422);
}
