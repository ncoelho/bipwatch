// Sample data for the parts of the consensus views that have no real feed yet
// (docs/consensus-ui/SPEC.md section 6.2). Everything here is wrapped as
// { sample: true, data } and components show the Sample treatment from that
// flag, so swapping in a real source is one loader change.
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

export const chainPeriod = (): Fed<ChainPeriod> => sample({ period: chain.period, blocks: chain.blocks as ChainBlock[] });
export const poolList = (): Fed<Pool[]> => sample(pools.pools as Pool[]);
export const companyList = () => sample(companies.companies);
export const economicNodes = () => sample(economic.entities);
export const publicSentiment = () => sample(sentiment);

/**
 * Historical activation facts, by BIP. Not sample data, but not in data/
 * either: the fixture says to verify them before use, so they are shown
 * with a "not yet in data/" tag.
 */
export function activation(bip: number): Fed<Activation> | null {
  return taproot.bip === bip ? { sample: false, data: taproot as Activation } : null;
}
