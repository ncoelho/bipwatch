import { describe, expect, it } from 'vitest';
import { byActivity, debateOfThread, lastUpdated, mainApproaches, standing, threadKey } from '../src/lib/debates.ts';

describe('threadKey', () => {
  it('keys a Delving Bitcoin topic by its number, whichever post the URL names', () => {
    const k = threadKey('https://delvingbitcoin.org/t/design-for-a-bitcoin-cryptography-upgrade/3338/1');
    expect(threadKey('https://delvingbitcoin.org/t/design-for-a-bitcoin-cryptography-upgrade/3338/17')).toBe(k);
    expect(threadKey('https://delvingbitcoin.org/t/design-for-a-bitcoin-cryptography-upgrade/3338')).toBe(k);
    expect(threadKey('https://delvingbitcoin.org/t/3338')).toBe(k);
    expect(threadKey('https://delvingbitcoin.org/t/other/3339/1')).not.toBe(k);
  });
  it('drops a trailing slash elsewhere', () => {
    expect(threadKey('https://gnusha.org/pi/bitcoindev/abc@x/')).toBe(threadKey('https://gnusha.org/pi/bitcoindev/abc@x'));
  });
});

describe('debateOfThread', () => {
  const debates = [
    { slug: 'a', threads: ['https://delvingbitcoin.org/t/one/100/1'] },
    { slug: 'b', threads: ['https://gnusha.org/pi/bitcoindev/m@x/'] },
    { slug: 'c' },
  ];
  it('finds the debate that follows a thread', () => {
    expect(debateOfThread('https://delvingbitcoin.org/t/one/100/5', debates)?.slug).toBe('a');
    expect(debateOfThread('https://gnusha.org/pi/bitcoindev/m@x', debates)?.slug).toBe('b');
  });
  it('finds none for a thread no debate lists', () => {
    expect(debateOfThread('https://delvingbitcoin.org/t/two/200/1', debates)).toBeUndefined();
  });
});

describe('lastUpdated', () => {
  const s = (extracted: string) => ({ provenance: { extracted_by: 'model:x', extracted, reviewed_by: null } });
  it('takes the day positions were last added when it is later than the debate edit', () => {
    expect(lastUpdated({ updated: '2026-12-18' }, [s('2026-12-17'), s('2026-12-19')])).toBe('2026-12-19');
  });
  it('keeps the debate edit date when it is the latest, or there are no positions', () => {
    expect(lastUpdated({ updated: '2026-12-18' }, [s('2026-12-10')])).toBe('2026-12-18');
    expect(lastUpdated({ updated: '2026-12-18' }, [])).toBe('2026-12-18');
  });
});

describe('byActivity', () => {
  type D = Parameters<typeof byActivity>[0];
  type S = Parameters<typeof byActivity>[1][number];
  const ap = (id: string, date: string, superseded = false) => ({ id, date, ...(superseded ? { superseded_by: { approach: 'b', date } } : {}) });
  const d = { approaches: [ap('old', '2026-12-01'), ap('a', '2026-12-02'), ap('b', '2026-12-10'), ap('c', '2026-12-03'), ap('gone', '2026-12-01', true)] } as unknown as D;
  const st = (approach: string, who: string, date: string) => ({ approach, subject: { name: who }, source: { date }, provenance: { extracted: date } }) as unknown as S;
  const stances = [
    // a: many people, all long ago; b: fewer, all this week; c: one this week.
    st('a', 'p1', '2026-12-02'), st('a', 'p2', '2026-12-02'), st('a', 'p3', '2026-12-03'),
    st('b', 'p1', '2026-12-19'), st('b', 'p4', '2026-12-20'),
    st('c', 'p5', '2026-12-15'),
    st('gone', 'p6', '2026-12-20'), st('gone', 'p7', '2026-12-20'), st('gone', 'p8', '2026-12-20'),
  ];
  it('puts the busiest of the last week first, then the most people, then the newest', () => {
    expect(byActivity(d, stances).map((a) => a.id)).toEqual(['b', 'c', 'a', 'old']);
  });
  it('leaves replaced approaches out, and picks the main ones the same way', () => {
    expect(byActivity(d, stances).some((a) => a.id === 'gone')).toBe(false);
    expect(mainApproaches(d, stances, 2).map((a) => a.id)).toEqual(['b', 'c']);
  });
});

describe('standing: support someone has moved on from', () => {
  const d = {
    approaches: [
      { id: 'old', date: '2026-12-05' }, { id: 'other', date: '2026-12-05' }, { id: 'new', date: '2026-12-19' },
      { id: 'gone', date: '2026-12-01', superseded_by: { approach: 'new', date: '2026-12-19' } },
    ],
  } as never;
  const st = (approach: string, stance: string, date: string, name = 'Ann') => ({ id: `${name}-${approach}-${date}`, approach, stance, subject: { name }, source: { date }, provenance: { extracted: date } });
  const kept = (...s: ReturnType<typeof st>[]) => standing(d, s as never).map((x) => x.id);

  it('leaves out every post backing the older proposal once they back one proposed later', () => {
    expect(kept(st('new', 'concept-ack', '2026-12-20'), st('old', 'concept-ack', '2026-12-12'), st('old', 'nack', '2026-12-10'))).toEqual(['Ann-new-2026-12-20']);
  });
  it('keeps support for two proposals that were both on the table', () => {
    expect(kept(st('old', 'ack', '2026-12-12'), st('other', 'ack', '2026-12-10'))).toHaveLength(2);
    expect(kept(st('old', 'ack', '2026-12-21'), st('new', 'ack', '2026-12-20'))).toHaveLength(2);
  });
  it('keeps objections, replaced approaches, other people, and support when the newer one is not backed', () => {
    expect(kept(st('new', 'concept-ack', '2026-12-20'), st('old', 'nack', '2026-12-12'))).toHaveLength(2);
    expect(kept(st('new', 'concept-ack', '2026-12-20'), st('gone', 'concept-ack', '2026-12-08'))).toHaveLength(2);
    expect(kept(st('new', 'concept-ack', '2026-12-20', 'Bob'), st('old', 'concept-ack', '2026-12-12'))).toHaveLength(2);
    expect(kept(st('new', 'nack', '2026-12-20'), st('old', 'concept-ack', '2026-12-12'))).toHaveLength(2);
  });
});
