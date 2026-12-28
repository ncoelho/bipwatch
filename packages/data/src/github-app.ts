/**
 * A GitHub App that opens one pull request per reader entry, for the share
 * form's endpoint. Web APIs only (fetch, WebCrypto), so it runs on
 * Cloudflare. The App is installed on this repository alone, with
 * contents and pull requests write access.
 */

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

export interface AppConfig {
  appId: string;
  /** The App's private key, PEM, as GitHub downloads it (PKCS#1) or converted to PKCS#8. */
  privateKey: string;
  /** owner/name. */
  repo: string;
}

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const utf8 = (s: string) => new TextEncoder().encode(s);

function derLength(n: number): number[] {
  if (n < 0x80) return [n];
  const out: number[] = [];
  for (let x = n; x > 0; x >>= 8) out.unshift(x & 0xff);
  return [0x80 | out.length, ...out];
}

/** A PKCS#1 RSA key wrapped as PKCS#8, which is what WebCrypto imports. */
export function pkcs1ToPkcs8(pkcs1: Uint8Array): Uint8Array {
  const algo = [0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00];
  const octet = [0x04, ...derLength(pkcs1.length), ...pkcs1];
  const inner = [0x02, 0x01, 0x00, ...algo, ...octet];
  return new Uint8Array([0x30, ...derLength(inner.length), ...inner]);
}

function pemBytes(pem: string): { der: Uint8Array; pkcs1: boolean } {
  const pkcs1 = pem.includes('BEGIN RSA PRIVATE KEY');
  const body = pem.replace(/-----[^-]+-----/g, '').replace(/\\n/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
  return { der: pkcs1 ? pkcs1ToPkcs8(der) : der, pkcs1 };
}

/** A JWT that authenticates as the App for ten minutes. */
export async function appJwt(appId: string, privateKey: string, now = Date.now()): Promise<string> {
  const key = await crypto.subtle.importKey('pkcs8', pemBytes(privateKey).der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const iat = Math.floor(now / 1000) - 60;
  const head = b64url(utf8(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
  const claims = b64url(utf8(JSON.stringify({ iat, exp: iat + 600, iss: appId })));
  const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, utf8(`${head}.${claims}`)));
  return `${head}.${claims}.${b64url(sig)}`;
}

export class GitHubError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** The repository already holds this entry, or a newer one. */
export class StaleEntryError extends Error {}

function client(token: string, f: Fetch) {
  return async <T>(method: string, path: string, body?: unknown, ok404 = false): Promise<T | null> => {
    const res = await f(`https://api.github.com${path}`, {
      method,
      headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'user-agent': 'bipwatch-sentiment', ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (ok404 && res.status === 404) return null;
    if (!res.ok) throw new GitHubError(res.status, `${method} ${path}: ${res.status} ${(await res.text()).slice(0, 200)}`);
    return res.status === 204 ? (null as T) : ((await res.json()) as T);
  };
}

/** An installation token for the repository, good for an hour. */
export async function installationToken(cfg: AppConfig, f: Fetch = fetch): Promise<string> {
  const gh = client(await appJwt(cfg.appId, cfg.privateKey), f);
  const inst = await gh<{ id: number }>('GET', `/repos/${cfg.repo}/installation`);
  const tok = await gh<{ token: string }>('POST', `/app/installations/${inst!.id}/access_tokens`, { repositories: [cfg.repo.split('/')[1]], permissions: { contents: 'write', pull_requests: 'write' } });
  return tok!.token;
}

const b64 = (s: string) => {
  const bytes = utf8(s);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
};

const unb64 = (s: string) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s+/g, '')), (c) => c.charCodeAt(0)));

export interface EntryPr {
  path: string;
  content: string;
  branch: string;
  title: string;
  body: string;
  message: string;
  labels?: string[];
  /** Whether the file as it is on main (`merged`) or on the open pull request makes this entry out of date. */
  stale?: (current: string, merged: boolean) => boolean;
}

/**
 * Writes one file on its own branch, cut fresh from main, and opens (or
 * updates) the pull request for it with auto-merge on, so it merges once
 * the required checks pass. A second entry from the same reader resets the
 * branch, so the pull request always holds one file. Throws StaleEntryError,
 * before changing anything, when `stale` says so.
 */
export async function openEntryPr(token: string, repo: string, e: EntryPr, f: Fetch = fetch): Promise<{ number: number; url: string }> {
  const gh = client(token, f);
  const main = await gh<{ object: { sha: string } }>('GET', `/repos/${repo}/git/ref/heads/main`);
  const sha = main!.object.sha;
  const owner = repo.split('/')[0];
  const open = await gh<{ number: number; html_url: string; node_id: string }[]>('GET', `/repos/${repo}/pulls?state=open&head=${encodeURIComponent(`${owner}:${e.branch}`)}`);
  let pr = open?.[0];
  if (e.stale) {
    for (const [at, merged] of [[sha, true], ...(pr ? [[e.branch, false] as const] : [])] as [string, boolean][]) {
      const now = await gh<{ content: string }>('GET', `/repos/${repo}/contents/${e.path}?ref=${encodeURIComponent(at)}`, undefined, true);
      if (now && e.stale(unb64(now.content), merged)) throw new StaleEntryError(`${e.path} is newer on ${merged ? 'main' : e.branch}`);
    }
  }
  const ref = await gh<unknown>('GET', `/repos/${repo}/git/ref/heads/${e.branch}`, undefined, true);
  if (ref) await gh('PATCH', `/repos/${repo}/git/refs/heads/${e.branch}`, { sha, force: true });
  else await gh('POST', `/repos/${repo}/git/refs`, { ref: `refs/heads/${e.branch}`, sha });
  const file = await gh<{ sha: string }>('GET', `/repos/${repo}/contents/${e.path}?ref=${encodeURIComponent(e.branch)}`, undefined, true);
  await gh('PUT', `/repos/${repo}/contents/${e.path}`, { message: e.message, content: b64(e.content), branch: e.branch, ...(file ? { sha: file.sha } : {}) });
  if (pr) await gh('PATCH', `/repos/${repo}/pulls/${pr.number}`, { title: e.title, body: e.body });
  else pr = (await gh<{ number: number; html_url: string; node_id: string }>('POST', `/repos/${repo}/pulls`, { title: e.title, body: e.body, head: e.branch, base: 'main' }))!;
  if (e.labels?.length) await gh('POST', `/repos/${repo}/issues/${pr.number}/labels`, { labels: e.labels });
  await gh('POST', '/graphql', {
    query: 'mutation($id: ID!) { enablePullRequestAutoMerge(input: { pullRequestId: $id, mergeMethod: SQUASH }) { clientMutationId } }',
    variables: { id: pr.node_id },
  });
  return { number: pr.number, url: pr.html_url };
}
