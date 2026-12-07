/**
 * Header search. The input is in the page's HTML, so it is drawn with the
 * header and stays put between pages. Pagefind's search engine
 * (/pagefind/pagefind.js, written by `pagefind --site dist` after the build)
 * loads on first focus or keystroke, and results are drawn here as a
 * listbox: title, an excerpt with the matched words marked, and up to two
 * matching sections of the page. Arrow keys move through them, Enter opens
 * one, Escape closes the list. Pages of BIPs BipWatch tracks carry
 * `tracked: yes` in their Pagefind meta and win near-ties with others.
 */

interface Sub { title: string; url: string; excerpt: string }
interface Hit { url: string; excerpt: string; meta: { title?: string; tracked?: string }; sub_results?: Sub[] }
interface Pagefind {
  options(o: Record<string, unknown>): Promise<void>;
  init(): Promise<void>;
  debouncedSearch(q: string, o?: Record<string, unknown>, ms?: number): Promise<{ results: { score: number; data(): Promise<Hit> }[] } | null>;
}

const MAX = 8;
const SUBS = 2;
/** Results looked at before re-ranking, and the score boost for a tracked BIP. */
const POOL = 20;
const TRACKED_BOOST = 1.15;

export function initSearch() {
  const box = document.querySelector<HTMLElement>('[data-search]');
  if (!box) return;
  const input = box.querySelector<HTMLInputElement>('input')!;
  const list = box.querySelector<HTMLElement>('[data-results]')!;

  let engine: Promise<Pagefind | null> | null = null;
  const load = () =>
    (engine ??= (async () => {
      try {
        // A runtime URL, not a module Vite should bundle.
        const url = '/pagefind/pagefind.js';
        const pf = (await import(/* @vite-ignore */ url)) as Pagefind;
        await pf.options({ excerptLength: 18 });
        await pf.init();
        return pf;
      } catch {
        return null;
      }
    })());

  let options: HTMLAnchorElement[] = [];
  let active = -1;

  const open = (on: boolean) => {
    list.hidden = !on;
    input.setAttribute('aria-expanded', String(on));
    if (!on) setActive(-1);
  };
  const setActive = (i: number) => {
    options.forEach((o, k) => o.setAttribute('aria-selected', String(k === i)));
    active = i;
    if (i >= 0) {
      input.setAttribute('aria-activedescendant', options[i].id);
      options[i].scrollIntoView({ block: 'nearest' });
    } else input.removeAttribute('aria-activedescendant');
  };
  const note = (text: string) => {
    list.replaceChildren(Object.assign(document.createElement('p'), { className: 'note', textContent: text }));
    options = [];
    open(true);
  };
  // Pagefind's excerpts are escaped page text with <mark> around matches.
  const excerpt = (html: string) => Object.assign(document.createElement('span'), { className: 'ex', innerHTML: html });

  let seq = 0;
  const run = async () => {
    const q = input.value.trim();
    const mine = ++seq;
    if (!q) return open(false);
    const pf = await load();
    if (mine !== seq) return;
    if (!pf) return note('Search works on the built site (npm run build).');
    const res = await pf.debouncedSearch(q, {}, 150);
    if (!res || mine !== seq) return;
    if (!res.results.length) return note(`Nothing found for “${q}”.`);
    const pool = res.results.slice(0, POOL);
    const data = await Promise.all(pool.map((r) => r.data()));
    if (mine !== seq) return;
    const hits = data
      .map((h, i) => ({ h, s: pool[i].score * (h.meta.tracked === 'yes' ? TRACKED_BOOST : 1), i }))
      .sort((a, b) => b.s - a.s || a.i - b.i)
      .slice(0, MAX)
      .map((x) => x.h);
    let n = 0;
    const option = (href: string, cls: string, ...kids: Node[]) => {
      const a = Object.assign(document.createElement('a'), { href, className: cls, id: `sr-${n++}` });
      a.setAttribute('role', 'option');
      a.setAttribute('aria-selected', 'false');
      a.append(...kids);
      return a;
    };
    const items = hits.map((h) => {
      const li = document.createElement('div');
      li.className = 'hit';
      li.setAttribute('role', 'presentation');
      li.append(option(h.url, 'main', Object.assign(document.createElement('span'), { className: 't', textContent: h.meta.title ?? h.url }), excerpt(h.excerpt)));
      // Sections of the page that matched, not the page's own top.
      for (const s of (h.sub_results ?? []).filter((s) => s.url !== h.url).slice(0, SUBS))
        li.append(option(s.url, 'sub', Object.assign(document.createElement('span'), { className: 't', textContent: s.title }), excerpt(s.excerpt)));
      return li;
    });
    list.replaceChildren(...items);
    options = [...list.querySelectorAll<HTMLAnchorElement>('[role=option]')];
    open(true);
    setActive(-1);
  };

  input.addEventListener('focus', () => {
    load();
    if (input.value.trim()) run();
  });
  input.addEventListener('input', run);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (list.hidden || !options.length) return;
      e.preventDefault();
      // Wraps around: down from the last goes to the first, up from the first (or none) to the last.
      const n = options.length;
      setActive(e.key === 'ArrowDown' ? (active + 1) % n : active <= 0 ? n - 1 : active - 1);
    } else if (e.key === 'Enter' && active >= 0) {
      e.preventDefault();
      options[active].click();
    } else if (e.key === 'Escape') {
      if (!list.hidden) open(false);
      else input.value = '';
    }
  });
  document.addEventListener('click', (e) => {
    if (!box.contains(e.target as Node)) open(false);
  });
  // "/" focuses the search, unless the reader is typing somewhere already.
  document.addEventListener('keydown', (e) => {
    const t = e.target as HTMLElement;
    if (e.key === '/' && !e.metaKey && !e.ctrlKey && !t.closest('input, textarea, select, [contenteditable]')) {
      e.preventDefault();
      input.focus();
    }
  });
}
