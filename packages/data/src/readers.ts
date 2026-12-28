/**
 * Public sentiment: the rules a reader's entry meets, in one place for the
 * validator (npm run validate), the share form's endpoint
 * (functions/api/sentiment.ts) and the daily recheck. No Node APIs here, so
 * the endpoint can bundle it for Cloudflare.
 */
import type { Debate, DebateReader } from './types.ts';
import { noMentions } from './github-safe.ts';

/** The longest post BipWatch keeps, in characters after trimming. */
export const READER_TEXT_MAX = 300;

/** Where a debate's page lives: /<path>/ when it has a short address, else /ideas/<slug>/. */
export const debateHref = (d: Pick<Debate, 'slug' | 'path'>) => (d.path ? `/${d.path}/` : `/ideas/${d.slug}/`);

/** The link a new post holds, without the scheme or the closing slash. */
export const debateLink = (d: Pick<Debate, 'slug' | 'path'>) => `bipwatch.com${debateHref(d).slice(0, -1)}`;

/** Every link a post may hold: the current one and, for a debate that moved to a short address, /ideas/<slug>, so earlier posts still count. */
export const debateLinks = (d: Pick<Debate, 'slug' | 'path'>) => [...new Set([debateLink(d), `bipwatch.com/ideas/${d.slug}`])];

/** What the endpoint and the validator need from a debate. */
export type ReaderDebate = Pick<Debate, 'slug' | 'path' | 'title' | 'started' | 'public_sentiment'> & { approaches: { id: string; name: string }[] };

/** x-<lower-case handle>, the entry's id. */
export const readerId = (handle: string) => `x-${handle.toLowerCase()}`;

/** Where the entry lives in the repository. */
export const readerPath = (slug: string, handle: string) => `data/debates/${slug}/readers/${handle.toLowerCase()}.yaml`;

/** The branch the endpoint opens its pull request from. */
export const readerBranch = (slug: string, handle: string) => `sentiment/${slug}/${handle.toLowerCase()}`;

const POST_URL = /^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})\/status(?:es)?\/(\d{1,25})(?:[/?#].*)?$/;

/**
 * A link to a post on X, as a reader pastes it (x.com or twitter.com, with or
 * without www or mobile, any query), or null. The handle in a link is not
 * proof of the author: X serves the post under any handle, so the author
 * comes from the post itself.
 */
export function parsePostUrl(raw: string): { handle: string; id: string } | null {
  const m = raw.trim().match(POST_URL);
  return m ? { handle: m[1], id: m[2] } : null;
}

/** The canonical link BipWatch stores. */
export const postUrl = (handle: string, id: string) => `https://x.com/${handle}/status/${id}`;

/** Whether the text holds one of the debate's links (and not a longer slug that starts the same). */
export function hasDebateLink(text: string, d: Pick<Debate, 'slug' | 'path'>): boolean {
  return debateLinks(d).some((link) => {
    const esc = link.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
    return new RegExp(`(^|[^\\w.-])(?:https?://)?(?:www\\.)?${esc}(?![\\w-])`, 'i').test(text);
  });
}

/** The link the share form puts in a post: it names the choice, so the post itself says what its author leans to. `code` keeps X's preview fresh. */
export const choiceLink = (d: Pick<Debate, 'slug' | 'path'>, approach: string, code: string) => `${debateLink(d)}?v=${approach}&c=${code}`;

/**
 * The approaches named by the debate links in a post (?v=<approach id>),
 * without repeats. Empty for posts from before 28 Dec 2026, whose links held
 * no choice: anyone could send those in again with another proposal.
 */
export function postChoices(text: string, d: Pick<Debate, 'slug' | 'path'>): string[] {
  const out = new Set<string>();
  for (const link of debateLinks(d)) {
    const esc = link.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
    for (const m of text.matchAll(new RegExp(`(?:^|[^\\w.-])(?:https?://)?(?:www\\.)?${esc}/?\\?([^\\s#]*)`, 'gi'))) {
      for (const v of new URLSearchParams(m[1]).getAll('v')) {
        const id = v.toLowerCase().match(/^[a-z0-9]+(?:-[a-z0-9]+)*/)?.[0];
        if (id) out.add(id);
      }
    }
  }
  return [...out];
}

/** Whether post `a` is newer than post `b`: X's ids grow with time. */
export const newerPost = (a: string, b: string) => BigInt(a) > BigInt(b);

/** The post id in an entry's file, or null if it has none. */
export const entryPostId = (yaml: string): string | null => yaml.match(/^ {2}url: "?https:\/\/x\.com\/\w+\/status\/(\d+)"?\s*$/m)?.[1] ?? null;

/** What went wrong with an entry, as codes; the endpoint words them for the reader. */
export type ReaderProblem =
  | 'closed'
  | 'blocked'
  | 'wrong-debate'
  | 'unknown-approach'
  | 'bad-url'
  | 'handle-mismatch'
  | 'bad-id'
  | 'no-link'
  | 'wrong-choice'
  | 'too-long'
  | 'too-early';

export const READER_PROBLEM_TEXT: Record<ReaderProblem, string> = {
  closed: 'this debate takes no public sentiment',
  blocked: 'this account is blocked from this debate',
  'wrong-debate': 'the entry is for another debate',
  'unknown-approach': 'the approach is not one of the debate\'s',
  'bad-url': 'the link is not a post on x.com',
  'handle-mismatch': 'the handle is not the one in the post\'s link',
  'bad-id': 'the id is not x-<lower-case handle>',
  'no-link': 'the post does not hold the debate\'s link',
  'wrong-choice': 'the post\'s link names another approach',
  'too-long': `the post is longer than ${READER_TEXT_MAX} characters`,
  'too-early': 'the post is older than the debate',
};

/**
 * Every rule an entry breaks, for an entry already on file (`open` is not
 * checked: closing a debate keeps its column). The endpoint adds `closed`
 * itself for new entries.
 */
export function readerProblems(r: DebateReader, d: ReaderDebate): ReaderProblem[] {
  const out: ReaderProblem[] = [];
  if (!d.public_sentiment) out.push('closed');
  if (d.public_sentiment?.blocked?.includes(r.handle.toLowerCase())) out.push('blocked');
  if (r.debate !== d.slug) out.push('wrong-debate');
  if (!d.approaches.some((a) => a.id === r.approach)) out.push('unknown-approach');
  const u = parsePostUrl(r.post.url);
  if (!u || r.post.url !== postUrl(u.handle, u.id)) out.push('bad-url');
  else if (u.handle.toLowerCase() !== r.handle.toLowerCase()) out.push('handle-mismatch');
  if (r.id !== readerId(r.handle)) out.push('bad-id');
  if (!hasDebateLink(r.post.text, d)) out.push('no-link');
  // Entries from before links named the choice have none, and stay.
  if (postChoices(r.post.text, d).some((c) => c !== r.approach)) out.push('wrong-choice');
  if (r.post.text.trim().length > READER_TEXT_MAX) out.push('too-long');
  if (r.post.date < d.started) out.push('too-early');
  return out;
}

// JSON strings are valid YAML double-quoted scalars, so this needs no YAML library.
const q = (s: string) => JSON.stringify(s);

/** The entry's file, in the field order of the schema. */
export function readerYaml(r: DebateReader): string {
  return [
    '# Public sentiment: a reader\'s self-reported lean, from their post on X.',
    '# Written by the share form; not counted in the debate\'s positions.',
    `id: ${r.id}`,
    `debate: ${r.debate}`,
    `approach: ${r.approach}`,
    `handle: ${q(r.handle)}`,
    `name: ${q(r.name)}`,
    ...(r.avatar ? [`avatar: ${q(r.avatar)}`] : []),
    'post:',
    `  url: ${q(r.post.url)}`,
    `  text: ${q(r.post.text)}`,
    `  date: ${r.post.date}`,
    'provenance:',
    `  method: ${r.provenance.method}`,
    `  submitted_at: ${q(r.provenance.submitted_at)}`,
    `  checked_at: ${q(r.provenance.checked_at)}`,
    `  reviewed_by: ${r.provenance.reviewed_by === null ? 'null' : q(r.provenance.reviewed_by)}`,
    '',
  ].join('\n');
}

/**
 * The pull request's title, commit message and description. Handles go in
 * code spans and the post through noMentions, so an X handle that is also a
 * GitHub login notifies no one.
 */
export function readerPrText(r: DebateReader, d: ReaderDebate, replaces: boolean) {
  const approach = d.approaches.find((a) => a.id === r.approach)?.name ?? r.approach;
  const title = `Public sentiment: a reader leans to ${approach} (${d.title})`;
  const body = noMentions(
    [
      `A reader shared where they lean on the [${d.title}](https://${debateLink(d)}) debate, from the form on the page.`,
      '',
      `- Reader: \`${r.handle}\` on X`,
      `- Leans to: ${approach}`,
      `- Post: ${r.post.url} (${r.post.date})`,
      replaces ? '- Replaces their earlier entry.' : '- First entry from this account.',
      '',
      '> ' + r.post.text.replace(/\n/g, '\n> '),
      '',
      'Checked by the endpoint: the post is public, is by this account, holds the debate link with this choice in it, is newer than any earlier entry\'s post and is at most ' + READER_TEXT_MAX + ' characters. It merges itself once `validate` passes and is not counted in the debate\'s positions.',
      '',
      '🤖 Opened by the BipWatch share form',
    ].join('\n'),
  );
  return { title, body, message: `${title}\n\nFrom ${r.post.url}` };
}
