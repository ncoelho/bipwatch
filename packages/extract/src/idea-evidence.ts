/**
 * Idea evidence (docs/plans/ideas.md, step 4): which posts in an idea's
 * threads show it has passed a gate of its layer (packages/data idea-gates):
 * code that runs it, a measurement, a security analysis, users who have the
 * problem, a project that will use it. The model reads the threads in batches
 * of posts; code checks every quote against its post, the kind against the
 * layer, and writes one file per piece of evidence to
 * data/ideas/<slug>/evidence/. Runs are recorded in extract_runs as task
 * "idea-evidence:<slug>" (bip 0), so the next run starts after the last post
 * this one finished. Ideas that got a number are left out.
 *
 *   npm run idea-evidence [-- shrincs hashcover] [--budget 1200000] [--reread] [--dry-run] [--summary file.md]
 *
 * --reread starts the named ideas from their first post again; evidence already
 * on file is not written twice.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { stringify } from 'yaml';
import { z } from 'zod';
import { evidenceKinds, findDataDir, GATE_TEXT, loadIdeaEvidence, loadIdeas, noBacklink, noMentions, type Idea, type IdeaEvidence } from '@bipwatch/data';
import type { ModelClient } from './model.ts';
import { canonical, namesNote, slug, SOURCE_LABEL } from './task.ts';
import { plain } from './debate-quotes.ts';
import { billedTokens, type Usage } from './types.ts';

export const VERSION = 1;
export const MODEL = 'claude-opus-5-5';
const system = readFileSync(new URL(`./idea-evidence/prompt.v${VERSION}.md`, import.meta.url), 'utf8');

export const EvidenceOutput = z.object({
  evidence: z.array(z.object({ post: z.number().int(), kind: z.string(), note: z.string(), quote: z.string() })),
});
export type EvidenceOutput = z.infer<typeof EvidenceOutput>;

export interface Post {
  id: number;
  source: 'delving' | 'mailing-list';
  author: string | null;
  posted_at: Date | null;
  thread_title: string | null;
  body_text: string;
  url: string;
}

const MAX_POST_CHARS = 40_000;
const BATCH_CHARS = 60_000;
const BATCH_POSTS = 40;

/** Posts grouped into batches of about BATCH_CHARS, in order; overlong and empty posts are left out. */
export function batches(posts: Post[]): Post[][] {
  const out: Post[][] = [];
  let cur: Post[] = [];
  let size = 0;
  for (const p of posts) {
    if (!p.body_text.trim() || p.body_text.length > MAX_POST_CHARS) continue;
    if (cur.length && (size + p.body_text.length > BATCH_CHARS || cur.length >= BATCH_POSTS)) {
      out.push(cur);
      cur = [];
      size = 0;
    }
    cur.push(p);
    size += p.body_text.length;
  }
  if (cur.length) out.push(cur);
  return out;
}

const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : undefined);

export function userMessage(i: Idea, posts: Post[]): string {
  return [
    `Proposal: ${i.name}`,
    `What it proposes: ${i.summary}`,
    `The problem: ${i.problem.text}`,
    '',
    'Kinds of evidence that apply:',
    ...evidenceKinds(i.layer).map((k) => `- ${k}: ${GATE_TEXT[k].what}`),
    '',
    ...posts.flatMap((p, n) => [
      `[${n + 1}] ${SOURCE_LABEL[p.source]} · ${canonical(p.author ?? 'unknown')} · ${day(p.posted_at) ?? 'unknown date'}${p.thread_title ? ` · ${p.thread_title}` : ''}`,
      ...[namesNote(p.author, p.body_text)].filter(Boolean),
      '<post>',
      p.body_text,
      '</post>',
      '',
    ]),
  ].join('\n');
}

/**
 * Turns model output into evidence records, checking each: a post in the
 * batch, a kind that is a gate of the idea's layer, a quote found verbatim in
 * that post and not from before the idea. Returns the valid ones and the
 * errors for the rest.
 */
export function toEvidence(out: EvidenceOutput, i: Idea, posts: Post[], ctx: { today: string; modelId: string }): { evidence: IdeaEvidence[]; errors: string[] } {
  const kinds = new Set<string>(evidenceKinds(i.layer));
  const evidence: IdeaEvidence[] = [];
  const errors: string[] = [];
  for (const e of out.evidence) {
    const p = posts[e.post - 1];
    const quote = e.quote.trim();
    const problems: string[] = [];
    if (!p) problems.push(`post ${e.post} is not in this batch`);
    if (!kinds.has(e.kind)) problems.push(`kind "${e.kind}" does not apply; use one of ${[...kinds].join(', ')}`);
    if (!quote) problems.push('quote is empty');
    else if (quote.length > 300) problems.push('quote is longer than 300 characters; pick a shorter exact span');
    else if (p && !plain(p.body_text).includes(plain(quote))) problems.push(`quote "${quote.slice(0, 60)}" is not found verbatim in post ${e.post}; copy an exact span`);
    const note = e.note.trim();
    if (note.length < 10 || note.length > 200) problems.push('note must be one sentence of 10 to 200 characters');
    if (/\b(he|she|him|her|his|hers)\b/i.test(note)) problems.push('note guesses a gender; repeat the name or use "they"');
    if (problems.length) {
      errors.push(...problems);
      continue;
    }
    const date = day(p!.posted_at);
    if (date && date < i.date) continue;
    const by = p!.author ?? 'unknown';
    const hash = createHash('sha256').update(`${p!.url}\0${e.kind}\0${quote}`).digest('hex').slice(0, 8);
    evidence.push({
      id: `ev-${e.kind}-${slug(by, 24)}-${hash}`,
      idea: i.slug,
      kind: e.kind as IdeaEvidence['kind'],
      note,
      by,
      source: { url: p!.url, ...(date ? { date } : {}), quote },
      provenance: { extracted_by: `model:${ctx.modelId}`, extracted: ctx.today, reviewed_by: null },
    });
  }
  return { evidence, errors };
}

const add = (a: Usage, b: Usage): Usage => ({
  input_tokens: a.input_tokens + b.input_tokens,
  output_tokens: a.output_tokens + b.output_tokens,
  cache_read_tokens: (a.cache_read_tokens ?? 0) + (b.cache_read_tokens ?? 0),
  cache_write_tokens: (a.cache_write_tokens ?? 0) + (b.cache_write_tokens ?? 0),
});

export const fingerprint = (e: Pick<IdeaEvidence, 'kind' | 'source'>) => `${e.kind}\0${e.source.url}\0${plain(e.source.quote)}`;

export interface EvidenceRun {
  posts_seen: number;
  evidence: IdeaEvidence[];
  dropped: string[];
  usage: Usage;
  stopped_by: 'done' | 'budget';
  last_post_id: number | null;
}

/**
 * One model call per batch; if any item fails its checks, one retry that
 * shows the errors, then what still fails is dropped. Stops before a batch
 * once the budget (billed tokens, shared across ideas) is used.
 */
export async function runIdea(opts: { idea: Idea; posts: Post[]; model: ModelClient; today: string; budget: number; spent: Usage; known: Set<string> }): Promise<EvidenceRun> {
  const run: EvidenceRun = { posts_seen: 0, evidence: [], dropped: [], usage: { input_tokens: 0, output_tokens: 0 }, stopped_by: 'done', last_post_id: null };
  for (const batch of batches(opts.posts)) {
    if (billedTokens(add(opts.spent, run.usage)) >= opts.budget) {
      run.stopped_by = 'budget';
      break;
    }
    const messages: { role: 'user' | 'assistant'; content: string }[] = [{ role: 'user', content: userMessage(opts.idea, batch) }];
    let result = await opts.model.run({ model: MODEL, effort: 'medium', system, messages, schema: EvidenceOutput });
    run.usage = add(run.usage, result.usage);
    let checked = result.output ? toEvidence(result.output, opts.idea, batch, { today: opts.today, modelId: result.model }) : { evidence: [], errors: [] };
    if (result.output && checked.errors.length) {
      messages.push({ role: 'assistant', content: result.text }, { role: 'user', content: `Some items failed checks:\n- ${checked.errors.join('\n- ')}\nReturn the full list again with these fixed, or without the ones you cannot support with an exact quote.` });
      result = await opts.model.run({ model: MODEL, effort: 'medium', system, messages, schema: EvidenceOutput });
      run.usage = add(run.usage, result.usage);
      if (result.output) checked = toEvidence(result.output, opts.idea, batch, { today: opts.today, modelId: result.model });
    }
    run.dropped.push(...checked.errors);
    for (const e of checked.evidence) {
      const key = fingerprint(e);
      if (opts.known.has(key)) continue;
      opts.known.add(key);
      run.evidence.push(e);
    }
    run.posts_seen += batch.length;
    run.last_post_id = batch.at(-1)!.id;
  }
  // Posts skipped as empty or overlong after the last batch still move the cursor.
  if (run.stopped_by === 'done' && opts.posts.length) run.last_post_id = opts.posts.at(-1)!.id;
  return run;
}

const ORDER: (keyof IdeaEvidence)[] = ['id', 'idea', 'kind', 'note', 'by', 'source', 'provenance'];
export const evidenceYaml = (e: IdeaEvidence) => stringify(Object.fromEntries(ORDER.map((k) => [k, e[k]])), { lineWidth: 80 });

export function summaryMarkdown(rows: { idea: Idea; run: EvidenceRun }[]): string {
  const found = rows.filter((r) => r.run.evidence.length);
  const usage = rows.reduce((u, r) => add(u, r.run.usage), { input_tokens: 0, output_tokens: 0 } as Usage);
  // PR text: no @mentions and no backlinks into other repositories (AGENTS.md).
  return noBacklink(noMentions([
    `Evidence for ideas, from ${rows.reduce((n, r) => n + r.run.posts_seen, 0)} posts in their threads. Model-written by \`npm run idea-evidence\`; every quote was checked against its post before the file was written. Pending review.`,
    '',
    ...(found.length ? ['| Idea | New evidence |', '|---|---|', ...found.map((r) => `| ${r.idea.name} | ${count(r.run.evidence)} |`), ''] : []),
    `Tokens billed: ${billedTokens(usage).toLocaleString('en')}${rows.some((r) => r.run.stopped_by === 'budget') ? ' (stopped at the budget; the next run continues)' : ''}.`,
  ].join('\n')));
}

const count = (ev: IdeaEvidence[]) => {
  const m = new Map<string, number>();
  for (const e of ev) m.set(e.kind, (m.get(e.kind) ?? 0) + 1);
  return [...m].map(([k, n]) => `${k} ${n}`).join(', ');
};

if (import.meta.url === `file://${process.argv[1]}`) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { budget: { type: 'string', default: '1200000' }, reread: { type: 'boolean', default: false }, 'dry-run': { type: 'boolean', default: false }, summary: { type: 'string' } },
  });
  const { connect } = await import('@bipwatch/collect');
  const { claudeClient } = await import('./model.ts');
  const { lastCursor, startRun } = await import('./store.ts');
  const dataDir = findDataDir();
  const today = new Date().toISOString().slice(0, 10);
  const dry = values['dry-run'];
  const ideas = loadIdeas(dataDir).filter((i) => i.stage !== 'numbered' && (!positionals.length || positionals.includes(i.slug)));
  const db = connect();
  const model = claudeClient();
  const rows: { idea: Idea; run: EvidenceRun }[] = [];
  let spent: Usage = { input_tokens: 0, output_tokens: 0 };
  for (const i of ideas) {
    const task = `idea-evidence:${i.slug}`;
    const cursor = values.reread && positionals.length ? 0 : await lastCursor(db, task, VERSION, 0);
    const { rows: posts } = await db.query<Post>(
      `WITH th AS (SELECT DISTINCT source, thread_key FROM documents WHERE url = ANY($1::text[]))
       SELECT d.id::int AS id, d.source, d.author, d.posted_at, d.body_text, d.url,
              (SELECT t.title FROM documents t WHERE t.source = d.source AND t.thread_key = d.thread_key AND t.title IS NOT NULL ORDER BY t.posted_at NULLS LAST, t.id LIMIT 1) AS thread_title
         FROM documents d JOIN th ON th.source = d.source AND th.thread_key = d.thread_key
        WHERE d.id > $2 ORDER BY d.id`,
      [i.threads, cursor],
    );
    if (!posts.length) continue;
    if (billedTokens(spent) >= Number(values.budget)) {
      console.log(`idea-evidence: budget used; ${i.slug} and the rest wait for the next run.`);
      break;
    }
    const runId = dry ? 0 : await startRun(db, { task, version: VERSION, model: MODEL, dryRun: false, cursor, bip: 0 });
    let run: EvidenceRun;
    try {
      run = await runIdea({ idea: i, posts, model, today, budget: Number(values.budget), spent, known: new Set(loadIdeaEvidence(i.slug, dataDir).map(fingerprint)) });
    } catch (e) {
      if (!dry) await db.query(`UPDATE extract_runs SET finished_at = now(), ok = false, cursor_after = $2, stopped_by = 'error', error = $3 WHERE id = $1`, [runId, cursor, String(e)]);
      throw e;
    }
    spent = add(spent, run.usage);
    rows.push({ idea: i, run });
    if (!dry) {
      const dir = join(dataDir, 'ideas', i.slug, 'evidence');
      if (run.evidence.length) mkdirSync(dir, { recursive: true });
      for (const e of run.evidence) {
        const file = join(dir, `${e.id}.yaml`);
        if (!existsSync(file)) writeFileSync(file, evidenceYaml(e));
      }
      await db.query(
        `UPDATE extract_runs SET finished_at = now(), ok = true, cursor_after = $2, docs_seen = $3, claims_written = $4,
                input_tokens = $5, output_tokens = $6, stopped_by = $7 WHERE id = $1`,
        [runId, run.last_post_id ?? cursor, run.posts_seen, run.evidence.length, run.usage.input_tokens, run.usage.output_tokens, run.stopped_by],
      );
    }
    console.log(`idea-evidence: ${i.slug}: ${run.posts_seen} posts, ${run.evidence.length} new (${count(run.evidence) || 'none'}), ${run.dropped.length} dropped, ${billedTokens(run.usage).toLocaleString('en')} billed tokens${dry ? ' (dry run)' : ''}.`);
    if (dry) for (const e of run.evidence) console.log(`  ${e.kind} ${e.by}: ${e.note}\n    "${e.source.quote}"`);
    if (run.stopped_by === 'budget') break;
  }
  await db.end();
  console.log(`idea-evidence: ${billedTokens(spent).toLocaleString('en')} billed tokens in all.`);
  if (values.summary && rows.some((r) => r.run.evidence.length)) writeFileSync(values.summary, `${summaryMarkdown(rows)}\n`);
}
