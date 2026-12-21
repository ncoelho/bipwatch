import type pg from 'pg';
import type { WeekData } from '@bipwatch/data';
import { git } from './bips/git.ts';

/**
 * The homepage's week (page templates spec, homepage): what changed in the
 * BIP repo and what moved in discussion in the 7 days up to `to`. Status
 * changes and commit counts come from the bitcoin/bips git history; pull
 * requests, drafts, posts and threads from the archive. Code only.
 */

const BIP_FILE = /bip-(\d{4})\.(?:mediawiki|md)/;
const DRAFT_TITLE = /\b(BIP proposal|new BIP|BIP draft|draft BIP)\b/i;
/** How many drafts the homepage lists, newest first, whatever the week. */
const LATEST_DRAFTS = 6;
/** How many recent merges and status changes the export keeps, whatever the week. */
const LATEST_REPO = 12;
const day = (d: Date | string) => new Date(d).toISOString().slice(0, 10);
/** A spec file at the top of the repo: bip-0352.mediawiki, or a draft's bip-XXXX.md. */
const SPEC_FILE = /^bip-([^/]+)\.(?:mediawiki|md)$/;

/**
 * Whether a pull request proposes a new BIP by its files: it adds a top-level
 * spec file under a placeholder name (bip-XXXX.md) or under a number the repo
 * has no spec for yet. Maintainers add the "New BIP" label by hand, often
 * days later; this catches the pull request from the day it opens. Renaming
 * an existing BIP's file (.mediawiki to .md) keeps its number, so it is not new.
 */
export function addsNewBip(files: string[], existing: Set<number>): boolean {
  return (files ?? []).some((f) => {
    const name = f.match(SPEC_FILE)?.[1];
    if (!name) return false;
    return /^\d+$/.test(name) ? !existing.has(Number(name)) : true;
  });
}

export async function weekData(db: pg.Pool, bipsDir: string, to = new Date(), tracked: number[] = []): Promise<WeekData> {
  const start = new Date(to.getTime() - 7 * 86_400_000);
  const since = start.toISOString();

  // Status changes across every spec file, newest first.
  const log = await git(bipsDir, 'log', '-p', '-U0', '--first-parent', '-G^ *Status:', '-n', '60', '--format=\u0001%H %cI', 'origin/master', '--', 'bip-*.mediawiki', 'bip-*.md');
  const changes: WeekData['status_changes'] = [];
  for (const chunk of log.split('\u0001').slice(1)) {
    const [head] = chunk.split('\n');
    const [sha, date] = head.split(' ');
    let bip = 0;
    let added = false;
    let was: string | undefined;
    for (const line of chunk.split('\n')) {
      const f = line.match(/^diff --git a\/(\S+)/)?.[1].match(BIP_FILE);
      if (f) {
        bip = Number(f[1]);
        added = false;
        was = undefined;
      }
      // A new spec file sets its first status; that is not a change.
      if (line.startsWith('new file mode')) added = true;
      // With -U0 the removed line comes just before the added one.
      const old = line.match(/^-\s*Status:\s*(.+?)\s*$/);
      if (old) was = old[1];
      const s = line.match(/^\+\s*Status:\s*(.+?)\s*$/);
      if (s && bip && !added) changes.push({ bip, ...(was ? { from: was } : {}), status: s[1], date: day(date), sha });
    }
  }
  // The BIP 2 to BIP 3 rename changed every file in one commit; skip bulk changes.
  const perCommit = new Map<string, number>();
  for (const c of changes) perCommit.set(c.sha, (perCommit.get(c.sha) ?? 0) + 1);
  const real = changes.filter((c) => (perCommit.get(c.sha) ?? 0) <= 3);
  const inWeek = real.filter((c) => c.date >= day(start));
  const last = inWeek.length ? null : real[0] ? { bip: real[0].bip, status: real[0].status, date: real[0].date } : null;
  const commits = Number((await git(bipsDir, 'rev-list', '--count', '--no-merges', `--since=${since}`, 'origin/master')).trim());

  // Latest stored version of every bitcoin/bips pull request.
  const { rows: prs } = await db.query<{ b: { number: number; title: string; url: string; state: string; created_at: string; merged_at: string | null; labels: string[]; files: string[] } }>(
    // Only the fields used here: the stored record also has the description and
    // every review, about five times the size, and this runs on every build.
    `SELECT jsonb_build_object('number', b->'number', 'title', b->'title', 'url', b->'url', 'state', b->'state',
              'created_at', b->'created_at', 'merged_at', b->'merged_at', 'labels', b->'labels', 'files', b->'files') AS b
       FROM (SELECT DISTINCT ON (external_id) body::jsonb AS b FROM raw_items
              WHERE source = 'github' AND external_id ~ '^bitcoin/bips#[0-9]+$' ORDER BY external_id, id DESC) x
      WHERE b->>'kind' = 'pr'`,
  );
  const bipsOf = (p: { title: string; files: string[] }) => [
    ...new Set([...(p.files ?? []).flatMap((f) => f.match(BIP_FILE)?.[1] ?? []).map(Number), ...[...p.title.matchAll(/BIP[ -]?0*(\d{1,4})\b/gi)].map((m) => Number(m[1]))]),
  ].sort((a, b) => a - b);
  const merged = prs
    .filter(({ b }) => b.merged_at && b.merged_at >= since)
    .map(({ b }) => ({ number: b.number, title: b.title, url: b.url, date: day(b.merged_at!), labels: b.labels ?? [], bips: bipsOf(b) }))
    .sort((x, y) => x.date.localeCompare(y.date));
  // The latest merges and status changes whatever the week, for a homepage
  // column that a quiet week would otherwise leave nearly empty.
  const latestMerged = prs
    .filter(({ b }) => b.merged_at)
    .sort((x, y) => y.b.merged_at!.localeCompare(x.b.merged_at!))
    .slice(0, LATEST_REPO)
    .map(({ b }) => ({ number: b.number, title: b.title, url: b.url, date: day(b.merged_at!), labels: b.labels ?? [], bips: bipsOf(b) }));
  // Every BIP number with a spec file on master, for addsNewBip.
  const existing = new Set(
    (await git(bipsDir, 'ls-tree', '--name-only', 'origin/master'))
      .split('\n')
      .flatMap((f) => f.match(BIP_FILE)?.[1] ?? [])
      .map(Number),
  );
  const isNew = (b: { labels: string[]; files: string[] }) => (b.labels ?? []).includes('New BIP') || addsNewBip(b.files, existing);
  const newPrs = prs.filter(({ b }) => isNew(b) && b.created_at >= since).map(({ b }) => b);
  const open = prs.filter(({ b }) => b.state === 'OPEN').map(({ b }) => b);
  const ages = open.map((b) => (to.getTime() - Date.parse(b.created_at)) / 86_400_000).sort((x, y) => x - y);
  const median = ages.length ? Math.round(ages.length % 2 ? ages[(ages.length - 1) / 2] : (ages[ages.length / 2 - 1] + ages[ages.length / 2]) / 2) : 0;
  const opened = prs.filter(({ b }) => !isNew(b) && b.created_at >= since).map(({ b }) => b);

  // Discussion: posts in the window, by thread.
  const { rows: threads } = await db.query<{ source: string; thread_key: string; title: string | null; url: string; posts: number; times: Date[]; last: Date; first: Date; bips: number[] }>(
    `SELECT d.source, d.thread_key,
            (SELECT t.title FROM documents t WHERE t.source = d.source AND t.thread_key = d.thread_key AND t.title IS NOT NULL ORDER BY t.posted_at NULLS LAST, t.id LIMIT 1) AS title,
            (SELECT t.url FROM documents t WHERE t.source = d.source AND t.thread_key = d.thread_key ORDER BY t.posted_at NULLS LAST, t.id LIMIT 1) AS url,
            count(*)::int AS posts, array_agg(d.posted_at) AS times, max(d.posted_at) AS last,
            (SELECT min(t.posted_at) FROM documents t WHERE t.source = d.source AND t.thread_key = d.thread_key) AS first,
            coalesce((SELECT array_agg(DISTINCT m.bip ORDER BY m.bip) FROM bip_mentions m JOIN documents t ON t.id = m.document_id
                       WHERE t.source = d.source AND t.thread_key = d.thread_key), '{}') AS bips
       FROM documents d
      WHERE d.posted_at >= $1 AND d.source IN ('delving', 'mailing-list', 'github')
      GROUP BY d.source, d.thread_key`,
    [since],
  );
  const SOURCE = { delving: 'Delving Bitcoin', 'mailing-list': 'bitcoin-dev', github: 'GitHub' } as Record<string, string>;
  // New BIPs proposed: "New BIP" pull requests and list or forum threads whose
  // title proposes one. One draft proposed in several places is one entry,
  // oldest venue first. A pull request closed without merging (withdrawn, or
  // closed as premature) is no longer a draft, and neither is a thread with
  // the same title.
  type DraftThread = { source: string; title: string | null; url: string; first: Date };
  const draftsOf = (prList: typeof prs[number]['b'][], threadList: DraftThread[]) => {
    const prTitle = (t: string) => t.replace(/^(New BIP|BIP drafts?|BIP proposals?):\s*/i, '');
    const key = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 40);
    const shut = (b: (typeof prList)[number]) => b.state === 'CLOSED' && !b.merged_at;
    const shutKeys = new Set(prList.filter(shut).map((b) => key(prTitle(b.title))));
    const list = [
      ...prList.filter((b) => !shut(b)).map((b) => ({ title: prTitle(b.title), url: b.url, date: day(b.created_at), where: `bitcoin/bips #${b.number}` })),
      ...threadList.map((t) => ({ title: (t.title ?? '').replace(/^\[?(BIP proposals?|BIP drafts?)\]?:?\s*/i, ''), url: t.url, date: day(t.first), where: SOURCE[t.source] })),
    ]
      .filter((d) => !shutKeys.has(key(d.title)))
      .sort((x, y) => x.date.localeCompare(y.date));
    const byTitle = new Map<string, (typeof list)[number]>();
    for (const d of list) {
      const seen = byTitle.get(key(d.title));
      if (seen) seen.where = `${seen.where} · ${d.where}`;
      else byTitle.set(key(d.title), { ...d });
    }
    return [...byTitle.values()].sort((x, y) => y.date.localeCompare(x.date));
  };
  const drafts = draftsOf(
    newPrs,
    threads.filter((t) => t.source !== 'github' && t.first >= new Date(since) && DRAFT_TITLE.test(t.title ?? '')),
  );
  // The latest drafts whenever they were proposed, for a homepage column that
  // a quiet week would otherwise leave nearly empty.
  const { rows: draftThreads } = await db.query<DraftThread>(
    `SELECT source, title, url, first FROM (
       SELECT DISTINCT ON (source, thread_key) source, title, url, posted_at AS first
         FROM documents
        WHERE source IN ('delving', 'mailing-list') AND title IS NOT NULL AND url IS NOT NULL AND posted_at IS NOT NULL
        ORDER BY source, thread_key, posted_at, id) x
      WHERE title ~* $1
      ORDER BY first DESC LIMIT 40`,
    ['\\m(BIP proposal|new BIP|BIP draft|draft BIP)\\M'],
  );
  const latestDrafts = draftsOf(prs.filter(({ b }) => isNew(b)).map(({ b }) => b), draftThreads).slice(0, LATEST_DRAFTS);
  // A thread is about the BIPs its title names; else the ones its posts mention.
  const titleBips = (t: string) => [...new Set([...t.matchAll(/\bBIP[ -]?0*(\d{1,4})\b/gi)].map((m) => Number(m[1])))];
  // Posts per day across the window, oldest day first, for the homepage's small chart.
  const perDay = (times: Date[]) => {
    const n = Array<number>(7).fill(0);
    for (const t of times) n[Math.min(6, Math.max(0, Math.floor((t.getTime() - start.getTime()) / 86_400_000)))]++;
    return n;
  };
  const top = threads
    .filter((t) => t.title)
    .sort((x, y) => y.posts - x.posts || y.last.getTime() - x.last.getTime())
    .slice(0, 6);
  // How many of each hot thread's posts in the window mention each BIP, so the
  // lead job can tell the BIP a thread is about from ones cited in passing.
  const { rows: counts } = top.length
    ? await db.query<{ source: string; thread_key: string; bip: number; posts: number }>(
        `SELECT d.source, d.thread_key, m.bip, count(DISTINCT d.id)::int AS posts
           FROM documents d JOIN bip_mentions m ON m.document_id = d.id
          WHERE d.posted_at >= $1 AND (d.source, d.thread_key) IN (SELECT * FROM unnest($2::text[], $3::text[]))
          GROUP BY d.source, d.thread_key, m.bip`,
        [since, top.map((t) => t.source), top.map((t) => t.thread_key)],
      )
    : { rows: [] };
  const mentionsOf = (t: (typeof top)[number]) =>
    Object.fromEntries(counts.filter((c) => c.source === t.source && c.thread_key === t.thread_key).sort((a, b) => b.posts - a.posts || a.bip - b.bip).map((c) => [String(c.bip), c.posts]));
  const hot = top.map((t) => ({
    title: t.title!,
    url: t.url,
    source: SOURCE[t.source],
    posts: t.posts,
    days: perDay(t.times),
    bips: titleBips(t.title!).length ? titleBips(t.title!) : t.bips,
    mentions: mentionsOf(t),
  }));

  // How much each tracked BIP is being discussed: posts and people in the last
  // 7 and 30 days, posts per day over the 7, and its busiest thread of the 7.
  // For the proposals page, which leads with the most active ones.
  const since30 = new Date(to.getTime() - 30 * 86_400_000).toISOString();
  const { rows: recent } = tracked.length
    ? await db.query<{ bip: number; author: string | null; posted_at: Date; source: string; thread_key: string; title: string | null; url: string | null }>(
        `SELECT DISTINCT ON (m.bip, d.id) m.bip, d.author, d.posted_at, d.source, d.thread_key,
                (SELECT t.title FROM documents t WHERE t.source = d.source AND t.thread_key = d.thread_key AND t.title IS NOT NULL ORDER BY t.posted_at NULLS LAST, t.id LIMIT 1) AS title,
                (SELECT t.url FROM documents t WHERE t.source = d.source AND t.thread_key = d.thread_key ORDER BY t.posted_at NULLS LAST, t.id LIMIT 1) AS url
           FROM bip_mentions m JOIN documents d ON d.id = m.document_id
          WHERE m.bip = ANY($1::int[]) AND d.posted_at >= $2 AND d.posted_at <= $3 AND d.source IN ('delving', 'mailing-list', 'github')`,
        [tracked, since30, to.toISOString()],
      )
    : { rows: [] };
  // A post counts for a BIP only when its thread is about it: a thread whose
  // title names BIPs is about those alone, so "bip360: ..." citing BIP 341 as
  // background does not count as talk about BIP 341.
  const aboutBip = (r: { bip: number; title: string | null }) => {
    const named = titleBips(r.title ?? '');
    return !named.length || named.includes(r.bip);
  };
  const activity: NonNullable<WeekData['activity']> = tracked.map((bip) => {
    const all = recent.filter((r) => r.bip === bip && aboutBip(r));
    const week = all.filter((r) => r.posted_at >= start);
    const threads = new Map<string, { title: string; url: string; source: string; posts: number }>();
    for (const r of week) {
      if (!r.title || !r.url) continue;
      const k = `${r.source} ${r.thread_key}`;
      const t = threads.get(k) ?? { title: r.title, url: r.url, source: SOURCE[r.source], posts: 0 };
      t.posts++;
      threads.set(k, t);
    }
    const top = [...threads.values()].sort((a, b) => b.posts - a.posts)[0] ?? null;
    const last = all.reduce<Date | null>((m, r) => (!m || r.posted_at > m ? r.posted_at : m), null);
    return {
      bip,
      posts7: week.length,
      people7: new Set(week.map((r) => r.author).filter(Boolean)).size,
      posts30: all.length,
      people30: new Set(all.map((r) => r.author).filter(Boolean)).size,
      days: perDay(week.map((r) => r.posted_at)),
      last: last ? day(last) : null,
      top,
    };
  });

  const feed: WeekData['feed'] = [
    ...merged.map((m) => ({ date: m.date, type: 'merged' as const, title: m.title, url: m.url, bips: m.bips })),
    ...drafts.map((d) => ({ date: d.date, type: 'draft' as const, title: d.title, url: d.url, bips: [] })),
    ...opened.map((b) => ({ date: day(b.created_at), type: 'opened' as const, title: b.title, url: b.url, bips: bipsOf(b) })),
    ...threads.filter((t) => t.title && t.source !== 'github').map((t) => ({ date: day(t.last), type: 'discussion' as const, title: `${t.title} (${t.posts} ${t.posts === 1 ? 'post' : 'posts'})`, url: t.url, bips: t.bips })),
  ].sort((x, y) => y.date.localeCompare(x.date));

  return {
    generated_at: to.toISOString(),
    from: day(start),
    to: day(to),
    status_changes: inWeek,
    last_status_change: last,
    commits,
    merged,
    drafts,
    latest_drafts: latestDrafts,
    latest_merged: latestMerged,
    latest_status_changes: real.slice(0, LATEST_REPO),
    open_drafts: prs.filter(({ b }) => isNew(b) && b.state === 'OPEN').length,
    discussion: { posts: threads.reduce((n, t) => n + t.posts, 0), threads: threads.length },
    waiting: { open: open.length, median_days: median },
    hot,
    activity,
    feed,
  };
}
