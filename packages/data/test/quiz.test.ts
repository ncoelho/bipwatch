import { describe, expect, it } from 'vitest';
import { loadDebates, quizProblems } from '../src/index.ts';
import { SKIP, askedQuestions, pruneAnswers, quizLength, quizPaths, quizResult } from '../src/quiz.ts';

const d = loadDebates().find((x) => x.slug === 'ecc-break')!;
const quiz = d.quiz!;
const ids = d.approaches.filter((a) => !a.superseded_by).map((a) => a.id);
const top = (a: Record<string, string>) => quizResult(quiz, ids, a).top;

describe('the ECC break quiz', () => {
  it('has no problems: every current approach comes out first on some path', () => expect(quizProblems(d)).toEqual([]));
  it('never asks more than four questions', () => {
    expect(quizLength(quiz)).toEqual({ min: 3, max: 4 });
    expect(quizLength(quiz, { 'old-key': 'yes', switch: 'yes' })).toEqual({ min: 3, max: 3 });
  });
  it('matches the answers that describe a proposal with that proposal', () => {
    expect(top({ 'old-key': 'no', switch: 'no', add: 'both', 'which-key': 'standard' })).toEqual(['waystone']);
    expect(top({ 'old-key': 'yes', switch: 'no', add: 'both', 'which-key': 'standard' })).toEqual(['hashstone']);
    expect(top({ 'old-key': 'yes', switch: 'no', add: 'backup' })).toEqual(['hashcover']);
    expect(top({ 'old-key': 'yes', switch: 'yes', 'switch-kind': 'off' })).toEqual(['opt-in-tripwire']);
  });
  it('shows a tie as a tie, with nothing in second place', () => {
    const r = quizResult(quiz, ids, { 'old-key': 'no', switch: 'no', add: 'backup' });
    expect([...r.top].sort()).toEqual(['hashcover', 'waystone']);
    expect(r.next).toEqual([]);
  });
  it('gives no result when nothing was answered or too many tie', () => {
    expect(top({ 'old-key': SKIP, switch: SKIP, add: SKIP })).toEqual([]);
    expect(top({ 'old-key': SKIP, switch: 'no', add: SKIP })).toEqual([]);
  });
  it('never gives more than three on any path, skips included', () => {
    for (const p of quizPaths(quiz, {}, true)) expect(top(p).length).toBeLessThanOrEqual(3);
  });
  it('forgets answers to questions a changed answer no longer leads to', () => {
    const a = pruneAnswers(quiz, { 'old-key': 'yes', switch: 'yes', add: 'both', 'which-key': 'standard' });
    expect(a).toEqual({ 'old-key': 'yes', switch: 'yes' });
    expect(askedQuestions(quiz, a).map((q) => q.key)).toEqual(['old-key', 'switch', 'switch-kind']);
  });
});

describe('quizProblems', () => {
  const broken = (f: (x: typeof d) => void) => { const c = structuredClone(d); f(c); return quizProblems(c); };
  it('finds a proposal the quiz forgot, unknown ids and conditions that lead nowhere', () => {
    expect(broken((c) => { c.approaches.push({ ...c.approaches[1], id: 'brand-new' }); })).toEqual(['approach "brand-new" has no plain line']);
    expect(broken((c) => { c.approaches.push({ ...c.approaches[1], id: 'brand-new' }); c.quiz!.plain['brand-new'] = 'x'; })).toEqual(['approach "brand-new" never comes out first on its own']);
    expect(broken((c) => { c.quiz!.questions[0].answers[0].fits.joint = 1; })[0]).toContain('"joint" is not a current approach');
    expect(broken((c) => { c.quiz!.questions[0].if = { add: ['both'] }; })[0]).toContain('not an earlier question');
  });
});
