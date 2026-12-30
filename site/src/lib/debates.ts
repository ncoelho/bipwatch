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
/** When the debate last changed: its own `updated` date (set when the summary
 *  or approaches are edited) or the day positions were last added, if later. */
export const lastUpdated = (d: Pick<Debate, 'updated'>, stances: Pick<DebateStance, 'provenance'>[]) =>
  stances.reduce((m, s) => (s.provenance.extracted > m ? s.provenance.extracted : m), d.updated);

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

/** An objection to only some parts of an approach (stance.parts), not the whole of it. */
export const isPartial = (s: DebateStance) => s.stance === 'nack' && !!s.parts?.length;

/**
 * How the people with a position on one approach split, each by their
 * latest position (stances come newest first): "5 for · 3 against". When the
 * approach lists parts, the against group splits into those who object to a
 * part and those against the whole, and `objections` counts people per part.
 */
export function split(stances: DebateStance[]): {
  people: number;
  parts: string[];
  groups: { key: string; n: number; cls: string }[];
  latest: Map<string, DebateStance>;
  against: { n: number; partial: number; objections: Map<string, number> };
} {
  const latest = new Map<string, DebateStance>();
  for (const s of stances) if (!latest.has(s.subject.name)) latest.set(s.subject.name, s);
  const n = { for: 0, against: 0, conditional: 0, research: 0 };
  const objections = new Map<string, number>();
  let partial = 0;
  for (const s of latest.values()) {
    n[GROUP[s.stance]]++;
    if (s.stance !== 'nack' || !s.parts) continue;
    if (s.parts.length) partial++;
    for (const p of s.parts.length ? s.parts : ['whole']) objections.set(p, (objections.get(p) ?? 0) + 1);
  }
  const order = Object.keys(GROUP_CLS) as (keyof typeof GROUP_CLS)[];
  const words = (k: keyof typeof GROUP_CLS) =>
    k === 'against' && partial ? `${n.against} against (${partial} of them a part, not the whole)` : `${n[k]} ${GROUP_WORD[k]}`;
  return {
    people: latest.size,
    parts: order.filter((k) => n[k]).map(words),
    groups: order.flatMap((k) =>
      k === 'against'
        ? [{ key: 'against-part', n: partial, cls: `${GROUP_CLS.against} part` }, { key: 'against', n: n.against - partial, cls: GROUP_CLS.against }]
        : [{ key: k, n: n[k], cls: GROUP_CLS[k] }],
    ),
    latest,
    against: { n: n.against, partial, objections },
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

/**
 * The main approaches of a debate: the `n` most people took a position on
 * or, before any stances, the ones whose replies were more than "little
 * discussion". The debate page gives the rest quieter cards.
 */
export function mainApproaches(d: Debate, stances: DebateStance[], n = 3): Debate['approaches'] {
  const live = current(d);
  if (!stances.length) return live.filter((a) => a.reception !== 'little');
  return byActivity(d, stances).slice(0, n);
}

/** Days counted as recent when ranking approaches by activity. */
export const RECENT_DAYS = 7;

/**
 * The approaches still on the table, busiest and newest first: by the people
 * who took a position in the last RECENT_DAYS days (counted back from the
 * debate's newest post, so a build gives the same order on any day), then by
 * all the people with a position, then by the newest post, then by the
 * newest proposal.
 */
export function byActivity(d: Debate, stances: DebateStance[]): Debate['approaches'] {
  const dated = (s: DebateStance) => s.source.date ?? s.provenance.extracted;
  const newest = stances.reduce((m, s) => (dated(s) > m ? dated(s) : m), '');
  const from = newest ? new Date(Date.parse(newest) - (RECENT_DAYS - 1) * 864e5).toISOString().slice(0, 10) : '';
  const rank = new Map(current(d).map((a) => {
    const mine = stances.filter((s) => s.approach === a.id);
    return [a.id, {
      recent: new Set(mine.filter((s) => dated(s) >= from).map((s) => s.subject.name)).size,
      people: new Set(mine.map((s) => s.subject.name)).size,
      last: mine.reduce((m, s) => (dated(s) > m ? dated(s) : m), ''),
    }];
  }));
  return [...current(d)].sort((x, y) => {
    const a = rank.get(x.id)!, b = rank.get(y.id)!;
    return b.recent - a.recent || b.people - a.people || b.last.localeCompare(a.last) || y.date.localeCompare(x.date);
  });
}

type Approach = Debate['approaches'][number];
/** The approaches still on the table: not replaced by a revision. A replaced one keeps its positions, as history. */
export const current = (d: Debate): Approach[] => d.approaches.filter((a) => !a.superseded_by);
/**
 * The positions that still stand (stances come newest first). Support for an
 * approach is left out once the same person backs one that did not exist yet
 * when they gave it: they have moved on to the newer proposal. Support for two
 * proposals that were both on the table stays, as do objections, and so does
 * everything on a replaced approach, which is history.
 */
export function standing(d: Debate, stances: DebateStance[]): DebateStance[] {
  const live = new Map(current(d).map((a) => [a.id, a.date]));
  const latest = new Map<string, Map<string, DebateStance>>();
  for (const s of stances) {
    const mine = latest.get(s.subject.name) ?? new Map<string, DebateStance>();
    if (!mine.has(s.approach)) mine.set(s.approach, s);
    latest.set(s.subject.name, mine);
  }
  const backs = (s?: DebateStance) => !!s && GROUP[s.stance] === 'for';
  return stances.filter((s) => {
    const mine = latest.get(s.subject.name)!;
    const last = mine.get(s.approach)!;
    if (!live.has(s.approach) || !backs(last)) return true;
    const said = last.source.date ?? last.provenance.extracted;
    return ![...mine].some(([id, other]) => id !== s.approach && backs(other) && (live.get(id) ?? '') > said);
  });
}
/** The approach that replaced `a`, if any. */
export const successor = (d: Debate, a: Approach): Approach | undefined => (a.superseded_by ? d.approaches.find((x) => x.id === a.superseded_by!.approach) : undefined);
/** `a`, then the versions it replaced, newest first, however many times it was revised. */
export const withEarlier = (d: Debate, a: Approach): Approach[] =>
  [a, ...d.approaches.filter((x) => x.superseded_by?.approach === a.id).flatMap((x) => withEarlier(d, x))];
/** The approach `a` revises, if any. */
export const predecessor = (d: Debate, a: Approach): Approach | undefined => d.approaches.find((x) => x.superseded_by?.approach === a.id);

/**
 * How the people with a position on a replaced approach took its revision:
 * of those who also have one on the new approach, how many are for it, and
 * how many of them had objected to the old one. Latest position on each.
 */
export function carriedOver(stances: DebateStance[], oldId: string, newId: string) {
  const before = split(stances.filter((s) => s.approach === oldId)).latest;
  const after = split(stances.filter((s) => s.approach === newId)).latest;
  const both = [...after.values()].filter((s) => before.has(s.subject.name));
  const isFor = (s: DebateStance) => GROUP[s.stance] === 'for';
  const wasAgainst = both.filter((s) => GROUP[before.get(s.subject.name)!.stance] === 'against');
  return {
    before: before.size,
    both: both.length,
    nowFor: both.filter(isFor).length,
    wasAgainst: wasAgainst.length,
    wasAgainstNowFor: wasAgainst.filter(isFor).length,
  };
}

/**
 * One key per thread, whichever post of it a URL points at: a Delving
 * Bitcoin topic by its number, anything else without a trailing slash.
 */
export function threadKey(url: string): string {
  const delving = url.match(/delvingbitcoin\.org\/t\/(?:[^/]+\/)?(\d+)/);
  return delving ? `delving:${delving[1]}` : url.replace(/\/+$/, '');
}

/** The debate a thread belongs to, if any of them lists it. */
export function debateOfThread<T extends Pick<Debate, 'threads'>>(url: string, debates: T[]): T | undefined {
  const key = threadKey(url);
  return debates.find((d) => d.threads?.some((t) => threadKey(t) === key));
}
