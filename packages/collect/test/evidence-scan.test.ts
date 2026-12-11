import { describe, expect, it } from 'vitest';
import { isStrong, painHits, snippet, tally, type BipCount } from '../src/evidence-scan.ts';

describe('painHits', () => {
  it('finds reports about users', () => {
    expect(painHits('Our users keep asking why the address is so long')).toEqual(['users-report']);
    expect(painHits('We had dozens of support tickets about it')).toEqual(['support']);
    expect(painHits("Exchanges can't send to bc1p yet")).toEqual(['cant-send']);
    expect(painHits('Some wallets reject the address type entirely')).toEqual(['address-rejected']);
    expect(painHits('We ran a survey of 400 wallet users')).toEqual(['user-research']);
    expect(painHits('Customers lost funds when the label was dropped')).toEqual(['users-report', 'funds-lost']);
    expect(painHits('users actually confuse them for email addresses')).toEqual(['users-report']);
  });

  it('marks developer confusion as weak', () => {
    const ids = painHits("I'm confused by this paragraph of the spec");
    expect(ids).toEqual(['confusion']);
    expect(isStrong(ids)).toBe(false);
    expect(isStrong(painHits('a survey of users'))).toBe(true);
  });

  it('ignores protocol talk that only says "users"', () => {
    expect(painHits('the community must decide what to do with the lost coins')).toEqual([]);
    expect(painHits('a useful survey of these techniques')).toEqual([]);
    expect(painHits('This lets users spend the output with a script path.')).toEqual([]);
    expect(painHits('The scanning cost for light clients is O(n).')).toEqual([]);
    expect(painHits('')).toEqual([]);
  });
});

describe('snippet', () => {
  it('returns text around the first match on one line', () => {
    const text = `${'a '.repeat(100)}people complained\nabout fees ${'b '.repeat(100)}`;
    const s = snippet(text, 60)!;
    expect(s).toContain('people complained about fees');
    expect(s.length).toBeLessThanOrEqual(60);
  });
  it('is null without a match', () => expect(snippet('nothing here')).toBeNull());
});

describe('tally', () => {
  const fresh = (bip: number): BipCount => ({ bip, docs: 0, hits: 0, weak: 0, bySource: {}, byPhrase: {}, samples: [] });

  it('counts each tracked BIP a document mentions, and skips the rest', () => {
    const counts = new Map([[352, fresh(352)], [54, fresh(54)]]);
    tally(counts, { bips: [352, 999], source: 'delving', url: 'u1', text: 'users complained' }, 1);
    tally(counts, { bips: [352, 54], source: 'github', url: 'u2', text: 'no match' }, 1);
    tally(counts, { bips: [352], source: 'delving', url: 'u3', text: 'we ran a survey' }, 1);
    tally(counts, { bips: [352], source: 'github', url: 'u4', text: 'this wording is confusing' }, 1);
    expect(counts.get(352)).toMatchObject({
      docs: 4,
      hits: 2,
      weak: 1,
      bySource: { delving: 2 },
      byPhrase: { 'users-report': 1, complaint: 1, 'user-research': 1 },
      samples: [{ url: 'u1' }],
    });
    expect(counts.get(54)).toMatchObject({ docs: 1, hits: 0 });
    expect(counts.has(999)).toBe(false);
  });
});
