import { describe, expect, it } from 'vitest';
import { loadDebateStances, loadDebates } from '@bipwatch/data';
import { OG, debateImage, debateRows, siteImage } from '../src/lib/og.ts';

const d = loadDebates()[0]!;
const stances = loadDebateStances(d.slug);

describe('social preview images', () => {
  it('lists at most six approaches still on the table, each with people', () => {
    const rows = debateRows(d, stances);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.length).toBeLessThanOrEqual(6);
    for (const r of rows) {
      expect(r.a.superseded_by).toBeUndefined();
      expect(r.people.length).toBeGreaterThan(0);
    }
  });
  it('draws 1200×630 PNGs', async () => {
    for (const png of [await debateImage(d, stances), await siteImage()]) {
      expect([...png.slice(1, 4)].map((c) => String.fromCharCode(c)).join('')).toBe('PNG');
      const view = new DataView(png.buffer, png.byteOffset);
      expect([view.getUint32(16), view.getUint32(20)]).toEqual([OG.width, OG.height]);
    }
  });
});
