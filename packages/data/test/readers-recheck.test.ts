import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import { recheckAll, recheckSummary } from '../src/readers-recheck.ts';
import { biggerAvatar } from '../src/reader-avatars.ts';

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

  it('asks X for the 200 px picture', () => {
    expect(biggerAvatar('https://pbs.twimg.com/profile_images/1/abc_normal.jpg')).toBe('https://pbs.twimg.com/profile_images/1/abc_200x200.jpg');
    expect(biggerAvatar('https://pbs.twimg.com/profile_images/1/abc_normal.png')).toBe('https://pbs.twimg.com/profile_images/1/abc_200x200.png');
  });
});
