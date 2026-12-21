/**
 * npm run site-exports -- [--optional]
 *
 * Build-time facts for the site, written to data/generated/ (not committed),
 * next to freshness.json. The site never queries Postgres; it reads these.
 *
 * - spec-history/<n>.json for every BIP folder: the spec file's changes on
 *   bitcoin/bips master (from git), each typed "says" (what the BIP says),
 *   "edit" or "process", plus the changelog's dated versions. A change is
 *   typed by its pull request's labels when the archive has them (Proposed
 *   BIP modification → says, Fixups → edit, Process → process...), else
 *   from the diff: header only → process, a changelog entry → says, other
 *   body changes → edit. `flag` marks a "says" change with no changelog
 *   entry.
 * - github-prs.json: state, opened and merged dates of every GitHub pull
 *   request a claim links to (subject.url, change.url, source.url), from the
 *   archive. Needs DATABASE_URL.
 *
 * - ideas-activity.json: for every idea and debate, its threads' posts and
 *   people (all time, last 7 and 30 days) and last post, from the archive.
 *   Needs DATABASE_URL.
 *
 * --optional: a missing bips clone or database skips that export with a
 * note instead of failing (as predev and prebuild run it).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { findDataDir, loadAll, loadDebates, loadIdeas } from '@bipwatch/data';
import { changelogEntries } from './bips/changelog.ts';
import { bipsRepoDir, git, showFile, updateBipsRepo } from './bips/git.ts';
import { specHistory, type SpecChange } from './bips/history.ts';
import { connect } from './db.ts';
import { weekData } from './week.ts';
import { chainExport } from './chain.ts';

export type ChangeType = 'says' | 'edit' | 'process';

const SAYS = ['Proposed BIP modification', 'BIP Update by Owner', 'New BIP', 'Bug fix'];
const EDIT = ['Fixups', 'Typo-to-be-collected', 'Link fix', 'Tests'];
const PROCESS = ['Metadata Update', 'Process', 'CI'];

/** A change's type: from its PR labels when known, else from its diff. */
export function changeType(
  c: SpecChange,
  labels: string[] | undefined,
  first: boolean,
  /** Date of the spec's first changelog version, if it has one. */
  changelogSince?: string,
): { type: ChangeType; by: 'labels' | 'diff'; flag: boolean } {
  // An unlabelled PR says nothing about the change; read the diff instead.
  if (!labels?.length) labels = undefined;
  const has = (set: string[]) => labels?.some((l) => set.includes(l));
  let type: ChangeType;
  let by: 'labels' | 'diff' = 'labels';
  if (first) type = 'says';
  // Labels are coarse: a few changed lines under a "says" label are an edit.
  else if (labels && has(SAYS)) type = c.bodyLines > 4 || c.changelog ? 'says' : 'edit';
  else if (labels && has(EDIT)) type = 'edit';
  else if (labels && has(PROCESS)) type = 'process';
  else {
    by = 'diff';
    type = c.changelog ? 'says' : c.body ? 'edit' : 'process';
  }
  // A missing changelog entry only counts once the spec keeps a changelog.
  const keepsLog = !!changelogSince && c.date >= changelogSince;
  return { type, by, flag: !first && keepsLog && type === 'says' && c.body && !c.changelog };
}

const PR_URL = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/(\d+)/;

async function main() {
  const { values } = parseArgs({ options: { optional: { type: 'boolean', default: false } } });
  const dataDir = findDataDir();
  const out = join(dataDir, 'generated');
  mkdirSync(join(out, 'spec-history'), { recursive: true });
  const bundles = loadAll(dataDir);

  let db = process.env.DATABASE_URL ? connect() : null;
  // With --optional, a database that does not answer (or refuses, say over its
  // monthly transfer) counts as none: the archive exports keep their last files.
  if (db && values.optional) {
    const answer = await Promise.race([
      db.query('SELECT 1').then(() => null, (e: Error) => e.message.split('\n')[0]),
      new Promise<string>((r) => setTimeout(() => r('no answer within 20 s'), 20_000).unref()),
    ]);
    if (answer) {
      console.log(`site-exports: database unavailable (${answer}); keeping the existing archive exports.`);
      await db.end().catch(() => {});
      db = null;
    }
  }
  if (!db) console.log('site-exports: no database, so no new PR labels or states.');

  // PR records from the archive, newest stored version per PR.
  const prRecords = async (ids: string[]) => {
    if (!db || !ids.length)
      return new Map<string, { state: string; created_at: string; merged_at: string | null; labels: string[]; reviews?: { author: string | null; state: string; submitted_at: string }[] }>();
    const { rows } = await db.query<{ external_id: string; body: string }>(
      // Only the fields used here: the stored record also has the description
      // and every review's text, and this runs on every build.
      `SELECT external_id, jsonb_build_object('state', b->'state', 'created_at', b->'created_at', 'merged_at', b->'merged_at', 'labels', b->'labels',
              'reviews', (SELECT coalesce(jsonb_agg(jsonb_build_object('author', v->'author', 'state', v->'state', 'submitted_at', v->'submitted_at') ORDER BY i), '[]'::jsonb)
                            FROM jsonb_array_elements(CASE WHEN jsonb_typeof(b->'reviews') = 'array' THEN b->'reviews' ELSE '[]'::jsonb END) WITH ORDINALITY AS r(v, i)))::text AS body
         FROM (SELECT DISTINCT ON (external_id) external_id, body::jsonb AS b FROM raw_items
                WHERE source = 'github' AND external_id = ANY($1) ORDER BY external_id, id DESC) x`,
      [ids],
    );
    return new Map(rows.map((r) => [r.external_id, JSON.parse(r.body)]));
  };

  // Spec history.
  const bipsDir = bipsRepoDir();
  if (!existsSync(join(bipsDir, '.git')) && !existsSync(join(bipsDir, 'HEAD'))) {
    const why = `no bitcoin/bips clone at ${bipsDir}`;
    if (!values.optional) throw new Error(why);
    console.log(`site-exports: ${why}, so no spec history.`);
  } else {
    // Fetch first: everything below reads origin/master, and a clone left
    // unfetched made the homepage report no status changes and 0 commits for
    // a week with five. Offline, carry on with what the clone has, and say so.
    try {
      await updateBipsRepo(bipsDir);
    } catch (e) {
      const tip = (await git(bipsDir, 'log', '-1', '--format=%cs', 'origin/master').catch(() => '?')).trim();
      console.log(`site-exports: could not fetch bitcoin/bips (${(e as Error).message.split('\n')[0]}); using the clone as of ${tip}.`);
    }
    for (const { bip } of bundles) {
      const text = await showFile(bipsDir, 'origin/master', bip.spec.path);
      if (!text) continue;
      const history = await specHistory(bipsDir, 'origin/master', bip.spec.path, text);
      const prs = await prRecords([...new Set(history.flatMap((c) => (c.pr ? [`bitcoin/bips#${c.pr}`] : [])))]);
      const file = join(out, 'spec-history', `${bip.number}.json`);
      // No database: the labels this file had last time (a build after a
      // merge reuses the last scheduled build's files).
      const before = new Map<number, string[]>();
      if (!db && existsSync(file))
        for (const c of (JSON.parse(readFileSync(file, 'utf8')) as { changes: { pr?: number; labels?: string[] }[] }).changes)
          if (c.pr && c.labels) before.set(c.pr, c.labels);
      const versions = changelogEntries(text);
      const changes = history.map((c, i) => {
        const labels = c.pr ? (prs.get(`bitcoin/bips#${c.pr}`)?.labels ?? before.get(c.pr)) : undefined;
        return { ...c, ...changeType(c, labels, i === 0, versions[0]?.date), ...(labels ? { labels } : {}) };
      });
      writeFileSync(
        file,
        `${JSON.stringify({ bip: bip.number, path: bip.spec.path, versions, changes }, null, 1)}\n`,
      );
    }
    console.log(`site-exports: spec history for ${bundles.length} BIPs.`);
  }

  // PR states for every pull request a claim links to.
  if (db) {
    const urls = new Set<string>();
    for (const { claims } of bundles)
      for (const c of claims)
        for (const u of [c.subject?.url, c.change?.url, c.source.url]) {
          const m = u?.match(PR_URL);
          if (m) urls.add(`${m[1]}#${m[2]}`);
        }
    const recs = await prRecords([...urls]);
    const prs = Object.fromEntries(
      [...recs].map(([id, r]) => {
        const [repo, n] = id.split('#');
        const reviews = (r.reviews ?? []).map((v: { author: string | null; state: string; submitted_at: string }) => ({ by: v.author, state: v.state.toLowerCase(), date: v.submitted_at.slice(0, 10) }));
        return [`https://github.com/${repo}/pull/${n}`, { state: r.state.toLowerCase(), opened: r.created_at.slice(0, 10), merged: r.merged_at?.slice(0, 10) ?? null, reviews }];
      }),
    );
    writeFileSync(join(out, 'github-prs.json'), `${JSON.stringify({ generated_at: new Date().toISOString(), prs }, null, 1)}\n`);
    console.log(`site-exports: ${recs.size} of ${urls.size} linked pull requests are in the archive.`);

    // The homepage's week (needs the archive and the bips clone).
    if (existsSync(join(bipsDir, '.git')) || existsSync(join(bipsDir, 'HEAD'))) {
      const week = await weekData(db, bipsDir, new Date(), bundles.filter((b) => b.bip.bipwatch.tracked).map((b) => b.bip.number));
      writeFileSync(join(out, 'week.json'), `${JSON.stringify(week, null, 1)}\n`);
      console.log(`site-exports: week ${week.from} to ${week.to}: ${week.merged.length} merged, ${week.drafts.length} drafts, ${week.discussion.posts} posts.`);
    }
    // Activity of each idea's and debate's threads, for /ideas/.
    const groups = [
      ...loadIdeas(dataDir).map((i) => ({ kind: 'ideas' as const, key: i.slug, urls: i.threads })),
      ...loadDebates(dataDir).map((d) => ({ kind: 'debates' as const, key: d.slug, urls: d.threads ?? [] })),
    ];
    const activity = { generated_at: new Date().toISOString(), ideas: {} as Record<string, unknown>, debates: {} as Record<string, unknown> };
    for (const g of groups) {
      if (!g.urls.length) continue;
      const { rows } = await db.query(
        `WITH th AS (SELECT DISTINCT source, thread_key FROM documents WHERE url = ANY($1::text[]) AND thread_key IS NOT NULL)
         SELECT count(*)::int AS posts, count(DISTINCT d.author)::int AS people,
                count(DISTINCT d.author) FILTER (WHERE d.posted_at > now() - interval '7 days')::int AS people_7d,
                count(DISTINCT d.author) FILTER (WHERE d.posted_at > now() - interval '30 days')::int AS people_30d,
                count(*) FILTER (WHERE d.posted_at > now() - interval '30 days')::int AS posts_30d,
                max(d.posted_at) AS last
           FROM documents d JOIN th USING (source, thread_key)`,
        [g.urls],
      );
      const r = rows[0];
      if (r?.posts) activity[g.kind][g.key] = { posts: r.posts, people: r.people, people_7d: r.people_7d, people_30d: r.people_30d, posts_30d: r.posts_30d, last: new Date(r.last).toISOString().slice(0, 10) };
    }
    writeFileSync(join(out, 'ideas-activity.json'), `${JSON.stringify(activity, null, 1)}\n`);

    // Everyone with a post in the archive from before each debate started.
    // The whole list, not only the people with a position, so a position
    // added after this export is still judged right in a build that reuses it.
    const known: Record<string, string[]> = {};
    for (const d of loadDebates(dataDir)) {
      const { rows } = await db.query<{ a: string }>(
        'SELECT DISTINCT lower(trim(author)) AS a FROM documents WHERE author IS NOT NULL AND posted_at < $1::date ORDER BY 1',
        [d.started],
      );
      known[d.slug] = rows.map((r) => r.a);
      console.log(`site-exports: ${rows.length} authors before ${d.slug} started on ${d.started}.`);
    }
    writeFileSync(join(out, 'known-before.json'), `${JSON.stringify({ generated_at: new Date().toISOString(), debates: known })}\n`);
    console.log(`site-exports: activity for ${Object.keys(activity.ideas).length} ideas and ${Object.keys(activity.debates).length} debates.`);

    // The current difficulty period, for the consensus views (none until the chain workflow has run).
    try {
      const chain = await chainExport(db);
      if (chain) {
        writeFileSync(join(out, 'chain-period.json'), `${JSON.stringify(chain)}\n`);
        console.log(`site-exports: chain period ${chain.period.index}, ${chain.period.mined} blocks to ${chain.period.tip_height}.`);
      }
    } catch (e) {
      console.log(`site-exports: no chain period (${(e as Error).message}).`);
    }
    await db.end();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await main().catch((e) => {
    console.error(`site-exports: ${(e as Error).message}`);
    process.exit(1);
  });
}
