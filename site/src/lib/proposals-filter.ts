/**
 * The /proposals/ table of every BIP. The page is complete without this: all
 * rows are rendered. The script shows the filters (text, status, layer,
 * tracked only), hides the rows that do not match, keeps each filter's counts
 * true to the other filters, and mirrors the state in the query string:
 *
 *   /proposals/?q=taproot&status=Deployed&layer=Applications&tracked=1
 */

interface State { q: string; status: string; layer: string; tracked: boolean }

export function initProposals() {
  const root = document.querySelector<HTMLElement>('[data-all]');
  if (!root) return;
  const filters = root.querySelector<HTMLElement>('[data-filters]')!;
  const input = root.querySelector<HTMLInputElement>('[data-q]')!;
  const layer = root.querySelector<HTMLSelectElement>('[data-layer]')!;
  const statusPills = [...root.querySelectorAll<HTMLButtonElement>('[data-status-pill]')];
  const trackedPill = root.querySelector<HTMLButtonElement>('[data-tracked-pill]')!;
  const shown = root.querySelector<HTMLElement>('[data-shown]')!;
  const none = root.querySelector<HTMLElement>('[data-none]')!;
  const rows = [...root.querySelectorAll<HTMLTableRowElement>('[data-row]')].map((el) => ({
    el,
    status: el.dataset.status!,
    layer: el.dataset.layer!,
    tracked: el.dataset.tracked === '1',
    text: el.dataset.text!,
  }));

  const groups = [...root.querySelectorAll<HTMLElement>('[data-group]')].map((el) => ({
    el,
    rows: [...el.querySelectorAll<HTMLTableRowElement>('[data-row]')],
    count: el.querySelector<HTMLElement>('[data-group-count]')!,
  }));

  const p = new URLSearchParams(location.search);
  const st: State = {
    q: p.get('q') ?? '',
    status: p.get('status') ?? '',
    layer: p.get('layer') ?? '',
    tracked: p.get('tracked') === '1',
  };
  if (!statusPills.some((b) => b.dataset.statusPill === st.status)) st.status = '';
  if (![...layer.options].some((o) => o.value === st.layer)) st.layer = '';
  input.value = st.q;

  type Dim = 'q' | 'status' | 'layer' | 'tracked';
  const words = () => st.q.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (r: (typeof rows)[number], skip?: Dim) => {
    const w = words();
    return (
      (skip === 'q' || w.every((x) => r.text.includes(x))) &&
      (skip === 'status' || !st.status || r.status === st.status) &&
      (skip === 'layer' || !st.layer || r.layer === st.layer) &&
      (skip === 'tracked' || !st.tracked || r.tracked)
    );
  };

  const write = () => {
    const q = new URLSearchParams();
    if (st.q.trim()) q.set('q', st.q.trim());
    if (st.status) q.set('status', st.status);
    if (st.layer) q.set('layer', st.layer);
    if (st.tracked) q.set('tracked', '1');
    const qs = q.toString();
    history.replaceState(null, '', `${location.pathname}${qs ? `?${qs}` : ''}${location.hash}`);
  };

  const render = () => {
    let n = 0;
    for (const r of rows) {
      const on = matches(r);
      r.el.hidden = !on;
      if (on) n++;
    }
    // A group shows while any of its rows does, with the count of those shown.
    for (const g of groups) {
      const visible = g.rows.filter((r) => !r.hidden).length;
      g.el.hidden = visible === 0;
      g.count.textContent = String(visible);
    }
    shown.textContent = n === rows.length ? String(n) : `${n} of ${rows.length}`;
    none.hidden = n > 0;
    for (const b of statusPills) {
      const key = b.dataset.statusPill!;
      b.setAttribute('aria-pressed', String(key === st.status));
      b.querySelector('[data-count]')!.textContent = String(rows.filter((r) => matches(r, 'status') && (!key || r.status === key)).length);
    }
    trackedPill.setAttribute('aria-pressed', String(st.tracked));
    trackedPill.querySelector('[data-count]')!.textContent = String(rows.filter((r) => matches(r, 'tracked') && r.tracked).length);
    layer.value = st.layer;
    layer.classList.toggle('on', !!st.layer);
    write();
  };

  input.addEventListener('input', () => {
    st.q = input.value;
    render();
  });
  layer.addEventListener('change', () => {
    st.layer = layer.value;
    render();
  });
  for (const b of statusPills)
    b.addEventListener('click', () => {
      st.status = b.dataset.statusPill!;
      render();
    });
  trackedPill.addEventListener('click', () => {
    st.tracked = !st.tracked;
    render();
  });
  root.querySelector('[data-reset]')!.addEventListener('click', () => {
    st.q = st.status = st.layer = '';
    st.tracked = false;
    input.value = '';
    render();
    input.focus();
  });

  filters.hidden = false;
  render();
}
