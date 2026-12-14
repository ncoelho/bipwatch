import { loadDebates } from '@bipwatch/data';
import { describe, expect, it } from 'vitest';
import type { ModelClient } from '../src/model.ts';
import { fingerprint, runDebate, toStances, type DebateStanceOutput, type Post } from '../src/debate-stances.ts';

const debate = loadDebates().find((d) => d.slug === 'ecc-break')!;
const post: Post = {
  id: 7, source: 'delving', external_id: 'p7', author: 'calle', posted_at: new Date('2026-12-11T10:00:00Z'),
  title: null, thread_title: 'Design for a Bitcoin cryptography upgrade', url: 'https://delvingbitcoin.org/t/x/3338/20',
  body_text: 'NACK. this is too close to confiscation. Hashcover looks **fine** to me though.',
};
const ctx = { today: '2026-12-14', modelId: 'claude-opus-5-5' };
const out = (stances: DebateStanceOutput['stances']): DebateStanceOutput => ({ stances });
const s = (over: Partial<DebateStanceOutput['stances'][number]>) => ({ approach: 'joint', stance: 'nack' as const, condition: null, statement: 'Calle opposes the mandatory Tripwire.', quote: 'NACK. this is too close to confiscation.', ...over });

describe('toStances', () => {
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
