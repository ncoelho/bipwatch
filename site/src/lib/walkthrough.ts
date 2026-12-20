/**
 * The debate walkthrough (components/DebateWalkthrough.astro): a guided
 * story in steps, with one isometric coin scene that animates between them.
 * Pure functions, no DOM: the scene model for each step, the {tokens} its
 * text may hold, the stance dots and scorecard, and the SVG markup that the
 * page (and the no-JavaScript fallback) draws. What happens to each path
 * comes from pathStatus and verdict in lib/playground.ts, never a copy.
 *
 * Coordinates are SVG user units in a viewBox of 0 0 900 490.
 */
import type { Debate, DebateStance, DebateWalkthrough, WalkthroughScene, WalkthroughTone } from '@bipwatch/data';
import { pathStatus, verdict, type PathDef, type Status, type Tripwire, type Verdict } from './playground.ts';
import { GROUP, current, isPartial, mainApproaches, split, successor } from './debates.ts';

/* ------------------------------------------------------------------ */
/* Types and looks                                                     */
/* ------------------------------------------------------------------ */

export type Moment = 'today' | 'tripwire' | 'broken';
export type WireMode = 'none' | 'tripped' | 'quiet';
export type AttackerMode = 'none' | 'claim' | 'real';
export type Tone = WalkthroughTone | 'accent' | 'layer';
type Step = DebateWalkthrough['steps'][number];
export type CoinSpec = Extract<WalkthroughScene, { kind: 'coin' }>;
type CoinFixedSpec = Exclude<CoinSpec, { approach: string }>;

export interface ApproachLite {
  id: string;
  name: string;
  position: string;
  playground: { paths: string[]; tripwire: Tripwire };
}

/** Path status, with how it looks. Same colours as the playground's. */
export const STATUS_LOOK: Record<Status, { label: string; top: string; left: string; right: string; stroke: string; ink: string; line: string }> = {
  works:   { label: 'WORKS',              top: '#16352B', left: '#0B2019', right: '#0F2A22', stroke: '#3FBF9A', ink: '#7FDDBF', line: '#3FBF9A' },
  safe:    { label: 'SAFE',               top: '#16352B', left: '#0B2019', right: '#0F2A22', stroke: '#3FBF9A', ink: '#7FDDBF', line: '#3FBF9A' },
  pq:      { label: 'NEEDS YOUR PQ KEY',  top: '#16352B', left: '#0B2019', right: '#0F2A22', stroke: '#3FBF9A', ink: '#7FDDBF', line: '#3FBF9A' },
  swept:   { label: 'SWEPT TO SHRINCS',   top: '#16352B', left: '#0B2019', right: '#0F2A22', stroke: '#3FBF9A', ink: '#7FDDBF', line: '#3FBF9A' },
  off:     { label: 'SWITCHED OFF',       top: '#202024', left: '#161619', right: '#1C1C20', stroke: '#3F3F46', ink: '#A1A1AA', line: '#3F3F46' },
  gone:    { label: 'COIN MOVED AWAY',    top: '#202024', left: '#161619', right: '#1C1C20', stroke: '#3F3F46', ink: '#A1A1AA', line: '#3F3F46' },
  idle:    { label: 'WAITING',            top: '#202024', left: '#161619', right: '#1C1C20', stroke: '#3F3F46', ink: '#A1A1AA', line: '#3F3F46' },
  exposed: { label: 'ATTACKER CAN SPEND', top: '#4A220A', left: '#2A1608', right: '#3A1D0A', stroke: '#FF8F45', ink: '#FFB88A', line: '#FF8F45' },
  depends: { label: 'ONLY AFTER FORK 2',  top: '#3A3212', left: '#2A2410', right: '#2F2A12', stroke: '#F5D76E', ink: '#F5D76E', line: '#F5D76E' },
};

/** The coin as a whole. */
export const VERDICT_LOOK: Record<Verdict, { label: string; ring: string; top: string; ink: string; bg: string }> = {
  none:    { label: 'No coin',           ring: '#3F3F46', top: '#202024', ink: '#A1A1AA', bg: '#202024' },
  risk:    { label: 'At risk',           ring: '#FF8F45', top: '#4A220A', ink: '#FFB88A', bg: '#3A1D0A' },
  depends: { label: 'Depends',           ring: '#F5D76E', top: '#3A3212', ink: '#F5D76E', bg: '#2A2410' },
  stuck:   { label: 'Stuck',             ring: '#71717A', top: '#26262B', ink: '#D4D4D8', bg: '#202024' },
  moved:   { label: 'Moves via SHRINCS', ring: '#3FBF9A', top: '#16352B', ink: '#7FDDBF', bg: '#0B2019' },
  partial: { label: 'Some paths off',    ring: '#3FBF9A', top: '#16352B', ink: '#7FDDBF', bg: '#0B2019' },
  works:   { label: 'Works',             ring: '#3FBF9A', top: '#16352B', ink: '#7FDDBF', bg: '#0B2019' },
  fine:    { label: 'Safe',              ring: '#3FBF9A', top: '#16352B', ink: '#7FDDBF', bg: '#0B2019' },
};

export const TONE: Record<Tone, { ink: string; bar: string }> = {
  good:    { ink: '#7FDDBF', bar: '#3FBF9A' },
  danger:  { ink: '#FFB88A', bar: '#FF8F45' },
  warn:    { ink: '#F5D76E', bar: '#F5D76E' },
  neutral: { ink: '#D4D4D8', bar: '#52525B' },
  quiet:   { ink: '#A1A1AA', bar: '#3F3F46' },
  accent:  { ink: '#F2F2F3', bar: '#FF8F45' },
  layer:   { ink: '#F2F2F3', bar: '#D4CAFF' },
};

/** Glyph drawn on a path tile's top face, in a 24 x 24 box. */
export const GLYPH: Record<PathDef['kind'], string> = {
  curve: 'M3 19c3 0 5-3 6-7s3-8 12-9',
  hash: 'M12 6v4M12 10l-6 5M12 10l6 5M10 2.5h4v3.5h-4zM4 15h4v4.5H4zM16 15h4v4.5h-4z',
  hybrid: 'M3 19c3 0 5-3 6-7s3-8 12-9M15 15h5v5h-5z',
  rescue: 'M3 19c3 0 5-3 6-7s3-8 12-9M15 15h6v6h-6z',
  vault: 'M5 9h14v11H5zM8 9V6a4 4 0 0 1 8 0v3',
};

/** A colour on the debate's spectrum, as on the proposal map; asides are grey. */
export const zoneColor = (t: number | null) => (t === null ? '#A1A1AA' : `color-mix(in srgb, #59C3F0 ${Math.round((1 - t) * 100)}%, #FF8A5B)`);

/* ------------------------------------------------------------------ */
/* Geometry: rounded isometric boxes                                   */
/* ------------------------------------------------------------------ */

type Pt = [number, number];
const f1 = (n: number) => Math.round(n * 10) / 10;
const pt = (q: Pt) => `${f1(q[0])} ${f1(q[1])}`;
const poly = (ps: Pt[]) => `M${ps.map(pt).join('L')}Z`;

/**
 * A closed path through `ps` with each corner rounded by a quadratic curve
 * that starts and ends `r` units along its two edges. `mask[i] === false`
 * keeps corner i sharp.
 */
export function roundedPath(ps: Pt[], r: number, mask?: boolean[]): string {
  let d = '';
  ps.forEach((q, i) => {
    if (mask && !mask[i]) { d += (d ? 'L' : 'M') + pt(q); return; }
    const cut = (o: Pt): Pt => {
      const dx = o[0] - q[0], dy = o[1] - q[1];
      const k = Math.min(r / Math.hypot(dx, dy), 0.45);
      return [q[0] + dx * k, q[1] + dy * k];
    };
    const a = cut(ps.at(i - 1)!), b = cut(ps[(i + 1) % ps.length]!);
    d += (d ? 'L' : 'M') + pt(a) + 'Q' + pt(q) + ' ' + pt(b);
  });
  return d + 'Z';
}

export interface IsoBox { outline: string; top: string; left: string; right: string; topLine: string; edge: string; topText: string }

/**
 * An isometric box. (cx, cy) is the centre of its bottom face on screen,
 * `s` its side, `h` its height, `r` its corner radius. Faces are drawn sharp
 * and clipped by the rounded outline, so no gaps show where faces meet.
 */
export function isoBox(cx: number, cy: number, s: number, h: number, r: number): IsoBox {
  const a = s * 0.866, b = s * 0.5;
  const T0: Pt = [cx, cy - b - h], T1: Pt = [cx + a, cy - h], T2: Pt = [cx, cy + b - h], T3: Pt = [cx - a, cy - h];
  const R2: Pt = [cx + a, cy], B: Pt = [cx, cy + b], L3: Pt = [cx - a, cy];
  return {
    outline: roundedPath([T0, T1, R2, B, L3, T3], r),
    top: poly([T0, T1, T2, T3]),
    left: poly([T3, T2, B, L3]),
    right: poly([T2, T1, R2, B]),
    topLine: roundedPath([T0, T1, T2, T3], r, [true, true, false, true]),
    edge: `M${pt(T2)}L${pt(B)}`,
    topText: `matrix(0.866 -0.5 0.866 0.5 ${f1(cx)} ${f1(cy - h)})`,
  };
}

/* ------------------------------------------------------------------ */
/* Fixed layout                                                        */
/* ------------------------------------------------------------------ */

export const LAYOUT = {
  viewBox: { w: 900, h: 490 },
  /** Four chain blocks, bottom-left to top-right, each labelled with a block height. */
  chain: [[49, 182], [113, 145], [177, 108], [241, 71]] as Pt[],
  /** Placeholder heights for the chain blocks (not live). */
  heights: [979412, 979413, 979414, 979415],
  chainBox: { s: 34, h: 22, r: 5 },
  coin: { cx: 300, cy: 188, s: 58, h: 44, r: 8 },
  coinTag: { x: 366, y: 126, w: 140, h: 40 },
  /** Where the connectors start: the coin's bottom corner (cy + s/2). They run
   *  down the grid's 30° lines to each leaf's column, then straight down. */
  root: [300, 217] as Pt,
  /** Path leaves: slabs as deep as the chain blocks are, in proportion; the drop ends at the top face's back corner (cy - s/2 - h). */
  tile: { cy: 382, s: 40, h: 24, r: 5, dropBottom: 338, tagY: 412, tagW: 130, tagH: 40 },
  /** Gap between path tiles: 150 for up to three, 140 for more. Centred on the coin. */
  tileGap: (n: number) => (n > 3 ? 140 : 150),
  /** More than four tiles is a wide row: the picture moves right by `shift`
   *  (the step box moves to the top left), and the diagonals stop at `flat`
   *  and carry on level, so the outer tiles hang from a straight line. */
  wide: { from: 5, shift: 150, flat: 300 },
  wire: { y: 282, x1: 42, x2: 858, snapGap: [588, 612] as [number, number], tieDx: 22, tieY2: 360, labelAt: [52, 276] as Pt },
  posts: [[39, 313], [861, 313]] as Pt[],
  postBox: { s: 7, h: 43, r: 2.5 },
  attacker: { cx: 640, cy: 240, s: 36, h: 40, r: 6, tag: { x: 572, y: 120, w: 136, h: 40 } },
  /** The attacker's arrow: down from the attacker, across under the bus, down into the tile. */
  attackPath: (tileX: number) => `M640 258V320H${tileX}V346`,
  /** The claimed break, in the top-right corner. */
  crack: { curve: 'M740 56c26 0 40-18 46-44', crack: 'M770 22l8 10-6 5 9 11', label: [796, 46] as Pt },
  /** The crack step moves the coin and its path up and left, clear of the crack. */
  crackStage: [-150, -70] as Pt,
} as const;

/**
 * Where the picture sits. With the crack, the rest moves up-left (stage) and
 * the crack takes the top right. Otherwise the picture rides up until its top
 * (the chain, or the coin and its tag) is near the scene's top edge, leaving
 * room for the moments toggle on steps that have it.
 */
export function frame(s: Pick<CoinScene, 'chain' | 'crack' | 'momentToggle' | 'tiles'>): { stage: Pt; lift: number } {
  if (s.crack) return { stage: LAYOUT.crackStage, lift: 0 };
  const dx = isWide(s.tiles.length) ? LAYOUT.wide.shift : 0;
  if (s.chain) return { stage: [dx, 0], lift: 20 };
  const C = LAYOUT.coin;
  const top = Math.min(C.cy - C.s / 2 - C.h, LAYOUT.coinTag.y, LAYOUT.attacker.tag.y);
  return { stage: [dx, 0], lift: top - (s.momentToggle ? 56 : 28) };
}

/** Whether a row of `n` tiles is wide (see LAYOUT.wide). */
export const isWide = (n: number) => n >= LAYOUT.wide.from;

/** tan 30°: the slope of the background grid's lines. */
const ISO = 0.57735;
/** Where a leaf's drop leaves the diagonal above it, or the level line below `flat`. */
export const dropTop = (x: number, flat?: number) => Math.min(LAYOUT.root[1] + Math.abs(x - LAYOUT.root[0]) * ISO, flat ?? Infinity);
/** How far the diagonals reach sideways before a wide row's level line takes over. */
const reach = (flat?: number) => (flat === undefined ? Infinity : (flat - LAYOUT.root[1]) / ISO);
/**
 * The connectors as transforms of a 1-unit bar: the two diagonal arms, left
 * and right of the root, then the two level lines a wide row carries on
 * with (zero long otherwise).
 */
export const armTransforms = (bus: { x1: number; x2: number; flat?: number } | null) => {
  const [rx, ry] = LAYOUT.root;
  const r = reach(bus?.flat);
  const left = bus ? rx - bus.x1 : 0, right = bus ? bus.x2 - rx : 0;
  const len = (dx: number) => Math.max(0, Math.min(dx, r)) / 0.866;
  const y = bus?.flat ?? ry;
  const lx = Number.isFinite(r) ? rx - r : rx, rxx = Number.isFinite(r) ? rx + r : rx;
  return [
    `translate(${rx}px,${ry}px) rotate(150deg) scaleX(${len(left)})`,
    `translate(${rx}px,${ry}px) rotate(30deg) scaleX(${len(right)})`,
    `translate(${lx}px,${y}px) rotate(180deg) scaleX(${Math.max(0, left - r) || 0})`,
    `translate(${rxx}px,${y}px) rotate(0deg) scaleX(${Math.max(0, right - r) || 0})`,
  ];
};
export const dropPath = (x: number, flat?: number) => `M0 ${dropTop(x, flat).toFixed(1)}V${LAYOUT.tile.dropBottom}`;

export const tileXs = (n: number) => Array.from({ length: n }, (_, i) => LAYOUT.coin.cx + (i - (n - 1) / 2) * LAYOUT.tileGap(n));

/* ------------------------------------------------------------------ */
/* Step → scene model                                                  */
/* ------------------------------------------------------------------ */

export interface TileModel {
  key: string;
  name: string;
  kind: PathDef['kind'];
  /** Centre x on screen. */
  x: number;
  status: Status;
  look: (typeof STATUS_LOOK)[Status];
  /** A dashed yellow line ties this path to the wire. */
  tied: boolean;
  struck: boolean;
  /** In a wide row, the level the connectors run at (see LAYOUT.wide). */
  flat?: number;
}

export interface HudItem { label: string; value: string; tone: Tone }

export interface CoinScene {
  kind: 'coin';
  moment: Moment;
  /** Show the Tripwire trips / Quiet break toggle (option steps only). */
  momentToggle: boolean;
  tiles: TileModel[];
  /** The connectors' span under the coin, from the first to the last tile, and in a wide row the level they run at. Null with one tile. */
  bus: { x1: number; x2: number; flat?: number } | null;
  coin: { verdict: Verdict; look: (typeof VERDICT_LOOK)[Verdict] };
  wire: WireMode;
  attacker: AttackerMode;
  attacks: { tileKey: string; d: string }[];
  crack: boolean;
  /** The chain of blocks behind the coin: on the first step only, where it sets the scene. */
  chain: boolean;
  /** How the picture sits in the scene: `stage` shifts everything but the
   *  crack (SVG units); `lift` raises the whole picture by that many units of
   *  empty band at its top. See frame(). */
  stage: Pt;
  lift: number;
  hud: HudItem[];
}

const tiesTo = (p: PathDef, tw: Tripwire) => (p.kind === 'curve' || p.kind === 'hybrid') && (tw === 'all' || tw === 'opt-in' || tw === 'delegated');

/**
 * The scene for a coin step. `momentChoice` is the toggle's state on option
 * steps; it resets to 'tripwire' whenever the step changes. On option steps
 * the coin's paths opt in to an opt-in Tripwire.
 */
export function coinScene(spec: CoinSpec, paths: Map<string, PathDef>, approaches: Map<string, ApproachLite>, momentChoice: 'tripwire' | 'broken'): CoinScene {
  const fixed: CoinFixedSpec | null = 'approach' in spec ? null : spec;
  const ap: ApproachLite | null = 'approach' in spec ? approaches.get(spec.approach) ?? null : null;
  if (!fixed && !ap) throw new Error(`walkthrough: unknown approach "${(spec as { approach: string }).approach}"`);
  const option = !!ap;
  const moment: Moment = ap ? momentChoice : fixed!.moment;
  const tw: Tripwire = ap ? ap.playground.tripwire : fixed!.tripwire;
  const keys: string[] = ap ? ap.playground.paths : fixed!.paths;
  const defs: PathDef[] = keys.map((k) => {
    const p = paths.get(k);
    if (!p) throw new Error(`walkthrough: unknown path "${k}"`);
    return p;
  });
  const vaulted = defs.some((p) => p.kind === 'vault');
  const sts: Status[] = defs.map((p) => pathStatus(tw, moment, p, { wired: tw === 'opt-in', vaulted }));
  const vk = verdict(sts, moment, defs);
  const xs = tileXs(defs.length);

  const wire: WireMode = ap ? (tw === 'none' ? 'none' : moment === 'tripwire' ? 'tripped' : 'quiet') : fixed!.wire;
  const attacker: AttackerMode = ap ? (moment === 'broken' ? 'real' : 'none') : fixed!.attacker;

  const flat = isWide(defs.length) ? LAYOUT.wide.flat : undefined;
  const tiles: TileModel[] = defs.map((p, i) => ({
    key: p.key, name: p.name, kind: p.kind, x: xs[i]!, status: sts[i]!, look: STATUS_LOOK[sts[i]!],
    tied: wire !== 'none' && tiesTo(p, tw), struck: sts[i] === 'off', ...(flat !== undefined ? { flat } : {}),
  }));
  const attacks = attacker === 'none' ? [] : tiles.filter((t) => t.status === 'exposed').map((t) => ({ tileKey: t.key, d: LAYOUT.attackPath(t.x) }));

  const secp: { label: string; tone: Tone } = ap
    ? (moment === 'tripwire' ? { label: 'Proven broken', tone: 'danger' } : { label: 'Broken, quietly', tone: 'danger' })
    : fixed!.secp;
  const wireHud: Record<WireMode, { value: string; tone: Tone }> = {
    none: { value: 'None here', tone: 'quiet' }, tripped: { value: 'Tripped', tone: 'warn' }, quiet: { value: 'Never touched', tone: 'neutral' },
  };
  const coinTone: Tone = vk === 'risk' ? 'danger' : vk === 'depends' ? 'warn' : vk === 'stuck' || vk === 'none' ? 'quiet' : 'good';

  return {
    kind: 'coin', moment, momentToggle: option, tiles,
    bus: xs.length > 1 ? { x1: xs[0]!, x2: xs.at(-1)!, ...(flat !== undefined ? { flat } : {}) } : null,
    coin: { verdict: vk, look: VERDICT_LOOK[vk] },
    wire, attacker, attacks, crack: !!fixed?.crack, chain: false, stage: [0, 0], lift: 0,
    hud: [
      { label: 'secp256k1', value: secp.label, tone: secp.tone },
      { label: 'Tripwire', ...wireHud[wire] },
      { label: 'Your coin', value: VERDICT_LOOK[vk].label, tone: coinTone },
    ],
  };
}

/** One scorecard row: each approach with every path it allows, at both moments. */
export function scorecard(approaches: ApproachLite[], paths: Map<string, PathDef>) {
  return approaches.map((a) => {
    const defs = a.playground.paths.map((k) => paths.get(k)!);
    const vaulted = defs.some((p) => p.kind === 'vault');
    const at = (m: Moment) => verdict(defs.map((p) => pathStatus(a.playground.tripwire, m, p, { wired: a.playground.tripwire === 'opt-in', vaulted })), m, defs);
    const trip = at('tripwire'), quiet = at('broken');
    return { id: a.id, name: a.name, position: a.position, tripwire: { verdict: trip, ...VERDICT_LOOK[trip] }, quiet: { verdict: quiet, ...VERDICT_LOOK[quiet] } };
  });
}

/* ------------------------------------------------------------------ */
/* Tokens: counts come from the stances, never from the text           */
/* ------------------------------------------------------------------ */

const FOR = new Set<DebateStance['stance']>(['concept-ack', 'approach-ack', 'ack']);
const RECEPTION_WORDS: Record<Debate['approaches'][number]['reception'], string> = {
  little: 'little discussion so far', supportive: 'mostly supportive', mixed: 'mixed reception', polarised: 'polarised',
};

export interface Tally { people: number; for: number; against: number; againstPart: number }

/** Everything a token can name, worked out once per debate. */
export function tokenContext(d: Debate, stances: DebateStance[]) {
  const tally = new Map<string, Tally>(d.approaches.map((a) => {
    const t = split(stances.filter((s) => s.approach === a.id));
    const latest = [...t.latest.values()];
    return [a.id, { people: t.people, for: latest.filter((s) => FOR.has(s.stance)).length, against: t.against.n, againstPart: t.against.partial }];
  }));
  const ranked = current(d).map((a) => ({ a, t: tally.get(a.id)! }));
  const most = [...ranked].sort((x, y) => y.t.people - x.t.people)[0];
  const least = ranked
    .filter((r) => r.t.people >= 10)
    .sort((x, y) => x.t.against / x.t.people - y.t.against / y.t.people || y.t.people - x.t.people)[0];
  return {
    d,
    tally,
    people: new Set(stances.map((s) => s.subject.name)).size,
    posts: stances.length,
    most: most ? { name: most.a.name, ...most.t } : null,
    least: least ? { name: least.a.name, ...least.t } : null,
  };
}
export type TokenContext = ReturnType<typeof tokenContext>;

const TOKEN = /\{([a-z_.]+)(?::([a-z0-9-]+))?\}/g;

/** Fills every {token} in `text`; an unknown or unresolvable one throws (the validator catches them first). */
export function resolveTokens(text: string, c: TokenContext): string {
  return text.replace(TOKEN, (all, name: string, arg?: string) => {
    const ap = arg ? c.d.approaches.find((a) => a.id === arg) : undefined;
    const t = ap ? c.tally.get(ap.id)! : undefined;
    const atPos = arg ? current(c.d).filter((a) => a.position === arg) : [];
    const v: string | number | undefined = (() => {
      switch (name) {
        case 'name': return ap?.name;
        case 'people': return arg === 'all' ? c.people : t?.people;
        case 'posts': return arg === 'all' ? c.posts : undefined;
        case 'for': return t?.for;
        case 'against': return t?.against;
        case 'against_part': return t?.againstPart;
        case 'reception': return ap ? RECEPTION_WORDS[ap.reception] : undefined;
        case 'count': return arg && c.d.spectrum.positions.some((p) => p.key === arg) ? atPos.length : undefined;
        case 'names': return arg && c.d.spectrum.positions.some((p) => p.key === arg) ? atPos.map((a) => a.name).join(', ') : undefined;
        case 'most_people.name': return c.most?.name;
        case 'most_people.for': return c.most?.for;
        case 'most_people.against': return c.most?.against;
        case 'least_opposed.name': return c.least?.name;
        case 'least_opposed.against': return c.least?.against;
        case 'least_opposed.people': return c.least?.people;
        default: return undefined;
      }
    })();
    if (v === undefined) throw new Error(`walkthrough: token ${all} does not resolve`);
    return String(v);
  });
}

/* ------------------------------------------------------------------ */
/* Stance dots (the "where people stand" step)                         */
/* ------------------------------------------------------------------ */

export type DotKind = 'for' | 'conditional' | 'research' | 'part' | 'against';
const DOT_ORDER: DotKind[] = ['for', 'conditional', 'research', 'part', 'against'];

/** One row per approach with stances: the main approaches first, then the rest by people. */
export function dotRows(d: Debate, stances: DebateStance[]) {
  const main = mainApproaches(d, stances).map((a) => a.id);
  const rows = d.approaches.map((a) => {
    const t = split(stances.filter((s) => s.approach === a.id));
    const dots = [...t.latest.values()]
      .map((s): DotKind => (GROUP[s.stance] === 'against' ? (isPartial(s) ? 'part' : 'against') : GROUP[s.stance] as DotKind))
      .sort((x, y) => DOT_ORDER.indexOf(x) - DOT_ORDER.indexOf(y));
    const next = successor(d, a);
    return { id: a.id, name: next ? `${a.name}, replaced by ${next.name}` : a.name, people: t.people, for: dots.filter((x) => x === 'for').length, dots, replaced: !!next };
  }).filter((r) => r.people > 0);
  // A replaced approach goes last: its positions are history.
  const rank = (id: string) => (main.includes(id) ? main.indexOf(id) : d.approaches.find((a) => a.id === id)?.superseded_by ? main.length + 1 : main.length);
  return rows.sort((x, y) => rank(x.id) - rank(y.id) || y.people - x.people);
}

/* ------------------------------------------------------------------ */
/* The page's data                                                     */
/* ------------------------------------------------------------------ */

export interface StepView {
  key: string;
  tag: Step['tag'];
  title: string;
  body: string[];
  quote: { text: string; by: string; url: string } | null;
  callout: { title: string; lines: { text: string; mark?: 'key' | 'danger' }[] } | null;
  /** Coin steps: the scene at the step's moment, and on option steps also in a quiet break. */
  scene:
    | { kind: 'coin'; tripwire: CoinScene; broken: CoinScene | null }
    | { kind: 'dots' | 'scorecard'; hud: HudItem[] };
  label: string;
}

/** Everything the walkthrough draws, with every token resolved and every scene worked out. */
export function buildWalkthrough(d: Debate, stances: DebateStance[]) {
  const w = d.walkthrough!;
  const pg = d.playground!;
  const paths = new Map(pg.paths.map((p) => [p.key, p as PathDef]));
  const lite: ApproachLite[] = d.approaches.filter((a) => a.playground).map((a) => ({
    id: a.id, name: a.name, position: a.position, playground: { paths: a.playground!.paths, tripwire: a.playground!.tripwire },
  }));
  const byId = new Map(lite.map((a) => [a.id, a]));
  const ctx = tokenContext(d, stances);
  const fill = (s: string) => resolveTokens(s, ctx);
  const evidenceHud: HudItem[] = [
    { label: 'Approaches', value: `${current(d).length} on the table`, tone: 'accent' },
    { label: 'People with a position', value: `${ctx.people} · ${ctx.posts} posts`, tone: 'layer' },
  ];
  const steps: StepView[] = w.steps.map((s, i) => {
    let scene: StepView['scene'];
    if (s.scene.kind === 'coin') {
      const option = 'approach' in s.scene;
      const coin = (m: 'tripwire' | 'broken') => { const c = { ...coinScene(s.scene as CoinSpec, paths, byId, m), chain: i === 0 }; return { ...c, ...frame(c) }; };
      scene = { kind: 'coin', tripwire: coin('tripwire'), broken: option ? coin('broken') : null };
    } else scene = { kind: s.scene.kind, hud: s.scene.kind === 'dots' ? evidenceHud : [] }; // the scorecard needs no counts above it
    const title = fill(s.title);
    return {
      key: s.key, tag: s.tag, title,
      body: s.body.map(fill),
      quote: s.quote ? { text: s.quote.text, by: s.quote.by, url: s.quote.url } : null,
      callout: s.callout ? { title: fill(s.callout.title), lines: s.callout.lines.map((l) => ({ ...l, text: fill(l.text) })) } : null,
      scene,
      label: title,
    };
  });
  const main = d.spectrum.positions.filter((p) => !p.aside);
  const tOf = (key: string) => {
    const i = main.findIndex((p) => p.key === key);
    return i < 0 ? null : i / Math.max(1, main.length - 1);
  };
  // The scorecard compares what is on the table, so a replaced approach is left out.
  const score = scorecard(lite.filter((a) => !d.approaches.find((x) => x.id === a.id)?.superseded_by), paths).map((r) => ({ ...r, zone: zoneColor(tOf(r.position)) }));
  return {
    title: fill(w.title),
    subtitle: fill(w.subtitle),
    learn: w.learn.map((l) => ({ text: fill(l.text), after: w.steps.findIndex((s) => s.key === l.after) })),
    steps,
    dots: dotRows(d, stances),
    score,
  };
}
export type WalkthroughView = ReturnType<typeof buildWalkthrough>;

/** The scene's accessible name: the step and what happens to the coin. */
export const sceneLabel = (title: string, s: CoinScene) => `${title}. Your coin: ${s.coin.look.label}.`;

/* ------------------------------------------------------------------ */
/* SVG markup                                                          */
/* ------------------------------------------------------------------ */

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const MONO = 'font-family="Geist Mono, ui-monospace, monospace"';

/** Clip the faces by the rounded outline, then stroke it. */
const faces = (id: string, b: IsoBox, fill: [string, string, string], attrs = ['', '', '']) =>
  `<clipPath id="${id}"><path d="${b.outline}"/></clipPath>` +
  `<g clip-path="url(#${id})"><path d="${b.left}" ${attrs[0]} style="fill:${fill[0]}"/><path d="${b.right}" ${attrs[1]} style="fill:${fill[1]}"/><path d="${b.top}" ${attrs[2]} style="fill:${fill[2]}"/></g>`;

/**
 * One path tile, drawn at x = 0 and moved by its group's translate. Its
 * parts carry data-p so the page can recolour them in place.
 */
export function tileSvg(t: TileModel, prefix: string): string {
  const L = LAYOUT.tile;
  const b = isoBox(0, L.cy, L.s, L.h, L.r);
  const lk = t.look;
  const dim = t.status === 'off' || t.status === 'gone';
  return `<g class="wt-tile" data-tile="${esc(t.key)}" style="transform:translate(${t.x}px,0px)"><g class="wt-pop">` +
    `<path data-p="tie" class="wt-fade" d="M${LAYOUT.wire.tieDx} ${LAYOUT.wire.y + 2}V${LAYOUT.wire.tieY2}" fill="none" stroke="#F5D76E" stroke-width="1.5" stroke-dasharray="3 4" style="opacity:${t.tied ? 0.8 : 0}"/>` +
    `<path data-p="drop" class="wt-col" d="${dropPath(t.x, t.flat)}" fill="none" stroke-width="2" stroke-dasharray="${dim ? '4 5' : 'none'}" style="stroke:${lk.line}"/>` +
    `<g data-p="body" class="wt-fade" style="opacity:${dim ? 0.6 : 1}">` +
    faces(`${prefix}-t-${esc(t.key)}`, b, [lk.left, lk.right, lk.top], ['data-p="left" class="wt-col"', 'data-p="right" class="wt-col"', 'data-p="top" class="wt-col"']) +
    `<path data-p="edge" class="wt-col" d="${b.edge}" fill="none" opacity="0.6" style="stroke:${lk.stroke}"/>` +
    `<path data-p="topline" class="wt-col" d="${b.topLine}" fill="none" stroke-width="1.5" style="stroke:${lk.stroke}"/>` +
    `<path data-p="outline" class="wt-col" d="${b.outline}" fill="none" stroke-width="1.5" style="stroke:${lk.stroke}"/>` +
    `<path data-p="glyph" class="wt-col" d="${GLYPH[t.kind]}" transform="matrix(0.6 -0.35 0.6 0.35 -12.5 ${L.cy - L.h - 0.5})" fill="none" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="stroke:${lk.ink}"/>` +
    `<rect data-p="tag" class="wt-col" x="${-L.tagW / 2}" y="${L.tagY}" width="${L.tagW}" height="${L.tagH}" rx="8" fill="#161619" style="stroke:${lk.stroke}"/>` +
    `<text data-p="name" x="0" y="${L.tagY + 16}" text-anchor="middle" font-size="12.5" font-weight="600" fill="#F2F2F3" text-decoration="${t.struck ? 'line-through' : 'none'}">${esc(t.name)}</text>` +
    `<text data-p="status" class="wt-col" x="0" y="${L.tagY + 32}" text-anchor="middle" ${MONO} font-size="10.5" font-weight="600" style="fill:${lk.ink}">${lk.label}</text>` +
    `</g></g></g>`;
}

const attackSvg = (a: { tileKey: string; d: string }, prefix: string) =>
  `<path class="wt-flow wt-pop" data-attack="${esc(a.tileKey)}" d="${a.d}" fill="none" stroke="#FF8F45" stroke-width="2" stroke-dasharray="6 6" marker-end="url(#${prefix}-ah)"/>`;
export { attackSvg };

/**
 * The whole coin scene as SVG markup: built once (on the page, or for the
 * no-JavaScript fallback), then updated in place. `prefix` keeps ids unique.
 */
export function sceneSvg(s: CoinScene, label: string, prefix = 'wt'): string {
  const C = LAYOUT.coin;
  const coin = isoBox(C.cx, C.cy, C.s, C.h, C.r);
  const atk = LAYOUT.attacker;
  const ab = isoBox(atk.cx, atk.cy, atk.s, atk.h, atk.r);
  const W = LAYOUT.wire;
  const v = s.coin.look;
  const chain = LAYOUT.chain.map(([x, y], i) => {
    const b = isoBox(x, y, LAYOUT.chainBox.s, LAYOUT.chainBox.h, LAYOUT.chainBox.r);
    const h = String(LAYOUT.heights[i]);
    return `<g>${faces(`${prefix}-b${i}`, b, ['#1C1C20', '#26262B', '#303036'])}` +
      `<path d="${b.edge}" fill="none" stroke="#3F3F46"/><path d="${b.topLine}" fill="none" stroke="#3F3F46"/><path d="${b.outline}" fill="none" stroke="#3F3F46"/>` +
      `<text transform="${b.topText}" text-anchor="middle" y="-2.5" ${MONO} font-size="6.5" fill="#71717A">${h.slice(0, -3)},</text>` +
      `<text transform="${b.topText}" text-anchor="middle" y="6.5" ${MONO} font-size="8.5" font-weight="600" fill="#D4D4D8">${h.slice(-3)}</text></g>`;
  }).join('');
  const posts = LAYOUT.posts.map(([x, y], i) => faces(`${prefix}-p${i}`, isoBox(x, y, LAYOUT.postBox.s, LAYOUT.postBox.h, LAYOUT.postBox.r), ['#26262B', '#303036', '#3F3F46'])).join('');
  const arms = armTransforms(s.bus);
  const on = (b: boolean) => (b ? 1 : 0);
  return `<svg class="wt-svg" viewBox="0 0 ${LAYOUT.viewBox.w} ${LAYOUT.viewBox.h}" role="img" aria-label="${esc(label)}">` +
    `<defs>` +
    `<marker id="${prefix}-ah" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="#FF8F45"/></marker></defs>` +
    `<g data-r="stage" class="wt-move" style="transform:translate(${s.stage[0]}px,${s.stage[1]}px)">` +
    `<g data-r="chain" class="wt-fade" style="opacity:${on(s.chain)}"><path d="M${LAYOUT.chain.map(pt).join('L')}" fill="none" stroke="#303036" stroke-width="3"/>${chain}</g>` +
    arms.map((tr, i) => `<rect data-r="arm${i}" class="wt-move" x="0" y="-1" width="1" height="2" fill="#3F3F46" style="transform-origin:0 0;transform:${tr}"/>`).join('') +
    `<g data-r="wire" class="wt-fade" style="opacity:${on(s.wire !== 'none')}">${posts}` +
    `<path data-r="intact" class="wt-fade" d="M${W.x1} ${W.y}L${W.x2} ${W.y}" fill="none" stroke="#F5D76E" stroke-width="2.5" style="opacity:${on(s.wire === 'quiet')}"/>` +
    `<path data-r="snapped" class="wt-fade" d="M${W.x1} ${W.y}L${W.snapGap[0]} ${W.y + 6}M${W.snapGap[1]} ${W.y + 6}L${W.x2} ${W.y}" fill="none" stroke="#F5D76E" stroke-width="2.5" style="opacity:${on(s.wire === 'tripped')}"/>` +
    `<g data-r="spark" class="wt-fade" style="opacity:${on(s.wire === 'tripped')}"><g class="wt-spark"><circle cx="600" cy="286" r="7" fill="#2A2410" stroke="#F5D76E" stroke-width="2"/><path d="M600 272v-8M590 278l-6-6M610 278l6-6M600 300v8M590 294l-6 6M610 294l6 6" stroke="#F5D76E" stroke-width="2" stroke-linecap="round"/></g></g>` +
    `<text data-r="wirelabel" x="${W.labelAt[0]}" y="${W.labelAt[1]}" ${MONO} font-size="11" font-weight="600" fill="#F5D76E">${s.wire === 'tripped' ? 'TRIPWIRE TRIPPED' : 'TRIPWIRE · UNTOUCHED'}</text></g>` +
    `<g data-r="tiles">${s.tiles.map((t) => tileSvg(t, prefix)).join('')}</g>` +
    faces(`${prefix}-coin`, coin, ['#1C1C20', '#26262B', v.top], ['', '', 'data-r="cointop" class="wt-col"']) +
    `<path data-r="coinring" class="wt-col" d="${coin.edge}" fill="none" opacity="0.6" style="stroke:${v.ring}"/>` +
    `<path data-r="coinring" class="wt-col" d="${coin.topLine}" fill="none" stroke-width="2" style="stroke:${v.ring}"/>` +
    `<path data-r="coinring" class="wt-col" d="${coin.outline}" fill="none" stroke-width="2" style="stroke:${v.ring}"/>` +
    `<text transform="${coin.topText}" text-anchor="middle" y="-3" ${MONO} font-size="9.5" font-weight="600" fill="#F2F2F3">YOUR</text>` +
    `<text transform="${coin.topText}" text-anchor="middle" y="9" ${MONO} font-size="9.5" font-weight="600" fill="#F2F2F3">COIN</text>` +
    `<rect data-r="coinring" class="wt-col" x="${LAYOUT.coinTag.x}" y="${LAYOUT.coinTag.y}" width="${LAYOUT.coinTag.w}" height="${LAYOUT.coinTag.h}" rx="8" fill="#161619" style="stroke:${v.ring}"/>` +
    `<text x="${LAYOUT.coinTag.x + 70}" y="${LAYOUT.coinTag.y + 16}" text-anchor="middle" font-size="12.5" font-weight="600" fill="#F2F2F3">Your coin</text>` +
    `<text data-r="coinstate" class="wt-col" x="${LAYOUT.coinTag.x + 70}" y="${LAYOUT.coinTag.y + 32}" text-anchor="middle" ${MONO} font-size="10.5" font-weight="600" style="fill:${v.ink}">${esc(v.label.toUpperCase())}</text>` +
    `<g data-r="arrows" class="wt-fade" style="opacity:${on(s.attacker !== 'none')}">${s.attacks.map((a) => attackSvg(a, prefix)).join('')}</g>` +
    `<g data-r="attacker" class="wt-atk" style="opacity:${s.attacker === 'none' ? 0 : s.attacker === 'claim' ? 0.6 : 1};transform:translate(${s.attacker === 'none' ? 40 : 0}px,0px)">` +
    faces(`${prefix}-atk`, ab, ['#2A1608', '#3A1D0A', '#FF8F45']) +
    `<path d="${ab.edge}" fill="none" stroke="#FF8F45" opacity="0.7"/><path d="${ab.topLine}" fill="none" stroke="#FFB88A" stroke-width="1.5"/><path d="${ab.outline}" fill="none" stroke="#FF8F45" stroke-width="1.5"/>` +
    `<path d="M632 199a8 8 0 0 1 16 0v4h-16z" fill="#1F140B"/>` +
    `<rect x="${atk.tag.x}" y="${atk.tag.y}" width="${atk.tag.w}" height="${atk.tag.h}" rx="8" fill="#161619" stroke="#FF8F45"/>` +
    `<text data-r="atkname" x="${atk.cx}" y="${atk.tag.y + 16}" text-anchor="middle" font-size="12.5" font-weight="600" fill="#FFB88A">${attackerName(s)}</text>` +
    `<text data-r="atksub" x="${atk.cx}" y="${atk.tag.y + 32}" text-anchor="middle" ${MONO} font-size="10" fill="#A1A1AA">${attackerSub(s)}</text></g></g>` +
    `<g data-r="crack" class="wt-fade" style="opacity:${on(s.crack)}"><path d="${LAYOUT.crack.curve}" fill="none" stroke="#A9C9FF" stroke-width="2" opacity="0.5"/><path d="${LAYOUT.crack.crack}" fill="none" stroke="#FF8F45" stroke-width="2.5" stroke-linejoin="round"/><text x="${LAYOUT.crack.label[0]}" y="${LAYOUT.crack.label[1]}" ${MONO} font-size="10.5" fill="#FFB88A">secp256k1?</text></g>` +
    `</svg>`;
}

export const attackerName = (s: CoinScene) => (s.attacker === 'claim' ? 'Attacker?' : 'Attacker');
export const attackerSub = (s: CoinScene) => (s.attacker === 'claim' ? 'if the claim holds' : s.attacks.length ? 'signs for secp256k1' : 'nothing to sign for');

/* ------------------------------------------------------------------ */
/* A thumbnail of one proposal's coin, for its card                    */
/* ------------------------------------------------------------------ */

/** What a proposal's Tripwire does, in a few words. */
export const TRIPWIRE_WORDS: Record<Tripwire, string> = {
  none: 'No Tripwire: nothing switches off',
  all: 'Tripwire switches curve paths off for everyone',
  'opt-in': 'Tripwire switches off the paths that opt in',
  delegated: 'After the Tripwire, curve paths also need a hidden PQ key',
  vault: 'Tripwire: a vault sweeps the coin to SHRINCS',
};

/**
 * The essentials of one proposal's design as a small picture: the coin, the
 * paths it may have (as today: all of them spend) and, when it has one, the
 * Tripwire with a dashed tie to each path it reaches. Static; no motion.
 */
export function miniSvg(a: ApproachLite, paths: Map<string, PathDef>, prefix: string): string {
  const defs = a.playground.paths.map((k) => paths.get(k)!);
  const tw = a.playground.tripwire;
  const wired = tw !== 'none';
  const coin = isoBox(160, 66, 34, 24, 6);
  const combined = (p: PathDef) => p.name.includes(' + ');
  // Up to four paths sit in one row. More go in two: the schemes on their
  // own, then the ones combined (or, failing that split, halves), each row
  // with its own line; the second row's line hangs off the first's.
  const rows: PathDef[][] =
    defs.length <= 4 ? [defs]
    : defs.some(combined) && !defs.every(combined) && defs.filter(combined).length <= 4 && defs.filter((p) => !combined(p)).length <= 4
      ? [defs.filter((p) => !combined(p)), defs.filter(combined)]
      : [defs.slice(0, Math.ceil(defs.length / 2)), defs.slice(Math.ceil(defs.length / 2))];
  const ROW_H = 112;
  const gapOf = (n: number) => (n > 3 ? 74 : 92);
  let out = '';
  let i = 0;
  let bottom = 0;
  rows.forEach((row, r) => {
    const dy = r * ROW_H;
    const n = row.length;
    const xs = row.map((_, j) => 160 + (j - (n - 1) / 2) * gapOf(n));
    const busY = 90 + dy;
    const wireY = 98 + dy;
    // The line each row hangs from: under the coin for the first, and for the
    // next, down the left edge from the row above.
    out += r === 0
      ? `<path d="M160 82V90${n > 1 ? `M${xs[0]} 90H${xs.at(-1)}` : ''}" fill="none" stroke="#3F3F46" stroke-width="1.6"/>`
      : `<path d="M${Math.min(...xs) - 30} ${busY - ROW_H}V${busY}H${xs.at(-1)}M${160 + (0 - (rows[0]!.length - 1) / 2) * gapOf(rows[0]!.length)} ${busY - ROW_H}H${Math.min(...xs) - 30}" fill="none" stroke="#3F3F46" stroke-width="1.6"/>`;
    if (wired) out += `<path d="M8 ${wireY}H312" fill="none" stroke="#F5D76E" stroke-width="1.8"/>` + (r === 0 ? `<text x="10" y="${wireY - 5}" font-family="Geist Mono, ui-monospace, monospace" font-size="9" font-weight="600" fill="#F5D76E">${tw === 'opt-in' ? 'OPT-IN TRIPWIRE' : 'TRIPWIRE'}</text>` : '');
    for (const [j, p] of row.entries()) {
      const x = xs[j]!;
      const lk = STATUS_LOOK[pathStatus(tw, 'today', p)];
      const b = isoBox(x, 134 + dy, 26, 8, 4);
      const tied = wired && tiesTo(p, tw);
      const words = combined(p) ? p.name.split(/ (?=\+ )/) : [p.name];
      out += (tied ? `<path d="M${x + 12} ${wireY + 1}V${128 + dy}" fill="none" stroke="#F5D76E" stroke-width="1.2" stroke-dasharray="2.5 3"/>` : '') +
        `<path d="M${x} ${busY}V${118 + dy}" fill="none" stroke="${lk.line}" stroke-width="1.6"/>` +
        `<clipPath id="${prefix}-${i}"><path d="${b.outline}"/></clipPath><g clip-path="url(#${prefix}-${i})"><path d="${b.left}" fill="${lk.left}"/><path d="${b.right}" fill="${lk.right}"/><path d="${b.top}" fill="${lk.top}"/></g>` +
        `<path d="${b.topLine}" fill="none" stroke="${lk.stroke}" stroke-width="1.2"/><path d="${b.outline}" fill="none" stroke="${lk.stroke}" stroke-width="1.2"/>` +
        `<path d="${GLYPH[p.kind]}" transform="matrix(0.4 -0.23 0.4 0.23 ${x - 8.3} ${125.8 + dy})" fill="none" stroke="${lk.ink}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>` +
        words.map((w, k) => `<text x="${x}" y="${162 + dy + k * 13}" text-anchor="middle" font-size="11.5" font-weight="500" letter-spacing="-0.2" fill="#F2F2F3">${esc(w)}</text>`).join('');
      i++;
    }
    bottom = (row.some(combined) ? 182 : 170) + dy;
  });
  const label = `${a.name}: a coin with ${defs.map((p) => p.name).join(', ')}. ${TRIPWIRE_WORDS[tw]}.`;
  return `<svg class="mini-svg" viewBox="0 0 320 ${bottom}" role="img" aria-label="${esc(label)}">` +
    out +
    `<clipPath id="${prefix}-coin"><path d="${coin.outline}"/></clipPath><g clip-path="url(#${prefix}-coin)"><path d="${coin.left}" fill="#1C1C20"/><path d="${coin.right}" fill="#26262B"/><path d="${coin.top}" fill="#16352B"/></g>` +
    `<path d="${coin.topLine}" fill="none" stroke="#3FBF9A" stroke-width="1.6"/><path d="${coin.outline}" fill="none" stroke="#3FBF9A" stroke-width="1.6"/>` +
    `<text transform="${coin.topText}" text-anchor="middle" y="2.5" font-family="Geist Mono, ui-monospace, monospace" font-size="7" font-weight="600" fill="#F2F2F3">COIN</text>` +
    `</svg>`;
}
