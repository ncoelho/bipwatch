import type { Debate, DebateQuote } from '@bipwatch/data';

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
