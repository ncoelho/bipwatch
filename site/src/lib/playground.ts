/**
 * The rules behind the debate walkthrough's coin (lib/walkthrough.ts): what
 * happens to each of a coin's spend paths at each moment, and the verdict
 * for the coin. The rules read only the debate file: a
 * path's kind (curve, hash, hybrid, rescue, vault), whether it is plain
 * secp256k1, and what the approach's Tripwire does.
 */

export type Kind = 'curve' | 'hash' | 'hybrid' | 'rescue' | 'vault';
export type Tripwire = 'none' | 'all' | 'opt-in' | 'delegated' | 'vault';
export interface PathDef { key: string; name: string; kind: Kind; secp_only?: boolean }
export type Status = 'works' | 'safe' | 'off' | 'exposed' | 'depends' | 'pq' | 'swept' | 'gone' | 'idle';
export type Verdict = 'none' | 'risk' | 'depends' | 'stuck' | 'moved' | 'partial' | 'works' | 'fine';

/**
 * What one path does at one moment. `wired`: the owner opted in to an opt-in
 * Tripwire. `vaulted`: the coin has a vault's presigned rescue, which sweeps
 * the whole coin to SHRINCS when a Tripwire trips.
 */
export function pathStatus(tw: Tripwire, moment: string, p: PathDef, o: { wired?: boolean; vaulted?: boolean } = {}): Status {
  const ecc = p.kind === 'curve' || p.kind === 'hybrid';
  if (moment === 'today') return p.kind === 'vault' ? 'idle' : 'works';
  if (moment === 'tripwire') {
    if (tw === 'vault' && o.vaulted) return p.kind === 'vault' ? 'swept' : 'gone';
    if (p.kind === 'vault') return 'idle';
    if (!ecc) return 'works';
    if (tw === 'all' || (tw === 'opt-in' && o.wired)) return 'off';
    if (tw === 'delegated') return 'pq';
    return 'works';
  }
  // Broken quietly: nobody trips a wire, so nothing switches off.
  if (p.kind === 'vault') return 'idle';
  if (p.kind === 'rescue') return 'depends';
  if (p.secp_only) return 'exposed';
  return 'safe';
}

/** The coin as a whole, from its paths and their statuses. */
export function verdict(sts: Status[], moment: string, paths: PathDef[] = []): Verdict {
  const has = (x: Status) => sts.includes(x);
  const live = sts.filter((x) => x === 'works' || x === 'safe' || x === 'pq');
  if (!sts.length) return 'none';
  if (has('exposed')) return 'risk';
  if (has('swept')) return 'moved';
  if (!live.length && has('depends')) return 'depends';
  if (!live.length) return 'stuck';
  if (has('off')) return paths.length === sts.length && sts.every((x, i) => x === 'off' || paths[i]!.kind === 'hash') ? 'moved' : 'partial';
  return moment === 'broken' ? 'fine' : 'works';
}
