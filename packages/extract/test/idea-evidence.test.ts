import { describe, expect, it } from 'vitest';
import { evidenceKinds, ideaGates, type Idea, type IdeaEvidence } from '@bipwatch/data';
import { batches, toEvidence, type Post } from '../src/idea-evidence.ts';

const idea = {
  slug: 'swiftsync',
  name: 'SwiftSync',
  summary: 'Validate the chain faster with a hints file.',
  problem: { text: 'IBD is slow.', quote: { text: 'slow', by: 'x', url: 'https://delvingbitcoin.org/t/swiftsync/1' } },
  layer: 'consensus',
  stage: 'proposed',
  threads: ['https://delvingbitcoin.org/t/swiftsync/1'],
  by: ['RubenSomsen'],
  date: '2025-04-09',
  related_bips: [],
  provenance: { extracted_by: 'model:x', extracted: '2026-12-14', reviewed_by: null },
} satisfies Idea;

const post = (id: number, body: string, date = '2025-05-01', author = 'theStack'): Post => ({
  id,
  source: 'delving',
  author,
  posted_at: new Date(`${date}T12:00:00Z`),
  thread_title: 'SwiftSync',
  body_text: body,
  url: `https://delvingbitcoin.org/t/swiftsync/1/${id}`,
});
const ctx = { today: '2026-12-14', modelId: 'claude-opus-5-5' };

describe('toEvidence', () => {
  it('keeps a verbatim quote from the post it names', () => {
    const { evidence, errors } = toEvidence(
      { evidence: [{ post: 1, kind: 'implementation', note: 'Sebastian Falbesoner wrote a proof of concept.', quote: "I've implemented a **proof-of-concept**" }] },
      idea,
      [post(1, "I've implemented a **proof-of-concept** of this proposal.")],
      ctx,
    );
    expect(errors).toEqual([]);
    expect(evidence[0]).toMatchObject({ idea: 'swiftsync', kind: 'implementation', by: 'theStack', source: { date: '2025-05-01' }, provenance: { reviewed_by: null } });
    expect(evidence[0]!.id).toMatch(/^ev-implementation-thestack-[0-9a-f]{8}$/);
  });
  it('rejects a paraphrase, a kind the layer does not use, a bad post number and a guessed gender', () => {
    const { evidence, errors } = toEvidence(
      {
        evidence: [
          { post: 1, kind: 'implementation', note: 'Someone wrote code for it here.', quote: 'I implemented it' },
          { post: 1, kind: 'adoption', note: 'A wallet will ship it soon.', quote: 'proof' },
          { post: 3, kind: 'measurement', note: 'Numbers were posted here.', quote: 'proof' },
          { post: 1, kind: 'analysis', note: 'He found a flaw in it.', quote: 'proof' },
        ],
      },
      idea,
      [post(1, "I've implemented a proof-of-concept.")],
      ctx,
    );
    expect(evidence).toEqual([]);
    expect(errors.join('\n')).toMatch(/not found verbatim/);
    expect(errors.join('\n')).toMatch(/kind "adoption" does not apply/);
    expect(errors.join('\n')).toMatch(/post 3 is not in this batch/);
    expect(errors.join('\n')).toMatch(/guesses a gender/);
  });
  it('drops evidence from before the idea, without an error', () => {
    const r = toEvidence({ evidence: [{ post: 1, kind: 'analysis', note: 'An older analysis of the scheme.', quote: 'attack' }] }, idea, [post(1, 'an attack on it', '2024-01-01')], ctx);
    expect(r).toEqual({ evidence: [], errors: [] });
  });
});

it('batches skip empty and overlong posts and cap the size', () => {
  const big = 'x'.repeat(35_000);
  const b = batches([post(1, big), post(2, ''), post(3, big), post(4, 'y'.repeat(50_000))]);
  expect(b.map((x) => x.map((p) => p.id))).toEqual([[1], [3]]);
});

describe('ideaGates', () => {
  it('follows the layer, ticks code gates from the idea and activity', () => {
    expect(evidenceKinds('applications')).toEqual(['user-need', 'implementation', 'adoption']);
    const ev = { kind: 'implementation', source: { url: 'u', quote: 'q', date: '2025-05-01' } } as IdeaEvidence;
    const g = ideaGates({ ...idea, stage: 'drafting' }, [ev], { posts: 30, people: 6, people_7d: 0, people_30d: 0, posts_30d: 0, last: '2026-12-01' });
    expect(g.map((x) => [x.id, x.met])).toEqual([
      ['problem', true],
      ['discussed', true],
      ['analysis', false],
      ['spec', true],
      ['implementation', true],
      ['measurement', false],
    ]);
    expect(ideaGates(idea, [], null).find((x) => x.id === 'discussed')!.met).toBe(false);
  });
});
