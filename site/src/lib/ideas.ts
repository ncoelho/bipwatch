import { loadAll, type Idea, type IdeaActivity } from '@bipwatch/data';
import { bipHref } from './view.ts';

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
  numbered: { label: 'Got a number', hint: 'Its bitcoin/bips pull request was given a BIP number' },
};
/** "Delving Bitcoin" or "bitcoin-dev", from a thread URL. */
export const forum = (url: string) => (url.includes('delvingbitcoin.org') ? 'Delving Bitcoin' : 'bitcoin-dev');
export const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

/** An idea with no post in its threads for this long is dormant. The same window that picks candidates. */
export const DORMANT_DAYS = 90;
const DAY = 86_400_000;
/** Dormant: still without a number and quiet for DORMANT_DAYS. Unknown without activity data. */
export const isDormant = (i: Idea, act: IdeaActivity | undefined, now = Date.now()) =>
  i.stage !== 'numbered' && !!act && now - Date.parse(act.last) > DORMANT_DAYS * DAY;
/** Active: on the main lists of /ideas/. */
export const isActive = (i: Idea, act: IdeaActivity | undefined, now = Date.now()) => i.stage !== 'numbered' && !isDormant(i, act, now);

let pages: Set<number> | undefined;
/** Where a graduated idea's BIP lives: its BipWatch page when there is one, else the pull request. */
export function numberHref(i: Idea): string | undefined {
  if (!i.numbered) return undefined;
  pages ??= new Set(loadAll().map((b) => b.bip.number));
  return pages.has(i.numbered.bip) ? bipHref(i.numbered.bip) : i.bips_pr?.url;
}
