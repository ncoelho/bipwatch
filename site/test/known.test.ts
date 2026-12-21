import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadKnownBefore, type Debate, type DebateStance } from '@bipwatch/data';
import { describe, expect, it } from 'vitest';
import { glanceModel } from '../src/lib/glance-model.ts';

const debate = { slug: 'x', approaches: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }] } as unknown as Debate;
const st = (approach: string, name: string, stance = 'concept-ack') => ({ id: `${approach}-${name}`, approach, stance, subject: { name } }) as unknown as DebateStance;
const stances = [st('a', 'new1'), st('a', 'new2'), st('a', 'new3'), st('a', 'Old One'), st('b', 'Old One'), st('b', 'old2')];

describe('who counts for most developer support', () => {
  it('counts only people known before the debate, and still draws everyone', () => {
    const known = (n: string) => n.toLowerCase().startsWith('old');
    const m = glanceModel(debate, stances, debate.approaches, [], known);
    expect(m.topFor?.a.id).toBe('b');
    expect(m.ordered.find((r) => r.a.id === 'a')?.latest).toHaveLength(4);
  });

  it('counts everyone when the build has no export', () => {
    expect(glanceModel(debate, stances, debate.approaches, []).topFor?.a.id).toBe('a');
  });

  it('names no leader when nobody for any approach was known', () => {
    expect(glanceModel(debate, stances, debate.approaches, [], () => false).topFor).toBeUndefined();
  });

  it('matches names in any case and through people.yaml', () => {
    const dir = mkdtempSync(join(tmpdir(), 'known-'));
    expect(loadKnownBefore('x', dir)).toBeNull();
    mkdirSync(join(dir, 'generated'));
    writeFileSync(join(dir, 'people.yaml'), 'people:\n  - name: Gregory Maxwell\n    aliases: [gmaxwell]\n');
    writeFileSync(join(dir, 'generated', 'known-before.json'), JSON.stringify({ debates: { x: ['gmaxwell', 'jamesob'] } }));
    const known = loadKnownBefore('x', dir)!;
    expect([known('Gregory Maxwell'), known('GMaxwell'), known('JamesOB'), known('someone')]).toEqual([true, true, true, false]);
    expect(loadKnownBefore('other', dir)).toBeNull();
  });
});
