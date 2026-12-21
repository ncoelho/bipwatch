import { describe, expect, it } from 'vitest';
import { GEO, centreOut, layout } from '../src/lib/glance.ts';

const angle = (p: { x: number; y: number }) => Math.atan2(GEO.cy - p.y, p.x - GEO.cx);
const radius = (p: { x: number; y: number }) => Math.hypot(p.x - GEO.cx, GEO.cy - p.y);

describe('glance layout', () => {
  it('puts the busiest approach in the middle', () => {
    expect(centreOut([0, 1, 2, 3, 4])).toEqual([4, 2, 0, 1, 3]);
    expect(centreOut([0, 1, 2, 3])).toEqual([2, 0, 1, 3]);
  });

  it('places every mark inside its own sector and ring, readers never overlapping', () => {
    const input = [
      { id: 'a', people: 6, readers: 1 }, { id: 'b', people: 30, readers: 2 }, { id: 'c', people: 45, readers: 0 },
      { id: 'd', people: 20, readers: 9 }, { id: 'e', people: 8, readers: 0 }, { id: 'f', people: 9, readers: 0 },
    ];
    const { sectors, avatar } = layout(input);
    expect(sectors.map((s) => s.id)).toEqual(input.map((s) => s.id));
    const all: { x: number; y: number; size: number }[] = [];
    for (const [i, s] of sectors.entries()) {
      expect(s.people).toHaveLength(input[i].people);
      expect(s.readers).toHaveLength(input[i].readers);
      for (const p of s.people) {
        expect(angle(p)).toBeLessThan(s.from);
        expect(angle(p)).toBeGreaterThan(s.to);
        expect(radius(p)).toBeLessThan(GEO.dashed);
      }
      for (const p of s.readers) {
        expect(radius(p)).toBeGreaterThan(GEO.dashed);
        expect(radius(p)).toBeLessThan(GEO.outer);
        all.push({ ...p, size: avatar });
      }
    }
    for (const [i, p] of all.entries())
      for (const q of all.slice(i + 1)) expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThanOrEqual((p.size + q.size) / 2);
  });

  it('draws the same picture every build', () => {
    const input = [{ id: 'a', people: 40, readers: 0 }, { id: 'b', people: 12, readers: 3 }];
    expect(layout(input)).toEqual(layout(input));
  });
});
