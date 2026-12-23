import satori from 'satori';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { loadDebateReaders, loadDebateStances, loadDebates } from '@bipwatch/data';
import { initials } from '../src/lib/readers.ts';
import { OG, debateGlanceImage, debateImage, debateRows, pictureData, sampleRow, siteImage } from '../src/lib/og.ts';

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
    for (const png of [await debateGlanceImage(d, stances, loadDebateReaders(d.slug)), await debateGlanceImage(d, [], []), await debateImage(d, stances), await siteImage()]) {
      expect([...png.slice(1, 4)].map((c) => String.fromCharCode(c)).join('')).toBe('PNG');
      const view = new DataView(png.buffer, png.byteOffset);
      expect([view.getUint32(16), view.getUint32(20)]).toEqual([OG.width, OG.height]);
    }
  });
});

describe('pictureData', () => {
  const pixels = () => sharp({ create: { width: 200, height: 200, channels: 4, background: '#ff8800' } });
  it('reads a picture by its bytes, whatever its file is called', async () => {
    for (const bytes of [await pixels().png().toBuffer(), await pixels().jpeg().toBuffer(), await pixels().webp().toBuffer(), await pixels().gif().toBuffer()]) {
      const src = await pictureData(bytes, 48);
      expect(src).toMatch(/^data:image\/png;base64,iVBOR/);
      await expect(satori({ type: 'img', props: { src, width: 24, height: 24 } } as never, { width: 24, height: 24, fonts: [] })).resolves.toContain('<svg');
    }
  });
  it('gives nothing for a picture that cannot be read, so the reader gets initials', async () => {
    expect(await pictureData(Buffer.from('not a picture'), 48)).toBeNull();
    expect(await pictureData((await pixels().png().toBuffer()).subarray(0, 40), 48)).toBeNull();
  });
});

describe('sampleRow', () => {
  it('keeps each group\'s share when a row is cut', () => {
    const row = [...Array(30).fill('for'), ...Array(10).fill('against')];
    const kept = sampleRow(row, 20, (x) => x);
    expect(kept).toHaveLength(20);
    expect(kept.filter((x) => x === 'against')).toHaveLength(5);
  });
  it('leaves a short row alone', () => {
    expect(sampleRow(['a', 'b'], 5, (x) => x)).toEqual(['a', 'b']);
  });
});

describe('initials', () => {
  it('reads stylised letters as plain ones, never half a character', () => {
    expect(initials('D++ 🔑 𝙬𝙖𝙠𝙚', 'd_plus')).toBe('DW');
    expect(initials('Hodl Node', 'HodlNode')).toBe('HN');
  });
});
