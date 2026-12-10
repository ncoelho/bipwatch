import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadLead, type LeadStory, type WeekData } from '@bipwatch/data';
import { afterAll, describe, expect, it } from 'vitest';
import { mergedOn, outOfDate, pickThread, type Hot } from '../src/lead.ts';

const pr = 'https://github.com/bitcoin/bips/pull/2388';
const hot = (url: string, bips: number[], title = 't'): Hot => ({ title, url, source: 'GitHub', posts: 9, bips });
const story = (over: Partial<LeadStory> = {}): LeadStory => ({
  date: '2026-12-07',
  from: '2026-11-30',
  to: '2026-12-07',
  bip: 360,
  kind: 'spec',
  headline: 'h',
  lead: 'l',
  link: { label: 'Read the pull request', url: pr },
  tiles: [],
  sources: [],
  basis: { status: 'Draft', merged: false },
  provenance: { extracted_by: 'model:x', extracted: '2026-12-07', reviewed_by: null },
  ...over,
});
const now = { status: 'Draft', merged: false };

describe('pickThread', () => {
  it('takes the busiest thread about exactly one tracked BIP', () => {
    const list = [hot('a', [1, 360]), hot('b', [22]), hot('c', [360])];
    expect(pickThread(list, (n) => n === 360)?.url).toBe('c');
  });
});

describe('outOfDate', () => {
  it('keeps the story when nothing changed', () => {
    expect(outOfDate(story(), hot(pr, [360]), now, '2026-12-09')).toBeNull();
  });
  it('keeps the story when no thread is about a tracked BIP', () => {
    expect(outOfDate(story(), undefined, now, '2026-12-09')).toBeNull();
  });
  it('writes one when there is none', () => {
    expect(outOfDate(null, hot(pr, [360]), now, '2026-12-09')).toMatch(/no lead story/);
  });
  it('writes one when another thread leads', () => {
    expect(outOfDate(story(), hot('https://delvingbitcoin.org/t/x/1', [54], 'Cleanup'), now, '2026-12-09')).toMatch(/"Cleanup"/);
  });
  it('writes one when the story is a week old', () => {
    expect(outOfDate(story(), hot(pr, [360]), now, '2026-12-14')).toMatch(/week old/);
  });
  it('writes one when the BIP changed status', () => {
    expect(outOfDate(story(), hot(pr, [360]), { ...now, status: 'Complete' }, '2026-12-09')).toMatch(/Draft to Complete/);
  });
  it('writes one when its pull request was merged after it was written, once', () => {
    expect(outOfDate(story(), hot(pr, [360]), { ...now, merged: true }, '2026-12-09')).toMatch(/merged/);
    expect(outOfDate(story({ basis: { status: 'Draft', merged: true } }), hot(pr, [360]), { ...now, merged: true }, '2026-12-09')).toBeNull();
  });
  it('compares only what an older story recorded', () => {
    expect(outOfDate(story({ basis: undefined }), hot(pr, [360]), { status: 'Complete', merged: true }, '2026-12-09')).toBeNull();
  });
  it('replaces an older story when its pull request was merged after its date', () => {
    const older = story({ basis: undefined });
    expect(outOfDate(older, hot(pr, [360]), { status: 'Draft', merged: true, mergedOn: '2026-12-09' }, '2026-12-10')).toMatch(/merged/);
    expect(outOfDate(older, hot(pr, [360]), { status: 'Draft', merged: true, mergedOn: '2026-12-07' }, '2026-12-10')).toBeNull();
    expect(outOfDate(older, hot(pr, [360]), { status: 'Draft', merged: true, mergedOn: '2026-12-05' }, '2026-12-10')).toBeNull();
  });
});

describe('mergedOn', () => {
  it('finds a merge in the week or in the latest merges', () => {
    const m = { number: 1, title: 't', labels: [], bips: [] };
    const data = { merged: [], latest_merged: [{ ...m, url: pr, date: '2026-12-08' }] } as unknown as WeekData;
    expect(mergedOn(data, pr)).toBe('2026-12-08');
    expect(mergedOn(data, 'https://github.com/bitcoin/bips/pull/1')).toBeNull();
  });
});

describe('loadLead', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bipwatch-lead-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, 'lead'));
  for (const d of ['2026-11-30', '2026-12-07', '2026-12-20']) writeFileSync(join(dir, 'lead', `${d}.yaml`), `date: ${d}\n`);
  const on = (d: string) => new Date(`${d}T12:00:00Z`);

  it('takes the newest story written on or before the day', () => {
    expect(loadLead(on('2026-12-09'), 7, dir)?.date).toBe('2026-12-07');
  });
  it('ignores stories older than 7 days', () => {
    expect(loadLead(on('2026-12-15'), 7, dir)).toBeNull();
  });
});
