/**
 * Debate stances (docs/plans/ideas.md, step 2): for each post in a debate's
 * threads, does its author take a position on one of the debate's
 * approaches? Like the stance task on BIPs, but keyed by debate and approach.
 * The model reads one post at a time; code checks every quote against the
 * post, sets the author as subject, and writes one file per stance to
 * data/debates/<slug>/stances/. Runs are recorded in extract_runs as task
 * "debate-stance:<slug>" (bip 0), so the next run starts after the last post
 * this one finished.
 *
 *   npm run debate-stances -- ecc-break [--limit 50] [--budget 600000] [--dry-run] [--summary file.md] [--backfill <thread url>]
 *
 * A thread added to a debate's threads after its posts were archived may have
 * posts behind the cursor: --backfill (repeatable) reads every post of that
 * thread as well. A post already read gives the same stance ids, so files on
 * disk are kept, and the cursor never moves back.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { stringify } from 'yaml';
import { z } from 'zod';
import { findDataDir, loadDebateStances, loadDebates, noBacklink, noMentions, type Debate, type DebateStance } from '@bipwatch/data';
import type { ModelClient } from './model.ts';
import { canonical, namesNote, slug, SOURCE_LABEL, SOURCE_TYPE } from './task.ts';
import { STANCES } from './tasks/stance/index.ts';
import { plain } from './debate-quotes.ts';
import { billedTokens, type Usage } from './types.ts';

// v2 adds the rule against guessing anyone's gender; v3 tags which parts of
// an approach an objection is about. Each carries on from the last cursor.
export const VERSION = 3;
const CONTINUES_FROM = [1, 2];
export const MODEL = 'claude-opus-5-5';
const system = readFileSync(new URL(`./debate-stance/prompt.v${VERSION}.md`, import.meta.url), 'utf8');

export const DebateStanceOutput = z.object({
  stances: z.array(
    z.object({
      approach: z.string(),
      stance: z.enum(STANCES),
      condition: z.string().nullable(),
      parts: z.array(z.string()).nullable(),
      statement: z.string(),
      quote: z.string(),
    }),
  ),
});
export type DebateStanceOutput = z.infer<typeof DebateStanceOutput>;

/** One archived post in a debate's threads. */
export interface Post {
  id: number;
  source: 'delving' | 'mailing-list' | 'github';
  external_id: string;
  author: string | null;
  posted_at: Date | null;
  title: string | null;
  thread_title: string | null;
  body_text: string;
  url: string;
}

const MAX_POST_CHARS = 40_000;

export function userMessage(d: Debate, p: Post): string {
  return [
    `Debate: ${d.question}`,
    '',
    'Approaches (id: name, what it is):',
    ...d.approaches.flatMap((a) => [
      `- ${a.id}: ${a.name}. ${a.summary.replace(/\s+/g, ' ').trim()}${a.superseded_by ? ` Replaced by ${a.superseded_by.approach} on ${a.superseded_by.date}: a position on the authors' design from then on is about ${a.superseded_by.approach}, or whatever replaced that by the post's date; use ${a.id} only for a post about this earlier version.` : ''}`,
      ...(a.parts ?? []).map((p) => `  - part ${p.id}: ${p.text.replace(/\s+/g, ' ').trim()}`),
    ]),
    '',
    `Source: ${SOURCE_LABEL[p.source]}`,
    `Author: ${canonical(p.author ?? 'unknown')}`,
    ...[namesNote(p.author, p.body_text)].filter(Boolean),
    `Date: ${p.posted_at ? p.posted_at.toISOString().slice(0, 10) : 'unknown'}`,
    ...(p.thread_title ? [`Thread: ${p.thread_title}`] : []),
    '',
    '<post>',
    p.body_text,
    '</post>',
  ].join('\n');
}

const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : undefined);

/**
 * Turns model output into stance records, checking each: a known approach,
 * a quote found verbatim in the post (after the same normalisation as
 * debate-quotes), a condition when conditional, one stance per approach.
 * Returns the valid ones and the errors for the rest.
 */
export function toStances(
  out: DebateStanceOutput,
  d: Debate,
  p: Post,
  ctx: { today: string; modelId: string },
): { stances: DebateStance[]; errors: string[] } {
  const author = canonical(p.author ?? 'unknown');
  const ids = new Set(d.approaches.map((a) => a.id));
  const body = plain(p.body_text);
  const stances: DebateStance[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();
  const born = new Map(d.approaches.map((a) => [a.id, a.date]));
  for (const s of out.stances) {
    // A post from before an approach was proposed cannot be about it, even
    // when it argues for the same idea; dropped quietly, not retried.
    const posted = day(p.posted_at);
    if (posted && born.has(s.approach) && posted < born.get(s.approach)!) continue;
    const quote = s.quote.trim();
    const problems: string[] = [];
    if (!ids.has(s.approach)) problems.push(`approach "${s.approach}" is not one of ${[...ids].join(', ')}`);
    if (!quote) problems.push('quote is empty');
    else if (quote.length > 300) problems.push('quote is longer than 300 characters; pick a shorter exact span');
    else if (!body.includes(plain(quote))) problems.push(`quote "${quote.slice(0, 60)}" is not found verbatim in the post; copy an exact span`);
    if (s.stance === 'conditional' && !s.condition?.trim()) problems.push('a conditional stance needs a condition');
    if (seen.has(s.approach)) problems.push(`more than one stance on "${s.approach}"; keep the clearest`);
    const parts = partsFor(d, s.approach, s.stance, s.parts);
    if (typeof parts === 'string') problems.push(parts);
    if (problems.length) {
      errors.push(...problems);
      continue;
    }
    seen.add(s.approach);
    const hash = createHash('sha256').update(`${p.external_id}\0${s.approach}\0${quote}`).digest('hex').slice(0, 8);
    stances.push({
      id: `stance-${slug(author, 32)}-${hash}`,
      debate: d.slug,
      approach: s.approach,
      stance: s.stance,
      ...(s.stance === 'conditional' && s.condition ? { condition: s.condition.trim() } : {}),
      ...(Array.isArray(parts) ? { parts } : {}),
      statement: s.statement.trim(),
      subject: { name: author, type: 'person' },
      source: {
        url: p.url,
        type: SOURCE_TYPE[p.source],
        ...(p.title ?? p.thread_title ? { title: (p.title ?? p.thread_title)! } : {}),
        ...(day(p.posted_at) ? { date: day(p.posted_at)! } : {}),
        retrieved: ctx.today,
        quote,
        verified: true,
      },
      provenance: { extracted_by: `model:${ctx.modelId}`, extracted: ctx.today, reviewed_by: null },
    });
  }
  return { stances, errors };
}

/**
 * The --backfill thread URLs that belong to this debate, matched by thread
 * (any post of a thread names it). Throws on a URL in none of the debate's
 * threads when only one debate runs, so a typo does not pass silently.
 */
/** One key per thread: a Delving Bitcoin topic by its number, anything else without a trailing slash. */
const threadKey = (url: string) => {
  const delving = url.match(/delvingbitcoin\.org\/t\/(?:[^/]*[^/\d][^/]*\/)?(\d+)/); // a slug has a non-digit
  return delving ? `delving:${delving[1]}` : url.replace(/\/+$/, '');
};

export function backfillFor(d: Pick<Debate, 'slug' | 'threads'>, urls: string[], strict = false): string[] {
  const mine = new Map((d.threads ?? []).map((u) => [threadKey(u), u]));
  const out: string[] = [];
  for (const u of urls) {
    const hit = mine.get(threadKey(u));
    if (hit) out.push(hit);
    else if (strict) throw new Error(`debate-stances: --backfill ${u} is not one of the threads of ${d.slug}`);
  }
  return [...new Set(out)];
}

/**
 * The parts a stance names, checked: only nack and conditional stances on an
 * approach with parts carry them (an empty list is the whole approach).
 * Returns the list to store, undefined when none applies, or an error.
 */
export function partsFor(d: Debate, approach: string, stance: string, parts: string[] | null | undefined): string[] | undefined | string {
  const known = d.approaches.find((a) => a.id === approach)?.parts;
  if (!known?.length || (stance !== 'nack' && stance !== 'conditional')) return undefined;
  if (!parts) return `a ${stance} on "${approach}" needs parts: ids from ${known.map((p) => p.id).join(', ')}, or [] for the whole approach`;
  const bad = parts.filter((p) => !known.some((k) => k.id === p));
  if (bad.length) return `unknown parts ${bad.join(', ')} of "${approach}"; use ${known.map((p) => p.id).join(', ')}`;
  return [...new Set(parts)];
}

const add = (a: Usage, b: Usage): Usage => ({
  input_tokens: a.input_tokens + b.input_tokens,
  output_tokens: a.output_tokens + b.output_tokens,
  cache_read_tokens: (a.cache_read_tokens ?? 0) + (b.cache_read_tokens ?? 0),
  cache_write_tokens: (a.cache_write_tokens ?? 0) + (b.cache_write_tokens ?? 0),
});

export interface DebateRun {
  posts_seen: number;
  stances: DebateStance[];
  dropped: { post: string; errors: string[] }[];
  usage: Usage;
  stopped_by: 'done' | 'budget';
  last_post_id: number | null;
}

/**
 * One model call per post; if any stance fails its checks, one retry that
 * shows the model the errors, then what still fails is dropped. Stops before
 * a post once the budget (billed tokens) is used.
 */
export async function runDebate(opts: {
  debate: Debate;
  posts: Iterable<Post> | AsyncIterable<Post>;
  model: ModelClient;
  today: string;
  budget: number;
  /** Fingerprints (author, approach, quote) already on file, so a rerun adds nothing twice. */
  known: Set<string>;
}): Promise<DebateRun> {
  const run: DebateRun = { posts_seen: 0, stances: [], dropped: [], usage: { input_tokens: 0, output_tokens: 0 }, stopped_by: 'done', last_post_id: null };
  for await (const p of opts.posts) {
    if (billedTokens(run.usage) >= opts.budget) {
      run.stopped_by = 'budget';
      break;
    }
    run.posts_seen++;
    if (p.body_text.length > MAX_POST_CHARS || !p.body_text.trim()) {
      run.last_post_id = p.id;
      continue;
    }
    const messages: { role: 'user' | 'assistant'; content: string }[] = [{ role: 'user', content: userMessage(opts.debate, p) }];
    let result = await opts.model.run({ model: MODEL, effort: 'medium', system, messages, schema: DebateStanceOutput });
    run.usage = add(run.usage, result.usage);
    let checked = result.output ? toStances(result.output, opts.debate, p, { today: opts.today, modelId: result.model }) : { stances: [], errors: [] };
    if (result.output && checked.errors.length) {
      messages.push({ role: 'assistant', content: result.text }, { role: 'user', content: `Some stances failed checks:\n- ${checked.errors.join('\n- ')}\nReturn the full list again with these fixed, or without the ones you cannot support with an exact quote.` });
      result = await opts.model.run({ model: MODEL, effort: 'medium', system, messages, schema: DebateStanceOutput });
      run.usage = add(run.usage, result.usage);
      if (result.output) checked = toStances(result.output, opts.debate, p, { today: opts.today, modelId: result.model });
    }
    if (checked.errors.length) run.dropped.push({ post: p.url, errors: checked.errors });
    for (const s of checked.stances) {
      const key = fingerprint(s);
      if (opts.known.has(key)) continue;
      opts.known.add(key);
      run.stances.push(s);
    }
    run.last_post_id = p.id;
  }
  return run;
}

export const fingerprint = (s: Pick<DebateStance, 'subject' | 'approach' | 'source'>) => `${s.subject.name}\0${s.approach}\0${plain(s.source.quote ?? '')}`;

const ORDER: (keyof DebateStance)[] = ['id', 'debate', 'approach', 'stance', 'condition', 'parts', 'statement', 'subject', 'source', 'provenance'];
export function stanceYaml(s: DebateStance): string {
  return stringify(Object.fromEntries(ORDER.filter((k) => s[k] !== undefined).map((k) => [k, s[k]])), { lineWidth: 80 });
}

export function summaryMarkdown(d: Debate, run: DebateRun): string {
  const name = new Map(d.approaches.map((a) => [a.id, a.name]));
  const by = new Map<string, Map<string, number>>();
  for (const s of run.stances) {
    const m = by.get(s.approach) ?? new Map<string, number>();
    m.set(s.stance, (m.get(s.stance) ?? 0) + 1);
    by.set(s.approach, m);
  }
  // PR text: no @mentions and no backlinks into other repositories (AGENTS.md).
  return noBacklink(noMentions([
    `New positions on the debate "${d.title}", from ${run.posts_seen} posts in its threads. Model-written by \`npm run debate-stances\`; every quote was checked against its post before the file was written. Pending review.`,
    '',
    '| Approach | Stances |',
    '|---|---|',
    ...[...by].map(([a, m]) => `| ${name.get(a) ?? a} | ${[...m].map(([k, n]) => `${k} ${n}`).join(', ')} |`),
    '',
    `${run.dropped.length} posts had stances dropped after the retry for failing checks. Tokens billed: ${billedTokens(run.usage).toLocaleString('en')}${run.stopped_by === 'budget' ? ' (stopped at the budget; the next run continues)' : ''}.`,
  ].join('\n')));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      limit: { type: 'string', default: '1000' },
      budget: { type: 'string', default: '600000' },
      'dry-run': { type: 'boolean', default: false },
      summary: { type: 'string' },
      backfill: { type: 'string', multiple: true, default: [] },
    },
  });
  const { connect } = await import('@bipwatch/collect');
  const { claudeClient } = await import('./model.ts');
  const { lastCursor, startRun } = await import('./store.ts');
  const dataDir = findDataDir();
  const today = new Date().toISOString().slice(0, 10);
  const dry = values['dry-run'];
  const debates = loadDebates(dataDir).filter((d) => d.threads?.length && (!positionals.length || positionals.includes(d.slug)));
  if (!debates.length) {
    console.log('debate-stances: no debate with threads to read.');
    process.exit(0);
  }
  const db = connect();
  const model = claudeClient();
  const reports: string[] = [];
  for (const d of debates) {
    const task = `debate-stance:${d.slug}`;
    const cursor = await lastCursor(db, task, VERSION, 0, CONTINUES_FROM);
    const backfill = backfillFor(d, values.backfill ?? [], positionals.length === 1);
    const { rows: posts } = await db.query<Post>(
      `WITH th AS (SELECT DISTINCT source, thread_key FROM documents WHERE url = ANY($1::text[])),
            bf AS (SELECT DISTINCT source, thread_key FROM documents WHERE url = ANY($4::text[]))
       SELECT d.id::int AS id, d.source, d.external_id, d.author, d.posted_at, d.title, d.body_text, d.url,
              (SELECT t.title FROM documents t WHERE t.source = d.source AND t.thread_key = d.thread_key AND t.title IS NOT NULL ORDER BY t.posted_at NULLS LAST, t.id LIMIT 1) AS thread_title
         FROM documents d JOIN th ON th.source = d.source AND th.thread_key = d.thread_key
        WHERE d.id > $2 OR EXISTS (SELECT 1 FROM bf WHERE bf.source = d.source AND bf.thread_key = d.thread_key)
        ORDER BY d.id LIMIT $3`,
      [d.threads, cursor, Number(values.limit), backfill],
    );
    console.log(`debate-stances: ${d.slug}: ${posts.length} posts after document ${cursor}${backfill.length ? `, with every post of ${backfill.length} backfilled thread(s)` : ''}.`);
    const runId = dry ? 0 : await startRun(db, { task, version: VERSION, model: MODEL, dryRun: false, cursor, bip: 0 });
    let run: DebateRun;
    try {
      run = await runDebate({ debate: d, posts, model, today, budget: Number(values.budget), known: new Set(loadDebateStances(d.slug, dataDir).map(fingerprint)) });
    } catch (e) {
      if (!dry) await db.query(`UPDATE extract_runs SET finished_at = now(), ok = false, cursor_after = $2, stopped_by = 'error', error = $3 WHERE id = $1`, [runId, cursor, String(e)]);
      throw e;
    }
    if (!dry) {
      const dir = join(dataDir, 'debates', d.slug, 'stances');
      mkdirSync(dir, { recursive: true });
      for (const s of run.stances) {
        const file = join(dir, `${s.id}.yaml`);
        if (!existsSync(file)) writeFileSync(file, stanceYaml(s));
      }
      await db.query(
        `UPDATE extract_runs SET finished_at = now(), ok = true, cursor_after = $2, docs_seen = $3, claims_written = $4,
                input_tokens = $5, output_tokens = $6, stopped_by = $7 WHERE id = $1`,
        [runId, Math.max(cursor, run.last_post_id ?? cursor), run.posts_seen, run.stances.length, run.usage.input_tokens, run.usage.output_tokens, run.stopped_by],
      );
    }
    console.log(`debate-stances: ${d.slug}: ${run.posts_seen} posts, ${run.stances.length} new stances, ${run.dropped.length} posts with dropped stances, ${billedTokens(run.usage).toLocaleString('en')} billed tokens, stopped by ${run.stopped_by}${dry ? ' (dry run, nothing written)' : ''}.`);
    if (dry) for (const s of run.stances) console.log(`  ${s.approach} ${s.stance} ${s.subject.name}: "${s.source.quote}"`);
    if (run.stances.length) reports.push(summaryMarkdown(d, run));
  }
  await db.end();
  if (values.summary && reports.length) writeFileSync(values.summary, `${reports.join('\n\n')}\n`);
}
