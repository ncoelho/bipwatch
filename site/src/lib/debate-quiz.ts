/**
 * The quiz in the share dialog (components/DebateQuiz.astro): draws one
 * question at a time, then the result. The scoring is @bipwatch/data's
 * quiz.ts, the same code the validator runs. Answers stay in this page.
 */
import { SKIP, askedQuestions, pruneAnswers, quizFit, quizLength, quizResult, type QuizAnswers, type QuizQuestion } from '@bipwatch/data/quiz';
import type { DebateQuiz } from '@bipwatch/data';

type Kid = Node | string | null | false;
function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids.filter((k): k is Node | string => !!k));
  return e;
}
const and = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);

/** `leave`: back to the list of proposals, or on to sharing with one picked. */
export function initQuiz(root: HTMLElement, leave: { toList: () => void; toShare: (id: string) => void; heading: (text: string) => void }) {
  const { quiz, approaches } = JSON.parse(root.querySelector('[data-q-data]')!.textContent!) as { quiz: DebateQuiz; approaches: { id: string; name: string }[] };
  const screen = root.querySelector<HTMLElement>('[data-q-screen]')!;
  const bars = root.querySelector<HTMLElement>('[data-q-bars]')!;
  const count = root.querySelector<HTMLElement>('[data-q-count]')!;
  const ids = approaches.map((a) => a.id);
  const name = (id: string) => approaches.find((a) => a.id === id)!.name;
  let answers: QuizAnswers = {};

  const button = (cls: string, text: string, onclick: () => void) => el('button', { type: 'button', className: `qbtn ${cls}`, textContent: text, onclick });
  const row = (...kids: Kid[]) => el('div', { className: 'qrow' }, ...kids);
  const title = (text: string) => el('h3', { tabIndex: -1, textContent: text });
  const show = (...kids: Kid[]) => {
    screen.replaceChildren(...kids.filter((k): k is Node | string => !!k));
    screen.querySelector<HTMLElement>('h3')?.focus({ preventScroll: true });
    root.closest('dialog')!.scrollTop = 0;
  };

  function ask(i: number) {
    const q = askedQuestions(quiz, answers)[i];
    if (!q) return result();
    // How long it can still get, going by the answers before this one.
    const before = Object.fromEntries(askedQuestions(quiz, answers).slice(0, i).map((x) => [x.key, answers[x.key]]));
    const { min, max } = quizLength(quiz, before);
    leave.heading('Find where you stand');
    count.textContent = `${i + 1} of ${min === max ? '' : 'up to '}${max}`;
    bars.replaceChildren(...Array.from({ length: max }, (_, k) => el('i', { className: k <= i ? 'on' : '' })));
    const pick = (key: string) => {
      answers = pruneAnswers(quiz, { ...answers, [q.key]: key });
      ask(i + 1);
    };
    show(
      q.about ? el('p', { className: 'qabout', textContent: q.about }) : null,
      title(q.ask),
      el('div', { className: 'qanswers' }, ...q.answers.map((a) => {
        const b = el('button', { type: 'button', className: 'qanswer', onclick: () => pick(a.key) }, el('b', { textContent: a.text }), el('span', { textContent: a.tradeoff }));
        b.setAttribute('aria-pressed', String(answers[q.key] === a.key));
        return b;
      })),
      row(button('', 'Back', () => (i ? ask(i - 1) : leave.toList())), button('plain end', 'Not sure, skip', () => pick(SKIP))),
    );
  }

  const card = (id: string) => el('div', { className: 'qwin' },
    root.querySelector<HTMLTemplateElement>(`template[data-q-icon="${id}"]`)!.content.cloneNode(true),
    // The page opens #a-<id> links as the proposal's card, over this dialog.
    el('div', {}, el('h4', { textContent: name(id) }), el('p', { textContent: quiz.plain[id] }), el('a', { href: `#a-${id}`, textContent: `Read about ${name(id)}` })));

  /** One answer in the result: whether it fits what won, and what those say instead when it doesn't. */
  function why(q: QuizQuestion, top: string[]) {
    const mine = q.answers.find((a) => a.key === answers[q.key])!;
    const fit = top.map((id) => quizFit(q, mine.key, id));
    const [cls, mark] = fit.every((x) => x === 1) ? ['fits', '✓'] : fit.every((x) => !x) ? ['misses', '✕'] : ['partly', '~'];
    const note = cls === 'fits' ? 'Fits' : top.filter((_, k) => fit[k] < 1).map((id) => {
      if (quizFit(q, mine.key, id)) return `Partly fits ${name(id)}`;
      const says = q.answers.filter((a) => a.fits[id]).map((a) => `“${a.text}”`);
      return says.length ? `${name(id)} is closer to ${says.join(' or ')}` : `${name(id)} doesn't cover this`;
    }).join('. ');
    const change = el('button', { type: 'button', textContent: 'Change', onclick: () => ask(askedQuestions(quiz, answers).findIndex((x) => x.key === q.key)) });
    change.setAttribute('aria-label', `Change your answer: ${q.short}`);
    const sign = el('i', { className: cls, textContent: mark });
    sign.setAttribute('aria-hidden', 'true');
    return el('li', {}, sign, el('div', {}, `${q.short}: ${mine.text}`, el('small', { textContent: note })), change);
  }

  function result() {
    const r = quizResult(quiz, ids, answers);
    leave.heading('Where you stand');
    count.textContent = '';
    bars.replaceChildren();
    if (!r.top.length) {
      return show(
        title('Too close to call'),
        el('p', { className: 'qabout', textContent: 'Your answers fit many proposals equally well. Answer a question you skipped, or look through the proposals first.' }),
        row(button('', 'See the list', leave.toList), button('primary', 'Go again', () => ask(0))),
      );
    }
    const [one] = r.top;
    const full = r.answered.every((q) => quizFit(q, answers[q.key], one) === 1);
    show(
      title(r.top.length > 1 ? `You are between ${and(r.top.map(name))}` : full ? `Your answers match ${name(one)}` : `${name(one)} is the closest to your answers`),
      ...r.top.map(card),
      el('ul', { className: 'qwhy' }, ...r.answered.map((q) => why(q, r.top))),
      r.next.length ? el('p', { className: 'qnear' }, 'Next closest: ', el('b', { textContent: and(r.next.map(name)) })) : null,
      row(...r.top.map((id) => button('primary', r.top.length > 1 ? `Share as ${name(id)}` : `Share that I lean to ${name(id)}`, () => leave.toShare(id)))),
      row(button('plain', 'Pick another', leave.toList), button('plain end', 'Start over', start)),
      el('p', { className: 'qfine', textContent: "This compares your answers with what each proposal says. It isn't advice, and your answers stay in your browser." }),
    );
  }

  function start() {
    answers = {};
    ask(0);
  }
  return { start, result };
}
