import type { Debate, DebateQuote, DebateStance } from '@bipwatch/data';

/** How replies received an approach, as a pill class and a label. */
export const RECEPTION: Record<Debate['approaches'][number]['reception'], { cls: string; label: string }> = {
  supportive: { cls: 'good', label: 'Mostly supportive' },
  mixed: { cls: 'warn', label: 'Mixed' },
  polarised: { cls: 'accent', label: 'Polarised' },
  little: { cls: 'quiet', label: 'Little discussion' },
};

/** What a quote shows: the proposer explaining, or a reply's position. Never colour alone: the label names it. */
export const STANCE: Record<NonNullable<DebateQuote['stance']>, { cls: string; label: string }> = {
  describes: { cls: 'info', label: 'Proposal' },
  for: { cls: 'sc sc-ack', label: 'For' },
  against: { cls: 'sc sc-nack', label: 'Against' },
  question: { cls: 'sc sc-needs-research', label: 'Question' },
};

export const isPending = (d: Debate) => !d.provenance.reviewed_by;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const day = (d: string) => `${Number(d.slice(8, 10))} ${MONTHS[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;
export const handles = (by: string[]) => (by.length <= 2 ? by.join(' and ') : `${by.slice(0, -1).join(', ')} and ${by.at(-1)}`);
/** For cards: up to three names, then "X and N others". */
export const shortHandles = (by: string[]) => (by.length <= 3 ? handles(by) : `${by[0]} and ${by.length - 1} others`);

export const GROUP: Record<DebateStance['stance'], 'for' | 'against' | 'conditional' | 'research'> = {
  'concept-ack': 'for', 'approach-ack': 'for', ack: 'for', nack: 'against', conditional: 'conditional', 'needs-research': 'research',
};
export const GROUP_WORD = { for: 'for', against: 'against', conditional: 'conditional', research: 'want more research' } as const;
/** Bar order, support to objection, with the stance class that colours each group. */
export const GROUP_CLS = { for: 'sc-ack', conditional: 'sc-conditional', research: 'sc-needs-research', against: 'sc-nack' } as const;

/**
 * How the people with a position on one approach split, each by their
 * latest position (stances come newest first): "5 for · 3 against".
 */
export function split(stances: DebateStance[]): {
  people: number;
  parts: string[];
  groups: { key: keyof typeof GROUP_CLS; n: number; cls: string }[];
  latest: Map<string, DebateStance>;
} {
  const latest = new Map<string, DebateStance>();
  for (const s of stances) if (!latest.has(s.subject.name)) latest.set(s.subject.name, s);
  const n = { for: 0, against: 0, conditional: 0, research: 0 };
  for (const s of latest.values()) n[GROUP[s.stance]]++;
  const order = Object.keys(GROUP_CLS) as (keyof typeof GROUP_CLS)[];
  return {
    people: latest.size,
    parts: order.filter((k) => n[k]).map((k) => `${n[k]} ${GROUP_WORD[k]}`),
    groups: order.map((k) => ({ key: k, n: n[k], cls: GROUP_CLS[k] })),
    latest,
  };
}

/** Group names for the key, support to objection. */
export const GROUP_LABEL = { for: 'For', conditional: 'Conditional', research: 'Wants more research', against: 'Against' } as const;
export const GROUP_ORDER = ['for', 'conditional', 'research', 'against'] as const;
/** The class that colours a stance by its group, so bars, dots and pills agree. */
export const groupClass = (s: DebateStance['stance']) => GROUP_CLS[GROUP[s]];

/** What a coin-path level means: whether elliptic-curve spending still works. */
export const PATH_LEVEL = { ok: 'Works', owner: "Owner's choice", off: 'Switched off' } as const;
/** "One" → "One fork", "Two" → "Two forks", for the forks value of an approach. */
export const forksLabel = (f?: string) => f?.replace(/^One\b/, 'One fork').replace(/^Two\b/, 'Two forks');
