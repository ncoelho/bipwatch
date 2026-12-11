import type { Collector, DocumentInput, RawItem, RawItemInput } from '../types.ts';
import { BIP_TERMS, searchPage, searchQuery, type SearchItem } from '../wallet-issue-scan.ts';
import { httpGithubApi, type GithubApi } from './github.ts';

/**
 * Wallet and library issues that name an application BIP in their title
 * (research evidence MVP, step 3). Users ask wallets for features and report
 * what goes wrong there, which the developer archive rarely shows (step 1
 * found 26 such posts in it, against about 1,900 issues).
 *
 * Each run repeats the title searches of `npm run wallet-issue-scan`, most
 * reacted first, and archives each issue once with the BIPs whose search
 * found it. Only the opening post is kept, not comments. Mentions come from
 * those searches (the BIP's terms, such as "bc1p" for BIP 341), stored with
 * method "alias", plus the usual detection.
 *
 * A separate source, so the discussion counts (week export), the stance and
 * work tasks and the freshness monitor leave it alone; only the evidence
 * task reads it.
 */

export const WALLET_ISSUE_PAGES = 3;

export interface IssueBody {
  repo: string;
  number: number;
  title: string;
  body: string;
  author: string | null;
  created_at: string;
  url: string;
  /** BIPs whose title search found the issue. */
  bips: number[];
}

/** One search result as the archived body. Reactions and state change often, so they go in meta, not the hashed body. */
export function issueBody(it: SearchItem, bips: number[]): IssueBody {
  return {
    repo: it.repository_url.replace('https://api.github.com/repos/', ''),
    number: it.number,
    title: it.title,
    body: it.body ?? '',
    author: it.user?.login ?? null,
    created_at: it.created_at,
    url: it.html_url,
    bips: [...new Set(bips)].sort((a, b) => a - b),
  };
}

export function normalizeIssue(raw: RawItem): DocumentInput[] {
  const b = JSON.parse(raw.body) as IssueBody;
  const key = `${b.repo}#${b.number}`;
  return [
    {
      external_id: key,
      thread_key: key,
      author: b.author ?? undefined,
      posted_at: new Date(b.created_at),
      title: b.title,
      // The title is part of the text so a quote may come from it.
      body_text: `${b.title}\n\n${b.body}`.trim(),
      url: b.url,
      mentions: b.bips.map((bip) => ({ bip, method: 'alias' as const, snippet: b.title.slice(0, 200) })),
    },
  ];
}

export function walletIssuesCollector(api?: GithubApi, pages = WALLET_ISSUE_PAGES, pauseMs?: number): Collector {
  return {
    source: 'wallet-issues',
    async *fetch() {
      const gh = api ?? httpGithubApi();
      const found = new Map<string, { item: SearchItem; bips: number[] }>();
      for (const [bip, terms] of Object.entries(BIP_TERMS)) {
        let url: string | undefined = `/search/issues?q=${encodeURIComponent(searchQuery(terms))}&per_page=100&sort=reactions&order=desc`;
        for (let page = 0; url && page < pages; page++) {
          const { data, next } = await searchPage(gh, url, pauseMs);
          for (const item of (data as { items: SearchItem[] }).items) {
            if (item.pull_request) continue;
            const seen = found.get(item.html_url);
            if (seen) seen.bips.push(Number(bip));
            else found.set(item.html_url, { item, bips: [Number(bip)] });
          }
          url = next;
        }
      }
      // Not incremental: every run takes the current top issues, and the
      // archive skips the ones it already holds by content hash.
      const cursor = new Date().toISOString().slice(0, 10);
      for (const { item, bips } of found.values()) {
        const body = issueBody(item, bips);
        const out: RawItemInput = {
          external_id: `${body.repo}#${body.number}`,
          url: body.url,
          content_type: 'application/json',
          body: JSON.stringify(body),
          meta: { state: item.state, comments: item.comments, reactions: item.reactions?.total_count ?? 0 },
        };
        yield { item: out, cursor };
      }
    },
    normalize: normalizeIssue,
  };
}
