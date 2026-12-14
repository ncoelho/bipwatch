import { loadDebates } from '@bipwatch/data';
import { describe, expect, it } from 'vitest';
import type { ModelClient } from '../src/model.ts';
import { relatedBips, runIdeas, toDecision, type Candidate, type IdeaOutput } from '../src/ideas.ts';

const debates = loadDebates();
const cand: Candidate = {
  source: 'delving',
  title: 'OP_CC: A simple introspection opcode to enable cheaper consolidations',
  url: 'https://delvingbitcoin.org/t/op-cc/2100/1',
  author: 'someone',
  first: new Date('2025-12-30T10:00:00Z'),
  posts: 19,
  people: 11,
  body: 'Consolidating many small UTXOs is **expensive** today. We propose OP_CC, an opcode that lets an input commit to its siblings.',
  bips: [{ bip: 341, posts: 4 }, { bip: 119, posts: 1 }, { bip: 9998, posts: 3 }],
  bips_pr: false,
};
const ctx = { today: '2026-12-14', modelId: 'claude-opus-5-5', debates, ideas: [], taken: new Set<string>(), folders: new Set([341, 119]) };
const o = (over: Partial<IdeaOutput>): IdeaOutput => ({
  verdict: 'idea', reason: 'Proposes a new opcode.', bip: null, same_as: null, debate: null, approach: null,
  name: 'OP_CC', summary: 'An opcode that lets an input commit to the other inputs, so consolidations cost less.',
  problem: 'Consolidating many small outputs costs too much.', problem_quote: 'Consolidating many small UTXOs is expensive today.', layer: 'consensus', ...over,
});

describe('toDecision', () => {
  it('writes an idea with code-set fields and a quote checked against the first post', () => {
    const { decision, errors } = toDecision(o({}), cand, ctx);
    expect(errors).toEqual([]);
    expect(decision?.kind).toBe('idea');
    if (decision?.kind !== 'idea') return;
    expect(decision.idea).toMatchObject({ slug: 'op-cc', stage: 'proposed', by: ['someone'], date: '2025-12-30', related_bips: [341], threads: [cand.url] });
    expect(decision.idea.problem.quote).toEqual({ text: 'Consolidating many small UTXOs is expensive today.', by: 'someone', url: cand.url });
    expect(decision.idea.provenance.reviewed_by).toBeNull();
  });

  it('rejects a reworded quote, an unknown debate and a missing layer', () => {
    const { decision, errors } = toDecision(o({ problem_quote: 'Consolidation is expensive.', debate: 'nope', layer: null }), cand, ctx);
    expect(decision).toBeUndefined();
    expect(errors.join('\n')).toMatch(/not found verbatim/);
    expect(errors.join('\n')).toMatch(/debate "nope"/);
    expect(errors.join('\n')).toMatch(/needs a layer/);
  });

  it('marks drafting from the title, and avoids a taken slug', () => {
    const { decision } = toDecision(o({}), { ...cand, title: '[BIP Draft] OP_CC' }, { ...ctx, taken: new Set(['op-cc']) });
    expect(decision?.kind === 'idea' && decision.idea).toMatchObject({ slug: 'op-cc-2', stage: 'drafting' });
  });

  it('records numbered and not-idea verdicts without an idea', () => {
    expect(toDecision(o({ verdict: 'numbered', bip: 54 }), cand, ctx).decision?.screen).toMatchObject({ verdict: 'numbered', bip: 54 });
    expect(toDecision(o({ verdict: 'numbered', bip: null }), cand, ctx).errors[0]).toMatch(/BIP number/);
    expect(toDecision(o({ verdict: 'not-idea' }), cand, ctx).decision?.kind).toBe('skip');
  });
});

describe('relatedBips', () => {
  it('keeps BIPs mentioned in two or more posts that have a folder here', () => {
    expect(relatedBips(cand, new Set([341, 119]))).toEqual([341]);
  });
});

describe('runIdeas', () => {
  it('joins a later thread to an idea listed earlier in the same run', async () => {
    const answers = [o({}), o({ same_as: 'op-cc' })];
    const model: ModelClient = { run: async () => ({ output: answers.shift()! as never, stop: 'ok', text: '{}', usage: { input_tokens: 10, output_tokens: 5 }, model: 'm' }) };
    const second = { ...cand, url: 'https://gnusha.org/x/2', first: new Date('2025-12-01T00:00:00Z') };
    const run = (await runIdeas({ candidates: [cand, second], model, today: '2026-12-14', budget: 1e6, debates, ideas: [], titles: new Map(), folders: new Set([341]) })) as Awaited<ReturnType<typeof runIdeas>> & { ideas: { threads: string[]; date: string }[] };
    expect(run.decisions.map((d) => d.kind)).toEqual(['idea', 'same']);
    expect(run.ideas[0].threads).toEqual([cand.url, second.url]);
    expect(run.ideas[0].date).toBe('2025-12-01');
  });
});
