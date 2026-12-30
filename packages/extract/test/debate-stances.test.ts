import { loadDebates } from '@bipwatch/data';
import { describe, expect, it } from 'vitest';
import type { ModelClient } from '../src/model.ts';
import { backfillFor, fingerprint, runDebate, toStances, userMessage, type DebateStanceOutput, type Post } from '../src/debate-stances.ts';

const debate = loadDebates().find((d) => d.slug === 'ecc-break')!;
const post: Post = {
  id: 7, source: 'delving', external_id: 'p7', author: 'calle', posted_at: new Date('2026-12-11T10:00:00Z'),
  title: null, thread_title: 'Design for a Bitcoin cryptography upgrade', url: 'https://delvingbitcoin.org/t/x/3338/20',
  body_text: 'NACK. this is too close to confiscation. Hashcover looks **fine** to me though.',
};
const ctx = { today: '2026-12-14', modelId: 'claude-opus-5-5' };
const out = (stances: DebateStanceOutput['stances']): DebateStanceOutput => ({ stances });
const s = (over: Partial<DebateStanceOutput['stances'][number]>) => ({ approach: 'joint', stance: 'nack' as const, condition: null, parts: ['switch-off'] as string[] | null, statement: 'Calle opposes the mandatory Tripwire.', quote: 'NACK. this is too close to confiscation.', ...over });

describe('toStances', () => {
  it('tags an objection with the parts of the approach it is about', () => {
    const { stances, errors } = toStances(out([s({})]), debate, post, ctx);
    expect(errors).toEqual([]);
    expect(stances[0]!.parts).toEqual(['switch-off']);
    expect(toStances(out([s({ parts: [] })]), debate, post, ctx).stances[0]!.parts).toEqual([]);
    expect(toStances(out([s({ parts: null })]), debate, post, ctx).errors.join()).toMatch(/needs parts/);
    expect(toStances(out([s({ parts: ['tripwire'] })]), debate, post, ctx).errors.join()).toMatch(/unknown parts tripwire/);
    // Support carries no parts, and an approach without parts takes none.
    expect(toStances(out([s({ stance: 'concept-ack', parts: ['switch-off'] })]), debate, post, ctx).stances[0]!.parts).toBeUndefined();
    const noParts = { ...debate, approaches: debate.approaches.map((a) => (a.id === 'hashcover' ? { ...a, parts: undefined } : a)) };
    expect(toStances(out([s({ approach: 'hashcover', quote: 'Hashcover looks fine to me though.', parts: null })]), noParts, post, ctx).stances[0]!.parts).toBeUndefined();
  });
  it('keeps a stance whose quote is in the post, with the author as subject', () => {
    const { stances, errors } = toStances(out([s({}), s({ approach: 'hashcover', stance: 'concept-ack', quote: 'Hashcover looks fine to me though.' })]), debate, post, ctx);
    expect(errors).toEqual([]);
    expect(stances.map((x) => [x.approach, x.stance, x.subject.name, x.debate])).toEqual([['joint', 'nack', 'calle', 'ecc-break'], ['hashcover', 'concept-ack', 'calle', 'ecc-break']]);
    expect(stances[0].provenance.reviewed_by).toBeNull();
  });
  it('rejects an unknown approach, a reworded quote, a bare conditional and a second stance on one approach', () => {
    const { stances, errors } = toStances(out([s({ approach: 'p2pk-freeze' }), s({ quote: 'too near to confiscation' }), s({ stance: 'conditional' }), s({}), s({})]), debate, post, ctx);
    expect(stances).toHaveLength(1);
    expect(errors.join('\n')).toMatch(/not one of/);
    expect(errors.join('\n')).toMatch(/not found verbatim/);
    expect(errors.join('\n')).toMatch(/needs a condition/);
    expect(errors.join('\n')).toMatch(/more than one stance/);
  });

  it('drops a stance on an approach from a post written before it was proposed', () => {
    const early = { ...post, posted_at: new Date('2026-12-08T10:00:00Z') };
    const { stances, errors } = toStances(out([s({ approach: 'hashcover', stance: 'concept-ack', quote: 'Hashcover looks fine to me though.' }), s({})]), debate, early, ctx);
    expect(errors).toEqual([]);
    expect(stances.map((x) => x.approach)).toEqual(['joint']);
  });
});

describe('runDebate', () => {
  const usage = { input_tokens: 1000, output_tokens: 100 };
  it('retries once with the errors, and skips stances already on file', async () => {
    const replies = [out([s({ quote: 'reworded' })]), out([s({})])];
    const model: ModelClient = { run: async () => ({ output: replies.shift() as never, stop: 'ok', text: '{}', usage, model: 'm' }) };
    const run = await runDebate({ debate, posts: [post], model, today: ctx.today, budget: 1e6, known: new Set() });
    expect(run.stances).toHaveLength(1);
    expect(run.last_post_id).toBe(7);
    const again = await runDebate({ debate, posts: [post], model: { run: async () => ({ output: out([s({})]) as never, stop: 'ok', text: '{}', usage, model: 'm' }) }, today: ctx.today, budget: 1e6, known: new Set(run.stances.map(fingerprint)) });
    expect(again.stances).toHaveLength(0);
  });
  it('stops at the budget before starting a post', async () => {
    const model: ModelClient = { run: async () => ({ output: out([]) as never, stop: 'ok', text: '{}', usage, model: 'm' }) };
    const run = await runDebate({ debate, posts: [post, { ...post, id: 8 }], model, today: ctx.today, budget: 1000, known: new Set() });
    expect(run.posts_seen).toBe(1);
    expect(run.stopped_by).toBe('budget');
    expect(run.last_post_id).toBe(7);
  });
});

describe('debate-parts', async () => {
  const { applyParts } = await import('../src/debate-parts.ts');
  it('keeps known parts and reports the rest', () => {
    const base = { id: 'x', debate: 'ecc-break', approach: 'joint', statement: 's', subject: { name: 'a', type: 'person' }, source: { url: 'u', type: 'forum', quote: 'q' }, provenance: { extracted_by: 'm', extracted: '2026-12-14', reviewed_by: null } } as never;
    const batch = [{ ...(base as object), stance: 'nack' }, { ...(base as object), stance: 'conditional', condition: 'c' }, { ...(base as object), stance: 'nack' }] as never[];
    const r = applyParts(debate, batch, { positions: [{ n: 1, parts: ['p521'] }, { n: 2, parts: [] }, { n: 3, parts: ['nope'] }] });
    expect(r.tagged.map((t) => t.parts)).toEqual([['p521'], []]);
    expect(r.errors.join()).toMatch(/position 3: unknown parts nope/);
  });
});

describe('backfillFor', () => {
  const d = { slug: 'x', threads: ['https://delvingbitcoin.org/t/waystone-bitcoin-cryptography-upgrade-proposal/3789/1', 'https://gnusha.org/pi/bitcoindev/abc/'] };
  it('matches a thread by any post of it and returns the debate\'s own URL', () => {
    expect(backfillFor(d, ['https://delvingbitcoin.org/t/3789/12', 'https://gnusha.org/pi/bitcoindev/abc'])).toEqual([d.threads[0], d.threads[1]]);
  });
  it('skips threads of other debates, and refuses them when one debate runs', () => {
    expect(backfillFor(d, ['https://delvingbitcoin.org/t/x/3338/1'])).toEqual([]);
    expect(() => backfillFor(d, ['https://delvingbitcoin.org/t/x/3338/1'], true)).toThrow(/not one of the threads/);
  });
});

describe('userMessage', () => {
  it('tells the model which approach replaced a superseded one', () => {
    const msg = userMessage(debate, post);
    expect(msg).toMatch(/- joint: Core 10 design\..*Replaced by waystone on 2026-12-17/);
    expect(msg).toMatch(/- waystone: Waystone \(17 Dec\)\..*Replaced by waystone-bips on 2026-12-30/);
    expect(msg).toMatch(/- waystone-bips: Waystone\./);
  });
});
