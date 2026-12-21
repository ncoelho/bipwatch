// Labels and small helpers shared by pages. All data comes from @bipwatch/data.
import { NEED_DIMENSIONS, WORK_AREAS, type BipBundle, type Category, type Claim, type NeedDimension, type WorkArea } from '@bipwatch/data';

export const CATEGORY_LABEL: Record<Category, string> = {
  idea: 'Idea',
  'in-development': 'In development',
  'needs-consensus': 'Needs consensus',
  'ready-to-build': 'Ready to build',
  'live-patchy-adoption': 'Live, patchy adoption',
  'standard-everywhere': 'Standard everywhere',
  fading: 'Fading',
  'closed-replaced': 'Closed or replaced',
};

export const DIMENSION_LABEL: Record<NeedDimension, string> = {
  problem_evidence: 'Problem evidence',
  technical_maturity: 'Technical maturity',
  ux_exploration: 'UX exploration',
  implementations: 'Implementations',
  ecosystem_awareness: 'Ecosystem awareness',
  coordination: 'Coordination',
};

export const STATE_LABEL: Record<string, string> = {
  shipped: 'Shipped',
  partial: 'Partial',
  merged: 'Merged, not released',
  'in-review': 'In review',
  planned: 'Planned',
  'not-supported': 'Not supported',
  'proof-of-concept': 'Proof of concept',
};

export const STATE_ORDER = ['shipped', 'merged', 'partial', 'proof-of-concept', 'in-review', 'planned', 'not-supported'];

export const SOURCE_LABEL: Record<Claim['source']['type'], string> = {
  spec: 'Spec',
  'mailing-list': 'Mailing list',
  forum: 'Forum',
  github: 'GitHub',
  'release-notes': 'Release notes',
  chain: 'Chain data',
  aggregator: 'Aggregator',
  press: 'Press',
  social: 'Social post',
};

export const isSecondary = (c: Claim) => c.source.type === 'aggregator' || c.source.type === 'press';
export const isPending = (c: { provenance: { reviewed_by: string | null } }) => c.provenance.reviewed_by === null;

export const byKind = (b: BipBundle, ...kinds: Claim['kind'][]) => b.claims.filter((c) => kinds.includes(c.kind));

export const pad = (n: number) => String(n).padStart(4, '0');
export const bipHref = (n: number) => `/bip/${n}/`;

// ---- open work (SPEC 1, the main job) -----------------------------------------

export const WORK_KINDS: Claim['kind'][] = ['task', 'open-question', 'objection'];

export const WORK_KIND_LABEL: Record<string, string> = { task: 'Task', 'open-question': 'Open question', objection: 'Objection' };

export const AREA_LABEL: Record<WorkArea, string> = {
  design: 'Protocol design',
  writing: 'Spec writing',
  engineering: 'Engineering',
  testing: 'Testing',
  review: 'Review',
  research: 'Research',
  ux: 'UX and design',
  coordination: 'Coordination',
  activation: 'Activation',
};

/** Public JSON shape. Bump when the shape changes in a breaking way. */
export const API_VERSION = 1;
export function toApi(b: BipBundle) {
  return { api_version: API_VERSION, bip: b.bip, needs: b.needs, claims: b.claims };
}

// ---- stances (SPEC 2, consensus signaling module) ------------------------------

export const STANCE_LABEL: Record<NonNullable<Claim['stance']>, string> = {
  'concept-ack': 'Concept ACK',
  'approach-ack': 'Approach ACK',
  ack: 'ACK',
  nack: 'NACK',
  conditional: 'Conditional',
  'needs-research': 'Needs research',
};

/** Stances from support to objection, for legends. */
export const STANCE_ORDER = ['concept-ack', 'approach-ack', 'ack', 'conditional', 'needs-research', 'nack'] as const;
/** The global class that colours a stance (styles/global.css). */
export const stanceClass = (s: Claim['stance']) => (s ? `sc-${s}` : '');

const minor = (v: string) => v.split('.').slice(0, 2).map(Number);

/**
 * A position may be stale when the spec changed materially after it: a MAJOR
 * or MINOR bump (BIP 352's changelog: MINOR changes an algorithm's inputs or
 * outputs; PATCH is clarifications and test vectors). 0.0.0 means the position
 * predates any versioned spec.
 */
export function isStale(madeAgainst: string | undefined, current: string | undefined): boolean {
  if (!madeAgainst || !current) return false;
  const [a1, a2] = minor(madeAgainst);
  const [c1, c2] = minor(current);
  return a1 < c1 || (a1 === c1 && a2 < c2);
}

export const versionLabel = (v: string | undefined) =>
  !v ? 'version unknown' : v === '0.0.0' ? 'before the spec was versioned' : `spec v${v}`;

const byDateDesc = (a: Claim, b: Claim) => (b.source.date ?? '').localeCompare(a.source.date ?? '');



// ---- shared BIP frame (page templates spec) --------------------------------

export const LIFECYCLE = ['Idea', 'Draft', 'Complete', 'Deployed'] as const;
export type Step = (typeof LIFECYCLE)[number] | 'Closed';

/**
 * The lifecycle step for an official status. BIP 3 statuses map directly;
 * BIP 2 ones map as BIP 3 says: Proposed to Complete, Final and Active to
 * Deployed, Rejected, Withdrawn, Replaced and Obsolete to Closed.
 */
export function lifecycleStep(status: string): Step {
  const s = status.toLowerCase();
  if (s === 'draft') return 'Draft';
  if (s === 'complete' || s === 'proposed') return 'Complete';
  if (s === 'deployed' || s === 'final' || s === 'active') return 'Deployed';
  if (['closed', 'rejected', 'withdrawn', 'replaced', 'obsolete', 'deferred'].includes(s)) return 'Closed';
  return 'Idea';
}

/**
 * The "short answer": the lowest-scored needs dimension or dimensions, in
 * words, written by code from needs.yaml. A reviewed bipwatch.short_answer
 * replaces it when present.
 */
export function shortAnswer(needs: BipBundle['needs']): string | null {
  if (!needs) return null;
  const scored = NEED_DIMENSIONS.map((d) => [d, needs.dimensions[d].score] as const).filter(
    (x): x is readonly [NeedDimension, number] => x[1] !== null,
  );
  if (!scored.length) return null;
  const low = Math.min(...scored.map(([, s]) => s));
  const lowest = scored.filter(([, s]) => s === low).map(([d]) => DIMENSION_LABEL[d].toLowerCase());
  const list = lowest.length > 1 ? `${lowest.slice(0, -1).join(', ')} and ${lowest.at(-1)}` : lowest[0];
  if (low >= 4) return `Little help is needed anywhere: every assessed dimension scores 4 or more.`;
  return `What it needs most is ${list}, ${lowest.length > 1 ? 'each scoring' : 'scoring'} ${low} of 5.`;
}

/** Claims by source type, most first, for the rail's evidence bar. */
export function sourceMix(claims: Claim[]): { type: Claim['source']['type']; label: string; n: number }[] {
  const counts = new Map<Claim['source']['type'], number>();
  for (const c of claims) counts.set(c.source.type, (counts.get(c.source.type) ?? 0) + 1);
  return [...counts].map(([type, n]) => ({ type, label: SOURCE_LABEL[type], n })).sort((a, b) => b.n - a.n);
}

/** "18 months", "almost 6 months", "3 weeks": a rough age for people, not for sorting. */
export function roughAge(from: string, to = new Date()): string {
  const days = Math.max(0, Math.round((to.getTime() - new Date(from).getTime()) / 86_400_000));
  if (days < 14) return `${days} ${days === 1 ? 'day' : 'days'}`;
  if (days < 60) return `${Math.round(days / 7)} weeks`;
  const months = days / 30.44;
  if (months < 23.5) {
    const m = Math.round(months);
    return `${months < m ? 'almost ' : ''}${m} months`;
  }
  const years = Math.round(months / 12);
  return `${months / 12 < years ? 'almost ' : ''}${years} years`;
}

// ---- What it needs and Positions explorers (templates PR 2) ----------------

export interface WorkPieceRow { name: string; open: number; total: number }
export interface WorkModel {
  items: Claim[];
  open: number;
  addressed: number;
  /** Pieces by open count; "BIP n itself" stands for items with no part_of. */
  pieces: WorkPieceRow[];
  /** Work areas in use, by open count: open and addressed per area. */
  areas: { area: WorkArea; open: number; addressed: number }[];
  /** open[piece][area] for the grid. */
  cell: (piece: string, area: WorkArea) => number;
  /** The grid when open work spans two or more pieces, area bars otherwise. */
  useGrid: boolean;
  pieceOf: (c: Claim) => string;
}

export const isOpenWork = (c: Claim) => c.status !== 'addressed';

export function workModel(b: BipBundle): WorkModel {
  const itself = `BIP ${b.bip.number} itself`;
  const pieceOf = (c: Claim) => c.part_of ?? itself;
  const newest = (x: Claim, y: Claim) => (y.source.date ?? '').localeCompare(x.source.date ?? '');
  const all = b.claims.filter((c) => WORK_KINDS.includes(c.kind));
  const items = [...all.filter(isOpenWork).sort(newest), ...all.filter((c) => !isOpenWork(c)).sort(newest)];
  const open = items.filter(isOpenWork);
  const pieceNames = [...new Set(items.map(pieceOf))];
  const pieces = pieceNames
    .map((name) => ({ name, open: open.filter((c) => pieceOf(c) === name).length, total: items.filter((c) => pieceOf(c) === name).length }))
    .sort((x, y) => y.open - x.open || Number(y.name === itself) - Number(x.name === itself) || y.total - x.total || x.name.localeCompare(y.name));
  const areas = WORK_AREAS.map((area) => ({
    area,
    open: open.filter((c) => c.area === area).length,
    addressed: items.filter((c) => c.area === area && !isOpenWork(c)).length,
  }))
    .filter((a) => a.open + a.addressed > 0)
    .sort((x, y) => y.open - x.open || y.addressed - x.addressed);
  const grid = new Map<string, number>();
  for (const c of open) if (c.area) grid.set(`${pieceOf(c)}\0${c.area}`, (grid.get(`${pieceOf(c)}\0${c.area}`) ?? 0) + 1);
  return {
    items,
    open: open.length,
    addressed: items.length - open.length,
    pieces,
    areas,
    cell: (p, a) => grid.get(`${p}\0${a}`) ?? 0,
    useGrid: pieces.filter((p) => p.open > 0).length >= 2,
    pieceOf,
  };
}

/** Lane a stance sits in on the positions timeline. */
export const LANES = [
  { scope: 'proposal', label: 'On the proposal' },
  { scope: 'change', label: 'On changes to the text' },
  { scope: 'implementation', label: 'On implementations' },
] as const;

/**
 * Rows for marks on a time track, so neighbours don't sit on each other:
 * in date order, each mark takes the first row whose last mark is at least
 * `gap` (percent of the track) to its left. Past `maxRows` it takes the row
 * that frees up first, and may overlap there. Rows come back in input order,
 * with the number of rows used.
 */
export function trackRows(xs: number[], gap: number, maxRows: number): { rows: number[]; used: number } {
  const order = xs.map((x, i) => [x, i] as const).sort((a, b) => a[0] - b[0]);
  const last: number[] = [];
  const rows = new Array<number>(xs.length);
  for (const [x, i] of order) {
    let r = last.findIndex((l) => x - l >= gap);
    if (r < 0) r = last.length < maxRows ? last.length : last.indexOf(Math.min(...last));
    last[r] = x;
    rows[i] = r;
  }
  return { rows, used: last.length };
}

/** Position of an ISO date on [from, to], as a percentage. */
export function datePct(date: string | undefined, from: number, to: number): number {
  if (!date) return 0;
  const t = Date.parse(`${date}T00:00:00Z`);
  return to > from ? Math.min(100, Math.max(0, ((t - from) / (to - from)) * 100)) : 50;
}

// ---- Applications layer (templates PR 4) -----------------------------------

export const PLATFORMS = [
  { key: 'mobile', label: 'Mobile', hint: 'phone wallets' },
  { key: 'desktop', label: 'Desktop', hint: 'desktop wallets' },
  { key: 'hardware', label: 'Hardware', hint: 'signing devices' },
  { key: 'web', label: 'Web', hint: 'in the browser' },
  { key: 'node', label: 'Node', hint: 'full node software' },
] as const;
export type PlatformKey = (typeof PLATFORMS)[number]['key'];

/** How a wallet's support for one capability looks in the grid. */
export type CellState = 'shipped' | 'half' | 'review' | 'building';

export interface SetupWallet {
  claim: Claim;
  name: string;
  platforms: PlatformKey[];
  send?: CellState;
  receive?: CellState;
  /** An open engineering task on this wallet (part_of = its name). */
  task?: Claim;
}

/** Grid state for a capability the claim says is there. */
function cellState(c: Claim): CellState {
  const s = c.implementation!.state;
  if (s === 'shipped' || s === 'partial') return 'shipped';
  if (s === 'merged' || s === 'proof-of-concept') return 'half';
  return 'review';
}

/**
 * Wallets for "Can I use it on my setup?": every implementation claim except
 * libraries (one marked not supported gets no cells, only its detail), placed
 * on its platforms (or, when
 * none are recorded, the platform its type implies: node, hardware).
 */
export function setupModel(b: BipBundle): SetupWallet[] {
  const tasks = b.claims.filter((c) => c.kind === 'task' && c.area === 'engineering' && c.status !== 'addressed' && c.part_of);
  return b.claims
    .filter((c) => c.kind === 'implementation' && c.subject?.type !== 'library')
    .map((c) => {
      const i = c.implementation!;
      const implied: PlatformKey[] = c.subject?.type === 'node' ? ['node'] : c.subject?.type === 'hardware-wallet' ? ['hardware'] : [];
      const task = tasks.find((t) => t.part_of === c.subject?.name);
      const inReview = i.state === 'in-review' || i.state === 'planned';
      return {
        claim: c,
        name: c.subject!.name,
        platforms: ((i.platforms?.length ? i.platforms : implied) as PlatformKey[]),
        ...(i.send || inReview ? { send: i.send ? cellState(c) : ('review' as const) } : {}),
        ...(i.receive ? { receive: cellState(c) } : task ? { receive: 'building' as const } : inReview ? { receive: 'review' as const } : {}),
        ...(task ? { task } : {}),
      };
    })
    .sort((x, y) => STATE_ORDER.indexOf(x.claim.implementation!.state) - STATE_ORDER.indexOf(y.claim.implementation!.state) || x.name.localeCompare(y.name));
}

// ---- homepage (templates PR 6) ----------------------------------------------

export interface StoryTile { value: string; label: string; hot?: boolean }

/**
 * A lead story tile, from its key in the weekly file and the BIP's data, so
 * the reviewed text never carries a number: status_age, open_work, road_gap,
 * pr_age:<url>, implementation:<claim id>. Null when the data isn't there.
 */
export function storyTile(key: string, b: BipBundle, prs: { prs: Record<string, { state: string; opened: string; merged: string | null }> } | null, today = new Date()): StoryTile | null {
  const days = (from: string, to?: string | null) => Math.round(((to ? Date.parse(to) : today.getTime()) - Date.parse(from)) / 86_400_000);
  const short = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  if (key === 'status_age' && b.bip.status_since) return { value: `${days(b.bip.status_since)}d`, label: `${b.bip.status} since ${short(b.bip.status_since)}` };
  if (key === 'open_work') return { value: String(b.claims.filter((c) => WORK_KINDS.includes(c.kind) && c.status !== 'addressed').length), label: 'open work items' };
  if (key === 'road_gap') {
    const gap = b.road?.steps.find((s) => s.state === 'gap');
    return gap ? { value: 'missing', label: gap.title.toLowerCase(), hot: true } : null;
  }
  if (key.startsWith('pr_age:')) {
    const url = key.slice(7);
    const pr = prs?.prs[url];
    const n = url.match(/\/([\w.-]+)\/pull\/(\d+)/);
    if (!pr || !n) return null;
    const repo = n[1] === 'bitcoin' ? 'Core' : n[1];
    return pr.merged
      ? { value: `${days(pr.opened, pr.merged)}d`, label: `${repo} PR #${n[2]} open before merging` }
      : { value: `${days(pr.opened)}d`, label: `${repo} PR #${n[2]} open` };
  }
  if (key.startsWith('implementation:')) {
    const c = b.claims.find((x) => x.id === key.slice(15));
    if (!c?.implementation) return null;
    const i = c.implementation;
    return i.networks?.length
      ? { value: i.networks[0], label: `${STATE_LABEL[i.state].toLowerCase()} in ${c.subject?.name}` }
      : { value: STATE_LABEL[i.state].toLowerCase(), label: c.subject?.name ?? '' };
  }
  return null;
}

/** "7–14 Nov" or "28 Oct – 4 Nov". */
export function weekRange(from: string, to: string): string {
  const f = new Date(`${from}T00:00:00Z`);
  const t = new Date(`${to}T00:00:00Z`);
  // Fixed names: en-GB shortens September to "Sept".
  const month = (d: Date) => ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()];
  return f.getUTCMonth() === t.getUTCMonth() ? `${f.getUTCDate()}–${t.getUTCDate()} ${month(t)}` : `${f.getUTCDate()} ${month(f)} – ${t.getUTCDate()} ${month(t)}`;
}
