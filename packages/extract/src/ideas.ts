/**
 * Ideas (docs/plans/ideas.md, step 3): find threads that propose something
 * with no BIP number yet, and write one data/ideas/<slug>/idea.yaml each.
 *
 * Candidates are Delving and bitcoin-dev threads with at least 4 posts from
 * 2 people, active in the last 90 days, whose title names no BIP number (F1:
 * a BIP mentioned in the body means "related", not "about"). A thread is read
 * once: data/ideas/screened.yaml records every verdict. The model reads the
 * first post and decides idea, numbered or not-idea; for an idea it writes
 * the name, summary, problem and a verbatim quote, and may say it continues an
 * idea already listed. Code checks the quote against the post, sets the
 * stage (drafting when the thread presents a BIP draft or links a
 * bitcoin/bips pull request), the starter, the date and the related BIPs
 * (the numbered BIPs the thread's posts mention most).
 *
 *   npm run ideas -- [--limit 120] [--budget 1500000] [--dry-run] [--summary file.md]
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { stringify } from 'yaml';
import { z } from 'zod';
import { findDataDir, loadAll, loadDebates, loadIdeas, loadIdeaScreen, noBacklink, noMentions, type Debate, type Idea, type IdeaScreen } from '@bipwatch/data';
import type { ModelClient } from './model.ts';
import { canonical, namesNote, slug, SOURCE_LABEL } from './task.ts';
import { plain } from './debate-quotes.ts';
import { applyFound, findNumbers } from './idea-numbers.ts';
import { billedTokens, type Usage } from './types.ts';

export const VERSION = 1;
export const MODEL = 'claude-opus-5-5';
const system = readFileSync(new URL(`./ideas/prompt.v${VERSION}.md`, import.meta.url), 'utf8');

const LAYERS = ['consensus', 'peer-services', 'api-rpc', 'applications', 'layer-2', 'other'] as const;
export const IdeaOutput = z.object({
  verdict: z.enum(['idea', 'numbered', 'not-idea']),
  reason: z.string(),
  bip: z.number().int().nullable(),
  same_as: z.string().nullable(),
  debate: z.string().nullable(),
  approach: z.string().nullable(),
  name: z.string().nullable(),
  summary: z.string().nullable(),
  problem: z.string().nullable(),
  problem_quote: z.string().nullable(),
  layer: z.enum(LAYERS).nullable(),
});
export type IdeaOutput = z.infer<typeof IdeaOutput>;

/** A candidate thread, with its first post. */
export interface Candidate {
  source: 'delving' | 'mailing-list';
  title: string;
  url: string;
  author: string | null;
  first: Date;
  posts: number;
  people: number;
  body: string;
  /** Numbered BIPs the thread's posts mention, with how many posts. */
  bips: { bip: number; posts: number }[];
  /** A post links a bitcoin/bips pull request. */
  bips_pr: boolean;
}

const MAX_BODY = 30_000;
const day = (d: Date) => d.toISOString().slice(0, 10);

export function userMessage(c: Candidate, ctx: { debates: Debate[]; ideas: Idea[]; titles: Map<number, string> }): string {
  return [
    `Thread: ${c.title}`,
    `Source: ${SOURCE_LABEL[c.source]}`,
    `Started by: ${canonical(c.author ?? 'unknown')} on ${day(c.first)}`,
    ...[namesNote(c.author, c.body)].filter(Boolean),
    `Activity: ${c.posts} posts from ${c.people} people`,
    `Numbered BIPs its posts mention: ${c.bips.length ? c.bips.slice(0, 12).map((b) => `BIP ${b.bip}${ctx.titles.get(b.bip) ? ` (${ctx.titles.get(b.bip)})` : ''} in ${b.posts} posts`).join('; ') : 'none'}`,
    '',
    'Debates BipWatch follows (slug: question; approaches as id: name):',
    ...ctx.debates.map((d) => `- ${d.slug}: ${d.question} Approaches: ${d.approaches.map((a) => `${a.id}: ${a.name}`).join('; ')}`),
    '',
    'Ideas already listed (slug: name, summary):',
    ...(ctx.ideas.length ? ctx.ideas.map((i) => `- ${i.slug}: ${i.name}. ${i.summary}`) : ['(none yet)']),
    '',
    '<first-post>',
    c.body.length > MAX_BODY ? `${c.body.slice(0, MAX_BODY)}\n[cut]` : c.body,
    '</first-post>',
  ].join('\n');
}

export type Decision =
  | { kind: 'idea'; idea: Idea; screen: IdeaScreen['threads'][number] }
  | { kind: 'same'; slug: string; screen: IdeaScreen['threads'][number] }
  | { kind: 'skip'; screen: IdeaScreen['threads'][number] };

const DRAFT_RE = /\[(?:BIP|pre-BIP)[^\]]*(?:draft|proposal)\]|\bBIP draft\b|\bdraft BIP\b|\bpre-BIP\b/i;

/**
 * Turns model output into a decision, checking it: a known debate, approach
 * and existing idea; for a new idea the fields within their limits and the
 * quote verbatim in the first post. Returns the decision or the errors.
 */
export function toDecision(
  out: IdeaOutput,
  c: Candidate,
  ctx: { today: string; modelId: string; debates: Debate[]; ideas: Idea[]; taken: Set<string>; folders: Set<number> },
): { decision?: Decision; errors: string[] } {
  const errors: string[] = [];
  const base = { url: c.url, title: c.title, reason: out.reason.trim().slice(0, 240), checked: ctx.today };
  if (out.verdict === 'not-idea') return { decision: { kind: 'skip', screen: { ...base, verdict: 'not-idea' } }, errors };
  if (out.verdict === 'numbered') {
    if (out.bip == null) return { errors: ['a numbered verdict needs the BIP number in bip'] };
    return { decision: { kind: 'skip', screen: { ...base, verdict: 'numbered', bip: out.bip } }, errors };
  }
  if (out.same_as) {
    if (!ctx.ideas.some((i) => i.slug === out.same_as)) return { errors: [`same_as "${out.same_as}" is not a listed idea`] };
    return { decision: { kind: 'same', slug: out.same_as, screen: { ...base, verdict: 'idea', idea: out.same_as } }, errors };
  }
  const debate = out.debate ? ctx.debates.find((d) => d.slug === out.debate) : undefined;
  if (out.debate && !debate) errors.push(`debate "${out.debate}" is not one BipWatch follows`);
  if (out.approach && !debate?.approaches.some((a) => a.id === out.approach)) errors.push(`approach "${out.approach}" is not in debate "${out.debate}"`);
  const name = out.name?.trim() ?? '';
  const summary = out.summary?.trim().replace(/\s+/g, ' ') ?? '';
  const problem = out.problem?.trim() ?? '';
  const quote = out.problem_quote?.trim() ?? '';
  if (name.length < 2 || name.length > 60) errors.push('name must be 2 to 60 characters');
  if (summary.length < 20 || summary.length > 320) errors.push('summary must be 20 to 300 characters');
  if (problem.length < 10 || problem.length > 200) errors.push('problem must be 10 to 200 characters');
  if (!out.layer) errors.push('an idea needs a layer');
  if (quote.length < 3) errors.push('problem_quote is empty');
  else if (quote.length > 300) errors.push('problem_quote is longer than 300 characters; pick a shorter exact span');
  else if (!plain(c.body).includes(plain(quote))) errors.push(`problem_quote "${quote.slice(0, 60)}" is not found verbatim in the first post; copy an exact span`);
  if (errors.length) return { errors };
  let s = ideaSlug(name);
  for (let n = 2; ctx.taken.has(s); n++) s = `${ideaSlug(name, 37)}-${n}`;
  // Handles as the forum shows them, like a debate's `by` and quotes.
  const author = c.author ?? 'unknown';
  const idea: Idea = {
    slug: s,
    name,
    summary,
    problem: { text: problem, quote: { text: quote, by: author, url: c.url } },
    layer: out.layer!,
    stage: c.bips_pr || DRAFT_RE.test(c.title) || DRAFT_RE.test(c.body.slice(0, 2000)) ? 'drafting' : 'proposed',
    threads: [c.url],
    by: [author],
    date: day(c.first),
    ...(debate ? { debate: debate.slug } : {}),
    ...(debate && out.approach ? { approach: out.approach } : {}),
    related_bips: relatedBips(c, ctx.folders),
    provenance: { extracted_by: `model:${ctx.modelId}`, extracted: ctx.today, reviewed_by: null },
  };
  return { decision: { kind: 'idea', idea, screen: { ...base, verdict: 'idea', idea: s } }, errors };
}

/** A slug of at most `max` characters, cut at a word boundary. */
export function ideaSlug(name: string, max = 40): string {
  const full = slug(name, 200);
  if (full.length <= max) return full;
  const cut = full.slice(0, max + 1).lastIndexOf('-');
  let out = cut > 0 ? full.slice(0, cut) : full.slice(0, max);
  // Not ending on a small word: "...-with", "...-on-the".
  while (/-(?:a|an|the|and|or|of|on|in|for|to|with|using|after|via|by)$/.test(out)) out = out.replace(/-[a-z]+$/, '');
  return out;
}

/** The numbered BIPs a thread mentions in at least two posts, most first, at most five, with a folder here. */
export function relatedBips(c: Candidate, folders: Set<number>): number[] {
  return c.bips.filter((b) => b.posts >= 2 && folders.has(b.bip)).sort((a, b) => b.posts - a.posts || a.bip - b.bip).slice(0, 5).map((b) => b.bip);
}

const add = (a: Usage, b: Usage): Usage => ({
  input_tokens: a.input_tokens + b.input_tokens,
  output_tokens: a.output_tokens + b.output_tokens,
  cache_read_tokens: (a.cache_read_tokens ?? 0) + (b.cache_read_tokens ?? 0),
  cache_write_tokens: (a.cache_write_tokens ?? 0) + (b.cache_write_tokens ?? 0),
});

export interface IdeasRun {
  seen: number;
  decisions: Decision[];
  dropped: { url: string; errors: string[] }[];
  usage: Usage;
  stopped_by: 'done' | 'budget';
}

/**
 * One model call per candidate, largest threads first so a merge points at
 * the bigger thread; on errors one retry that shows them, then the thread is
 * left for the next run. Stops before a candidate once the budget is used.
 */
export async function runIdeas(opts: {
  candidates: Candidate[];
  model: ModelClient;
  today: string;
  budget: number;
  debates: Debate[];
  ideas: Idea[];
  titles: Map<number, string>;
  folders: Set<number>;
}): Promise<IdeasRun> {
  const run: IdeasRun = { seen: 0, decisions: [], dropped: [], usage: { input_tokens: 0, output_tokens: 0 }, stopped_by: 'done' };
  const ideas = [...opts.ideas];
  const taken = new Set([...ideas.map((i) => i.slug), ...opts.debates.map((d) => d.slug)]);
  for (const c of opts.candidates) {
    if (billedTokens(run.usage) >= opts.budget) {
      run.stopped_by = 'budget';
      break;
    }
    run.seen++;
    const messages: { role: 'user' | 'assistant'; content: string }[] = [{ role: 'user', content: userMessage(c, { debates: opts.debates, ideas, titles: opts.titles }) }];
    let result = await opts.model.run({ model: MODEL, effort: 'medium', system, messages, schema: IdeaOutput });
    run.usage = add(run.usage, result.usage);
    const ctx = { today: opts.today, modelId: result.model, debates: opts.debates, ideas, taken, folders: opts.folders };
    let r = result.output ? toDecision(result.output, c, ctx) : { errors: [`no output (${result.stop})`] };
    if (!r.decision && result.output) {
      messages.push({ role: 'assistant', content: result.text }, { role: 'user', content: `Fix these and answer again:\n${r.errors.map((e) => `- ${e}`).join('\n')}` });
      result = await opts.model.run({ model: MODEL, effort: 'medium', system, messages, schema: IdeaOutput });
      run.usage = add(run.usage, result.usage);
      r = result.output ? toDecision(result.output, c, { ...ctx, modelId: result.model }) : { errors: [`no output (${result.stop})`] };
    }
    if (!r.decision) {
      run.dropped.push({ url: c.url, errors: r.errors });
      continue;
    }
    const d = r.decision;
    if (d.kind === 'idea') {
      ideas.push(d.idea);
      taken.add(d.idea.slug);
    } else if (d.kind === 'same') {
      const i = ideas.find((x) => x.slug === d.slug)!;
      if (!i.threads.includes(c.url)) i.threads.push(c.url);
      for (const b of relatedBips(c, opts.folders)) if (!i.related_bips.includes(b)) i.related_bips.push(b);
      i.related_bips = i.related_bips.slice(0, 6);
      if (day(c.first) < i.date) i.date = day(c.first);
      if ((c.bips_pr || DRAFT_RE.test(c.title)) && i.stage === 'proposed') i.stage = 'drafting';
    }
    run.decisions.push(d);
    console.log(`  ${d.screen.verdict}${d.kind === 'same' ? ` (same as ${d.slug})` : d.kind === 'idea' ? ` ${d.idea.slug}` : ''}: ${c.title.slice(0, 70)}`);
  }
  // Ideas changed by a merge are the listed ones that now differ from disk.
  return Object.assign(run, { ideas });
}

const CANDIDATES_SQL = `
WITH t AS (
  SELECT source, thread_key, count(*)::int AS posts, count(DISTINCT author)::int AS people, max(posted_at) AS last
    FROM documents WHERE source IN ('delving', 'mailing-list') AND thread_key IS NOT NULL GROUP BY 1, 2
), firsts AS (
  SELECT DISTINCT ON (d.source, d.thread_key) d.id, d.source, d.thread_key, d.author, d.posted_at, d.url, d.body_text,
         coalesce(d.title, (SELECT x.title FROM documents x WHERE x.source = d.source AND x.thread_key = d.thread_key AND x.title IS NOT NULL ORDER BY x.posted_at NULLS LAST, x.id LIMIT 1)) AS title
    FROM documents d JOIN t USING (source, thread_key)
   WHERE t.posts >= 4 AND t.people >= 2 AND t.last > now() - interval '90 days'
   ORDER BY d.source, d.thread_key, d.posted_at NULLS LAST, d.id
)
SELECT f.*, t.posts, t.people,
       (SELECT coalesce(json_agg(json_build_object('bip', m.bip, 'posts', m.n) ORDER BY m.n DESC), '[]')
          FROM (SELECT bm.bip, count(DISTINCT bm.document_id)::int AS n FROM bip_mentions bm JOIN documents x ON x.id = bm.document_id
                 WHERE x.source = f.source AND x.thread_key = f.thread_key GROUP BY bm.bip) m) AS bips,
       EXISTS (SELECT 1 FROM documents x WHERE x.source = f.source AND x.thread_key = f.thread_key AND x.body_text ~ 'github\\.com/bitcoin/bips/pull/[0-9]+') AS bips_pr
  FROM firsts f JOIN t USING (source, thread_key)
 WHERE f.title IS NOT NULL AND f.title !~* 'bip[- ]?[0-9]+'
 ORDER BY t.people DESC, t.posts DESC`;

/** The pull request text for a run: what was found, with no @mentions or backlinks (AGENTS.md). */
export function summaryMarkdown(run: IdeasRun, moved: Idea[] = []): string {
  const news = run.decisions.filter((d): d is Extract<Decision, { kind: 'idea' }> => d.kind === 'idea');
  const joined = run.decisions.filter((d) => d.kind === 'same');
  const skipped = run.decisions.filter((d) => d.kind === 'skip');
  return noBacklink(noMentions([
    `Ideas found in the archive: ${run.seen} candidate threads read by \`npm run ideas\`. Every problem quote was checked against its post before the file was written. Pending review.`,
    '',
    ...(news.length ? ['| New idea | Layer | Stage |', '|---|---|---|', ...news.map((d) => `| ${d.idea.name} | ${d.idea.layer} | ${d.idea.stage} |`), ''] : []),
    ...(joined.length ? [`${joined.length} threads joined an idea already listed.`, ''] : []),
    ...(moved.length
      ? ['Found by code in the archive:', ...moved.map((i) => `- ${i.name}: ${i.numbered ? `got BIP ${i.numbered.bip} (${i.numbered.url})` : `bitcoin/bips pull request ${i.bips_pr?.number}, drafting`}`), '']
      : []),
    ...(skipped.length ? ['Not ideas:', ...skipped.map((d) => `- ${d.screen.title}: ${d.screen.reason}`), ''] : []),
    `${run.dropped.length} threads were left for the next run after failing checks. Tokens billed: ${billedTokens(run.usage).toLocaleString('en')}${run.stopped_by === 'budget' ? ' (stopped at the budget; the next run continues)' : ''}.`,
  ].join('\n')));
}

function yamlOf(x: unknown): string {
  return stringify(x, { lineWidth: 0 });
}

async function main() {
  const { values } = parseArgs({ options: { limit: { type: 'string', default: '120' }, budget: { type: 'string', default: '1500000' }, 'dry-run': { type: 'boolean', default: false }, summary: { type: 'string' } } });
  const { connect } = await import('@bipwatch/collect');
  const { claudeClient } = await import('./model.ts');
  const dataDir = findDataDir();
  const today = new Date().toISOString().slice(0, 10);
  const dry = values['dry-run'];
  const screen = loadIdeaScreen(dataDir);
  const done = new Set(screen.threads.map((t) => t.url));
  const all = loadAll(dataDir);
  const titles = new Map(all.map(({ bip }) => [bip.number, bip.title]));
  const folders = new Set(all.map(({ bip }) => bip.number));
  const db = connect();
  const { rows } = await db.query(CANDIDATES_SQL);
  // Graduation first: ideas whose bitcoin/bips pull request got a number.
  const found = await findNumbers(db, loadIdeas(dataDir), new Map(all.map(({ bip }) => [bip.number, bip.assigned])));
  await db.end();
  const candidates: Candidate[] = rows
    .filter((r) => !done.has(r.url))
    .slice(0, Number(values.limit))
    .map((r) => ({ source: r.source, title: r.title, url: r.url, author: r.author, first: r.posted_at, posts: r.posts, people: r.people, body: r.body_text, bips: r.bips, bips_pr: r.bips_pr }));
  console.log(`ideas: ${rows.length} candidates, ${rows.length - candidates.length} already screened or over the limit, ${candidates.length} to read.`);
  const before = loadIdeas(dataDir).map((i) => (found.has(i.slug) ? applyFound(i, found.get(i.slug)!) : i));
  const prior = new Map(loadIdeas(dataDir).map((i) => [i.slug, yamlOf(i)]));
  const moved = before.filter((i) => prior.get(i.slug) !== yamlOf(i));
  for (const i of moved) console.log(`  ${i.slug}: bitcoin/bips PR ${i.bips_pr!.number}${i.numbered ? `, BIP ${i.numbered.bip}` : ''}`);
  const run = (await runIdeas({ candidates, model: claudeClient(), today, budget: Number(values.budget), debates: loadDebates(dataDir), ideas: before, titles, folders })) as IdeasRun & { ideas: Idea[] };
  const counts = { idea: 0, same: 0, numbered: 0, 'not-idea': 0 };
  for (const d of run.decisions) counts[d.kind === 'same' ? 'same' : d.screen.verdict]++;
  console.log(`ideas: ${run.seen} read, ${counts.idea} new ideas, ${counts.same} threads joined to an idea, ${counts.numbered} numbered, ${counts['not-idea']} not ideas, ${run.dropped.length} dropped, ${billedTokens(run.usage).toLocaleString('en')} billed tokens, stopped by ${run.stopped_by}${dry ? ' (dry run, nothing written)' : ''}.`);
  for (const d of run.dropped) console.log(`  dropped ${d.url}: ${d.errors.join('; ')}`);
  if (dry) return;
  const dir = join(dataDir, 'ideas');
  mkdirSync(dir, { recursive: true });
  const old = prior;
  for (const i of run.ideas) {
    const text = yamlOf(i);
    if (old.get(i.slug) === text) continue;
    mkdirSync(join(dir, i.slug), { recursive: true });
    writeFileSync(join(dir, i.slug, 'idea.yaml'), text);
  }
  screen.threads.push(...run.decisions.map((d) => d.screen));
  screen.threads.sort((a, b) => a.url.localeCompare(b.url));
  writeFileSync(join(dir, 'screened.yaml'), yamlOf(screen));
  if (values.summary && (run.decisions.length || moved.length)) writeFileSync(values.summary, `${summaryMarkdown(run, moved)}\n`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
