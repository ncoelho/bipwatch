import { describe, expect, it } from 'vitest';
import type { BipBundle, Claim } from '@bipwatch/data';
import { age, isOld, pickPerArea, pieceKey, piecesLead, sortItems, topPieces, usedAreas, workItems, workStats } from '../src/lib/work.ts';

const today = new Date('2026-11-16T12:00:00Z');
let n = 0;
const claim = (over: Partial<Claim>): Claim => ({
  id: `c${++n}`,
  bip: 352,
  kind: 'task',
  status: 'open',
  area: 'design',
  statement: 'Do a thing.',
  subject: { name: 'theStack', type: 'person' },
  applies_to_version: '1.1.2',
  source: { url: 'https://x.test/1', type: 'forum', date: '2026-11-10', retrieved: '2026-11-16', quote: 'q', verified: true },
  provenance: { extracted_by: 'model:m', extracted: '2026-11-16', reviewed_by: null },
  ...over,
}) as Claim;
const bundle = (num: number, tracked: boolean, claims: Claim[], version = '1.1.2'): BipBundle => ({
  bip: { number: num, title: `BIP ${num} title`, status: 'Complete', version, bipwatch: { tracked } } as BipBundle['bip'],
  claims,
  needs: null,
});
const canonical = (s: string) => (s === 'theStack' ? 'Sebastian Falbesoner' : s);

const b352 = bundle(352, true, [
  claim({ id: 'new', source: { url: 'u', type: 'forum', date: '2026-11-10', retrieved: 'r' } }),
  claim({ id: 'older', kind: 'open-question', area: 'research', part_of: 'light-client index', source: { url: 'u', type: 'github', date: '2023-01-01', retrieved: 'r' } }),
  claim({ id: 'spec', kind: 'objection', area: undefined, status: 'unknown', source: { url: 'u', type: 'spec', retrieved: 'r' } }),
  claim({ id: 'done', status: 'addressed' }),
  claim({ id: 'stale', applies_to_version: '1.0.0', subject: undefined }),
  claim({ id: 'stance', kind: 'stance' }),
]);
const b54 = bundle(54, true, [claim({ id: 'x54', bip: 54, area: 'activation', source: { url: 'u', type: 'forum', date: '2026-10-01', retrieved: 'r' } })]);
const b22 = bundle(22, true, []);
const b375 = bundle(375, false, [claim({ id: 'untracked', bip: 375 })]);
const all = [b352, b54, b22, b375];
const items = workItems(all, canonical, today);

describe('work items', () => {
  it('takes open and unknown work on tracked BIPs only', () => {
    expect(items.map((i) => i.id).sort()).toEqual(['new', 'older', 'spec', 'stale', 'x54']);
    expect(items.find((i) => i.id === 'spec')).toMatchObject({ status: 'unknown', area: '', areaLabel: 'Not sorted yet' });
  });

  it('names people canonically, or the authors', () => {
    expect(items.find((i) => i.id === 'new')!.who).toBe('Sebastian Falbesoner');
    expect(items.find((i) => i.id === 'stale')!.who).toBe('the authors');
  });

  it('keys pieces per BIP and links to the item on the BIP page', () => {
    expect(items.find((i) => i.id === 'older')).toMatchObject({ piece: 'light-client index', pieceKey: '352|light-client index' });
    expect(items.find((i) => i.id === 'new')!.pieceKey).toBe(pieceKey(352, ''));
    expect(items.find((i) => i.id === 'new')!.bipHref).toBe('/bip/352/#needs?item=new');
  });

  it('flags old items (over 2 years, dated only) and stale ones', () => {
    expect(items.find((i) => i.id === 'older')!.old).toBe(true);
    expect(items.find((i) => i.id === 'spec')!.old).toBe(false);
    expect(isOld('2024-11-17', today)).toBe(false);
    expect(isOld('2024-11-15', today)).toBe(true);
    expect(items.find((i) => i.id === 'stale')).toMatchObject({ stale: true, staleLabel: 'spec v1.0.0' });
    expect(items.find((i) => i.id === 'new')!.stale).toBe(false);
  });
});

describe('sorting and ages', () => {
  it('sorts newest and oldest with undated last, and by BIP then piece', () => {
    expect(sortItems(items, 'new').map((i) => i.id)).toEqual(['new', 'stale', 'x54', 'older', 'spec']);
    expect(sortItems(items, 'old').map((i) => i.id)).toEqual(['older', 'x54', 'new', 'stale', 'spec']);
    expect(sortItems(items, 'bip').map((i) => i.id)).toEqual(['x54', 'new', 'stale', 'spec', 'older']);
  });

  it('formats ages in days, weeks, months and years', () => {
    expect(age('2026-11-10', today)).toBe('6d');
    expect(age('2026-10-01', today)).toBe('6 wk');
    expect(age('2025-11-01', today)).toBe('12 mo');
    expect(age('2023-01-01', today)).toBe('3.9 yr');
    expect(age(undefined, today)).toBe('in the spec');
  });
});

describe('counts', () => {
  it('counts the page-level numbers', () => {
    const s = workStats(items, all, today);
    expect(s).toMatchObject({ open: 5, tasks: 3, questions: 1, objections: 1, tracked: 3, withOpen: 2, nothingOpen: [22], recent: 2, newest: '2026-11-10', old: 1, oldByBip: [[352, 1]], addressed: 1, pending: true });
  });

  it('builds the type-of-work tiles, top pieces and lead from the same items', () => {
    expect(usedAreas(items)).toEqual(['design', 'research', 'activation', '']);
    expect(topPieces(items)[0]).toMatchObject({ key: '352|', open: 3 });
    expect(piecesLead(items)).toMatch(/^Only 4 of 5 open items/);
  });
});

describe('pickPerArea', () => {
  type Row = Parameters<typeof pickPerArea>[0][number];
  const row = (bip: number, area: string, date: string, tier = 'attention'): Row =>
    ({ lead: { id: `${bip}-${area}-${date}`, bip, area, date, tier }, others: [], people: 1 }) as unknown as Row;

  it('takes one row per area, in area order, and leaves out empty areas', () => {
    const picks = pickPerArea([row(361, 'testing', '2026-12-01'), row(361, 'design', '2026-12-07'), row(360, 'design', '2026-12-05')]);
    expect(picks.map((p) => p.area)).toEqual(['design', 'testing']);
    expect(picks.map((p) => p.count)).toEqual([2, 1]);
  });
  it('falls back to important work only when an area has nothing that needs attention', () => {
    const picks = pickPerArea([row(54, 'activation', '2026-12-06', 'important'), row(360, 'activation', '2026-01-01'), row(22, 'review', '2026-12-06', 'important'), row(22, 'review', '2026-12-01', 'later')]);
    expect(picks.map((p) => [p.area, p.row.lead.bip, p.count])).toEqual([['review', 22, 1], ['activation', 360, 1]]);
  });
  it('spreads areas across BIPs, letting the smallest area choose first', () => {
    const picks = pickPerArea([
      row(361, 'design', '2026-12-07'),
      row(360, 'design', '2026-12-06'),
      row(361, 'testing', '2026-12-07'),
    ]);
    expect(picks.map((p) => [p.area, p.row.lead.bip])).toEqual([['design', 360], ['testing', 361]]);
  });
  it('repeats a BIP when an area has nothing else', () => {
    const picks = pickPerArea([row(361, 'design', '2026-12-07'), row(361, 'testing', '2026-12-06')]);
    expect(picks.map((p) => p.row.lead.bip)).toEqual([361, 361]);
  });
});
