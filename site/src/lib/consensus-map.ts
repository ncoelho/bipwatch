// The Consensus tab's two pictures (consensus-ui SPEC 5.1.3 and 5.1.6): the
// signal map (a wheel of dots per group, sentiment as the outer ring) and
// the developers' stance timeline. Pure geometry from the people and the
// sample groups; the template draws it.
import type { Lane, Person } from './consensus.ts';

export type Kind = Lane | 'silent';
export type Group = 'miners' | 'econ' | 'signed' | 'sentiment';

export interface Dot {
  id: string;
  group: Exclude<Group, 'sentiment'>;
  kind: Kind;
  /** Weight for ordering within a sector (share, statements). */
  weight: number;
  current: boolean;
  sample: boolean;
  /** Diameter in map units. */
  size: number;
  x: number;
  y: number;
}

export const MAP = { w: 510, h: 564, cx: 255, cy: 282, ring: 168, ticks: 240 };
const ORDER: Record<Kind, number> = { ack: 0, conditional: 1, nack: 2, silent: 3 };

const polar = (r: number, deg: number) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return { x: MAP.cx + r * Math.cos(a), y: MAP.cy + r * Math.sin(a) };
};

/** Spread dots over a sector: by stance, then current spec first, then weight. */
export function place(dots: Omit<Dot, 'x' | 'y'>[], from: number, to: number, rows: number[]): Dot[] {
  const sorted = [...dots].sort((a, b) => ORDER[a.kind] - ORDER[b.kind] || Number(b.current) - Number(a.current) || b.weight - a.weight);
  return sorted.map((d, i) => ({ ...d, ...polar(rows[i % rows.length], from + ((i + 0.5) / sorted.length) * (to - from)) }));
}

export const SECTORS = {
  miners: { from: 6, to: 114, rows: [168] },
  econ: { from: 126, to: 234, rows: [168] },
  signed: { from: 246, to: 354, rows: [192, 165, 138] },
} as const;

/** 120 ticks every 3°, coloured support, unsure or oppose in proportion, shuffled the same way every build. */
export function sentimentTicks(counts: { support: number; unsure: number; oppose: number }): ('support' | 'unsure' | 'oppose')[] {
  const out: ('support' | 'unsure' | 'oppose')[] = [
    ...Array(counts.support).fill('support'),
    ...Array(counts.unsure).fill('unsure'),
    ...Array(counts.oppose).fill('oppose'),
  ];
  let seed = 11;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280), seed / 233280);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// ---- the stance timeline ----------------------------------------------------------

export const T0 = '2024-01-01';
export const T1 = '2027-01-01';
const t0 = Date.parse(T0);
const t1 = Date.parse(T1);
/** Position on the track in percent: a 7% "earlier" gutter, then T0 → T1 over 91%. */
export const xOf = (date: string) => {
  const t = Date.parse(date);
  return t < t0 ? 3.5 : 7 + ((t - t0) / (t1 - t0)) * 91;
};
export const TICKS = ['2024-01-01', '2024-07-01', '2025-01-01', '2025-07-01', '2026-01-01', '2026-07-01'].map((d) => ({
  x: xOf(d),
  label: d.endsWith('01-01') ? d.slice(0, 4) : 'Jul',
}));

export interface Face { person: Person; x: number; level: number }

/** Faces in one lane, stacked so none sit closer than `gap` percent on the same level. */
export function stack(people: Person[], dateOf: (p: Person) => string, gap = 3.4): { faces: Face[]; levels: number } {
  const faces: Face[] = [];
  for (const p of [...people].map((person) => ({ person, x: xOf(dateOf(person)) })).sort((a, b) => a.x - b.x)) {
    let level = 0;
    while (faces.some((f) => f.level === level && Math.abs(f.x - p.x) < gap)) level++;
    faces.push({ ...p, level });
  }
  return { faces, levels: Math.max(1, ...faces.map((f) => f.level + 1)) };
}

export const initials = (name: string) =>
  name
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase() || '?';

/** Lane changes over a person's history: [{ lane, date }] where the lane moved. */
export function path(history: { lane: Lane; date: string }[]): { lane: Lane; date: string }[] {
  const out: { lane: Lane; date: string }[] = [];
  for (const h of history) if (!out.length || out.at(-1)!.lane !== h.lane) out.push(h);
  return out;
}
