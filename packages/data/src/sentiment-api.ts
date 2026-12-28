/**
 * The share form's endpoint, POST /api/sentiment, without the Cloudflare
 * wiring (functions/api/sentiment.ts passes in what it needs). Two modes:
 *
 *   check   reads the post and says whether it can be added, with a preview;
 *   submit  does the same, then opens the pull request that adds it.
 *
 * The post's own link names the choice, and only a newer post replaces an
 * entry: posts are public, so anyone can send in anyone's.
 *
 * Submit needs a Turnstile token; both are rate limited by the caller.
 */
import type { DebateReader } from './types.ts';
import { type ReaderDebate, type ReaderProblem, entryPostId, newerPost, parsePostUrl, postChoices, postUrl, readerBranch, readerId, readerPath, readerPrText, readerProblems, readerYaml } from './readers.ts';
import { StaleEntryError } from './github-app.ts';
import type { XPostResult } from './x-post.ts';

export interface SentimentRequest {
  mode: 'check' | 'submit';
  debate: string;
  approach: string;
  url: string;
  turnstile?: string;
}

/** What the debate page publishes at /api/debates/<slug>/sentiment.json. */
export type SentimentDebate = ReaderDebate & { readers: string[]; entries: { handle: string; post: { url: string } }[] };

export interface SentimentDeps {
  debate: (slug: string) => Promise<SentimentDebate | null>;
  post: (id: string, handle: string) => Promise<XPostResult>;
  /**
   * The reader's picture from the paid X API, asked only on submit and only
   * when the post brought none: once per reader. Null on any failure (the
   * daily recheck tries again). Omitted when X_BEARER_TOKEN isn't set.
   */
  avatar?: (handle: string) => Promise<string | null>;
  /** False when the Turnstile token doesn't verify. */
  human: (token: string) => Promise<boolean>;
  /** Opens or updates the pull request, or throws StaleEntryError when `stale` says the repository already holds this post or a newer one; null when the endpoint runs without GitHub (a dry run). */
  open: ((pr: { path: string; content: string; branch: string; title: string; body: string; message: string; stale: (current: string, merged: boolean) => boolean }) => Promise<{ number: number; url: string }>) | null;
  now?: () => Date;
  /** Told why opening the pull request failed; the reader only hears that it did. */
  log?: (e: unknown) => void;
}

export type SentimentError =
  | 'bad-request'
  | 'unknown-debate'
  | 'not-a-post'
  | 'not-found'
  | 'unavailable'
  | 'not-human'
  | 'failed'
  | 'no-choice'
  | 'old-post'
  | ReaderProblem;

export type SentimentResponse =
  | {
      ok: true;
      mode: 'check' | 'submit';
      replaces: boolean;
      reader: { handle: string; name: string; avatar: string | null; text: string; date: string; url: string; approach: string; approach_name: string };
      pr?: { number: number; url: string } | null;
    }
  | { ok: false; error: SentimentError; message: string };

/** The reader-facing words for each error. */
export const SENTIMENT_MESSAGE: Record<SentimentError, string> = {
  'bad-request': 'Something was missing from the form. Reload the page and try again.',
  'unknown-debate': "This debate doesn't take public sentiment.",
  'not-a-post': "That isn't a link to a post on X. Open your post, copy its address and paste it here.",
  'not-found': "We couldn't find that post. It may be deleted, or the account may be private: only public posts count.",
  unavailable: "X didn't answer just now. Try again in a minute.",
  'not-human': "The check that you're a person didn't pass. Try it again.",
  failed: 'Something went wrong on our side, and nothing was saved. Try again later.',
  'no-choice': "Your post's link doesn't say which proposal you chose. Post again from step 2, and keep the whole link.",
  'wrong-choice': "Your post's link names a different proposal from the one you picked here. Go back and pick that one, or post again for this one.",
  'old-post': 'We already have this post, or a newer one, from this account. To change your choice, post again from step 2.',
  closed: "This debate doesn't take new opinions at the moment.",
  blocked: "This account can't add an opinion to this debate.",
  'wrong-debate': "That post is for another debate.",
  'unknown-approach': 'Pick one of the proposals first.',
  'bad-url': "That isn't a link to a post on X.",
  'handle-mismatch': "That link doesn't match the post's author.",
  'bad-id': 'Something was off with the post. Try again.',
  'no-link': "Your post doesn't have the link to this debate. Post again with the link, or edit the post on X to add it.",
  'too-long': 'Your post is too long for us to keep: keep it under 300 characters.',
  'too-early': 'That post is from before this debate started. Post a new one.',
};

const fail = (error: SentimentError): SentimentResponse => ({ ok: false, error, message: SENTIMENT_MESSAGE[error] });

export function parseSentimentRequest(body: unknown): SentimentRequest | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  const str = (k: string, max: number) => (typeof b[k] === 'string' && (b[k] as string).length <= max ? (b[k] as string) : null);
  const mode = b.mode === 'check' || b.mode === 'submit' ? b.mode : null;
  const debate = str('debate', 80);
  const approach = str('approach', 80);
  const url = str('url', 300);
  const turnstile = b.turnstile === undefined ? undefined : str('turnstile', 4096);
  if (!mode || !debate || !approach || !url || turnstile === null) return null;
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(debate)) return null;
  return { mode, debate, approach, url, turnstile };
}

export async function handleSentiment(req: SentimentRequest, deps: SentimentDeps): Promise<SentimentResponse> {
  const now = (deps.now ?? (() => new Date()))();
  const d = await deps.debate(req.debate);
  if (!d || !d.public_sentiment) return fail('unknown-debate');
  if (!d.public_sentiment.open) return fail('closed');
  const approach = d.approaches.find((a) => a.id === req.approach);
  if (!approach) return fail('unknown-approach');
  const link = parsePostUrl(req.url);
  if (!link) return fail('not-a-post');
  if (req.mode === 'submit' && !(req.turnstile && (await deps.human(req.turnstile)))) return fail('not-human');

  const got = await deps.post(link.id, link.handle);
  if (!got.ok) return fail(got.error);
  const p = got.post;
  if (p.long) return fail('too-long');
  const stamp = now.toISOString().replace(/\.\d+Z$/, 'Z');
  const reader: DebateReader = {
    id: readerId(p.handle),
    debate: d.slug,
    approach: approach.id,
    handle: p.handle,
    name: p.name.slice(0, 80),
    ...(p.avatar ? { avatar: p.avatar } : {}),
    post: { url: postUrl(p.handle, p.id), text: p.text, date: p.date },
    provenance: { method: 'x-post', submitted_at: stamp, checked_at: stamp, reviewed_by: null },
  };
  const problems = readerProblems(reader, d);
  if (problems.length) return fail(problems[0]);

  // The form's pick alone proves nothing: the post has to say it.
  if (!postChoices(p.text, d).length) return fail('no-choice');
  const earlier = d.entries.find((e) => e.handle.toLowerCase() === p.handle.toLowerCase());
  const earlierId = earlier && parsePostUrl(earlier.post.url)?.id;
  if (earlierId && !newerPost(p.id, earlierId)) return fail('old-post');

  const replaces = d.readers.includes(p.handle.toLowerCase());
  if (req.mode === 'submit' && !reader.avatar && deps.avatar) {
    const a = await deps.avatar(p.handle).catch(() => null);
    if (a) reader.avatar = a;
  }
  const view = { handle: p.handle, name: reader.name, avatar: reader.avatar ?? null, text: p.text, date: p.date, url: reader.post.url, approach: approach.id, approach_name: approach.name };
  if (req.mode === 'check') return { ok: true, mode: 'check', replaces, reader: view };

  let pr: { number: number; url: string } | null = null;
  if (deps.open) {
    try {
      pr = await deps.open({
        path: readerPath(d.slug, p.handle), content: readerYaml(reader), branch: readerBranch(d.slug, p.handle), ...readerPrText(reader, d, replaces),
        // The site's copy lags behind the repository, so ask again there. The
        // same post on a pull request still open is a retry.
        stale: (current, merged) => {
          const id = entryPostId(current);
          return id !== null && (merged ? !newerPost(p.id, id) : newerPost(id, p.id));
        },
      });
    } catch (e) {
      if (e instanceof StaleEntryError) return fail('old-post');
      deps.log?.(e);
      return fail('failed');
    }
  }
  return { ok: true, mode: 'submit', replaces, reader: view, pr };
}
