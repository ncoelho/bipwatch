/**
 * Reads one public post on X without an API key, for public sentiment.
 *
 * First the syndication endpoint that X's embedded posts use: it gives the
 * author, avatar, time and the short links' real targets. If it fails, X's
 * oEmbed: author and text, with the t.co links followed one hop to find
 * their targets, but no avatar. Neither is a documented API and both can
 * change; the paid X API is the fallback. `fetch` is passed in for tests.
 */

export interface XPost {
  id: string;
  handle: string;
  name: string;
  avatar?: string;
  /** Verbatim, with short links replaced by their targets and media links dropped. */
  text: string;
  /** YYYY-MM-DD, UTC. */
  date: string;
  /** Longer than X's 280 characters (a "note"): the text above is cut. */
  long?: boolean;
}

export type XPostResult = { ok: true; post: XPost } | { ok: false; error: 'not-found' | 'unavailable' };

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

/** The token embedded posts send with the id (as react-tweet computes it). */
export const syndicationToken = (id: string) => ((Number(id) / 1e15) * Math.PI).toString(36).replace(/(0+|\.)/g, '');

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', ndash: '–', hellip: '…' };
export const unescapeHtml = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) =>
    e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : (ENTITIES[e.toLowerCase()] ?? m),
  );

interface Syndication {
  __typename?: string;
  id_str?: string;
  text?: string;
  created_at?: string;
  user?: { screen_name?: string; name?: string; profile_image_url_https?: string };
  entities?: { urls?: { url: string; expanded_url: string }[]; media?: { url: string }[] };
  note_tweet?: unknown;
}

async function fromSyndication(id: string, f: Fetch): Promise<XPostResult | null> {
  let res: Response;
  try {
    res = await f(`https://cdn.syndication.twimg.com/tweet-result?id=${id}&lang=en&token=${syndicationToken(id)}`, { headers: { accept: 'application/json' } });
  } catch {
    return null;
  }
  if (res.status === 404) return { ok: false, error: 'not-found' };
  if (!res.ok) return null;
  let j: Syndication;
  try {
    const raw = await res.text();
    if (!raw.trim()) return { ok: false, error: 'not-found' };
    j = JSON.parse(raw) as Syndication;
  } catch {
    return null;
  }
  if (j.__typename === 'TweetTombstone') return { ok: false, error: 'not-found' };
  if (!j.text || !j.user?.screen_name || !j.created_at) return null;
  let text = unescapeHtml(j.text);
  for (const u of j.entities?.urls ?? []) text = text.split(u.url).join(u.expanded_url);
  for (const m of j.entities?.media ?? []) text = text.split(m.url).join('');
  const date = new Date(j.created_at);
  if (Number.isNaN(date.getTime())) return null;
  return {
    ok: true,
    post: {
      id,
      handle: j.user.screen_name,
      name: j.user.name || j.user.screen_name,
      avatar: j.user.profile_image_url_https?.startsWith('https://pbs.twimg.com/') ? j.user.profile_image_url_https : undefined,
      text: text.trim(),
      date: date.toISOString().slice(0, 10),
      ...(j.note_tweet ? { long: true } : {}),
    },
  };
}

/** Where a t.co link points, one hop, or the link itself if that fails. */
async function unshorten(url: string, f: Fetch): Promise<string> {
  if (!/^https:\/\/t\.co\/\w+$/.test(url)) return url;
  try {
    const res = await f(url, { method: 'HEAD', redirect: 'manual' });
    return res.headers.get('location') ?? url;
  } catch {
    return url;
  }
}

async function fromOembed(id: string, handle: string, f: Fetch): Promise<XPostResult | null> {
  let res: Response;
  try {
    res = await f(`https://publish.twitter.com/oembed?url=${encodeURIComponent(`https://twitter.com/${handle}/status/${id}`)}&omit_script=1&dnt=true`);
  } catch {
    return null;
  }
  if (res.status === 404 || res.status === 403) return { ok: false, error: 'not-found' };
  if (!res.ok) return null;
  let j: { author_name?: string; author_url?: string; html?: string };
  try {
    j = (await res.json()) as typeof j;
  } catch {
    return null;
  }
  const html = j.html ?? '';
  const p = html.match(/<p[^>]*>([\s\S]*?)<\/p>/)?.[1];
  const author = j.author_url?.match(/(?:twitter|x)\.com\/([A-Za-z0-9_]{1,15})\/?$/)?.[1];
  const when = [...html.matchAll(/<a [^>]*>([^<]*)<\/a>\s*<\/blockquote>/g)].at(-1)?.[1];
  if (p === undefined || !author) return null;
  // Links show as <a href="https://t.co/…">shown text</a>; pic.twitter.com ones are media.
  const parts: string[] = [];
  let last = 0;
  for (const m of p.matchAll(/<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)) {
    parts.push(p.slice(last, m.index));
    const shown = unescapeHtml(m[2].replace(/<[^>]+>/g, ''));
    parts.push(shown.startsWith('pic.twitter.com') ? '' : shown.startsWith('#') || shown.startsWith('@') ? shown : await unshorten(m[1], f));
    last = m.index! + m[0].length;
  }
  parts.push(p.slice(last));
  const text = unescapeHtml(parts.join('').replace(/<br\s*\/?>/g, '\n').replace(/<[^>]+>/g, '')).trim();
  const date = when ? new Date(`${when} UTC`) : null;
  if (!date || Number.isNaN(date.getTime())) return null;
  return { ok: true, post: { id, handle: author, name: j.author_name || author, text, date: date.toISOString().slice(0, 10) } };
}

/** The post, `not-found` if X says it is gone or private, `unavailable` if neither endpoint answered. */
export async function fetchXPost(id: string, handle: string, f: Fetch = fetch): Promise<XPostResult> {
  const s = await fromSyndication(id, f);
  if (s?.ok) return s;
  const o = await fromOembed(id, handle, f);
  if (o) return o;
  return s ?? { ok: false, error: 'unavailable' };
}
