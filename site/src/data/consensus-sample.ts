// Sample data for the parts of the consensus views that have no real feed yet
// (docs/consensus-ui/SPEC.md section 6.2). Everything here is wrapped as
// { sample: true, data } and components show the Sample treatment from that
// flag, so swapping in a real source is one loader change.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { findDataDir } from '@bipwatch/data';
import chain from '../../../docs/consensus-ui/fixtures/chain-period.sample.json';
import companies from '../../../docs/consensus-ui/fixtures/companies.sample.json';
import economic from '../../../docs/consensus-ui/fixtures/economic-nodes.sample.json';
import pools from '../../../docs/consensus-ui/fixtures/pools.sample.json';
import sentiment from '../../../docs/consensus-ui/fixtures/sentiment.sample.json';
import taproot from '../../../docs/consensus-ui/fixtures/taproot-activation.historical.json';

export interface Fed<T> { sample: boolean; data: T }
const sample = <T,>(data: T): Fed<T> => ({ sample: true, data });

export interface ChainBlock {
  height: number;
  pool: string;
  version: string;
  coinbase_locktime: number;
  coinbase_sequence_final: boolean;
  tag: string | null;
}
export interface ChainPeriod {
  period: { index: number; first_height: number; length: number; mined: number; tip_height: number };
  blocks: ChainBlock[];
}
export interface Pool { id: string; name: string; hashrate_pct: number; stance?: string | null; label: string; readiness_tag?: string | null; tag_since?: string | null; note: string }
export interface Activation { bip: number; method: string; bit: number; threshold: string; locked_in_height: number; locked_in_date: string; active_height: number; active_date: string; first_release: string }

/**
 * The current difficulty period: real blocks from data/generated/chain-period.json
 * (npm run site-exports, from the chain collector) when the build has them,
 * else the sample period.
 */
interface ChainFile { period: ChainPeriod['period'] & { tip_time?: string }; pools: { id: string; name: string }[]; blocks: (Omit<ChainBlock, 'tag'> & { tag: string | null; time?: string })[] }
const chainFile = (): ChainFile | null => {
  const file = join(findDataDir(), 'generated', 'chain-period.json');
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as ChainFile) : null;
};
export const chainPeriod = (): Fed<ChainPeriod> => {
  const real = chainFile();
  return real ? { sample: false, data: { period: real.period, blocks: real.blocks } } : sample({ period: chain.period, blocks: chain.blocks as ChainBlock[] });
};
/** Pool names by id: from the real period when there is one, else the sample pools. */
export const poolNames = (): Record<string, string> => {
  const real = chainFile();
  return Object.fromEntries((real ? real.pools : (pools.pools as Pool[])).map((p) => [p.id, p.name]));
};
export const poolList = (): Fed<Pool[]> => sample(pools.pools as Pool[]);
export const companyList = () => sample(companies.companies as { id: string; name: string; kind: string; stance: string | null; date?: string; statement: string }[]);
export const economicNodes = () => sample(economic as { entities: { id: string; name: string; kind: string; status: 'enforcing' | 'committed' | 'silent' | 'opposed'; label: string; proof: string }[]; totals: { tracked: number; enforcing: number; committed: number; silent: number; opposed: number } });
export const publicSentiment = () => sample(sentiment as { bip: number; window_days: number; responses: number; by_source: { nostr_polls: number; forum_polls: number }; support_pct: number; unsure_pct: number; oppose_pct: number; support_by_week_pct: number[]; ring_ticks: { count: number; support: number; unsure: number; oppose: number } });

/**
 * Historical activation facts, by BIP. Not sample data, but not in data/
 * either: the fixture says to verify them before use, so they are shown
 * with a "not yet in data/" tag.
 */
export function activation(bip: number): Fed<Activation> | null {
  return taproot.bip === bip ? { sample: false, data: taproot as Activation } : null;
}
