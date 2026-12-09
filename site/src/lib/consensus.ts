// Consensus views (docs/consensus-ui/SPEC.md): the readiness gates, the
// ranking of soft forks, and who has taken a position. Pure functions over
// the loaded bundles; the templates stay thin. Positions never decide a gate
// or the order beyond a tie-break (SPEC principle 4).
import type { BipBundle, Claim } from '@bipwatch/data';
import { isStale } from './view.ts';

export const SOFT_FORK = 'Consensus (soft fork)';

export type GateKey =
  | 'spec_complete'
  | 'runs_in_full_node'
  | 'objections_answered'
  | 'every_group_spoken'
  | 'activation_method'
  | 'signaling_lockin'
  | 'active_mainnet';

export type GateState = 'pass' | 'part' | 'open' | 'unmeasured' | 'todo' | 'nodata' | 'history';

export const GATES: { key: GateKey; label: string }[] = [
  { key: 'spec_complete', label: 'Spec complete' },
  { key: 'runs_in_full_node', label: 'Runs in a full node' },
  { key: 'objections_answered', label: 'Objections answered' },
  { key: 'every_group_spoken', label: 'Every group has spoken' },
  { key: 'activation_method', label: 'Activation method in the spec' },
  { key: 'signaling_lockin', label: 'Signaling and lock-in' },
  { key: 'active_mainnet', label: 'Active on mainnet' },
];

export const GATE_CHIP: Record<GateState, string> = {
  pass: 'Passed',
  part: 'Part-way',
  open: 'Blocking',
  unmeasured: 'Not measured',
  todo: 'Later',
  nodata: 'No data yet',
  history: 'History not tracked',
};

export type WidgetState = 'gathering-positions' | 'consensus-mode' | 'reached';
export const VERDICT: Record<WidgetState, string> = {
  'gathering-positions': 'Gathering positions',
  'consensus-mode': 'Not yet',
  reached: 'Active',
};

/** Implementation states that count as running somewhere (gate 2, part-way). */
const RUNS_SOMEWHERE = ['shipped', 'merged', 'partial', 'proof-of-concept', 'in-review'];
/** The full node gate 2 asks for. */
const FULL_NODE = 'Bitcoin Core';

export interface GateResult {
  bip: number;
  title: string;
  status: string;
  version: string | null;
  gates: Record<GateKey, GateState>;
  /** One line of evidence per gate. */
  evidence: Record<GateKey, string>;
  passed: number;
  partWay: number;
  openObjections: number;
  implementations: [string, string][];
  widgetState: WidgetState;
  /** Gates in `open`, in gate order. */
  blocking: GateKey[];
}

export const isSoftFork = (b: BipBundle) => b.bip.layer === SOFT_FORK;

export const openObjections = (b: BipBundle): Claim[] =>
  b.claims
    .filter((c) => c.kind === 'objection' && c.status !== 'addressed')
    .sort((x, y) => (y.source.date ?? '').localeCompare(x.source.date ?? ''));

/** The seven gates for one soft fork (consensus-ui SPEC section 4). */
export function gatesOf(b: BipBundle): GateResult {
  const status = b.bip.status;
  const deployed = status === 'Deployed';
  const complete = status === 'Complete' || deployed;
  const empty = b.claims.length === 0;
  const impls = b.claims.filter((c) => c.kind === 'implementation' && c.implementation);
  const implementations = impls.map((c) => [c.subject!.name, c.implementation!.state] as [string, string]);
  const objections = openObjections(b).length;
  const activationGap = b.road?.steps.some((s) => s.state === 'gap' && /activation/i.test(s.title)) ?? false;

  const node = impls.find((c) => c.subject!.name === FULL_NODE);
  const runs: GateState = impls.some((c) => c.subject!.name === FULL_NODE && ['shipped', 'merged'].includes(c.implementation!.state))
    ? 'pass'
    : impls.some((c) => RUNS_SOMEWHERE.includes(c.implementation!.state))
      ? 'part'
      : empty
        ? 'nodata'
        : 'todo';

  const gates: Record<GateKey, GateState> = deployed
    ? {
        spec_complete: 'pass',
        runs_in_full_node: 'pass',
        objections_answered: 'history',
        every_group_spoken: 'history',
        activation_method: 'pass',
        signaling_lockin: 'pass',
        active_mainnet: 'pass',
      }
    : {
        spec_complete: complete ? 'pass' : 'open',
        runs_in_full_node: runs,
        objections_answered: empty ? 'nodata' : objections > 0 ? 'open' : 'pass',
        // No stakeholder groups in people.yaml yet, so this cannot be judged.
        every_group_spoken: 'unmeasured',
        activation_method: complete ? 'open' : 'todo',
        signaling_lockin: 'todo',
        active_mainnet: 'todo',
      };

  const shipped = impls.filter((c) => RUNS_SOMEWHERE.includes(c.implementation!.state)).map((c) => c.subject!.name);
  const evidence: Record<GateKey, string> = {
    spec_complete: deployed ? 'Deployed' : complete ? `Complete${b.bip.version ? ` · v${b.bip.version}` : ''}` : 'Still a Draft',
    runs_in_full_node: deployed
      ? 'Shipped in Bitcoin Core'
      : node
        ? `${FULL_NODE}: ${node.implementation!.state.replace('-', ' ')}${shipped.length > 1 ? ` · also ${shipped.filter((n) => n !== FULL_NODE).join(', ')}` : ''}`
        : shipped.length
          ? `Not in ${FULL_NODE} · runs in ${shipped.join(', ')}`
          : empty
            ? 'Nothing extracted yet'
            : `No implementation recorded`,
    objections_answered: deployed ? 'Not reconstructed for deployed soft forks' : empty ? 'Nothing extracted yet' : objections ? `${objections} open` : 'None open',
    every_group_spoken: deployed ? 'Not reconstructed for deployed soft forks' : 'Groups are not recorded yet',
    activation_method: deployed ? 'In the spec' : complete ? (activationGap ? 'Missing: no deployment section' : 'No deployment in the spec') : 'After the spec settles',
    signaling_lockin: deployed ? 'Locked in' : 'Needs an activation method',
    active_mainnet: deployed ? 'Enforced on mainnet' : 'Not active',
  };

  const blocking = GATES.map((g) => g.key).filter((k) => gates[k] === 'open');
  return {
    bip: b.bip.number,
    title: b.bip.title,
    status,
    version: b.bip.version ?? null,
    gates,
    evidence,
    passed: Object.values(gates).filter((s) => s === 'pass').length,
    partWay: Object.values(gates).filter((s) => s === 'part').length,
    openObjections: objections,
    implementations,
    widgetState: deployed ? 'reached' : status === 'Complete' ? 'consensus-mode' : 'gathering-positions',
    blocking,
  };
}

/** "spec complete and activation method", for "Blocked by …". */
export function blockingLine(r: GateResult): string {
  const names = r.blocking.map((k) => GATES.find((g) => g.key === k)!.label.toLowerCase());
  if (names.length === 0) return '';
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** First blocking gate in plain words, for the homepage headline. */
export const BLOCKER_WORDS: Record<GateKey, string> = {
  spec_complete: 'its spec is still a Draft',
  runs_in_full_node: 'it does not run in a full node yet',
  objections_answered: 'objections are still open',
  every_group_spoken: 'not every group has spoken',
  activation_method: 'the spec has no activation method',
  signaling_lockin: 'signaling has not started',
  active_mainnet: 'it is not active yet',
};

export interface Ranked extends GateResult {
  /** People with a position on the proposal (latest stance per person). */
  people: number;
}

/**
 * Order of the road (consensus-ui SPEC section 4): gates passed, then
 * part-way, then BIPs with positions before those without, then fewer open
 * objections, then BIP number. Deployed soft forks are not ranked.
 */
export function rank(list: Ranked[]): Ranked[] {
  return list
    .filter((r) => r.widgetState !== 'reached')
    .sort(
      (a, b) =>
        b.passed - a.passed ||
        b.partWay - a.partWay ||
        Number(b.people > 0) - Number(a.people > 0) ||
        a.openObjections - b.openObjections ||
        a.bip - b.bip,
    );
}

// ---- positions ---------------------------------------------------------------

export type Lane = 'ack' | 'conditional' | 'nack';
export const LANE_OF: Record<string, Lane> = {
  'concept-ack': 'ack',
  'approach-ack': 'ack',
  ack: 'ack',
  conditional: 'conditional',
  'needs-research': 'conditional',
  nack: 'nack',
};

export interface Person {
  name: string;
  /** Latest proposal-scope stance. */
  latest: Claim;
  /** Every proposal-scope stance, oldest first. */
  history: Claim[];
  lane: Lane;
  /** Made against an older spec version than the current one. */
  stale: boolean;
  /** The lane moved over time. */
  changed: boolean;
  /** Claims of any kind on this BIP by this person. */
  claims: number;
}

const dated = (c: Claim) => c.source.date ?? c.provenance.extracted;

/** Latest proposal-scope stance per person, with its history. */
export function positions(b: BipBundle, canonical: (name: string) => string): Person[] {
  const by = new Map<string, Claim[]>();
  const count = new Map<string, number>();
  for (const c of b.claims) {
    if (!c.subject || c.subject.type !== 'person') continue;
    const name = canonical(c.subject.name);
    count.set(name, (count.get(name) ?? 0) + 1);
    if (c.kind !== 'stance' || c.scope !== 'proposal' || !c.stance || !LANE_OF[c.stance]) continue;
    by.set(name, [...(by.get(name) ?? []), c]);
  }
  return [...by.entries()]
    .map(([name, list]) => {
      const history = [...list].sort((x, y) => dated(x).localeCompare(dated(y)));
      const latest = history.at(-1)!;
      const lanes = new Set(history.map((c) => LANE_OF[c.stance!]));
      return {
        name,
        latest,
        history,
        lane: LANE_OF[latest.stance!],
        stale: isStale(latest.applies_to_version, b.bip.version),
        changed: lanes.size > 1,
        claims: count.get(name) ?? 0,
      };
    })
    .sort((x, y) => dated(y.latest).localeCompare(dated(x.latest)) || x.name.localeCompare(y.name));
}

/** People with two or more claims on the BIP and no position on the proposal. */
export function silent(b: BipBundle, canonical: (name: string) => string): { name: string; claims: number }[] {
  const spoke = new Set(positions(b, canonical).map((p) => p.name));
  const count = new Map<string, number>();
  for (const c of b.claims) {
    if (!c.subject || c.subject.type !== 'person') continue;
    const name = canonical(c.subject.name);
    count.set(name, (count.get(name) ?? 0) + 1);
  }
  return [...count.entries()]
    .filter(([name, n]) => n >= 2 && !spoke.has(name))
    .map(([name, claims]) => ({ name, claims }))
    .sort((x, y) => y.claims - x.claims || x.name.localeCompare(y.name));
}

/** Gates and positions for every soft-fork BIP, tracked first. */
export function softForks(all: BipBundle[], canonical: (name: string) => string) {
  return all.filter(isSoftFork).map((b) => ({ bundle: b, tracked: b.bip.bipwatch.tracked, result: { ...gatesOf(b), people: positions(b, canonical).length } as Ranked }));
}

// ---- the chain ------------------------------------------------------------------

/** What a block needs for a BIP's rule to be readable before activation. */
export interface ChainRule {
  bip: number;
  /** "coinbase rule", for the lens label. */
  name: string;
  valid: (b: { height: number; coinbase_locktime: number; coinbase_sequence_final: boolean }) => boolean;
}

/**
 * Rules that can be read from blocks before any signal exists. BIP 54's
 * coinbase rule: the coinbase nLockTime is the block height minus one and
 * its nSequence is not final.
 */
export const CHAIN_RULES: Record<number, ChainRule> = {
  54: { bip: 54, name: 'coinbase rule', valid: (b) => b.coinbase_locktime === b.height - 1 && !b.coinbase_sequence_final },
};

export interface PoolTally { id: string; blocks: number; valid: number; failing: number }

/** Counts for a period of blocks under a rule (or none). */
export function chainModel<B extends { height: number; pool: string; coinbase_locktime: number; coinbase_sequence_final: boolean }>(blocks: B[], rule?: ChainRule) {
  const ok = (b: B) => (rule ? rule.valid(b) : false);
  const byPool = new Map<string, PoolTally>();
  for (const b of blocks) {
    const t = byPool.get(b.pool) ?? { id: b.pool, blocks: 0, valid: 0, failing: 0 };
    t.blocks++;
    if (rule) ok(b) ? t.valid++ : t.failing++;
    byPool.set(b.pool, t);
  }
  const valid = rule ? blocks.filter(ok).length : 0;
  const pools = [...byPool.values()].sort((a, b) => b.blocks - a.blocks);
  return {
    mined: blocks.length,
    valid,
    failing: rule ? blocks.length - valid : 0,
    /** Valid blocks out of 100, rounded. */
    per100: blocks.length && rule ? Math.round((valid / blocks.length) * 100) : 0,
    pools,
    worst: rule ? [...pools].sort((a, b) => b.failing - a.failing)[0] : undefined,
    states: blocks.map((b) => (rule ? (ok(b) ? 'ok' : 'bad') : 'grey') as 'ok' | 'bad' | 'grey'),
  };
}

/** One sentence on where a soft fork stands, for the road's detail panel. */
export function leadFor(r: GateResult, people: Person[], tracked: boolean, version?: string): string {
  if (!tracked)
    return 'BipWatch does not track this proposal yet, so only its official status is known. Tracking it extracts positions, objections and implementations from the whole archive.';
  if (r.widgetState === 'reached') return 'Active on mainnet. It passed every gate; how activation went shows on its page.';
  const spoke = people.length;
  const current = people.filter((p) => !p.stale).length;
  const who = spoke ? `${spoke} ${spoke === 1 ? 'person has' : 'people have'} a position on the proposal${version ? `, ${current} on v${version}` : ''}.` : 'Nobody has a recorded position on the proposal yet.';
  const blocked = r.blocking.length ? ` Held back by ${blockingLine(r)}.` : '';
  if (r.widgetState === 'consensus-mode') return `The spec is complete.${blocked} ${who}`.trim();
  const objections = r.openObjections ? ` ${r.openObjections} ${r.openObjections === 1 ? 'objection is' : 'objections are'} open.` : '';
  return `A Draft: the spec has to settle first.${objections} ${who}`.trim();
}
