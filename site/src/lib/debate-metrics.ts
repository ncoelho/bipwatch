// Numbers for a debate's metrics page (/<path>/metrics/): how support and
// objections moved, day by day. Pure, so the build computes everything.
// Positions carry the day of their post, not the hour, so the shortest
// window is a day.
import type { Debate, DebateReader, DebateStance } from '@bipwatch/data';
import { byActivity, current, GROUP, split, standing } from './debates.ts';

const DAY = 864e5;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const dated = (s: DebateStance) => s.source.date ?? s.provenance.extracted;
const isFor = (s: DebateStance) => GROUP[s.stance] === 'for';
const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

export interface Series {
  id: string;
  name: string;
  /** Per day: developers for and against, and readers who lean to it and are not already among its developers. */
  for: number[];
  against: number[];
  readers: number[];
}
export interface Move { name: string; from: string; to: string; date: string; url: string }
export interface Window {
  days: number;
  people: number;
  positions: number;
  shares: number;
  gains: { id: string; name: string; for: number; against: number }[];
  still: string[];
  moves: Move[];
  readers: { id: string; name: string; n: number }[];
  lead: string;
}
export interface DebateMetrics {
  days: string[];
  series: Series[];
  perDay: { people: number[]; positions: number[]; shares: number[] };
  window: (days: number) => Window;
}

/**
 * People who backed an approach and then one that did not exist yet: when,
 * to which, and the post that says so. The same rule as `standing`, and it
 * also covers someone who came to object to the older one.
 */
export function moves(d: Debate, stances: DebateStance[]): Move[] {
  const live = current(d);
  const people = new Map<string, DebateStance[]>();
  for (const s of stances) people.set(s.subject.name, [...(people.get(s.subject.name) ?? []), s]);
  const out: Move[] = [];
  for (const [name, mine] of people)
    for (const from of live) {
      const last = mine.find((s) => s.approach === from.id && isFor(s));
      if (!last) continue;
      const next = live
        .filter((to) => to.id !== from.id && to.date > dated(last))
        .flatMap((to) => {
          const on = mine.filter((s) => s.approach === to.id);
          const first = on[0] && isFor(on[0]) ? on.filter(isFor).at(-1) : undefined;
          return first ? [{ to: to.id, first }] : [];
        })
        .sort((a, b) => dated(a.first).localeCompare(dated(b.first)))[0];
      if (next) out.push({ name, from: from.id, to: next.to, date: dated(next.first), url: next.first.source.url });
    }
  return out;
}

const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);
/** One neutral sentence or two: who gained the most support, who drew the most objections. */
export function leadLine(gains: Pick<Window['gains'][number], 'name' | 'for' | 'against'>[]): string {
  const top = (k: 'for' | 'against') => {
    const n = Math.max(0, ...gains.map((g) => g[k]));
    return { n, who: n ? gains.filter((g) => g[k] === n).map((g) => g.name) : [] };
  };
  const f = top('for'), a = top('against');
  const each = (who: string[]) => (who.length > 1 ? ' each' : '');
  return [
    f.n ? `${list(f.who)} gained the most support, with ${f.n} more ${f.n === 1 ? 'developer' : 'developers'}${each(f.who)}.` : 'No proposal gained support among developers.',
    a.n ? `${list(a.who)} drew the most objections, with ${a.n} more${each(a.who)}.` : '',
  ].filter(Boolean).join(' ');
}

/** Stances as loadDebateStances gives them (newest first, before `standing`); null when there are none. */
export function debateMetrics(d: Debate, all: DebateStance[], readers: DebateReader[], canonical: (name: string) => string = (n) => n): DebateMetrics | null {
  if (!all.length) return null;
  // The last full day: positions are read once a day, early, so the day of
  // the newest reading has barely begun.
  const read = all.reduce((m, s) => (s.provenance.extracted > m ? s.provenance.extracted : m), '');
  const end = iso(Date.parse(read) - DAY);
  const upTo = all.filter((s) => dated(s) <= end);
  const live = current(d);
  const start = upTo.filter((s) => live.some((a) => a.id === s.approach)).reduce((m, s) => (dated(s) < m ? dated(s) : m), end);
  const days: string[] = [];
  for (let t = Date.parse(start); t <= Date.parse(end); t += DAY) days.push(iso(t));

  const came = readers.map((r) => ({ r, on: r.provenance.submitted_at.slice(0, 10), keys: [r.handle, r.name].map((n) => norm(canonical(n))) })).filter((x) => x.on <= end);
  const byDay = days.map((x) => standing(d, upTo.filter((s) => dated(s) <= x)));
  const series: Series[] = byActivity(d, standing(d, upTo)).map((a) => {
    const s: Series = { id: a.id, name: a.name, for: [], against: [], readers: [] };
    days.forEach((x, i) => {
      const latest = [...split(byDay[i].filter((q) => q.approach === a.id)).latest.values()];
      const devs = latest.filter(isFor);
      const names = new Set(devs.map((q) => norm(q.subject.name)));
      s.for.push(devs.length);
      s.against.push(latest.filter((q) => GROUP[q.stance] === 'against').length);
      s.readers.push(came.filter((c) => c.r.approach === a.id && c.on <= x && !c.keys.some((k) => names.has(k))).length);
    });
    return s;
  });

  const first = new Map<string, string>();
  for (const s of upTo) if (!first.has(s.subject.name) || dated(s) < first.get(s.subject.name)!) first.set(s.subject.name, dated(s));
  const count = (xs: string[]) => days.map((x) => xs.filter((y) => y === x).length);
  const perDay = { people: count([...first.values()]), positions: count(upTo.map(dated)), shares: count(came.map((c) => c.on)) };
  const allMoves = moves(d, upTo);

  const window = (n: number): Window => {
    const i = days.length - 1, from = days.length - 1 - n;
    const change = (xs: number[]) => xs[i] - (from >= 0 ? xs[from] : 0);
    const sum = (xs: number[]) => xs.slice(-n).reduce((a, b) => a + b, 0);
    const since = iso(Date.parse(end) - (n - 1) * DAY);
    const all = series.filter((s) => s.for[i] || s.against[i] || change(s.for) || change(s.against))
      .map((s) => ({ id: s.id, name: s.name, for: change(s.for), against: change(s.against) }));
    const gains = all.filter((g) => g.for || g.against).sort((a, b) => b.for - a.for || a.against - b.against);
    return {
      days: n,
      people: sum(perDay.people), positions: sum(perDay.positions), shares: sum(perDay.shares),
      gains,
      still: all.filter((g) => !g.for && !g.against).map((g) => g.name),
      moves: allMoves.filter((m) => m.date >= since),
      readers: series.map((s) => ({ id: s.id, name: s.name, n: came.filter((c) => c.r.approach === s.id && c.on >= since).length })).filter((r) => r.n).sort((a, b) => b.n - a.n),
      lead: leadLine(gains),
    };
  };
  return { days, series, perDay, window };
}
