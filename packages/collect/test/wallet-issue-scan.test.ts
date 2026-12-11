import { describe, expect, it } from 'vitest';
import { searchQuery, summarise, titleKind, type SearchItem } from '../src/wallet-issue-scan.ts';

describe('searchQuery', () => {
  it('ORs the terms in titles, keeps issues only and leaves out the spec repo', () => {
    expect(searchQuery(['"silent payment"', 'sp1q'])).toBe('"silent payment" OR sp1q in:title is:issue -repo:bitcoin/bips');
  });
});

describe('titleKind', () => {
  it('tells problems from requests', () => {
    expect(titleKind("Can't send to bc1p address")).toBe('problem');
    expect(titleKind('Invalid address error for bech32m')).toBe('problem');
    expect(titleKind('Support silent payments')).toBe('request');
    expect(titleKind('Add BIP353 human-readable names')).toBe('request');
    expect(titleKind('Silent payments tracking')).toBe('other');
  });
});

describe('summarise', () => {
  const item = (title: string, repo: string, reactions = 0, extra: Partial<SearchItem> = {}): SearchItem => ({
    number: 1,
    created_at: '2026-01-01T00:00:00Z',
    title,
    html_url: `https://github.com/${repo}/issues/1`,
    repository_url: `https://api.github.com/repos/${repo}`,
    state: 'open',
    comments: 0,
    reactions: { total_count: reactions },
    ...extra,
  });

  it('counts kinds, repos and reactions, skips pull requests and keeps the most-reacted samples', () => {
    const s = summarise(
      352,
      40,
      [
        item('Support silent payments', 'a/wallet', 12),
        item("Can't send to sp1q address", 'b/wallet', 30, { state: 'closed' }),
        item('Silent payments tracking', 'a/wallet', 1),
        item('Add silent payments', 'c/lib', 0, { pull_request: {} }),
      ],
      1,
    );
    expect(s).toMatchObject({ bip: 352, total: 40, read: 3, problem: 1, request: 1, open: 2, reactions: 43 });
    expect(s.repos).toEqual([['a/wallet', 2], ['b/wallet', 1]]);
    expect(s.samples).toEqual([
      { kind: 'problem', repo: 'b/wallet', title: "Can't send to sp1q address", url: 'https://github.com/b/wallet/issues/1', reactions: 30 },
    ]);
  });
});
