/**
 * npm run wallet-issue-scan -- [--bip <n>]... [--pages <n>] [--samples <n>]
 *
 * Research evidence MVP, step 1b. The archive holds little first-hand user
 * evidence (see evidence-scan.ts), so this measures the next place to look:
 * issues in wallet and library repositories, where users report problems
 * and ask for features. For each application BIP it runs one GitHub issue
 * title search over all of GitHub, reads up to `--pages` pages of 100 results
 * (titles, repositories, reactions; no bodies), and reports:
 *
 * - total issues matching the BIP's terms;
 * - how many look like a problem report and how many like a feature request,
 *   from the title alone;
 * - the repositories with the most matching issues;
 * - the reactions on them, a rough count of people who want it.
 *
 * Read-only. Needs GITHUB_TOKEN (locally: export GITHUB_TOKEN=$(gh auth token)).
 * The search API allows 30 queries a minute; the client waits when limited.
 */
import { parseArgs } from 'node:util';
import { httpGithubApi, type GithubApi } from './collectors/github.ts';

/**
 * Search terms per BIP, matched in issue titles only. Specific words only: a
 * generic word ("signature", "address") would count unrelated issues, and a
 * spaced BIP number ("bip 21") matches every issue numbered #21 on GitHub.
 * Protocol and consensus BIPs (22, 54, 141, 324, 448, 458, 460) are left
 * out: their users are node and protocol developers, not wallet users, and
 * their evidence is benchmarks and demonstrations. 361 shares its words
 * with 360 and is left out too.
 */
export const BIP_TERMS: Record<number, string[]> = {
  77: ['payjoin'],
  93: ['codex32'],
  321: ['bip21', 'bip321'],
  322: ['bip322'],
  341: ['bc1p', 'bech32m', '"taproot address"'],
  352: ['"silent payments"', '"silent payment"', 'sp1q'],
  353: ['bip353', '"dns payment instructions"'],
  360: ['p2mr', 'p2qrh'],
  375: ['bip375'],
};

/** Repositories whose issues are the spec's own discussion, not users'. */
export const EXCLUDE_REPOS = ['bitcoin/bips'];

/** One search query: the BIP's terms ORed in titles, issues only, spec repo excluded. */
export function searchQuery(terms: string[]): string {
  return [terms.join(' OR '), 'in:title', 'is:issue', ...EXCLUDE_REPOS.map((r) => `-repo:${r}`)].join(' ');
}

const PROBLEM = /\b(?:error|errors|fail(?:s|ed|ing|ure)?|can(?:no|')t|unable|invalid|bug|crash(?:es|ed)?|not (?:working|supported|recogni[sz]ed|valid)|doesn't work|does not work|reject(?:s|ed)?|broken|wrong|lost|stuck|issue with)\b/i;
const REQUEST = /\b(?:support(?:ing)?|add(?:ing)?|implement(?:ing|ation)?|feature|request|enable|allow|integrat(?:e|ion)|would be nice|please)\b/i;

/** What a title suggests: a problem someone hit, a request, or neither. */
export function titleKind(title: string): 'problem' | 'request' | 'other' {
  if (PROBLEM.test(title)) return 'problem';
  if (REQUEST.test(title)) return 'request';
  return 'other';
}

export interface SearchItem {
  number: number;
  title: string;
  body?: string | null;
  user?: { login: string } | null;
  created_at: string;
  html_url: string;
  repository_url: string;
  state: string;
  comments: number;
  reactions?: { total_count: number };
  pull_request?: unknown;
}

export interface BipIssues {
  bip: number;
  total: number;
  read: number;
  problem: number;
  request: number;
  open: number;
  reactions: number;
  repos: [string, number][];
  samples: { kind: string; repo: string; title: string; url: string; reactions: number }[];
}

/** Summarises the search results read for one BIP. Pure, for tests. */
export function summarise(bip: number, total: number, items: SearchItem[], maxSamples = 0): BipIssues {
  const repos = new Map<string, number>();
  const out: BipIssues = { bip, total, read: 0, problem: 0, request: 0, open: 0, reactions: 0, repos: [], samples: [] };
  const scored: BipIssues['samples'] = [];
  for (const it of items) {
    if (it.pull_request) continue;
    const repo = it.repository_url.replace('https://api.github.com/repos/', '');
    out.read++;
    repos.set(repo, (repos.get(repo) ?? 0) + 1);
    const kind = titleKind(it.title);
    if (kind === 'problem') out.problem++;
    if (kind === 'request') out.request++;
    if (it.state === 'open') out.open++;
    const reactions = it.reactions?.total_count ?? 0;
    out.reactions += reactions;
    if (kind !== 'other') scored.push({ kind, repo, title: it.title, url: it.html_url, reactions });
  }
  out.repos = [...repos.entries()].sort((a, b) => b[1] - a[1]);
  // The most-reacted problem and request titles: the likeliest real evidence.
  out.samples = scored.sort((a, b) => b.reactions - a.reactions).slice(0, maxSamples);
  return out;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * One search page, spaced out and retried: the search API also has a
 * secondary rate limit, which answers 403 without the usual headers.
 */
export async function searchPage(api: GithubApi, url: string, pauseMs = 2500): Promise<{ data: unknown; next?: string }> {
  for (let attempt = 0; ; attempt++) {
    await sleep(attempt ? 60_000 * attempt : pauseMs);
    try {
      return await api.rest(url);
    } catch (err) {
      if (attempt >= 3 || !/secondary rate limit/i.test(String(err))) throw err;
      console.warn(`Search rate limit; waiting ${attempt + 1} minute(s).`);
    }
  }
}

async function scan(api: GithubApi, bip: number, pages: number, maxSamples: number): Promise<BipIssues> {
  const q = encodeURIComponent(searchQuery(BIP_TERMS[bip]));
  let url: string | undefined = `/search/issues?q=${q}&per_page=100&sort=reactions&order=desc`;
  const items: SearchItem[] = [];
  let total = 0;
  for (let page = 0; url && page < pages; page++) {
    const { data, next } = await searchPage(api, url);
    const body = data as { total_count: number; items: SearchItem[] };
    total = body.total_count;
    items.push(...body.items);
    url = next;
  }
  return summarise(bip, total, items, maxSamples);
}

function report(rows: BipIssues[]) {
  console.log('| BIP | Issues on GitHub | Read | Repositories | Problem titles | Request titles | Open | Reactions | Top repositories |');
  console.log('|---|---:|---:|---:|---:|---:|---:|---:|---|');
  for (const r of rows) {
    const top = r.repos.slice(0, 4).map(([k, v]) => `${k} ${v}`).join(', ');
    console.log(`| ${r.bip} | ${r.total} | ${r.read} | ${r.repos.length} | ${r.problem} | ${r.request} | ${r.open} | ${r.reactions} | ${top} |`);
  }
  console.log('\nProblem and request counts come from titles of the issues read, so they are rough.');
  for (const r of rows.filter((r) => r.samples.length)) {
    console.log(`\nBIP ${r.bip}: most-reacted problem and request titles`);
    for (const s of r.samples) console.log(`- [${s.kind}, ${s.reactions} reactions] ${s.repo}: ${s.title}\n  ${s.url}`);
  }
}

async function main() {
  const { values } = parseArgs({
    options: {
      bip: { type: 'string', multiple: true },
      pages: { type: 'string', default: '1' },
      samples: { type: 'string', default: '0' },
    },
  });
  const bips = values.bip?.length ? values.bip.map(Number) : Object.keys(BIP_TERMS).map(Number);
  const unknown = bips.filter((b) => !BIP_TERMS[b]);
  if (unknown.length) throw new Error(`No search terms for BIP ${unknown.join(', ')}; add them to BIP_TERMS.`);
  const api = httpGithubApi();
  const rows: BipIssues[] = [];
  for (const bip of bips) rows.push(await scan(api, bip, Number(values.pages), Number(values.samples)));
  report(rows);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
