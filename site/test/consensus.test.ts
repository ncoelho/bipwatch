import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { canonicalName, loadAll, loadPeople, type BipBundle, type Claim } from '@bipwatch/data';
import { gatesOf, positions, rank, silent, softForks, blockingLine, type Ranked } from '../src/lib/consensus.ts';

// Gate states from docs/consensus-ui/expected/gates.expected.json. Counts in
// that file were taken at c70f0fb and move with the data; states do not.
const expected = JSON.parse(readFileSync(new URL('../../docs/consensus-ui/expected/gates.expected.json', import.meta.url), 'utf8')) as {
  bips: { bip: number; gates: Record<string, string>; passed: number; part_way: number; widget_state: string }[];
  active: { bip: number; gates: Record<string, string>; passed: number; widget_state: string }[];
};

describe('gates on the real data', () => {
  const all = loadAll();
  const byNumber = new Map(all.map((b) => [b.bip.number, b]));
  for (const e of [...expected.bips, ...expected.active]) {
    it(`BIP ${e.bip} matches the expected gates`, () => {
      const r = gatesOf(byNumber.get(e.bip)!);
      expect(r.gates).toEqual(e.gates);
      expect(r.passed).toBe(e.passed);
      expect(r.widgetState).toBe(e.widget_state);
    });
  }
  it('lists the tracked soft forks and leaves deployed ones out of the ranking', () => {
    const forks = softForks(all, canonicalName(loadPeople())).filter((f) => f.tracked);
    const ranked = rank(forks.map((f) => f.result));
    expect(ranked[0].bip).toBe(54);
    expect(ranked.some((r) => r.bip === 141 || r.bip === 341)).toBe(false);
  });
});

let n = 0;
const claim = (over: Partial<Claim>): Claim =>
  ({
    id: `c${++n}`,
    bip: 9,
    kind: 'stance',
    statement: 'A statement.',
    scope: 'proposal',
    stance: 'concept-ack',
    subject: { name: 'Alice', type: 'person' },
    applies_to_version: '1.0.0',
    source: { url: 'https://x.test', type: 'forum', date: '2026-01-01', retrieved: '2026-01-02' },
    provenance: { extracted_by: 'model:m', extracted: '2026-01-02', reviewed_by: null },
    ...over,
  }) as Claim;
const bundle = (status: string, claims: Claim[], version = '1.0.0'): BipBundle =>
  ({ bip: { number: 9, title: 'T', status, version, layer: 'Consensus (soft fork)', bipwatch: { tracked: true } }, claims, needs: null }) as unknown as BipBundle;

describe('gatesOf', () => {
  it('passes the full-node gate only for Bitcoin Core shipped or merged', () => {
    const impl = (name: string, state: string) => claim({ kind: 'implementation', subject: { name, type: 'node' }, implementation: { state } } as Partial<Claim>);
    expect(gatesOf(bundle('Complete', [impl('Bitcoin Core', 'merged')])).gates.runs_in_full_node).toBe('pass');
    expect(gatesOf(bundle('Complete', [impl('Bitcoin Inquisition', 'shipped')])).gates.runs_in_full_node).toBe('part');
    expect(gatesOf(bundle('Complete', [impl('Bitcoin Core', 'planned')])).gates.runs_in_full_node).toBe('todo');
    expect(gatesOf(bundle('Complete', [])).gates.runs_in_full_node).toBe('nodata');
  });
  it('blocks on open objections, and names the blocking gates in order', () => {
    const r = gatesOf(bundle('Complete', [claim({ kind: 'objection', status: 'open' }), claim({ kind: 'objection', status: 'addressed' })]));
    expect(r.openObjections).toBe(1);
    expect(r.blocking).toEqual(['objections_answered', 'activation_method']);
    expect(blockingLine(r)).toBe('objections answered and activation method in the spec');
  });
});

describe('rank', () => {
  const r = (bip: number, passed: number, partWay: number, people: number, openObjections: number): Ranked =>
    ({ bip, passed, partWay, people, openObjections, widgetState: 'gathering-positions' }) as Ranked;
  it('orders by gates passed, part-way, positions, fewer objections, then number', () => {
    const order = rank([r(5, 0, 0, 3, 9), r(4, 0, 0, 3, 2), r(3, 0, 0, 0, 0), r(2, 0, 1, 0, 50), r(1, 1, 0, 0, 99)]).map((x) => x.bip);
    expect(order).toEqual([1, 2, 4, 5, 3]);
  });
});

describe('positions', () => {
  const canon = (s: string) => (s === 'alice' ? 'Alice' : s);
  const b = bundle('Complete', [
    claim({ stance: 'nack', source: { url: 'u', type: 'forum', date: '2025-01-01', retrieved: 'r' }, applies_to_version: '0.9.0' }),
    claim({ subject: { name: 'alice', type: 'person' }, stance: 'ack', source: { url: 'u', type: 'forum', date: '2026-02-01', retrieved: 'r' } }),
    claim({ subject: { name: 'Bob', type: 'person' }, stance: 'conditional', scope: 'change' }),
    claim({ subject: { name: 'Bob', type: 'person' }, kind: 'task' }),
    claim({ subject: { name: 'Carol', type: 'person' }, kind: 'task' }),
  ]);
  it('keeps the latest proposal stance per person, merging handles', () => {
    const [alice] = positions(b, canon);
    expect(positions(b, canon)).toHaveLength(1);
    expect(alice.lane).toBe('ack');
    expect(alice.changed).toBe(true);
    expect(alice.stale).toBe(false);
    expect(alice.history).toHaveLength(2);
  });
  it('lists people with two or more claims and no position as silent', () => {
    expect(silent(b, canon)).toEqual([{ name: 'Bob', claims: 2 }]);
  });
});

describe('chainModel', () => {
  const blk = (height: number, pool: string, good: boolean) => ({ height, pool, coinbase_locktime: good ? height - 1 : 0, coinbase_sequence_final: !good });
  it('counts valid and failing blocks per pool under BIP 54', async () => {
    const { chainModel, CHAIN_RULES } = await import('../src/lib/consensus.ts');
    const m = chainModel([blk(10, 'a', true), blk(11, 'a', true), blk(12, 'b', false), blk(13, 'b', true)], CHAIN_RULES[54]);
    expect([m.mined, m.valid, m.failing, m.per100]).toEqual([4, 3, 1, 75]);
    expect(m.worst?.id).toBe('b');
    expect(m.states).toEqual(['ok', 'ok', 'bad', 'ok']);
  });
  it('has nothing to check without a rule', async () => {
    const { chainModel } = await import('../src/lib/consensus.ts');
    expect(chainModel([blk(10, 'a', true)]).states).toEqual(['grey']);
  });
});

describe('consensus map', () => {
  it('places the timeline: earlier gutter, then 2024 to 2027 over 91%', async () => {
    const { xOf, stack } = await import('../src/lib/consensus-map.ts');
    expect(xOf('2019-03-01')).toBe(3.5);
    expect(xOf('2024-01-01')).toBe(7);
    expect(xOf('2027-01-01')).toBe(98);
    const p = (name: string) => ({ name }) as never;
    const { faces, levels } = stack([p('a'), p('b'), p('c')], (x: { name: string }) => (x.name === 'c' ? '2026-01-01' : '2025-01-01'));
    expect(levels).toBe(2);
    expect(faces.map((f) => f.level)).toEqual([0, 1, 0]);
  });
  it('spreads dots over a sector by stance first', async () => {
    const { place } = await import('../src/lib/consensus-map.ts');
    const d = (id: string, kind: 'ack' | 'nack' | 'silent') => ({ id, group: 'signed' as const, kind, weight: 1, current: true, sample: false, size: 8 });
    expect(place([d('n', 'nack'), d('s', 'silent'), d('a', 'ack')], 246, 354, [192]).map((x) => x.id)).toEqual(['a', 'n', 's']);
  });
  it('keeps the sentiment proportions in the ring', async () => {
    const { sentimentTicks } = await import('../src/lib/consensus-map.ts');
    const t = sentimentTicks({ support: 77, unsure: 17, oppose: 26 });
    expect(t).toHaveLength(120);
    expect(t.filter((x) => x === 'oppose')).toHaveLength(26);
  });
});

describe('trackRows', () => {
  it('stacks close marks in new rows and reuses a row once it is clear', async () => {
    const { trackRows } = await import('../src/lib/view.ts');
    expect(trackRows([10, 11, 12, 20], 2.5, 5)).toEqual({ rows: [0, 1, 2, 0], used: 3 });
  });
  it('shares the row that frees up first past maxRows', async () => {
    const { trackRows } = await import('../src/lib/view.ts');
    expect(trackRows([10, 10.5, 11], 2.5, 2).rows).toEqual([0, 1, 0]);
  });
});
