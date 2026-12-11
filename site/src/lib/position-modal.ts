/**
 * The positions map on a BIP's Overview: a mark per claim, and a tap opens
 * that claim in a modal. Each claim's detail is server-rendered once, in a
 * disclosure that pages without JavaScript show as a list; this hides the
 * list and copies the detail into the dialog instead.
 *
 * Old links keep working: the map's section has id="positions", so the frame
 * opens the Overview for #positions, and here
 *   #positions?item=<id>   opens that claim
 *   #positions?lane=<key>  dims the other lanes (consensus layer)
 *   #<claim id>            opens that claim, if the map holds it
 *
 * Markup: [data-posmap] wraps marks with data-item=<id> (and optional
 * [data-lane] rows), details with data-detail=<id>, and one <dialog>.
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
  dialog.addEventListener('close', () => {
    mark('');
    if (location.hash.startsWith('#positions?item=')) history.replaceState(null, '', '#positions');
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
    for (const l of lanes) l.classList.toggle('dim', !!lane && l.dataset.lane !== lane);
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
