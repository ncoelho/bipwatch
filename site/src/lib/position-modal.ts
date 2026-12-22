/**
 * The positions map on a BIP's Overview: a mark per claim, and a tap opens
 * that claim in a modal. Each claim's detail is server-rendered once, in a
 * disclosure that pages without JavaScript show as a list; this hides the
 * list and copies the detail into the dialog instead.
 *
 * Old links keep working: the map's section has id="positions", so the frame
 * opens the Overview for #positions, and here
 *   #positions?item=<id>   opens that claim
 *   #positions?lane=<key>  opens that lane (consensus layer)
 *   #<claim id>            opens that claim, if the map holds it
 *
 * Markup: [data-posmap] wraps marks with data-item=<id>, details with
 * data-detail=<id>, and one <dialog>. Optional [data-lane] rows open on a tap
 * of their [data-lane-toggle] label or the empty part of their
 * [data-lane-track]: the lane gets .open (taller, marks spread out) and its
 * container .focus (the other lanes shrink). A second tap closes it.
 *
 * With a claim open, the left and right arrow keys open the previous and next.
 */

export function initPositionMap(root: HTMLElement) {
  const marks = [...root.querySelectorAll<HTMLElement>('[data-item]')];
  const details = new Map([...root.querySelectorAll<HTMLElement>('[data-detail]')].map((d) => [d.dataset.detail!, d]));
  const lanes = [...root.querySelectorAll<HTMLElement>('[data-lane]')];
  const dialog = root.querySelector<HTMLDialogElement>('dialog');
  const body = dialog?.querySelector<HTMLElement>('[data-body]');
  if (!dialog || !body || typeof dialog.showModal !== 'function') return;
  root.classList.add('js');
  let last: HTMLElement | null = null;

  const openLane = (key: string) => {
    for (const l of lanes) {
      const on = !!key && l.dataset.lane === key;
      l.classList.toggle('open', on);
      l.querySelector('[data-lane-toggle]')?.setAttribute('aria-expanded', String(on));
    }
    for (const c of new Set(lanes.map((l) => l.parentElement))) c?.classList.toggle('focus', !!key);
    // A zoomed lane opens on its busiest stretch: the view-wide window with
    // the most marks (latest first on a tie), once the transitions are done.
    const view = lanes.find((l) => l.classList.contains('open'))?.querySelector<HTMLElement>('[data-lane-view]');
    if (view)
      setTimeout(() => {
        const xs = [...view.querySelectorAll<HTMLElement>('[data-item]')].map((m) => m.offsetLeft).sort((a, b) => a - b);
        const w = view.clientWidth - 48;
        let best = 0, bestN = -1;
        for (let i = 0, j = 0; i < xs.length; i++) {
          while (xs[j] < xs[i] - w) j++;
          if (i - j + 1 >= bestN) { bestN = i - j + 1; best = xs[i] - w; }
        }
        view.scrollLeft = Math.max(0, best);
      }, 300);
  };
  const toggleLane = (l: HTMLElement) => {
    const key = l.classList.contains('open') ? '' : l.dataset.lane!;
    history.replaceState(null, '', key ? `#positions?lane=${encodeURIComponent(key)}` : '#positions');
    openLane(key);
  };
  for (const l of lanes) {
    l.querySelector('[data-lane-toggle]')?.addEventListener('click', () => toggleLane(l));
    const track = l.querySelector<HTMLElement>('[data-lane-track]');
    // Only the empty part of the track: a mark opens its claim instead.
    track?.addEventListener('click', (e) => {
      if (e.target === track) toggleLane(l);
    });
  }

  const mark = (item: string) => {
    for (const m of marks) {
      const on = m.dataset.item === item;
      m.classList.toggle('on', on);
      m.setAttribute('aria-pressed', String(on));
    }
  };
  const open = (item: string, from?: HTMLElement) => {
    const d = details.get(item);
    if (!d) return false;
    body.innerHTML = d.innerHTML;
    dialog.setAttribute('aria-label', d.dataset.label ?? 'Position');
    mark(item);
    last = from ?? marks.find((m) => m.dataset.item === item) ?? null;
    if (!dialog.open) dialog.showModal();
    return true;
  };

  for (const m of marks)
    m.addEventListener('click', (e) => {
      e.preventDefault();
      history.replaceState(null, '', `#positions?item=${encodeURIComponent(m.dataset.item!)}`);
      open(m.dataset.item!, m);
    });
  // Left and right arrows step through the marks, round the ends: lane by lane
  // from left to right (--x is a mark's place in its lane), else in page order.
  const lane = (m: HTMLElement) => lanes.findIndex((l) => l.contains(m));
  const x = (m: HTMLElement) => parseFloat(m.style.getPropertyValue('--x')) || 0;
  const steps = marks.filter((m) => details.has(m.dataset.item!)).sort((a, b) => lane(a) - lane(b) || x(a) - x(b));
  dialog.addEventListener('keydown', (e) => {
    const by = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!by || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || !steps.length) return;
    const at = steps.findIndex((m) => m.classList.contains('on'));
    if (at < 0) return;
    e.preventDefault();
    const next = steps[(at + by + steps.length) % steps.length]!;
    const item = next.dataset.item!;
    // The focused link goes away with the old text: keep focus in the dialog.
    if (body.contains(document.activeElement)) dialog.querySelector<HTMLElement>('button')?.focus();
    history.replaceState(null, '', `#positions?item=${encodeURIComponent(item)}`);
    open(item, next);
    dialog.scrollTop = 0;
  });
  dialog.addEventListener('close', () => {
    mark('');
    if (location.hash.startsWith('#positions?item=')) {
      const lane = lanes.find((l) => l.classList.contains('open'))?.dataset.lane;
      history.replaceState(null, '', lane ? `#positions?lane=${encodeURIComponent(lane)}` : '#positions');
    }
    last?.focus();
  });
  // A click on the backdrop (the dialog element itself, outside its card) closes it.
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });

  const fromHash = () => {
    const raw = decodeURIComponent(location.hash.slice(1));
    const [tab, query = ''] = raw.split('?');
    const q = new URLSearchParams(query);
    const lane = tab === 'positions' ? q.get('lane') ?? '' : '';
    if (lane || tab !== 'positions' || !q.get('item')) openLane(lane);
    const item = tab === 'positions' ? q.get('item') ?? '' : details.has(tab) ? tab : '';
    if (item && open(item)) return;
    if (dialog.open) dialog.close();
    if (lane || tab === 'positions') root.scrollIntoView({ block: 'start' });
  };
  window.addEventListener('hashchange', fromHash);
  fromHash();
}

export function initPositionMaps() {
  for (const root of document.querySelectorAll<HTMLElement>('[data-posmap]')) initPositionMap(root);
}
