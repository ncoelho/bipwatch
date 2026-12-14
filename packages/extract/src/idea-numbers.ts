/**
 * Graduation (docs/plans/ideas.md, step 4): an idea leaves /ideas/ when its
 * proposal gets a BIP number, not when a pull request opens. Code only, no
 * model:
 *
 * 1. Its bitcoin/bips pull request is one whose first post links one of the
 *    idea's threads, or one linked from the idea's threads that opened on or
 *    after the idea's date and whose title shares a distinctive word with the
 *    idea's name (so a link to an unrelated BIP 360 edit does not count).
 * 2. The number comes from the pull request's title ("BIP362: ..."), a BIP
 *    editor's comment ("I'm assigning BIP332", "Assigned 395."), or a bips
 *    commit that cites the pull request. A number whose BIP was assigned
 *    before the pull request opened is an edit to an older BIP, not this one.
 *
 * Called by `npm run ideas` before it screens new threads.
 */
import type { Idea } from '@bipwatch/data';

export interface PullRequest {
  number: number;
  title: string;
  author: string;
  opened: string;
  url: string;
}

export interface PrPost {
  author: string;
  date: string;
  url: string;
  body: string;
}

export interface Commit {
  title: string;
  date: string;
  url: string;
}

export interface Found {
  bips_pr?: NonNullable<Idea['bips_pr']>;
  numbered?: NonNullable<Idea['numbered']>;
}

// Words that say nothing about which proposal a title is about.
const COMMON = new Set(
  'bip bips draft pre proposal proposals bitcoin output outputs script scripts type types address addresses key keys new for the and with from into using via over add adds update spec specification signature signatures transaction transactions wallet wallets protocol format based support'.split(' '),
);

/** The words of a name or title that tell proposals apart. */
export function words(s: string): Set<string> {
  return new Set(
    s
      .toLowerCase()
      .replace(/\bbip[- ]?\d+\b/g, ' ')
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 4 && !COMMON.has(w)),
  );
}

export const sharesName = (name: string, title: string) => {
  const a = words(name);
  return [...words(title)].some((w) => a.has(w));
};

const TITLE_RE = /^\s*BIP[- ]?0*(\d{1,4})\b/i;
// "I'm assigning BIP332 to this proposal", "Assigned 362.", "assigned BIP 454"
const ASSIGN_RE = /\bassign(?:ing|ed)\s+(?:it\s+|this\s+)?(?:the\s+number\s+)?(?:BIP[- ]?)?0*(\d{2,4})\b/i;

/**
 * The number a pull request was given, with where that is written, or null.
 * `assigned` gives the assignment date of BIPs on file, to reject numbers of
 * older BIPs the pull request only edits.
 */
export function numberOf(
  pr: PullRequest,
  posts: PrPost[],
  commits: Commit[],
  assigned: Map<number, string | undefined>,
): NonNullable<Idea['numbered']> | null {
  const ok = (n: number) => {
    const when = assigned.get(n);
    return !when || when >= pr.opened;
  };
  for (const p of posts) {
    if (p.author === pr.author) continue;
    // Skip quoted lines, so a reply that quotes "assigned BIP454" is not an assignment.
    const own = p.body
      .split('\n')
      .filter((l) => !l.trimStart().startsWith('>'))
      .join('\n');
    const m = own.match(ASSIGN_RE);
    if (m && ok(Number(m[1]))) return { bip: Number(m[1]), url: p.url, date: p.date };
  }
  for (const c of commits) {
    const m = c.title.match(TITLE_RE);
    if (m && ok(Number(m[1]))) return { bip: Number(m[1]), url: c.url, date: c.date };
  }
  const m = pr.title.match(TITLE_RE);
  if (m && ok(Number(m[1]))) return { bip: Number(m[1]), url: pr.url, date: pr.opened };
  return null;
}

/**
 * Picks the idea's pull request among the candidates and its number.
 * `linking` are pull requests whose first post links an idea thread; `linked`
 * are pull requests the idea's threads link to.
 */
export function graduate(
  idea: Pick<Idea, 'name' | 'date'>,
  linking: PullRequest[],
  linked: PullRequest[],
  details: (pr: PullRequest) => { posts: PrPost[]; commits: Commit[] },
  assigned: Map<number, string | undefined>,
): Found {
  const prs = new Map<number, PullRequest>();
  for (const p of linking) prs.set(p.number, p);
  for (const p of linked) if (p.opened >= idea.date && sharesName(idea.name, p.title)) prs.set(p.number, p);
  if (!prs.size) return {};
  const sorted = [...prs.values()].sort((a, b) => b.opened.localeCompare(a.opened));
  for (const pr of sorted) {
    const { posts, commits } = details(pr);
    const n = numberOf(pr, posts, commits, assigned);
    if (n) return { bips_pr: { number: pr.number, url: pr.url }, numbered: n };
  }
  return { bips_pr: { number: sorted[0]!.number, url: sorted[0]!.url } };
}

/** Applies what was found to an idea; returns the idea unchanged when nothing is new. */
export function applyFound(i: Idea, f: Found): Idea {
  if (!f.bips_pr) return i;
  // provenance stays last in the file.
  const { provenance, ...rest } = i;
  const stage = f.numbered ? 'numbered' : i.stage === 'proposed' ? 'drafting' : i.stage;
  return { ...rest, stage, bips_pr: f.bips_pr, ...(f.numbered ? { numbered: f.numbered } : {}), provenance };
}

// The patterns that find a link to a thread: a Delving topic by its id (the
// slug in a link can differ), a mailing-list post by its message id.
export function threadPatterns(urls: string[]): string[] {
  return urls.flatMap((u) => {
    const d = u.match(/delvingbitcoin\.org\/t\/[^/]+\/(\d+)/);
    if (d) return [`delvingbitcoin\\.org/t/[^/ )\\]]+/${d[1]}\\M`];
    const g = u.match(/\/([^/]+@[^/]+?)\/?$/);
    return g ? [g[1]!.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')] : [];
  });
}

interface Db {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
}

const PR_SQL = `SELECT (r.meta->>'number')::int AS number, coalesce(d.title, '') AS title, coalesce(d.author, '') AS author,
       to_char(d.posted_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS opened, d.url
  FROM documents d JOIN raw_items r ON r.id = d.raw_item_id
 WHERE d.source = 'github' AND d.thread_key ~ '^bitcoin/bips#' AND r.meta->>'kind' = 'pr'`;

/** For each idea, its bitcoin/bips pull request and number, from the archive. */
export async function findNumbers(db: Db, ideas: Idea[], assigned: Map<number, string | undefined>): Promise<Map<string, Found>> {
  const out = new Map<string, Found>();
  for (const i of ideas) {
    const pats = threadPatterns(i.threads);
    const { rows: linking } = pats.length ? await db.query<PullRequest>(`${PR_SQL} AND d.body_text ~ ANY($1::text[])`, [pats]) : { rows: [] };
    const { rows: linked } = await db.query<PullRequest>(
      `${PR_SQL} AND d.thread_key IN (
         SELECT 'bitcoin/bips#' || (regexp_matches(x.body_text, 'github\\.com/bitcoin/bips/pull/([0-9]+)', 'g'))[1]
           FROM documents x JOIN (SELECT DISTINCT source, thread_key FROM documents WHERE url = ANY($1::text[])) th
             ON th.source = x.source AND th.thread_key = x.thread_key)`,
      [i.threads],
    );
    if (!linking.length && !linked.length) continue;
    const details = new Map<number, { posts: PrPost[]; commits: Commit[] }>();
    for (const pr of [...linking, ...linked]) {
      if (details.has(pr.number)) continue;
      const { rows: posts } = await db.query<PrPost>(
        `SELECT coalesce(author, '') AS author, to_char(posted_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS date, url, body_text AS body
           FROM documents WHERE source = 'github' AND thread_key = $1 AND body_text ~* 'assign' ORDER BY posted_at`,
        [`bitcoin/bips#${pr.number}`],
      );
      const { rows: commits } = await db.query<Commit>(
        `SELECT title, to_char(posted_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS date, url
           FROM documents WHERE source = 'bips-repo' AND title ~ $1 ORDER BY posted_at`,
        [`\\(#${pr.number}\\)`],
      );
      details.set(pr.number, { posts, commits });
    }
    const f = graduate(i, linking, linked, (pr) => details.get(pr.number)!, assigned);
    if (f.bips_pr) out.set(i.slug, f);
  }
  return out;
}
