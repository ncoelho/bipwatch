/**
 * The /consensus/ page's one island: the lens (BIP 54 coinbase rule or
 * version bits), the selected block, the selected BIP and the untracked rows
 * toggle. The page is complete without it; this keeps the state in the
 * query string so it survives a reload:
 *
 *   /consensus/?lens=bits&blk=970975&bip=360
 */
interface Blk { h: number; pool: string; ok: boolean; lockOk: boolean; locktime: number; seqFinal: boolean; tag: string | null; version: string }

export function initConsensus() {
  const root = document.querySelector<HTMLElement>('[data-consensus]');
  if (!root) return;
  const chain = root.querySelector<HTMLElement>('[data-lens]')!;
  const lensBtns = [...root.querySelectorAll<HTMLButtonElement>('[data-lens-btn]')];
  const blkBtns = [...root.querySelectorAll<HTMLButtonElement>('[data-blk]')];
  const rows = [...root.querySelectorAll<HTMLButtonElement>('[data-pick-bip]')];
  const details = [...root.querySelectorAll<HTMLElement>('[data-detail]')];
  const more = root.querySelector<HTMLButtonElement>('[data-more]');
  const moreRows = [...root.querySelectorAll<HTMLElement>('[data-more-row]')];
  const card = root.querySelector<HTMLElement>('[data-blk-card]')!;
  // The right column: BIP 54, or the selected block in its place.
  const side = root.querySelector<HTMLElement>('[data-side]')!;
  const close = root.querySelector<HTMLButtonElement>('[data-blk-close]');
  const data: Blk[] = JSON.parse(document.getElementById('blk-data')?.textContent ?? '[]');
  const fmt = new Intl.NumberFormat('en-US');
  const f = (k: string) => card.querySelector<HTMLElement>(`[data-f="${k}"]`)!;

  const q = new URLSearchParams(location.search);
  const st = {
    lens: q.get('lens') === 'bits' ? 'bits' : 'bip54',
    // No block is selected until someone picks one.
    blk: Number(q.get('blk')) || 0,
    bip: Number(q.get('bip')) || Number(rows.find((r) => r.getAttribute('aria-pressed') === 'true')?.dataset.pickBip) || 0,
  };
  if (!data.some((b) => b.h === st.blk)) st.blk = 0;
  if (!rows.some((r) => Number(r.dataset.pickBip) === st.bip)) st.bip = Number(rows[0]?.dataset.pickBip ?? 0);

  const write = () => {
    const p = new URLSearchParams(location.search);
    st.lens === 'bits' ? p.set('lens', 'bits') : p.delete('lens');
    st.blk ? p.set('blk', String(st.blk)) : p.delete('blk');
    st.bip && st.bip !== Number(rows[0]?.dataset.pickBip) ? p.set('bip', String(st.bip)) : p.delete('bip');
    const s = p.toString();
    history.replaceState(null, '', `${location.pathname}${s ? `?${s}` : ''}${location.hash}`);
  };

  const render = () => {
    chain.dataset.lens = st.lens;
    for (const b of lensBtns) b.setAttribute('aria-pressed', String(b.dataset.lensBtn === st.lens));
    for (const b of blkBtns) b.setAttribute('aria-pressed', String(Number(b.dataset.blk) === st.blk));
    const b = data.find((x) => x.h === st.blk);
    side.dataset.side = b ? 'blk' : 'bip';
    if (b) {
      f('title').textContent = `Block ${fmt.format(b.h)} · ${b.pool}`;
      const v = f('verdict');
      if (st.lens === 'bits') {
        v.textContent = 'No signal';
        v.className = 'chip';
      } else {
        v.textContent = b.ok ? 'Valid under BIP 54' : 'Would fail under BIP 54';
        v.className = `chip ${b.ok ? 'ok' : 'bad'}`;
      }
      f('lock').textContent = fmt.format(b.locktime);
      f('lockNote').textContent = b.lockOk ? 'Height minus one: passes' : 'Not height minus one: fails';
      f('seq').textContent = b.seqFinal ? '0xffffffff' : 'not final';
      f('seqNote').textContent = b.seqFinal ? 'Final: fails' : 'Not final: passes';
      f('tag').textContent = b.tag ?? 'none';
      f('version').textContent = b.version;
    }
    for (const r of rows) r.setAttribute('aria-pressed', String(Number(r.dataset.pickBip) === st.bip));
    for (const d of details) d.hidden = Number(d.dataset.detail) !== st.bip;
    // A selected untracked row stays visible.
    const picked = moreRows.find((r) => Number(r.dataset.pickBip) === st.bip);
    if (picked) picked.hidden = false;
    write();
  };

  for (const b of lensBtns) b.addEventListener('click', () => { st.lens = b.dataset.lensBtn!; render(); });
  // Picking the selected block again, or the close button, shows BIP 54 again.
  for (const b of blkBtns) b.addEventListener('click', () => { st.blk = st.blk === Number(b.dataset.blk) ? 0 : Number(b.dataset.blk); render(); });
  close?.addEventListener('click', () => {
    const was = blkBtns.find((b) => Number(b.dataset.blk) === st.blk);
    st.blk = 0;
    render();
    was?.focus();
  });
  for (const r of rows) r.addEventListener('click', () => { st.bip = Number(r.dataset.pickBip); render(); });
  more?.addEventListener('click', () => {
    const open = more.getAttribute('aria-expanded') !== 'true';
    for (const r of moreRows) r.hidden = !open && Number(r.dataset.pickBip) !== st.bip;
    more.setAttribute('aria-expanded', String(open));
    more.querySelector('[data-more-label]')!.textContent = open ? 'Show fewer' : `Show ${moreRows.length} more open soft forks not tracked yet`;
  });
  render();

  // The strip scrolls sideways: open it at the right end, so the next block
  // shows, unless the query string picked an older block that would be off screen.
  const wrap = root.querySelector<HTMLElement>('.stripwrap');
  if (wrap) {
    wrap.scrollLeft = wrap.scrollWidth;
    const picked = blkBtns.find((b) => Number(b.dataset.blk) === st.blk);
    if (picked && picked.getBoundingClientRect().left < wrap.getBoundingClientRect().left) {
      wrap.scrollLeft += picked.getBoundingClientRect().left - wrap.getBoundingClientRect().left - 16;
    }
  }
}
