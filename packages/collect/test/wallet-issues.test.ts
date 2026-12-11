import { describe, expect, it } from 'vitest';
import { issueBody, normalizeIssue, walletIssuesCollector } from '../src/collectors/wallet-issues.ts';
import type { GithubApi } from '../src/collectors/github.ts';
import { buildMentionContext, documentMentions } from '../src/mentions.ts';
import type { RawItem } from '../src/types.ts';
import type { SearchItem } from '../src/wallet-issue-scan.ts';

const item = (n: number, title: string, extra: Partial<SearchItem> = {}): SearchItem => ({
  number: n,
  title,
  body: 'Please add it.',
  user: { login: 'alice' },
  created_at: '2025-03-01T10:00:00Z',
  html_url: `https://github.com/spesmilo/electrum/issues/${n}`,
  repository_url: 'https://api.github.com/repos/spesmilo/electrum',
  state: 'open',
  comments: 2,
  reactions: { total_count: 6 },
  ...extra,
});

const raw = (body: unknown): RawItem => ({
  id: 1, source: 'wallet-issues', external_id: 'x', content_hash: 'h', content_type: 'application/json',
  fetched_at: new Date(), meta: {}, body: JSON.stringify(body),
});

describe('normalizeIssue', () => {
  it('keeps title and body as the text and the search BIPs as mentions', () => {
    const [doc] = normalizeIssue(raw(issueBody(item(8847, 'Send to silent payment address'), [375, 352, 352])));
    expect(doc).toMatchObject({
      external_id: 'spesmilo/electrum#8847',
      thread_key: 'spesmilo/electrum#8847',
      author: 'alice',
      title: 'Send to silent payment address',
      body_text: 'Send to silent payment address\n\nPlease add it.',
      url: 'https://github.com/spesmilo/electrum/issues/8847',
    });
    expect(doc.mentions?.map((m) => [m.bip, m.method])).toEqual([[352, 'alias'], [375, 'alias']]);
  });

  it('merges the collector mentions with detected ones, one per BIP and method', () => {
    const ctx = buildMentionContext();
    const [doc] = normalizeIssue(raw(issueBody(item(1, 'Support BIP 352 silent payments'), [352])));
    const ms = documentMentions(doc, ctx).filter((m) => m.bip === 352);
    expect(ms.map((m) => m.method).sort()).toEqual(['alias', 'number']);
  });
});

describe('walletIssuesCollector', () => {
  it('archives each issue once with every BIP that found it, and skips pull requests', async () => {
    const pages: Record<string, SearchItem[]> = {
      '"silent payments"': [item(1, 'Silent payments'), item(2, 'PR', { pull_request: {} })],
      bip375: [item(1, 'Silent payments')],
    };
    const api: GithubApi = {
      rest: async (url) => {
        const q = decodeURIComponent(url);
        const key = Object.keys(pages).find((k) => q.includes(k));
        return { data: { total_count: 0, items: key ? pages[key] : [] } };
      },
      graphql: async () => { throw new Error('unused'); },
    };
    const out = [];
    for await (const x of walletIssuesCollector(api, 1, 0).fetch(null)) out.push(x.item);
    expect(out).toHaveLength(1);
    expect(JSON.parse(out[0].body).bips).toEqual([352, 375]);
    expect(out[0].meta).toEqual({ state: 'open', comments: 2, reactions: 6 });
  });
});
