/**
 * A debate's quiz: a few plain questions, then the approach closest to the
 * answers. No Node APIs here: the page scores in the browser, and the
 * validator runs every path through the same code.
 */
import type { Debate, DebateQuiz } from './types.ts';

export type QuizQuestion = DebateQuiz['questions'][number];
/** Question key to answer key, or SKIP. */
export type QuizAnswers = Record<string, string>;
export const SKIP = 'skip';
/** More approaches tied than this, and there is no result to show. */
export const MAX_TIE = 3;

/** The questions these answers lead to, answered or not. A question that hangs on one not answered yet is left out. */
export const askedQuestions = (quiz: DebateQuiz, answers: QuizAnswers): QuizQuestion[] =>
  quiz.questions.filter((q) => Object.entries(q.if ?? {}).every(([key, ok]) => ok.includes(answers[key])));

/** `answers` without the ones to questions they no longer lead to. */
export function pruneAnswers(quiz: DebateQuiz, answers: QuizAnswers): QuizAnswers {
  const out: QuizAnswers = {};
  for (const q of quiz.questions) if (q.key in answers && askedQuestions(quiz, out).includes(q)) out[q.key] = answers[q.key];
  return out;
}

/** Every way to finish the quiz from `answers` on; with `skips`, also those that skip questions. */
export function quizPaths(quiz: DebateQuiz, answers: QuizAnswers = {}, skips = false): QuizAnswers[] {
  const next = askedQuestions(quiz, answers).find((q) => !(q.key in answers));
  if (!next) return [answers];
  return [...next.answers.map((a) => a.key), ...(skips ? [SKIP] : [])].flatMap((key) => quizPaths(quiz, { ...answers, [next.key]: key }, skips));
}

/** The fewest and most questions someone with these answers gets in all. */
export function quizLength(quiz: DebateQuiz, answers: QuizAnswers = {}): { min: number; max: number } {
  const n = quizPaths(quiz, answers, true).map((p) => Object.keys(p).length);
  return { min: Math.min(...n), max: Math.max(...n) };
}

/** How far an answer fits an approach: 1, 0.5 (partly) or 0. */
export const quizFit = (q: QuizQuestion, answer: string, id: string): number => q.answers.find((a) => a.key === answer)?.fits[id] ?? 0;

export interface QuizResult {
  /** The questions answered, not skipped. */
  answered: QuizQuestion[];
  /** The approaches with the most points: one, or a tie. Empty when too many tie to say. */
  top: string[];
  /** The next best, when one approach leads and at most MAX_TIE share second place. */
  next: string[];
}

/** One point per answer that fits, half for a partial fit; skipped questions count for nothing. */
export function quizResult(quiz: DebateQuiz, ids: string[], answers: QuizAnswers): QuizResult {
  const answered = askedQuestions(quiz, answers).filter((q) => q.answers.some((a) => a.key === answers[q.key]));
  const points = new Map(ids.map((id) => [id, answered.reduce((t, q) => t + quizFit(q, answers[q.key], id), 0)]));
  const place = (from: string[]) => {
    const most = Math.max(0, ...from.map((id) => points.get(id)!));
    const at = most ? from.filter((id) => points.get(id) === most) : [];
    return at.length <= MAX_TIE ? at : [];
  };
  const top = place(ids);
  return { answered, top, next: top.length === 1 ? place(ids.filter((id) => id !== top[0])) : [] };
}

/** What is wrong with a debate's quiz, in words for the validator. */
export function quizProblems(d: Pick<Debate, 'approaches' | 'quiz'>): string[] {
  const quiz = d.quiz!;
  const out: string[] = [];
  const live = d.approaches.filter((a) => !a.superseded_by).map((a) => a.id);
  const seen = new Map<string, string[]>();
  for (const q of quiz.questions) {
    if (seen.has(q.key)) out.push(`question key "${q.key}" repeats`);
    const keys = q.answers.map((a) => a.key);
    if (new Set(keys).size !== keys.length) out.push(`question "${q.key}": answer keys repeat`);
    if (keys.includes(SKIP)) out.push(`question "${q.key}": "${SKIP}" is kept for a skipped question`);
    for (const [key, ok] of Object.entries(q.if ?? {})) {
      const before = seen.get(key);
      if (!before) out.push(`question "${q.key}" hangs on "${key}", which is not an earlier question`);
      else for (const a of ok) if (a !== SKIP && !before.includes(a)) out.push(`question "${q.key}" hangs on unknown answer "${key}: ${a}"`);
    }
    for (const a of q.answers) for (const id of Object.keys(a.fits)) if (!live.includes(id)) out.push(`question "${q.key}", answer "${a.key}": "${id}" is not a current approach`);
    seen.set(q.key, keys);
  }
  for (const id of live) if (!quiz.plain[id]) out.push(`approach "${id}" has no plain line`);
  for (const id of Object.keys(quiz.plain)) if (!live.includes(id)) out.push(`plain line for "${id}", which is not a current approach`);
  if (out.length) return out;
  const wins = new Set(quizPaths(quiz).map((p) => quizResult(quiz, live, p).top).filter((t) => t.length === 1).flat());
  for (const id of live) if (!wins.has(id)) out.push(`approach "${id}" never comes out first on its own`);
  return out;
}
