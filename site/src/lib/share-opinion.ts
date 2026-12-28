/**
 * The "Share your opinion" dialog (components/ShareOpinion.astro).
 *
 * Step 3 talks to POST /api/sentiment: first {mode: 'check'} for a preview,
 * then {mode: 'submit'} with a Turnstile token, which opens the pull request.
 * The Turnstile script loads only when step 3 opens. Everything the endpoint
 * sends back goes in with textContent.
 */

import { initQuiz } from './debate-quiz.ts';

type Turnstile = { render: (el: HTMLElement, o: Record<string, unknown>) => string; reset: (id?: string) => void; getResponse: (id?: string) => string | undefined };
declare global {
  interface Window { turnstile?: Turnstile }
}

interface Reader { handle: string; name: string; text: string; approach_name: string }
type Answer = { ok: true; replaces: boolean; reader: Reader } | { ok: false; message: string };

let tsLoading: Promise<Turnstile | null> | null = null;
function loadTurnstile(): Promise<Turnstile | null> {
  tsLoading ??= new Promise((done) => {
    if (window.turnstile) return done(window.turnstile);
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.async = true;
    s.onload = () => done(window.turnstile ?? null);
    s.onerror = () => done(null);
    document.head.append(s);
  });
  return tsLoading;
}

const tint = (handle: string) => {
  let h = 0;
  for (const c of handle.toLowerCase()) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const a = h % 360;
  return `linear-gradient(135deg, hsl(${a} 70% 72%), hsl(${(a + 50) % 360} 70% 62%))`;
};
const initials = (name: string, handle: string) => {
  const w = name.normalize('NFKC').replace(/[^\p{L}\p{N}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean);
  return (w.length >= 2 ? w[0][0] + w[1][0] : (w[0] ?? handle).slice(0, 2)).toUpperCase();
};

async function call(body: object): Promise<Answer> {
  let res: Response;
  try {
    res = await fetch('/api/sentiment', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  } catch {
    return { ok: false, message: "We couldn't reach BipWatch. Check your connection and try again." };
  }
  if (res.status === 404 || res.status === 405) return { ok: false, message: "Sharing isn't switched on here yet." };
  if (res.status === 429) return { ok: false, message: 'Too many tries from here. Wait a while and try again.' };
  try {
    return (await res.json()) as Answer;
  } catch {
    return { ok: false, message: 'Something went wrong on our side, and nothing was saved. Try again later.' };
  }
}

export function initShareOpinion() {
  const dlg = document.querySelector<HTMLDialogElement>('dialog[data-share]');
  const opener = document.querySelector<HTMLButtonElement>('[data-share-open]');
  if (!dlg || !opener || typeof dlg.showModal !== 'function') return;
  opener.hidden = false;
  // Someone who follows a reader's link and copies the address must not post
  // that reader's choice as their own.
  const here = new URL(location.href);
  if (here.searchParams.has('v')) {
    here.searchParams.delete('v');
    here.searchParams.delete('c');
    history.replaceState(history.state, '', here);
  }
  const $ = <T extends HTMLElement>(sel: string) => dlg.querySelector<T>(sel)!;
  const { debate, title, sitekey } = dlg.dataset as Record<string, string>;
  const links = JSON.parse(dlg.dataset.links!) as Record<string, string>;
  const url = $<HTMLInputElement>('[data-url]');
  const err = $('[data-err]');
  const preview = $('[data-preview]');
  const go = $<HTMLButtonElement>('[data-go]');
  let choice: { id: string; name: string } | null = null;
  let checked = '';
  let viaQuiz = false;
  let widget: string | null = null;

  const heading = (text: string) => { $('[data-heading]').textContent = text; };
  const step = (n: number | 'quiz') => {
    $('[data-bars]').hidden = n === 'quiz'; // the quiz has its own
    if (n !== 'quiz') heading('Share your opinion');
    for (const el of dlg.querySelectorAll<HTMLElement>('[data-step]')) el.hidden = el.dataset.step !== String(n);
    for (const b of dlg.querySelectorAll<HTMLElement>('[data-bar]')) b.classList.toggle('on', Number(b.dataset.bar) <= Number(n));
  };
  const showErr = (m: string) => {
    err.textContent = m;
    err.hidden = false;
  };
  const resetCheck = () => {
    checked = '';
    preview.hidden = true;
    err.hidden = true;
    go.textContent = 'Check post';
  };

  // Opened from the head of the table, or from a row's "+" with that
  // approach already picked.
  let from: HTMLElement = opener;
  const pick = (approach?: string) => {
    choice = null;
    for (const i of dlg.querySelectorAll<HTMLInputElement>('input[name=approach]')) {
      i.checked = i.value === approach;
      if (i.checked) choice = { id: i.value, name: i.dataset.name ?? i.value };
    }
    $<HTMLButtonElement>('[data-next1]').disabled = !choice;
  };
  const open = (by: HTMLElement, approach?: string) => {
    from = by;
    viaQuiz = false;
    pick(approach);
    url.value = '';
    resetCheck();
    step(1);
    dlg.showModal();
  };
  opener.addEventListener('click', () => open(opener));
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-share-for]')) {
    b.hidden = false;
    b.addEventListener('click', () => open(b, b.dataset.shareFor));
  }
  dlg.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (t === dlg || t.closest('[data-close]')) dlg.close();
  });
  dlg.addEventListener('close', () => from.focus());

  $('[data-step="1"]').addEventListener('change', (e) => {
    const i = e.target as HTMLInputElement;
    choice = { id: i.value, name: i.dataset.name ?? i.value };
    $<HTMLButtonElement>('[data-next1]').disabled = false;
  });
  const toPost = () => {
    if (!choice) return;
    // The link names the choice (?v=), and the endpoint believes only that:
    // posts are public, so anyone could send this one in with another pick.
    const link = links[choice.id];
    $('[data-choice]').textContent = choice.name;
    const lead = `I just shared where I stand in the debate "${title}". Where do you stand? `;
    const text = `${lead}https://${link} @bipwatch`;
    const draft = $('[data-draft]');
    draft.textContent = lead;
    const b = document.createElement('b');
    b.textContent = link;
    draft.append(b, ' @bipwatch');
    $<HTMLAnchorElement>('[data-intent]').href = `https://x.com/intent/post?text=${encodeURIComponent(text)}`;
    step(2);
  };
  $('[data-step="1"]').addEventListener('submit', (e) => {
    e.preventDefault();
    if (choice) toPost();
  });

  const quizRoot = dlg.querySelector<HTMLElement>('[data-step="quiz"]');
  const quiz = quizRoot && initQuiz(quizRoot, {
    heading,
    toList: () => { viaQuiz = false; step(1); },
    toShare: (id) => { viaQuiz = true; pick(id); toPost(); },
  });
  dlg.querySelector('[data-quiz]')?.addEventListener('click', () => {
    step('quiz');
    quiz?.start();
  });

  // Back from the post goes to where the proposal was picked: the list, or the quiz's result.
  for (const b of dlg.querySelectorAll<HTMLElement>('[data-back]')) b.addEventListener('click', () => {
    const n = Number(b.dataset.back);
    if (n !== 1 || !viaQuiz) return step(n);
    step('quiz');
    quiz?.result();
  });
  $('[data-next2]').addEventListener('click', async () => {
    step(3);
    url.focus();
    if (sitekey && widget === null) {
      const ts = await loadTurnstile();
      if (ts && widget === null) widget = ts.render($('[data-turnstile]'), { sitekey, theme: 'dark', size: 'flexible', action: 'share' });
    }
  });
  url.addEventListener('input', () => {
    if (checked && url.value.trim() !== checked) resetCheck();
  });

  $('[data-step="3"]').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!choice) return step(1);
    const link = url.value.trim();
    const submitting = checked === link;
    err.hidden = true;
    go.disabled = true;
    go.textContent = submitting ? 'Sending…' : 'Checking…';
    const token = submitting ? (widget !== null ? window.turnstile?.getResponse(widget) : undefined) : undefined;
    if (submitting && !token) {
      go.disabled = false;
      go.textContent = 'Submit';
      return showErr(sitekey ? 'Tick the check above first.' : "Sharing isn't switched on here yet.");
    }
    const a = await call({ mode: submitting ? 'submit' : 'check', debate, approach: choice.id, url: link, ...(token ? { turnstile: token } : {}) });
    go.disabled = false;
    if (!a.ok) {
      go.textContent = submitting ? 'Submit' : 'Check post';
      if (submitting && widget !== null) window.turnstile?.reset(widget);
      return showErr(a.message);
    }
    const r = a.reader;
    if (submitting) {
      $('[data-d-thanks]').textContent = `Thanks, @${r.handle}`;
      $('[data-d-ap]').textContent = r.approach_name;
      return step(4);
    }
    const av = $('[data-p-av]');
    av.textContent = initials(r.name, r.handle);
    av.style.background = tint(r.handle);
    $('[data-p-name]').textContent = r.name;
    $('[data-p-handle]').textContent = `@${r.handle}`;
    $('[data-p-text]').textContent = r.text;
    $('[data-p-ap]').textContent = r.approach_name;
    $('[data-p-replaces]').hidden = !a.replaces;
    preview.hidden = false;
    checked = link;
    go.textContent = 'Submit';
  });
}
