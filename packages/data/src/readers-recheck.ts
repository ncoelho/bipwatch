/**
 * npm run readers-recheck [-- --summary <file>]
 *
 * Reads every reader's post on X again (public sentiment). An entry whose
 * post is gone, private, or no longer meets the rules (an edit that dropped
 * the debate link, say) is deleted; one whose name, picture or text changed
 * is rewritten. Writes nothing for posts X didn't answer about. With
 * --summary, writes a pull request description when anything changed. Run
 * daily by .github/workflows/readers.yml.
 *
 * X's free endpoints no longer give profile pictures, so a reader with none
 * on file gets one from the paid X API (x-user.ts) when X_BEARER_TOKEN is
 * set: once per reader, since the picture is then kept.
 */
import { readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { findDataDir, loadDebateReaders, loadDebates } from './index.ts';
import { noMentions } from './github-safe.ts';
import { READER_PROBLEM_TEXT, parsePostUrl, postUrl, readerProblems, readerYaml } from './readers.ts';
import type { DebateReader } from './types.ts';
import { fetchXPost } from './x-post.ts';
import { fetchXAvatar, type XAvatarResult } from './x-user.ts';

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

export interface RecheckResult {
  removed: { reader: DebateReader; why: string }[];
  updated: { reader: DebateReader; what: string[] }[];
  unanswered: DebateReader[];
  kept: number;
  /** Readers still without a picture after asking the X API, and why. */
  noPicture: { reader: DebateReader; why: string }[];
}

/** Asks for a missing picture; null when there is no way to (no token). */
export type AvatarLookup = ((handle: string) => Promise<XAvatarResult>) | null;

/** What to do with one entry, given its post as X serves it now. */
export async function recheckReader(
  r: DebateReader,
  d: Parameters<typeof readerProblems>[1],
  f: Fetch,
  now: Date,
  avatar: AvatarLookup = null,
  noPicture: (why: string) => void = () => {},
): Promise<{ remove: string } | { update: DebateReader; what: string[] } | { keep: true } | { unanswered: true }> {
  const link = parsePostUrl(r.post.url);
  if (!link) return { remove: READER_PROBLEM_TEXT['bad-url'] };
  const got = await fetchXPost(link.id, link.handle, f);
  if (!got.ok) return got.error === 'not-found' ? { remove: 'the post is deleted or no longer public' } : { unanswered: true };
  const p = got.post;
  if (p.handle.toLowerCase() !== r.handle.toLowerCase()) return { remove: 'the post is by another account' };
  if (p.long) return { remove: READER_PROBLEM_TEXT['too-long'] };
  const next: DebateReader = {
    ...r,
    handle: p.handle,
    name: p.name.slice(0, 80),
    ...(p.avatar ? { avatar: p.avatar } : {}),
    post: { url: postUrl(p.handle, p.id), text: p.text, date: p.date },
  };
  if (!p.avatar && r.avatar) next.avatar = r.avatar;
  if (!next.avatar && avatar) {
    const a = await avatar(next.handle);
    if (a.ok && a.avatar) next.avatar = a.avatar;
    else noPicture(a.ok ? 'the account has no picture' : a.error);
  }
  const problems = readerProblems(next, d);
  if (problems.length) return { remove: READER_PROBLEM_TEXT[problems[0]] };
  const what = [
    ...(next.handle !== r.handle ? ['handle'] : []),
    ...(next.name !== r.name ? ['name'] : []),
    ...(next.avatar !== r.avatar ? ['picture'] : []),
    ...(next.post.text !== r.post.text ? ['post text'] : []),
    ...(next.post.url !== r.post.url ? ['link'] : []),
  ];
  if (!what.length) return { keep: true };
  next.provenance = { ...r.provenance, checked_at: now.toISOString().replace(/\.\d+Z$/, 'Z') };
  return { update: next, what };
}

/**
 * Reads every post first, then changes files. If X calls most posts gone at
 * once (more than half, and more than three), it is more likely X changed
 * than that readers left, so nothing is written and the run fails.
 */
export async function recheckAll(dataDir = findDataDir(), f: Fetch = fetch, pause = 1000, now = new Date(), avatar: AvatarLookup = null): Promise<RecheckResult> {
  const out: RecheckResult = { removed: [], updated: [], unanswered: [], kept: 0, noPicture: [] };
  const todo: { dir: string; r: DebateReader; v: Awaited<ReturnType<typeof recheckReader>> }[] = [];
  for (const d of loadDebates(dataDir).filter((x) => x.public_sentiment)) {
    const dir = join(dataDir, 'debates', d.slug, 'readers');
    for (const r of loadDebateReaders(d.slug, dataDir)) {
      todo.push({ dir, r, v: await recheckReader(r, d, f, now, avatar, (why) => out.noPicture.push({ reader: r, why })) });
      if (pause) await new Promise((ok) => setTimeout(ok, pause));
    }
  }
  const gone = todo.filter((t) => 'remove' in t.v).length;
  if (gone > 3 && gone > todo.length / 2) throw new Error(`X says ${gone} of ${todo.length} posts are gone; not trusting that, nothing changed`);
  for (const { dir, r, v } of todo) {
    const file = join(dir, `${r.handle.toLowerCase()}.yaml`);
    if ('remove' in v) {
      rmSync(file);
      out.removed.push({ reader: r, why: v.remove });
    } else if ('update' in v) {
      // A handle change renames the file.
      if (v.update.handle.toLowerCase() !== r.handle.toLowerCase()) {
        rmSync(file);
        v.update.id = `x-${v.update.handle.toLowerCase()}`;
      }
      writeFileSync(join(dir, `${v.update.handle.toLowerCase()}.yaml`), readerYaml(v.update));
      out.updated.push({ reader: v.update, what: v.what });
    } else if ('unanswered' in v) out.unanswered.push(r);
    else out.kept++;
  }
  return out;
}

export function recheckSummary(r: RecheckResult): string {
  const line = (x: DebateReader) => `\`${x.handle}\` on ${x.debate} (${x.post.url})`;
  return noMentions(
    [
      'The daily recheck read every public sentiment post on X again.',
      '',
      ...(r.removed.length ? ['**Removed**', ...r.removed.map((x) => `- ${line(x.reader)}: ${x.why}`), ''] : []),
      ...(r.updated.length ? ['**Updated**', ...r.updated.map((x) => `- ${line(x.reader)}: ${x.what.join(', ')}`), ''] : []),
      `${r.kept} unchanged${r.unanswered.length ? `, ${r.unanswered.length} not answered by X (left as they are)` : ''}.`,
      ...(r.noPicture.length ? ['', '**No picture yet** (initials until the next run)', ...r.noPicture.map((x) => `- ${line(x.reader)}: ${x.why}`)] : []),
      '',
      'Merges itself once `validate` passes.',
    ].join('\n'),
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const at = process.argv.indexOf('--summary');
  const summary = at > 0 ? process.argv[at + 1] : null;
  const dataDir = findDataDir();
  const any = loadDebates(dataDir).some((d) => {
    try {
      return readdirSync(join(dataDir, 'debates', d.slug, 'readers')).length > 0;
    } catch {
      return false;
    }
  });
  if (!any) {
    console.log('No readers on file.');
  } else {
    const token = process.env.X_BEARER_TOKEN;
    const r = await recheckAll(dataDir, fetch, 1000, new Date(), token ? (h) => fetchXAvatar(h, token) : null);
    console.log(`${r.removed.length} removed, ${r.updated.length} updated, ${r.kept} unchanged, ${r.unanswered.length} unanswered`);
    for (const x of r.noPicture) console.warn(`::warning::No picture for ${x.reader.handle}: ${x.why}`);
    const missing = loadDebates(dataDir).filter((d) => d.public_sentiment).flatMap((d) => loadDebateReaders(d.slug, dataDir)).filter((x) => !x.avatar).length;
    if (!token && missing) console.warn(`::warning::${missing} readers have no picture, and X_BEARER_TOKEN is not set to fetch them.`);
    if (summary && (r.removed.length || r.updated.length)) writeFileSync(summary, recheckSummary(r));
  }
}
