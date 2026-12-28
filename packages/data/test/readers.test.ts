import { generateKeyPairSync, createVerify } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import { debateHref, choiceLink, debateLink, entryPostId, hasDebateLink, parsePostUrl, postChoices, readerPrText, readerProblems, readerYaml, type DebateReader, type ReaderDebate } from '../src/index.ts';
import { StaleEntryError, appJwt, openEntryPr } from '../src/github-app.ts';
import { fetchXPost, syndicationToken } from '../src/x-post.ts';
import { handleSentiment, parseSentimentRequest, type SentimentDebate, type SentimentDeps } from '../src/sentiment-api.ts';

const fixtures = join(import.meta.dirname, 'fixtures', 'readers');
const readers = readdirSync(fixtures).map((f) => ({ file: f, r: parse(readFileSync(join(fixtures, f), 'utf8')) as DebateReader }));
const hodl = readers.find((x) => x.file === 'hodlnode.yaml')!.r;
const debate: SentimentDebate = {
  slug: 'ecc-break',
  title: 'Preparing for an ECC break',
  started: '2026-12-03',
  public_sentiment: { open: true, blocked: ['spammer'] },
  approaches: [{ id: 'joint', name: 'Core 10 design' }, { id: 'hashcover', name: 'Hashcover' }],
  readers: ['hodlnode'],
  entries: [{ handle: 'HodlNode', post: { url: 'https://x.com/HodlNode/status/1869999999999999000' } }],
};

const schemas = join(import.meta.dirname, '..', '..', '..', 'data', 'schemas');
const ajv = new (Ajv2020 as unknown as typeof Ajv2020.default)({ allErrors: true, strict: true, strictRequired: false, allowUnionTypes: true });
(addFormats as unknown as typeof addFormats.default)(ajv);
for (const f of readdirSync(schemas)) ajv.addSchema(JSON.parse(readFileSync(join(schemas, f), 'utf8')), f);
const valid = ajv.getSchema('debate-reader.schema.json')!;

describe('reader entries', () => {
  it('the sample entries pass the schema and every rule', () => {
    for (const { file, r } of readers) {
      expect(valid(r), `${file}: ${JSON.stringify(valid.errors)}`).toBe(true);
      expect(readerProblems(r, debate)).toEqual([]);
      expect(file).toBe(`${r.handle.toLowerCase()}.yaml`);
    }
  });

  it('readerYaml writes a file that reads back the same and passes the schema', () => {
    for (const { r } of readers) {
      const back = parse(readerYaml(r));
      expect(back).toEqual(r);
      expect(valid(back)).toBe(true);
    }
    // Quotes, colons, newlines and emoji survive.
    const odd = { ...hodl, name: 'a: "b" #c 🌞', post: { ...hodl.post, text: "it's: \"x\"\n# y bipwatch.com/ideas/ecc-break" } };
    expect(parse(readerYaml(odd))).toEqual(odd);
  });

  it('names each broken rule', () => {
    const p = (r: Partial<DebateReader> & { post?: Partial<DebateReader['post']> }, d: ReaderDebate = debate) => readerProblems({ ...hodl, ...r, post: { ...hodl.post, ...r.post } }, d);
    expect(p({ approach: 'nope' })).toEqual(['unknown-approach']);
    expect(p({ post: { text: 'I lean to Hashcover. bipwatch.com/ideas/ecc-breaker' } })).toEqual(['no-link']);
    expect(p({ post: { text: 'x'.repeat(301) + ' bipwatch.com/ideas/ecc-break' } })).toEqual(['too-long']);
    expect(p({ post: { date: '2026-12-01' } })).toEqual(['too-early']);
    expect(p({ handle: 'someoneelse', id: 'x-someoneelse' })).toEqual(['handle-mismatch']);
    expect(p({ id: 'x-other' })).toEqual(['bad-id']);
    expect(p({ post: { url: 'https://twitter.com/HodlNode/status/1' } })).toEqual(['bad-url']);
    expect(p({ debate: 'other' })).toEqual(['wrong-debate']);
    expect(p({}, { ...debate, public_sentiment: undefined })).toEqual(['closed']);
    expect(p({}, { ...debate, public_sentiment: { open: true, blocked: ['hodlnode'] } })).toEqual(['blocked']);
  });

  it('reads post links in the forms readers paste', () => {
    expect(parsePostUrl('https://x.com/HodlNode/status/123')).toEqual({ handle: 'HodlNode', id: '123' });
    expect(parsePostUrl(' https://twitter.com/a_b/status/9?s=20&t=x ')).toEqual({ handle: 'a_b', id: '9' });
    expect(parsePostUrl('https://mobile.twitter.com/a/statuses/9/photo/1')).toEqual({ handle: 'a', id: '9' });
    expect(parsePostUrl('https://x.com.evil.com/a/status/9')).toBeNull();
    expect(parsePostUrl('https://x.com/a')).toBeNull();
    expect(parsePostUrl('javascript:alert(1)')).toBeNull();
  });

  it('finds the debate link with or without a scheme, but not a longer slug', () => {
    const d = { slug: 'ecc-break' };
    expect(hasDebateLink('see bipwatch.com/ideas/ecc-break', d)).toBe(true);
    expect(hasDebateLink('see https://www.bipwatch.com/ideas/ecc-break/?x=1', d)).toBe(true);
    expect(hasDebateLink('BIPWATCH.COM/IDEAS/ECC-BREAK.', d)).toBe(true);
    expect(hasDebateLink('bipwatch.com/ideas/ecc-break-2', d)).toBe(false);
    expect(hasDebateLink('notbipwatch.com/ideas/ecc-break', d)).toBe(false);
  });
  it('takes the short address of a debate that moved, and still its old one', () => {
    const d = { slug: 'ecc-break', path: 'the-break' };
    expect(debateLink(d)).toBe('bipwatch.com/the-break');
    expect(debateHref(d)).toBe('/the-break/');
    expect(hasDebateLink('Where do you stand? https://bipwatch.com/the-break', d)).toBe(true);
    // As the share form writes it: a code that changes per deploy, then the account.
    expect(hasDebateLink('Where do you stand? https://bipwatch.com/the-break?674d9 @bipwatch', d)).toBe(true);
    expect(hasDebateLink('earlier post: bipwatch.com/ideas/ecc-break', d)).toBe(true);
    expect(hasDebateLink('bipwatch.com/the-breakdown', d)).toBe(false);
  });

  it('reads the choice from the link the form writes, and only from there', () => {
    const d = { slug: 'ecc-break', path: 'the-break' };
    expect(postChoices(`Where do you stand? https://${choiceLink(d, 'two-phases', '6af05')} @bipwatch`, d)).toEqual(['two-phases']);
    expect(postChoices('https://bipwatch.com/the-break/?c=1&v=joint.', d)).toEqual(['joint']);
    expect(postChoices('https://bipwatch.com/the-break?6af05 v=joint', d)).toEqual([]);
    expect(postChoices('https://evil.com/?v=joint https://bipwatch.com/the-breakdown?v=joint', d)).toEqual([]);
    expect(postChoices('bipwatch.com/the-break?v=joint bipwatch.com/ideas/ecc-break?v=hashcover', d)).toEqual(['joint', 'hashcover']);
  });

  it('an entry whose link names another approach is an error; one with no choice stays', () => {
    const at = (text: string) => readerProblems({ ...hodl, approach: 'hashcover', post: { ...hodl.post, text } }, debate);
    expect(at('bipwatch.com/ideas/ecc-break?v=hashcover&c=1')).toEqual([]);
    expect(at('bipwatch.com/ideas/ecc-break?6af05')).toEqual([]);
    expect(at('bipwatch.com/ideas/ecc-break?v=joint&c=1')).toEqual(['wrong-choice']);
    expect(at('bipwatch.com/ideas/ecc-break?v=hashcover bipwatch.com/ideas/ecc-break?v=joint')).toEqual(['wrong-choice']);
    expect(entryPostId(readerYaml(hodl))).toBe(hodl.post.url.split('/').at(-1));
  });

  it('pull request text pings no one', () => {
    const r = { ...hodl, post: { ...hodl.post, text: 'cc @sipa see https://github.com/bitcoin/bips/pull/2407 bipwatch.com/ideas/ecc-break' } };
    const { title, body } = readerPrText(r, debate, true);
    expect(title).toBe('Public sentiment: a reader leans to Hashcover (Preparing for an ECC break)');
    expect(body).toContain('`@sipa`');
    expect(body).toContain('https://redirect.github.com/bitcoin/bips/pull/2407');
    expect(body).toContain('`HodlNode`');
    expect(body).toContain('Replaces their earlier entry.');
  });
});

describe('GitHub App JWT', () => {
  it('signs with a PKCS#1 key as GitHub downloads it', async () => {
    const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs1', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
    const jwt = await appJwt('12345', privateKey, Date.UTC(2026, 11, 17));
    const [h, c, s] = jwt.split('.');
    expect(JSON.parse(Buffer.from(c, 'base64url').toString())).toMatchObject({ iss: '12345', exp: expect.any(Number) });
    expect(createVerify('RSA-SHA256').update(`${h}.${c}`).verify(publicKey, Buffer.from(s, 'base64url'))).toBe(true);
  });
});

// ---- reading posts --------------------------------------------------------
type Route = (url: string, init?: RequestInit) => Response | undefined;
const fake = (...routes: Route[]) => async (url: string, init?: RequestInit) => {
  for (const r of routes) {
    const res = r(url, init);
    if (res) return res;
  }
  return new Response('', { status: 500 });
};
const SYND = {
  __typename: 'Tweet',
  id_str: '1869999999999999999',
  text: 'I lean to Hashcover &amp; more. https://t.co/abc https://t.co/pic',
  created_at: '2026-12-17T13:02:00.000Z',
  user: { screen_name: 'HodlNode', name: 'Hodl Node', profile_image_url_https: 'https://pbs.twimg.com/profile_images/1/abc_normal.jpg' },
  entities: { urls: [{ url: 'https://t.co/abc', expanded_url: 'https://bipwatch.com/ideas/ecc-break' }], media: [{ url: 'https://t.co/pic' }] },
};
const syndication = (body: unknown, status = 200): Route => (u) => (u.startsWith('https://cdn.syndication.twimg.com/') ? new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }) : undefined);

describe('fetchXPost', () => {
  it('reads the syndication answer, expanding links and dropping media', async () => {
    const got = await fetchXPost('1869999999999999999', 'whoever', fake(syndication(SYND)));
    expect(got).toEqual({ ok: true, post: { id: '1869999999999999999', handle: 'HodlNode', name: 'Hodl Node', avatar: SYND.user.profile_image_url_https, text: 'I lean to Hashcover & more. https://bipwatch.com/ideas/ecc-break', date: '2026-12-17' } });
    expect(syndicationToken('1869999999999999999')).toMatch(/^[a-z0-9]+$/);
  });

  it('falls back to oEmbed, following t.co one hop', async () => {
    const oembed: Route = (u) =>
      u.startsWith('https://publish.twitter.com/oembed')
        ? Response.json({
            author_name: 'Hodl Node',
            author_url: 'https://twitter.com/HodlNode',
            html: '<blockquote class="twitter-tweet"><p lang="en" dir="ltr">I lean to Hashcover.<br>See <a href="https://t.co/abc">bipwatch.com/ideas/ecc-b…</a> <a href="https://twitter.com/hashtag/BipWatch?src=hash">#BipWatch</a> <a href="https://t.co/pic">pic.twitter.com/xyz</a></p>&mdash; Hodl Node (@HodlNode) <a href="https://twitter.com/HodlNode/status/1?ref_src=twsrc">December 17, 2026</a></blockquote>',
          })
        : undefined;
    const tco: Route = (u, init) => (u === 'https://t.co/abc' && init?.redirect === 'manual' ? new Response(null, { status: 301, headers: { location: 'https://bipwatch.com/ideas/ecc-break' } }) : undefined);
    const got = await fetchXPost('1', 'HodlNode', fake(syndication('oops', 500), oembed, tco));
    expect(got).toEqual({ ok: true, post: { id: '1', handle: 'HodlNode', name: 'Hodl Node', text: 'I lean to Hashcover.\nSee https://bipwatch.com/ideas/ecc-break #BipWatch', date: '2026-12-17' } });
  });

  it('says not-found for a deleted post and unavailable when X is down', async () => {
    const gone: Route = (u) => (u.startsWith('https://publish.twitter.com/') ? new Response('', { status: 404 }) : undefined);
    expect(await fetchXPost('1', 'a', fake(syndication('', 200), gone))).toEqual({ ok: false, error: 'not-found' });
    expect(await fetchXPost('1', 'a', fake(syndication({ __typename: 'TweetTombstone' }), gone))).toEqual({ ok: false, error: 'not-found' });
    expect(await fetchXPost('1', 'a', fake())).toEqual({ ok: false, error: 'unavailable' });
  });
});

// ---- the endpoint ------------------------------------------------------------
describe('handleSentiment', () => {
  const post = { id: '1869999999999999999', handle: 'HodlNode', name: 'Hodl Node', text: 'Where do you stand? https://bipwatch.com/ideas/ecc-break?v=hashcover&c=6af05 @bipwatch', date: '2026-12-17' };
  const opened: Parameters<NonNullable<SentimentDeps['open']>>[0][] = [];
  const deps = (over: Partial<SentimentDeps> = {}): SentimentDeps => ({
    debate: async (s) => (s === 'ecc-break' ? debate : null),
    post: async () => ({ ok: true, post }),
    human: async (t) => t === 'good',
    open: async (pr) => (opened.push(pr), { number: 7, url: 'https://github.com/ncoelho/bipwatch/pull/7' }),
    now: () => new Date('2026-12-17T14:00:00.123Z'),
    ...over,
  });
  const req = (over: object = {}) => parseSentimentRequest({ mode: 'check', debate: 'ecc-break', approach: 'hashcover', url: 'https://x.com/whoever/status/1869999999999999999', ...over })!;

  it('checks a post and previews it, without opening anything', async () => {
    const res = await handleSentiment(req(), deps());
    expect(res).toMatchObject({ ok: true, mode: 'check', replaces: true, reader: { handle: 'HodlNode', url: 'https://x.com/HodlNode/status/1869999999999999999', approach_name: 'Hashcover' } });
    expect(opened).toHaveLength(0);
  });

  it('submits: one file on its own branch, valid against the schema', async () => {
    const res = await handleSentiment(req({ mode: 'submit', turnstile: 'good' }), deps());
    expect(res).toMatchObject({ ok: true, pr: { number: 7 } });
    expect(opened).toHaveLength(1);
    const pr = opened[0];
    expect(pr.path).toBe('data/debates/ecc-break/readers/hodlnode.yaml');
    expect(pr.branch).toBe('sentiment/ecc-break/hodlnode');
    const file = parse(pr.content);
    expect(valid(file), JSON.stringify(valid.errors)).toBe(true);
    expect(file.provenance).toEqual({ method: 'x-post', submitted_at: '2026-12-17T14:00:00Z', checked_at: '2026-12-17T14:00:00Z', reviewed_by: null });
  });

  it('asks the X API for a picture on submit only, when the post brought none', async () => {
    const asked: string[] = [];
    const avatar = async (h: string) => (asked.push(h), 'https://pbs.twimg.com/profile_images/9/x_normal.jpg');
    const check = await handleSentiment(req(), deps({ avatar }));
    expect(check).toMatchObject({ ok: true, reader: { avatar: null } });
    expect(asked).toEqual([]);
    opened.length = 0;
    const res = await handleSentiment(req({ mode: 'submit', turnstile: 'good' }), deps({ avatar }));
    expect(res).toMatchObject({ ok: true, reader: { avatar: 'https://pbs.twimg.com/profile_images/9/x_normal.jpg' } });
    expect(asked).toEqual(['HodlNode']);
    expect(parse(opened[0].content).avatar).toBe('https://pbs.twimg.com/profile_images/9/x_normal.jpg');
    // A failed lookup still adds the reader, with initials.
    const failed = await handleSentiment(req({ mode: 'submit', turnstile: 'good' }), deps({ avatar: async () => { throw new Error('down'); } }));
    expect(failed).toMatchObject({ ok: true, reader: { avatar: null } });
  });

  it('refuses with words a reader understands', async () => {
    const err = async (r: ReturnType<typeof req>, d = deps()) => {
      const res = await handleSentiment(r, d);
      return res.ok ? 'ok' : res.error;
    };
    expect(await err(req({ url: 'https://example.com/x' }))).toBe('not-a-post');
    expect(await err(req({ approach: 'nope' }))).toBe('unknown-approach');
    expect(await err(req({ debate: 'other' }))).toBe('unknown-debate');
    expect(await err(req({ mode: 'submit' }))).toBe('not-human');
    expect(await err(req({ mode: 'submit', turnstile: 'bad' }))).toBe('not-human');
    expect(await err(req(), deps({ post: async () => ({ ok: false, error: 'not-found' }) }))).toBe('not-found');
    expect(await err(req(), deps({ post: async () => ({ ok: true, post: { ...post, text: 'no link here' } }) }))).toBe('no-link');
    expect(await err(req(), deps({ post: async () => ({ ok: true, post: { ...post, long: true } }) }))).toBe('too-long');
    expect(await err(req(), deps({ debate: async () => ({ ...debate, public_sentiment: { open: false } }) }))).toBe('closed');
    expect(await err(req({ mode: 'submit', turnstile: 'good' }), deps({ open: async () => { throw new Error('x'); } }))).toBe('failed');
    expect(parseSentimentRequest({ mode: 'check', debate: '../x', approach: 'a', url: 'u' })).toBeNull();
    expect(parseSentimentRequest('nope')).toBeNull();
  });

  it("can't change someone's choice with their own post", async () => {
    const err = async (over: object, d = deps()) => {
      const res = await handleSentiment(req(over), d);
      return res.ok ? 'ok' : res.error;
    };
    const says = (text: string, id = post.id) => deps({ post: async () => ({ ok: true, post: { ...post, text, id } }) });
    // Another pick than the post's link names.
    expect(await err({ approach: 'joint' })).toBe('wrong-choice');
    // A post from before links named the choice.
    expect(await err({}, says('https://bipwatch.com/ideas/ecc-break?6af05'))).toBe('no-choice');
    // The post on file, and an older one that named another choice.
    expect(await err({}, says(post.text, '1869999999999999000'))).toBe('old-post');
    expect(await err({}, says(post.text, '999999999999999999'))).toBe('old-post');
    // Newer in the repository than on the deployed site.
    expect(await err({ mode: 'submit', turnstile: 'good' }, deps({ open: async () => { throw new StaleEntryError('x'); } }))).toBe('old-post');
  });

  it('tells the repository which entries make this one stale', async () => {
    opened.length = 0;
    await handleSentiment(req({ mode: 'submit', turnstile: 'good' }), deps());
    const { stale } = opened[0];
    const on = (id: string) => readerYaml({ ...hodl, post: { ...hodl.post, url: `https://x.com/HodlNode/status/${id}` } });
    expect([stale(on('1870000000000000000'), true), stale(on(post.id), true), stale(on('1869999999999999000'), true)]).toEqual([true, true, false]);
    expect([stale(on('1870000000000000000'), false), stale(on(post.id), false)]).toEqual([true, false]);
  });
});

describe('openEntryPr', () => {
  const run = async (files: Record<string, string>, open: boolean) => {
    const writes: string[] = [];
    const f = async (url: string, init?: RequestInit) => {
      const p = url.replace('https://api.github.com', '');
      const method = init?.method ?? 'GET';
      if (method !== 'GET') writes.push(`${method} ${p}`);
      if (p.endsWith('/git/ref/heads/main')) return Response.json({ object: { sha: 'abc' } });
      if (method === 'GET' && p.includes('/pulls?')) return Response.json(open ? [{ number: 3, html_url: 'u', node_id: 'n' }] : []);
      if (method === 'GET' && p.includes('/contents/')) {
        const c = files[decodeURIComponent(p.split('ref=')[1])];
        return c === undefined ? new Response('', { status: 404 }) : Response.json({ sha: 's', content: Buffer.from(c).toString('base64').replace(/(.{8})/g, '$1\n') });
      }
      if (method === 'GET') return new Response('', { status: 404 });
      return Response.json({ number: 4, html_url: 'u4', node_id: 'n4' });
    };
    const seen: [string, boolean][] = [];
    const go = openEntryPr('t', 'o/r', { path: 'a.yaml', content: 'new', branch: 'b', title: 't', body: 'b', message: 'm', stale: (c, merged) => (seen.push([c, merged]), c.startsWith('newer')) }, f);
    return { res: await go.catch((e: unknown) => e), writes, seen };
  };
  it('writes nothing when main or the open pull request is newer', async () => {
    for (const r of [await run({ abc: 'newer é' }, false), await run({ abc: 'old', b: 'newer' }, true)]) {
      expect(r.res).toBeInstanceOf(StaleEntryError);
      expect(r.writes).toEqual([]);
    }
  });
  it('opens the pull request otherwise, ignoring a branch nobody has open', async () => {
    const r = await run({ abc: 'old é', b: 'newer' }, false);
    expect(r.res).toEqual({ number: 4, url: 'u4' });
    expect(r.seen).toEqual([['old é', true]]);
  });
});
