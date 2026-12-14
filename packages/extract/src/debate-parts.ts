/**
 * Tags the objections and conditional stances already on file with the parts
 * of the approach they are about (an approach's `parts` in the debate file),
 * so the page can tell an objection to one part, such as a mandatory
 * switch-off, from an objection to the whole approach. New stances are
 * tagged when extracted (debate-stance prompt v3); this fills in the rest,
 * and again after a debate's parts change (--retag).
 *
 * The model reads the statement, condition and quote already on file, not the
 * post; code checks every id against the approach's parts.
 *
 *   npm run debate-parts -- ecc-break [--retag] [--dry-run]
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { findDataDir, loadDebateStances, loadDebates, type Debate, type DebateStance } from '@bipwatch/data';
import type { ModelClient } from './model.ts';
import { partsFor, stanceYaml } from './debate-stances.ts';
import { billedTokens, type Usage } from './types.ts';

export const MODEL = 'claude-opus-5-5';
const system = readFileSync(new URL('./debate-stance/parts.v1.md', import.meta.url), 'utf8');
const BATCH = 25;

export const PartsOutput = z.object({ positions: z.array(z.object({ n: z.number().int(), parts: z.array(z.string()) })) });

type Approach = Debate['approaches'][number];

export function userMessage(a: Approach, stances: DebateStance[]): string {
  return [
    `Approach: ${a.name}. ${a.summary.replace(/\s+/g, ' ').trim()}`,
    '',
    'Parts:',
    ...(a.parts ?? []).map((p) => `- ${p.id}: ${p.text.replace(/\s+/g, ' ').trim()}`),
    '',
    'Positions:',
    ...stances.flatMap((s, i) => [
      `[${i + 1}] ${s.stance}`,
      `Statement: ${s.statement}`,
      ...(s.condition ? [`Condition: ${s.condition}`] : []),
      `Quote: "${s.source.quote}"`,
      '',
    ]),
  ].join('\n');
}

/** Checks the model's tags for one batch; returns the tagged stances and the errors. */
export function applyParts(d: Debate, batch: DebateStance[], out: z.infer<typeof PartsOutput>): { tagged: DebateStance[]; errors: string[] } {
  const tagged: DebateStance[] = [];
  const errors: string[] = [];
  const byN = new Map(out.positions.map((p) => [p.n, p.parts]));
  batch.forEach((s, i) => {
    const parts = partsFor(d, s.approach, s.stance, byN.get(i + 1));
    if (typeof parts === 'string') errors.push(`position ${i + 1}: ${parts}`);
    else if (parts) tagged.push({ ...s, parts });
  });
  return { tagged, errors };
}

const add = (a: Usage, b: Usage): Usage => ({ input_tokens: a.input_tokens + b.input_tokens, output_tokens: a.output_tokens + b.output_tokens, cache_read_tokens: (a.cache_read_tokens ?? 0) + (b.cache_read_tokens ?? 0), cache_write_tokens: (a.cache_write_tokens ?? 0) + (b.cache_write_tokens ?? 0) });

export async function tagDebate(d: Debate, stances: DebateStance[], model: ModelClient, retag: boolean) {
  let usage: Usage = { input_tokens: 0, output_tokens: 0 };
  const tagged: DebateStance[] = [];
  const dropped: string[] = [];
  for (const a of d.approaches.filter((a) => a.parts?.length)) {
    const todo = stances.filter((s) => s.approach === a.id && (s.stance === 'nack' || s.stance === 'conditional') && (retag || !s.parts));
    for (let k = 0; k < todo.length; k += BATCH) {
      const batch = todo.slice(k, k + BATCH);
      const messages: { role: 'user' | 'assistant'; content: string }[] = [{ role: 'user', content: userMessage(a, batch) }];
      let r = await model.run({ model: MODEL, effort: 'medium', system, messages, schema: PartsOutput });
      usage = add(usage, r.usage);
      let checked = r.output ? applyParts(d, batch, r.output) : { tagged: [], errors: ['no output'] };
      if (r.output && checked.errors.length) {
        messages.push({ role: 'assistant', content: r.text }, { role: 'user', content: `Some tags failed checks:\n- ${checked.errors.join('\n- ')}\nReturn the full list again with these fixed.` });
        r = await model.run({ model: MODEL, effort: 'medium', system, messages, schema: PartsOutput });
        usage = add(usage, r.usage);
        if (r.output) checked = applyParts(d, batch, r.output);
      }
      tagged.push(...checked.tagged);
      dropped.push(...checked.errors);
    }
  }
  return { tagged, dropped, usage };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { retag: { type: 'boolean', default: false }, 'dry-run': { type: 'boolean', default: false } } });
  const { claudeClient } = await import('./model.ts');
  const dataDir = findDataDir();
  const model = claudeClient();
  for (const d of loadDebates(dataDir).filter((d) => !positionals.length || positionals.includes(d.slug))) {
    const { tagged, dropped, usage } = await tagDebate(d, loadDebateStances(d.slug, dataDir), model, values.retag);
    if (!values['dry-run']) for (const s of tagged) writeFileSync(join(dataDir, 'debates', d.slug, 'stances', `${s.id}.yaml`), stanceYaml(s));
    const counts = new Map<string, number>();
    for (const s of tagged) for (const p of s.parts!.length ? s.parts! : ['whole']) counts.set(p, (counts.get(p) ?? 0) + 1);
    console.log(`debate-parts: ${d.slug}: ${tagged.length} tagged (${[...counts].map(([k, n]) => `${k} ${n}`).join(', ')}), ${dropped.length} left untagged, ${billedTokens(usage).toLocaleString('en')} billed tokens${values['dry-run'] ? ' (dry run)' : ''}.`);
    for (const e of dropped) console.log(`  ${e}`);
  }
}
