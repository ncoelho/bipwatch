import { describe, expect, it } from 'vitest';
import { loadDebateStances, loadDebates, type Debate } from '@bipwatch/data';
import { buildWalkthrough, resolveTokens, tokenContext, type CoinScene } from '../src/lib/walkthrough.ts';
import { split, withEarlier } from '../src/lib/debates.ts';
import { pathStatus, verdict, type PathDef } from '../src/lib/playground.ts';

const d = loadDebates().find((x) => x.slug === 'ecc-break') as Debate;
const stances = loadDebateStances('ecc-break');
const view = buildWalkthrough(d, stances);
const step = (n: number) => view.steps[n - 1]!;
const coin = (n: number, m: 'tripwire' | 'broken' = 'tripwire'): CoinScene => {
  const s = step(n).scene;
  if (s.kind !== 'coin') throw new Error(`step ${n} is not a coin step`);
  return m === 'broken' ? s.broken! : s.tripwire;
};
const tile = (s: CoinScene, key: string) => s.tiles.find((t) => t.key === key)!;

describe('walkthrough scenes (ecc-break)', () => {
  it('step 1: one curve, nothing else', () => {
    const s = coin(1);
    expect(s.tiles.map((t) => [t.name, t.look.label])).toEqual([['secp256k1', 'WORKS']]);
    expect(s.coin.look.label).toBe('Works');
    expect(s.wire).toBe('none');
    expect(s.attacker).toBe('none');
    expect(s.bus).toBeNull();
  });

  it('step 4: three tiles, the attacker spends through secp256k1', () => {
    const s = coin(4);
    expect(s.tiles.map((t) => t.x)).toEqual([150, 300, 450]);
    expect(tile(s, 'secp').look.label).toBe('ATTACKER CAN SPEND');
    expect(tile(s, 'p521').look.label).toBe('SAFE');
    expect(tile(s, 'shrincs').look.label).toBe('SAFE');
    expect(s.attacks).toEqual([{ tileKey: 'secp', d: 'M640 258V320H150V346' }]);
  });

  it('step 5: the wire trips, the curve paths switch off', () => {
    const s = coin(5);
    expect(s.wire).toBe('tripped');
    for (const k of ['secp', 'p521']) {
      expect(tile(s, k).look.label).toBe('SWITCHED OFF');
      expect(tile(s, k).tied).toBe(true);
    }
    expect(tile(s, 'shrincs').look.label).toBe('WORKS');
    expect(s.coin.look.label).toBe('Moves via SHRINCS');
  });

  it('step 6: a quiet break', () => {
    const s = coin(6);
    expect(s.wire).toBe('quiet');
    expect(s.attacker).toBe('real');
    expect(s.coin.look.label).toBe('At risk');
  });

  it('step 7: the Core 10 design at both moments', () => {
    expect(coin(7).coin.look.label).toBe('Moves via SHRINCS');
    expect(coin(7).momentToggle).toBe(true);
    expect(coin(7, 'broken').coin.look.label).toBe('Safe');
    expect(coin(7, 'broken').attacks).toEqual([]);
  });

  it('step 8: Waystone switches nothing off, and a plain secp256k1 path is exposed in a quiet break', () => {
    expect(coin(8).wire).toBe('none');
    expect(coin(8).tiles.map((t) => t.look.label)).toEqual(Array(6).fill('WORKS'));
    expect(coin(8, 'broken').coin.look.label).toBe('At risk');
    expect(coin(8, 'broken').attacks).toHaveLength(1);
  });

  it('step 10: Opt-in Tripwire has four tiles', () => {
    expect(coin(10).tiles.map((t) => t.x)).toEqual([90, 230, 370, 510]);
  });

  it('the last step: the scorecard equals verdict() for every path each approach allows', () => {
    const paths = new Map(d.playground!.paths.map((p) => [p.key, p as PathDef]));
    // A replaced approach is history and stays off the scorecard.
    const withPg = d.approaches.filter((a) => a.playground && !a.superseded_by);
    expect(view.score.some((r) => r.id === 'joint')).toBe(false);
    expect(view.score.map((r) => r.id)).toEqual(withPg.map((a) => a.id));
    for (const a of withPg) {
      const defs = a.playground!.paths.map((k) => paths.get(k)!);
      const vaulted = defs.some((p) => p.kind === 'vault');
      const at = (m: string) => verdict(defs.map((p) => pathStatus(a.playground!.tripwire, m, p, { wired: a.playground!.tripwire === 'opt-in', vaulted })), m, defs);
      const row = view.score.find((r) => r.id === a.id)!;
      expect([row.tripwire.verdict, row.quiet.verdict]).toEqual([at('tripwire'), at('broken')]);
    }
    const row = (id: string) => view.score.find((r) => r.id === id)!;
    expect(view.score.some((r) => r.id === 'waystone')).toBe(false);
    expect([row('waystone-bips').tripwire.label, row('waystone-bips').quiet.label]).toEqual(['Works', 'At risk']);
    expect([row('hashstone').tripwire.label, row('hashstone').quiet.label]).toEqual(['Works', 'At risk']);
    expect([row('hashcover').tripwire.label, row('hashcover').quiet.label]).toEqual(['Works', 'At risk']);
  });
});

describe('a replaced approach', () => {
  it('goes last in the stance dots, named with what replaced it', () => {
    const joint = view.dots.find((r) => r.id === 'joint')!;
    expect(joint.name).toBe('Core 10 design, replaced by Waystone (17 Dec)');
    expect(view.dots.find((r) => r.id === 'waystone')!.name).toBe('Waystone (17 Dec), replaced by Waystone');
    expect(view.dots.slice(-2).map((r) => r.id).sort()).toEqual(['joint', 'waystone']);
  });
  it('is listed after its revision, through every revision in turn', () => {
    const now = d.approaches.find((a) => a.id === 'waystone-bips')!;
    expect(withEarlier(d, now).map((a) => a.id)).toEqual(['waystone-bips', 'waystone', 'joint']);
  });
  it('is left out of the names and counts of its position', () => {
    const ctx = tokenContext(d, stances);
    expect(resolveTokens('{names:never}', ctx)).toContain('Waystone');
    expect(resolveTokens('{names:never}', ctx)).toContain('Hashstone');
    expect(resolveTokens('{names:never}', ctx)).toContain('Hashcover');
    expect(resolveTokens('{count:mandatory}', ctx)).toBe('0');
  });
});

describe('walkthrough tokens', () => {
  const ctx = tokenContext(d, stances);
  it('{people:joint} is split() over that approach', () => {
    expect(resolveTokens('{people:joint}', ctx)).toBe(String(split(stances.filter((s) => s.approach === 'joint')).people));
  });
  it('{people:all} and {posts:all} count people and posts', () => {
    expect(resolveTokens('{people:all} · {posts:all}', ctx)).toBe(`${new Set(stances.map((s) => s.subject.name)).size} · ${stances.length}`);
  });
  it('throws on an unknown token', () => {
    expect(() => resolveTokens('{nope:joint}', ctx)).toThrow();
    expect(() => resolveTokens('{people:nope}', ctx)).toThrow();
  });
  it('leaves no token in any rendered text', () => {
    const texts = [view.title, view.subtitle, ...view.learn.map((l) => l.text), ...view.steps.flatMap((s) => [s.title, ...s.body, s.callout?.title ?? '', ...(s.callout?.lines.map((l) => l.text) ?? [])])];
    for (const t of texts) expect(t).not.toMatch(/\{[a-z_.:-]+\}/);
  });
});
