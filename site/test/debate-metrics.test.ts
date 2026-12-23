import { describe, expect, it } from 'vitest';
import { debateMetrics, leadLine, moves } from '../src/lib/debate-metrics.ts';
import { raceSvg, smooth, ticks } from '../src/lib/race.ts';

const d = {
  slug: 'x',
  approaches: [
    { id: 'old', name: 'Old', date: '2026-12-05' }, { id: 'new', name: 'New', date: '2026-12-08' },
    { id: 'gone', name: 'Gone', date: '2026-12-01', superseded_by: { approach: 'new', date: '2026-12-08' } },
  ],
} as never;
const st = (name: string, approach: string, stance: string, date: string) => ({ id: `${name}-${approach}-${date}`, approach, stance, subject: { name }, source: { date, url: `https://p/${name}/${approach}` }, provenance: { extracted: '2026-12-11' } });
const rd = (handle: string, approach: string, on: string, name = handle) => ({ handle, name, approach, provenance: { submitted_at: `${on}T10:00:00Z` } });
// Newest first, as loadDebateStances gives them.
const stances = [
  st('Cy', 'old', 'concept-ack', '2026-12-11'),
  st('Ann', 'new', 'concept-ack', '2026-12-10'), st('Bob', 'new', 'nack', '2026-12-09'),
  st('Bob', 'old', 'concept-ack', '2026-12-07'), st('Ann', 'old', 'concept-ack', '2026-12-06'), st('Eve', 'gone', 'nack', '2026-12-02'),
] as never;
const readers = [rd('zed', 'new', '2026-12-10'), rd('ann', 'new', '2026-12-10'), rd('late', 'new', '2026-12-11')] as never;

describe('debateMetrics', () => {
  const m = debateMetrics(d, stances, readers)!;
  const of = (id: string) => m.series.find((s) => s.id === id)!;
  it('ends on the last full day before the newest reading, and starts at the first position on a current proposal', () => {
    expect(m.days).toEqual(['2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10']);
  });
  it('counts support by day, without the support people moved on from or replaced proposals', () => {
    expect(of('old').for).toEqual([1, 2, 2, 2, 1]);
    expect(of('new').for).toEqual([0, 0, 0, 0, 1]);
    expect(of('new').against).toEqual([0, 0, 0, 1, 1]);
    expect(m.series.some((s) => s.id === 'gone')).toBe(false);
  });
  it('counts someone who is both a developer and a reader for a proposal once', () => {
    expect(of('new').readers.at(-1)).toBe(1);
  });
  it('sums a window, and a longer window than the debate counts from nothing', () => {
    const w = m.window(1);
    expect(w.gains).toEqual([{ id: 'new', name: 'New', for: 1, against: 0 }, { id: 'old', name: 'Old', for: -1, against: 0 }]);
    expect([w.people, w.positions, w.shares]).toEqual([0, 1, 2]);
    expect(m.window(7).gains.find((g) => g.id === 'old')!.for).toBe(1);
  });
  it('is null without positions', () => expect(debateMetrics(d, [], [])).toBeNull());
});

describe('moves', () => {
  it('names who went from an older proposal to a newer one, with the post', () => {
    expect(moves(d, stances)).toEqual([{ name: 'Ann', from: 'old', to: 'new', date: '2026-12-10', url: 'https://p/Ann/new' }]);
  });
});

describe('leadLine', () => {
  it('names ties together and stays quiet about nothing', () => {
    expect(leadLine([{ name: 'A', for: 3, against: 0 }, { name: 'B', for: 3, against: 2 }])).toBe('A and B gained the most support, with 3 more developers each. B drew the most objections, with 2 more.');
    expect(leadLine([{ name: 'A', for: -1, against: 0 }])).toBe('No proposal gained support among developers.');
  });
});

describe('race', () => {
  it('goes through every number and never past it', () => {
    const ys = [4, 17, 19, 20, 20, 23, 7, 7], f = smooth(ys);
    ys.forEach((y, i) => expect(f(i)).toBeCloseTo(y));
    for (let i = 0; i < ys.length - 1; i++) for (let t = 0; t <= 1; t += 0.05) {
      expect(f(i + t)).toBeGreaterThanOrEqual(Math.min(ys[i], ys[i + 1]) - 1e-9);
      expect(f(i + t)).toBeLessThanOrEqual(Math.max(ys[i], ys[i + 1]) + 1e-9);
    }
  });
  it('picks round axis steps that reach the top', () => {
    expect(ticks(76)).toEqual([0, 20, 40, 60, 80]);
    expect(ticks(3)).toEqual([0, 1, 2, 3]);
  });
  it('draws only proposals that have started, and escapes names', () => {
    const r = (id: string, devs: number[]) => ({ id, name: `<${id}>`, color: '#fff', icon: '<svg width="32" height="32"></svg>', devs, readers: devs.map(() => 0) });
    const race = { days: ['2026-12-01', '2026-12-02', '2026-12-03'], runners: [r('a', [1, 2, 3]), r('b', [0, 0, 5]), r('c', [0, 0, 0])] };
    expect(raceSvg(race, 1, false)).not.toContain('&#60;b&#62;');
    const done = raceSvg(race, 2, false);
    expect(done).toContain('&#60;b&#62; 5, &#60;a&#62; 3');
    expect(done).not.toContain('&#60;c&#62;');
  });
});
