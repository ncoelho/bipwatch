// Layout for the debate's at-a-glance chart (components/DebateGlance.astro):
// a half circle cut into one sector per approach, the debate's people as
// dots inside the dashed line and readers as avatars outside it.
// Pure geometry, so the page build places every mark and the browser runs no
// code to draw it.

export interface Sector { id: string; people: number; readers: number }
export interface Placed { x: number; y: number }
export interface SectorLayout {
  id: string;
  /** Angles in radians, standard orientation (0 = right, π = left, y up). */
  from: number;
  to: number;
  mid: number;
  people: Placed[];
  readers: Placed[];
}

export const GEO = { cx: 270, cy: 270, inner: 34, dashed: 170, outer: 262 } as const;
/** The SVG's viewBox: the half circle and a little room. */
export const VIEW = { x: 4, y: 4, w: 532, h: 274 } as const;
/** A point as percentages of the viewBox, to place HTML over the SVG. */
export const pct = (p: Placed) => ({ left: ((p.x - VIEW.x) / VIEW.w) * 100, top: ((p.y - VIEW.y) / VIEW.h) * 100 });

/** SVG coordinates for an angle and radius around the centre (SVG y points down). */
export const at = (a: number, r: number): Placed => ({ x: GEO.cx + r * Math.cos(a), y: GEO.cy - r * Math.sin(a) });

/** Busiest in the middle, then alternating outwards: …4 2 0 1 3… */
export function centreOut<T>(ranked: T[]): T[] {
  const out: T[] = [];
  ranked.forEach((x, i) => (i % 2 ? out.push(x) : out.unshift(x)));
  return out;
}

/** Diameter of a person's dot, in viewBox units. */
export const DOT = 16;

/** A small seeded random generator, so every build draws the same picture. */
function rng(seed: string): () => number {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Diameter of a reader's avatar, in viewBox units. */
export const AVATAR = 24;

/**
 * Marks as a loose cloud around the middle of a sector's ring (r0 to r1): each
 * keeps a little room from the others while there is space, and once the
 * sector is crowded the room shrinks so marks pile onto each other instead of
 * shrinking. People's dots and readers' avatars are placed the same way.
 */
function scatter(seed: string, n: number, from: number, to: number, r0: number, r1: number, size: number): Placed[] {
  if (!n) return [];
  const rand = rng(seed);
  const gauss = () => Math.sqrt(-2 * Math.log(rand() || 1e-9)) * Math.cos(2 * Math.PI * rand());
  const anchor = at((from + to) / 2, r0 + (r1 - r0) * 0.5);
  let spread = Math.sqrt(n) * size * 0.62;
  let gap = size * 1.15;
  const pts: (Placed & { a: number })[] = [];
  let misses = 0;
  while (pts.length < n) {
    const p = { x: anchor.x + gauss() * spread, y: anchor.y + gauss() * spread };
    const r = Math.hypot(p.x - GEO.cx, GEO.cy - p.y);
    const a = Math.atan2(GEO.cy - p.y, p.x - GEO.cx);
    const pad = (size * 0.6) / r;
    const inside = r >= r0 && r <= r1 && a - pad > to && a + pad < from;
    if (inside && pts.every((q) => Math.hypot(p.x - q.x, p.y - q.y) >= gap)) {
      pts.push({ ...p, a });
      misses = 0;
    } else if (++misses > 60) {
      gap *= 0.9;
      spread *= 1.04;
      misses = 0;
    }
  }
  // Left to right, so a sector's groups sit loosely side by side.
  return pts.sort((p, q) => q.a - p.a).map(({ x, y }) => ({ x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 }));
}

/**
 * Splits the half circle in the order given, each sector's width weighted by
 * its people with a floor so a quiet approach still has room for its label,
 * then scatters the marks: people inside the dashed line, readers outside it.
 */
export function layout(sectors: Sector[]): { sectors: SectorLayout[]; dot: number; avatar: number } {
  // A reader's avatar takes about three dots' room.
  const need = (s: Sector) => s.people + 3 * s.readers;
  const total = sectors.reduce((s, x) => s + need(x), 0) || 1;
  const floor = (total / Math.max(1, sectors.length)) * 0.6;
  const w = sectors.map((s) => need(s) + floor);
  const sum = w.reduce((s, x) => s + x, 0);
  let a = Math.PI;
  const span = sectors.map((s, i) => {
    const from = a;
    a -= (Math.PI * w[i]) / sum;
    return { from, to: a };
  });
  const people = sectors.map((s, i) => scatter(s.id, s.people, span[i].from, span[i].to, GEO.inner + DOT * 0.8, GEO.dashed - DOT * 0.7, DOT));
  const readers = sectors.map((s, i) => scatter(`${s.id}:readers`, s.readers, span[i].from, span[i].to, GEO.dashed + AVATAR * 0.75, GEO.outer - AVATAR * 0.6, AVATAR));
  return {
    sectors: sectors.map((s, i) => ({ id: s.id, ...span[i], mid: (span[i].from + span[i].to) / 2, people: people[i], readers: readers[i] })),
    dot: DOT,
    avatar: AVATAR,
  };
}
