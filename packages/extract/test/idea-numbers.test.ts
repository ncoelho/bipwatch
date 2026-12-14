import { describe, expect, it } from 'vitest';
import { applyFound, graduate, numberOf, sharesName, threadPatterns, type PullRequest } from '../src/idea-numbers.ts';
import type { Idea } from '@bipwatch/data';

const pr = (number: number, title: string, opened: string, author = 'starter'): PullRequest => ({ number, title, author, opened, url: `https://github.com/bitcoin/bips/pull/${number}` });
const post = (author: string, body: string, date = '2026-08-21') => ({ author, body, date, url: `https://github.com/bitcoin/bips/pull/1#c-${author}` });

describe('numberOf', () => {
  it('reads an editor assignment', () => {
    expect(numberOf(pr(2241, 'Stale tip relay', '2026-08-05'), [post('murchandamus', 'Thanks! I’m assigning BIP332 to this proposal.')], [], new Map())?.bip).toBe(332);
    expect(numberOf(pr(2294, 'Exposure', '2026-09-17'), [post('jonatack', 'COMMENTED: Assigned 362. Please update.')], [], new Map())?.bip).toBe(362);
  });
  it('ignores the author, quoted lines and "unassigned"', () => {
    const p = pr(1, 'x', '2026-01-01');
    expect(numberOf(p, [post('starter', 'Assigned 400.')], [], new Map())).toBeNull();
    expect(numberOf(p, [post('other', '> assigned BIP454\n\nThanks!')], [], new Map())).toBeNull();
    expect(numberOf(p, [post('other', 'an unassigned 1234 feature id')], [], new Map())).toBeNull();
  });
  it('rejects the number of an older BIP the pull request only edits', () => {
    expect(numberOf(pr(2388, 'BIP 360: restore depth-zero Script execution', '2026-12-04'), [], [], new Map([[360, '2024-12-18']]))).toBeNull();
    expect(numberOf(pr(2400, 'BIP445: FROST signing', '2026-06-01'), [], [], new Map([[445, '2026-07-01']]))?.bip).toBe(445);
  });
});

describe('graduate', () => {
  const idea = { name: 'mr() Output Script Descriptors', date: '2026-12-04' };
  it('drops linked pull requests named unlike the idea', () => {
    expect(sharesName(idea.name, 'BIP draft: SHRINCS: a hash-based semi-stateful signature scheme')).toBe(false);
    expect(sharesName(idea.name, 'BIP 360: restore depth-zero Script execution')).toBe(false);
    expect(graduate(idea, [], [pr(2407, 'BIP draft: SHRINCS', '2026-12-10')], () => ({ posts: [], commits: [] }), new Map())).toEqual({});
  });
  it('keeps a pull request that links the thread, and prefers one with a number', () => {
    const f = graduate(
      { name: 'Unspendable keys in descriptors', date: '2023-12-19' },
      [pr(1746, 'BIP Draft: unspendable() Descriptor Key Expression', '2025-01-17'), pr(2340, 'BIP395: Unspendable Internal Keys', '2026-11-01')],
      [],
      (p) => ({ posts: p.number === 2340 ? [post('jonatack', 'Assigned 395.', '2026-11-04')] : [], commits: [] }),
      new Map(),
    );
    expect(f.bips_pr?.number).toBe(2340);
    expect(f.numbered).toMatchObject({ bip: 395, date: '2026-11-04' });
  });
  it('a linked draft with the same name makes the idea drafting', () => {
    const i = { stage: 'proposed', name: 'SHRINCS', date: '2025-12-11' } as Idea;
    const f = graduate(i, [], [pr(2407, 'BIP draft: SHRINCS: a hash-based semi-stateful signature scheme', '2026-12-10')], () => ({ posts: [], commits: [] }), new Map());
    expect(f).toEqual({ bips_pr: { number: 2407, url: 'https://github.com/bitcoin/bips/pull/2407' } });
    expect(applyFound(i, f).stage).toBe('drafting');
  });
});

it('threadPatterns match a Delving topic by id and a list post by message id', () => {
  const [d, m] = threadPatterns(['https://delvingbitcoin.org/t/stale-tip-relay/1873', 'https://gnusha.org/pi/bitcoindev/abc.def@mail.gmail.com/']);
  expect(new RegExp(d!.replace('\\M', '\\b')).test('see https://delvingbitcoin.org/t/renamed-slug/1873/4')).toBe(true);
  expect(m).toBe('abc\\.def@mail\\.gmail\\.com');
});
