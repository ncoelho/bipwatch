/**
 * Filtering, selection and URL state for the "What it needs" and Positions
 * explorers (page templates spec). The pages are complete without it; this
 * only hides what a filter excludes, shows the selected item in the side
 * panel, and mirrors the state in the hash so every view can be shared:
 *
 *   #needs?tier=important&dim=technical_maturity&area=design&piece=BIP%20375&kind=task&item=<id>&done=1
 *
 * tier is the priority group (lib/triage.ts); without it the list opens on the
 * first group that has items, and tier=all shows every group.
 *   #positions?item=<id>
 *
 * A bare claim id (#task-…), as evidence links and old anchors use, selects
 * that claim in whichever explorer holds it. The frame's tab script picks the
 * tab from the same hash.
 */

type WorkState = { tier: string; dim: string; area: string; piece: string; kind: string; item: string; done: boolean };

const $$ = <T extends Element = HTMLElement>(root: ParentNode, sel: string) => [...root.querySelectorAll<T>(sel)] as T[];

function parseHash(): { tab: string; params: URLSearchParams } {
  const raw = decodeURIComponent(location.hash.slice(1));
  const q = raw.indexOf('?');
  return q < 0 ? { tab: raw, params: new URLSearchParams() } : { tab: raw.slice(0, q), params: new URLSearchParams(raw.slice(q + 1)) };
}

function writeHash(tab: string, params: Record<string, string | boolean | undefined>) {
  const q = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== '' && v !== false)
    .map(([k, v]) => `${k}=${v === true ? '1' : encodeURIComponent(String(v))}`)
    .join('&');
  history.replaceState(null, '', `#${tab}${q ? `?${q}` : ''}`);
}

function showInPanel(panel: HTMLElement, row: HTMLElement | undefined) {
  const detail = row?.querySelector<HTMLElement>('.detail');
  if (!detail) {
    panel.hidden = true;
    return;
  }
  panel.innerHTML = detail.outerHTML;
  panel.hidden = false;
}

function workExplorer(root: HTMLElement) {
  const cardsRoot = document.getElementById('needs-cards');
  const cards = cardsRoot ? $$<HTMLElement>(cardsRoot, '[data-card]') : [];
  const rows = $$<HTMLElement>(root, '[data-row]');
  const panel = root.querySelector<HTMLElement>('[data-panel]')!;
  const count = root.querySelector<HTMLElement>('[data-count]');
  const doneBtn = root.querySelector<HTMLButtonElement>('[data-done]');
  const clear = root.querySelector<HTMLButtonElement>('[data-clear]')!;
  const nothing = root.querySelector<HTMLElement>('[data-nothing]')!;
  const list = root.querySelector<HTMLElement>('[data-list]');
  const areaSelect = root.querySelector<HTMLSelectElement>('[data-area-select]');
  const optionName = (o: HTMLOptionElement) => o.textContent!.replace(/ · \d+ open$/, '');
  const areaOptions = areaSelect ? [...areaSelect.options].map((o) => ({ o, name: optionName(o) })) : [];
  const pieceSelect = root.querySelector<HTMLSelectElement>('[data-piece-select]');
  const pieceOptions = pieceSelect ? [...pieceSelect.options].map((o) => ({ o, name: optionName(o) })) : [];
  const kindBtns = $$<HTMLButtonElement>(root, '[data-kind-filter]');
  const tierBtns = $$<HTMLButtonElement>(root, '[data-tier-filter]');
  const firstTier = root.querySelector<HTMLElement>('[data-first-tier]')?.dataset.firstTier ?? 'all';
  const st: WorkState = { tier: firstTier, dim: '', area: '', piece: '', kind: '', item: '', done: false };

  // A row stands for its own item and, for a topic, the items folded into it.
  const rowOf = (id: string) => (id ? rows.find((r) => r.id === id || (r.dataset.members ?? '').split(' ').includes(id)) : undefined);
  const cardOf = (dim: string) => cards.find((c) => c.dataset.card === dim);
  // Addressed items have no group; they show whenever "Show addressed" is on.
  const inTier = (r: HTMLElement) => st.tier === 'all' || r.dataset.open === '0' || r.dataset.tier === st.tier;
  type Dim = 'tier' | 'area' | 'piece' | 'kind';
  // Every filter but the one named in skip, so each control can count its own options.
  const matches = (r: HTMLElement, skip?: Dim) => {
    if (skip !== 'tier' && !inTier(r)) return false;
    if (skip !== 'area' && st.area && r.dataset.area !== st.area) return false;
    if (skip !== 'piece' && st.piece && r.dataset.piece !== st.piece) return false;
    if (skip !== 'kind' && st.kind && r.dataset.kind !== st.kind) return false;
    if (st.dim) {
      const c = cardOf(st.dim);
      const areas = (c?.dataset.areas ?? '').split(' ').filter(Boolean);
      const ev = (c?.dataset.evidence ?? '').split(' ');
      if (!areas.includes(r.dataset.area ?? '') && !ev.includes(r.id)) return false;
    }
    return true;
  };

  // Fade the list's top or bottom edge while there is more to scroll that way.
  const fades = () => {
    if (!list) return;
    list.classList.toggle('fade-top', list.scrollTop > 1);
    list.classList.toggle('fade-bottom', list.scrollTop + list.clientHeight < list.scrollHeight - 1);
  };
  list?.addEventListener('scroll', fades, { passive: true });
  if (list) new ResizeObserver(fades).observe(list);
  const openCount = (skip: Dim, test: (r: HTMLElement) => boolean) => rows.filter((r) => r.dataset.open === '1' && matches(r, skip) && test(r)).length;

  const render = (scroll = false) => {
    const visible = rows.filter((r) => matches(r) && (st.done || r.dataset.open === '1'));
    // A selected item stays visible even when a filter would hide it.
    const sel = rowOf(st.item) ?? visible[0];
    for (const r of rows) {
      r.hidden = !(visible.includes(r) || r === sel);
      r.classList.toggle('sel', r === sel);
    }
    showInPanel(panel, sel);
    const nOpen = visible.filter((r) => r.dataset.open === '1').length;
    const nDone = visible.length - nOpen;
    if (count) count.textContent = `${nOpen} open${st.done && nDone ? ` · ${nDone} addressed` : ''}`;
    if (doneBtn) {
      doneBtn.setAttribute('aria-pressed', String(st.done));
      doneBtn.querySelector('[data-done-label]')!.textContent = st.done ? 'Hide addressed' : `Show ${rows.filter((r) => r.dataset.open === '0' && matches(r)).length} addressed`;
    }
    nothing.hidden = visible.length > 0;
    for (const { o, name } of areaOptions) o.textContent = `${name} · ${openCount('area', (r) => !o.value || r.dataset.area === o.value)} open`;
    if (areaSelect) {
      areaSelect.value = st.area;
      areaSelect.classList.toggle('on', !!st.area);
    }
    for (const b of tierBtns) {
      const key = b.dataset.tierFilter!;
      b.setAttribute('aria-pressed', String(key === st.tier));
      b.querySelector('[data-tier-count]')!.textContent = String(openCount('tier', (r) => key === 'all' || r.dataset.tier === key));
    }
    for (const b of kindBtns) {
      const key = b.dataset.kindFilter!;
      b.setAttribute('aria-pressed', String(key === st.kind));
      const c = b.querySelector('[data-kind-count]');
      if (c) c.textContent = String(openCount('kind', (r) => !key || r.dataset.kind === key));
    }
    for (const { o, name } of pieceOptions) o.textContent = `${name} · ${openCount('piece', (r) => !o.value || r.dataset.piece === o.value)} open`;
    if (pieceSelect) {
      pieceSelect.value = st.piece;
      pieceSelect.classList.toggle('on', !!st.piece);
    }
    for (const c of cards) {
      const on = c.dataset.card === st.dim;
      c.classList.toggle('on', on);
      c.querySelector('[data-dim]')?.setAttribute('aria-pressed', String(on));
    }
    const parts = [st.dim && cardOf(st.dim)?.dataset.label, st.piece, st.kind && kindBtns.find((b) => b.dataset.kindFilter === st.kind)?.dataset.label, st.area && areaOptions.find((x) => x.o.value === st.area)?.name].filter(Boolean);
    clear.hidden = !parts.length;
    clear.textContent = `${parts.join(' · ')} · Show all ✕`;
    if (scroll && sel) sel.scrollIntoView({ block: 'nearest' });
    fades();
  };

  const commit = () => {
    writeHash('needs', { tier: st.tier === firstTier ? '' : st.tier, dim: st.dim, area: st.area, piece: st.piece, kind: st.kind, item: st.item, done: st.done });
    render();
  };

  for (const c of cards) {
    c.querySelector('[data-dim]')?.addEventListener('click', () => {
      st.dim = st.dim === c.dataset.card ? '' : c.dataset.card!;
      st.item = '';
      commit();
    });
  }
  // Type of work and piece combine.
  areaSelect?.addEventListener('change', () => {
    st.area = areaSelect.value;
    st.item = '';
    commit();
  });
  for (const b of tierBtns)
    b.addEventListener('click', () => {
      st.tier = b.dataset.tierFilter!;
      st.item = '';
      commit();
    });
  for (const b of kindBtns)
    b.addEventListener('click', () => {
      st.kind = b.dataset.kindFilter!;
      st.item = '';
      commit();
    });
  pieceSelect?.addEventListener('change', () => {
    st.piece = pieceSelect.value;
    st.item = '';
    commit();
  });
  for (const r of rows) {
    r.querySelector('[data-select]')?.addEventListener('click', () => {
      st.item = r.id;
      commit();
    });
  }
  const toggleDone = () => {
    st.done = !st.done;
    commit();
  };
  doneBtn?.addEventListener('click', toggleDone);
  root.querySelector('[data-done-inline]')?.addEventListener('click', toggleDone);
  clear.addEventListener('click', () => {
    st.dim = st.area = st.piece = st.kind = st.item = '';
    commit();
  });

  return {
    has: (id: string) => !!rowOf(id),
    fromHash(tab: string, p: URLSearchParams) {
      if (tab === 'needs') {
        st.tier = p.get('tier') ?? firstTier;
        st.dim = p.get('dim') ?? '';
        st.area = p.get('area') ?? '';
        st.piece = p.get('piece') ?? '';
        st.kind = p.get('kind') ?? '';
        st.item = p.get('item') ?? '';
        st.done = p.get('done') === '1';
        // An area or piece this BIP has no item in would empty the list: drop it.
        if (st.area && areaSelect && !areaOptions.some((x) => x.o.value === st.area)) st.area = '';
        if (st.piece && pieceSelect && !pieceOptions.some((x) => x.o.value === st.piece)) st.piece = '';
      } else if (rowOf(tab)) {
        st.item = tab;
      }
      const it = rowOf(st.item);
      // An item folded into a topic selects the topic's row.
      if (it) st.item = it.id;
      if (it && it.dataset.open === '0') st.done = true;
      // A linked item opens in its own group.
      if (it && it.dataset.open === '1' && st.tier !== 'all' && it.dataset.tier !== st.tier) st.tier = it.dataset.tier!;
      render(!!st.item);
    },
  };
}

function positionsExplorer(root: HTMLElement) {
  const rows = $$<HTMLElement>(root, '[data-row]');
  const dots = $$<HTMLElement>(root, '.dot');
  const panel = root.querySelector<HTMLElement>('[data-panel]')!;
  let item = '';
  const render = (scroll = false) => {
    const sel = rows.find((r) => r.id === item) ?? rows[0];
    for (const r of rows) r.classList.toggle('sel', r === sel);
    for (const d of dots) {
      const on = d.dataset.select === sel?.id;
      d.classList.toggle('on', on);
      d.setAttribute('aria-pressed', String(on));
    }
    showInPanel(panel, sel);
    if (scroll && sel) sel.scrollIntoView({ block: 'nearest' });
  };
  for (const el of $$<HTMLElement>(root, '[data-select]')) {
    el.addEventListener('click', () => {
      item = el.dataset.select!;
      writeHash('positions', { item });
      render();
    });
  }
  return {
    has: (id: string) => rows.some((r) => r.id === id),
    fromHash(tab: string, p: URLSearchParams) {
      if (tab === 'positions') item = p.get('item') ?? '';
      else if (rows.some((r) => r.id === tab)) item = tab;
      render(!!item);
    },
  };
}

export function initExplorers() {
  const work = document.querySelector<HTMLElement>('[data-explorer="work"]');
  const pos = document.querySelector<HTMLElement>('[data-explorer="positions"]');
  if (!work && !pos) return;
  document.documentElement.classList.add('js-explore');
  const w = work ? workExplorer(work) : null;
  const p = pos ? positionsExplorer(pos) : null;
  const sync = () => {
    const { tab, params } = parseHash();
    w?.fromHash(tab, params);
    p?.fromHash(tab, params);
  };
  window.addEventListener('hashchange', sync);
  sync();
}
