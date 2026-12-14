import type { Idea } from '@bipwatch/data';

export const LAYER: Record<Idea['layer'], string> = {
  consensus: 'Consensus',
  'peer-services': 'Peer services',
  'api-rpc': 'API/RPC',
  applications: 'Applications',
  'layer-2': 'Layer 2',
  other: 'Other',
};
export const STAGE: Record<Idea['stage'], { label: string; hint: string }> = {
  proposed: { label: 'Proposed', hint: 'Posted for discussion, no BIP draft yet' },
  drafting: { label: 'Drafting', hint: 'A BIP draft or a bitcoin/bips pull request exists, without a number' },
};
/** "Delving Bitcoin" or "bitcoin-dev", from a thread URL. */
export const forum = (url: string) => (url.includes('delvingbitcoin.org') ? 'Delving Bitcoin' : 'bitcoin-dev');
export const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
