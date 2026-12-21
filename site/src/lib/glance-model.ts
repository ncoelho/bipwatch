// What the half-circle chart shows (components/DebateGlance.astro and the
// debate's social image, lib/og.ts): one sector per current approach that
// anyone took a position on or leans to, busiest in the middle, with its
// people's latest positions and its readers, placed by lib/glance.ts.
import type { Debate, DebateReader, DebateStance } from '@bipwatch/data';
import { GROUP, GROUP_ORDER, current, isPartial, split } from './debates.ts';
import { GEO, at, centreOut, layout } from './glance.ts';

export function glanceModel(d: Debate, stances: DebateStance[], ranked: Debate['approaches'], readers: DebateReader[], known: ((name: string) => boolean) | null = null) {
  const live = new Set(current(d).map((a) => a.id));
  const rows = ranked
    .filter((a) => live.has(a.id))
    .map((a) => {
      const latest = [...split(stances.filter((s) => s.approach === a.id)).latest.values()]
        .sort((x, y) => GROUP_ORDER.indexOf(GROUP[x.stance]) - GROUP_ORDER.indexOf(GROUP[y.stance]) || Number(isPartial(y)) - Number(isPartial(x)));
      return { a, latest, readers: readers.filter((r) => r.approach === a.id) };
    })
    .filter((r) => r.latest.length || r.readers.length);
  const ordered = centreOut(rows);
  const geo = rows.length ? layout(ordered.map((r) => ({ id: r.a.id, people: r.latest.length, readers: r.readers.length }))) : null;
  const most = <T>(xs: T[], n: (x: T) => number) => xs.reduce<T | undefined>((m, x) => (n(x) > (m ? n(m) : 0) ? x : m), undefined);
  return {
    ordered,
    geo,
    /**
     * The approach with the most people for it, and the one most readers lean
     * to. Only people who posted before the debate started count (`known`), so
     * accounts made for the debate can't decide who leads.
     */
    topFor: most(rows, (r) => r.latest.filter((s) => GROUP[s.stance] === 'for' && (!known || known(s.subject.name))).length),
    topRead: most(rows, (r) => r.readers.length),
  };
}

/** Where a sector's name goes: past the outer arc, anchored away from the centre. */
export function labelAt(angle: number) {
  const c = Math.cos(angle);
  return { ...at(angle, GEO.outer + 12), anchor: (c > 0.3 ? 'start' : c < -0.3 ? 'end' : 'middle') as 'start' | 'end' | 'middle' };
}
