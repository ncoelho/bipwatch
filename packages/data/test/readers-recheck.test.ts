import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import { recheckAll, recheckSummary } from '../src/readers-recheck.ts';
import { biggerAvatar } from '../src/reader-avatars.ts';
import { fetchXAvatar } from '../src/x-user.ts';

const fixtures = join(import.meta.dirname, 'fixtures', 'readers');

function dataDir() {
  const dir = mkdtempSync(join(tmpdir(), 'readers-'));
  mkdirSync(join(dir, 'debates', 'ecc-break', 'readers'), { recursive: true });
  writeFileSync(join(dir, 'debates', 'ecc-break.yaml'), [
    'slug: ecc-break', 'title: Preparing for an ECC break', 'started: 2026-12-03', 'updated: 2026-12-16',
    'public_sentiment: { open: true }', 'approaches:', '  - { id: joint, name: Core 10 design }', '  - { id: hashcover, name: Hashcover }',
  ].join('\n'));
  cpSync(fixtures, join(dir, 'debates', 'ecc-break', 'readers'), { recursive: true });
  return dir;
}

const synd = (id: string, handle: string, text: string, name = 'Hodl Node') => ({
  __typename: 'Tweet', id_str: id, text, created_at: '2026-12-17T13:02:00.000Z',
  user: { screen_name: handle, name, profile_image_url_https: 'https://pbs.twimg.com/profile_images/1/abc_normal.jpg' },
});

describe('readers-recheck', () => {
  it('removes deleted posts and edits that drop the link, updates renames, keeps the rest', async () => {
    const dir = dataDir();
    const f = async (url: string) => {
      if (url.includes('id=1869999999999999999')) return Response.json(synd('1869999999999999999', 'HodlNode', 'I lean to Hashcover in the ECC break debate. https://bipwatch.com/ideas/ecc-break #BipWatch', 'Hodl Node 🟠'));
      if (url.includes('id=1870000000000000001')) return new Response('', { status: 404 });
      if (url.startsWith('https://publish.twitter.com/')) return new Response('', { status: 404 });
      return new Response('', { status: 500 });
    };
    const r = await recheckAll(dir, f, 0, new Date('2026-12-19T05:00:00Z'));
    expect(r.removed.map((x) => [x.reader.handle, x.why])).toEqual([['satsandsun', 'the post is deleted or no longer public']]);
    expect(r.updated.map((x) => [x.reader.handle, x.what])).toEqual([['HodlNode', ['name']]]);
    const readers = join(dir, 'debates', 'ecc-break', 'readers');
    expect(existsSync(join(readers, 'satsandsun.yaml'))).toBe(false);
    const hodl = parse(readFileSync(join(readers, 'hodlnode.yaml'), 'utf8'));
    expect(hodl.name).toBe('Hodl Node 🟠');
    expect(hodl.provenance.checked_at).toBe('2026-12-19T05:00:00Z');
    expect(hodl.provenance.submitted_at).toBe('2026-12-17T13:02:00Z');
    const text = recheckSummary(r);
    expect(text).toContain('`satsandsun`');
    expect(text).not.toMatch(/(^|\s)@\w/);
  });

  it('leaves posts X did not answer about alone', async () => {
    const dir = dataDir();
    const r = await recheckAll(dir, async () => new Response('', { status: 503 }), 0);
    expect(r).toMatchObject({ removed: [], updated: [], kept: 0 });
    expect(r.unanswered).toHaveLength(2);
  });

  it('changes nothing when X calls most posts gone at once', async () => {
    const dir = dataDir();
    const readers = join(dir, 'debates', 'ecc-break', 'readers');
    for (let i = 0; i < 4; i++) cpSync(join(readers, 'satsandsun.yaml'), join(readers, `x${i}.yaml`));
    await expect(recheckAll(dir, async () => new Response('', { status: 404 }), 0)).rejects.toThrow(/not trusting/);
    expect(existsSync(join(readers, 'satsandsun.yaml'))).toBe(true);
  });

  it('fills a missing picture from the X API, once, and says when it cannot', async () => {
    const dir = dataDir();
    const noPic = (id: string, handle: string, text: string) => {
      const j = synd(id, handle, text, handle);
      delete (j.user as { profile_image_url_https?: string }).profile_image_url_https;
      return Response.json(j);
    };
    const f = async (url: string) => {
      if (url.includes('id=1869999999999999999')) return noPic('1869999999999999999', 'HodlNode', 'I lean to Hashcover in the ECC break debate. https://bipwatch.com/ideas/ecc-break #BipWatch');
      if (url.includes('id=1870000000000000001')) return noPic('1870000000000000001', 'satsandsun', 'Core 10 design for me.\nbipwatch.com/ideas/ecc-break');
      return new Response('', { status: 500 });
    };
    const asked: string[] = [];
    const lookup = async (h: string) => (asked.push(h), { ok: true as const, avatar: 'https://pbs.twimg.com/profile_images/2/sun_normal.jpg' });
    const r = await recheckAll(dir, f, 0, new Date('2026-12-19T05:00:00Z'), lookup);
    // hodlnode already has a picture on file: not asked.
    expect(asked).toEqual(['satsandsun']);
    expect(r.updated.find((x) => x.reader.handle === 'satsandsun')?.what).toEqual(['name', 'picture']);
    const sun = parse(readFileSync(join(dir, 'debates', 'ecc-break', 'readers', 'satsandsun.yaml'), 'utf8'));
    expect(sun.avatar).toBe('https://pbs.twimg.com/profile_images/2/sun_normal.jpg');

    const again = await recheckAll(dataDir(), f, 0, new Date(), async () => ({ ok: false, error: 'X API 401' }));
    expect(again.noPicture.map((x) => [x.reader.handle, x.why])).toEqual([['satsandsun', 'X API 401']]);
    expect(recheckSummary(again)).toContain('No picture yet');
  });

  it('reads the picture from the X API user lookup', async () => {
    const seen: [string, RequestInit | undefined][] = [];
    const ok = async (url: string, init?: RequestInit) => (seen.push([url, init]), Response.json({ data: { id: '1', username: 'a', profile_image_url: 'https://pbs.twimg.com/profile_images/1/a_normal.jpg' } }));
    expect(await fetchXAvatar('satsandsun', 'tok', ok)).toEqual({ ok: true, avatar: 'https://pbs.twimg.com/profile_images/1/a_normal.jpg' });
    expect(seen[0][0]).toBe('https://api.x.com/2/users/by/username/satsandsun?user.fields=profile_image_url');
    expect(new Headers(seen[0][1]?.headers).get('authorization')).toBe('Bearer tok');
    expect(await fetchXAvatar('a', 't', async () => Response.json({ errors: [{ title: 'Not Found Error', detail: 'Could not find user' }] }))).toEqual({ ok: false, error: 'Could not find user' });
    expect(await fetchXAvatar('a', 't', async () => new Response('', { status: 402 }))).toEqual({ ok: false, error: 'X API 402' });
    expect(await fetchXAvatar('a', 't', async () => Response.json({ data: { profile_image_url: 'https://evil.example/a.jpg' } }))).toEqual({ ok: true, avatar: null });
    expect(await fetchXAvatar('../etc', 't', ok)).toEqual({ ok: false, error: 'bad handle' });
  });

  it('asks X for the 200 px picture', () => {
    expect(biggerAvatar('https://pbs.twimg.com/profile_images/1/abc_normal.jpg')).toBe('https://pbs.twimg.com/profile_images/1/abc_200x200.jpg');
    expect(biggerAvatar('https://pbs.twimg.com/profile_images/1/abc_normal.png')).toBe('https://pbs.twimg.com/profile_images/1/abc_200x200.png');
  });
});
