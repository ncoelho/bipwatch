/**
 * The Consensus tab's island: focus on one group (map and verdict rows),
 * and the selected dot or person (selection card, timeline card, trail of
 * earlier stances). The tab renders complete without it; this keeps the
 * state in the query string:
 *
 *   /bip/54/?focus=miners&who=Antoine%20Poinsot#consensus
 */
type Kind = 'ack' | 'conditional' | 'nack' | 'silent';
interface Sel { group: string; name: string; label: string; kind: Kind; v?: string; stale?: boolean; text: string; evidence: string; link?: { href: string; label: string }; sample: boolean }
interface P { ini: string; name: string; role: string; label: string; kind: Kind; v: string; stale: boolean; text: string; quote?: string; src: string; url: string; path: { lane: Kind; date: string }[]; sample: boolean }

const CLS: Record<Kind, string> = { ack: 'k-ack', conditional: 'k-cond', nack: 'k-nack', silent: 'k-silent' };
const LANE: Record<string, string> = { ack: 'ACK', conditional: 'Conditional', nack: 'NACK' };
const FOCI = ['miners', 'econ', 'signed', 'sentiment'];
const month = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });

export function initConsensusTab() {
  const root = document.querySelector<HTMLElement>('[data-ctab]');
  if (!root) return;
  const data = JSON.parse(document.getElementById('ctab-data')?.textContent ?? '{}') as { sel: Record<string, Sel>; person: Record<string, P> };
  const map = root.querySelector<HTMLElement>('.map')!;
  const focusBtns = [...root.querySelectorAll<HTMLButtonElement>('[data-focus-btn]')];
  const dots = [...root.querySelectorAll<HTMLButtonElement>('[data-dot]')];
  const faces = [...root.querySelectorAll<HTMLButtonElement>('[data-face]')];
  const trails = [...root.querySelectorAll<HTMLElement>('[data-trail]')];
  const quiet = [...root.querySelectorAll<HTMLButtonElement>('[data-dot-ref]')];
  const card = root.querySelector<HTMLElement>('[data-sel-card]');
  const pcard = root.querySelector<HTMLElement>('[data-person-card]');
  const f = (k: string) => card?.querySelector<HTMLElement>(`[data-f="${k}"]`);
  const p = (k: string) => pcard?.querySelector<HTMLElement>(`[data-p="${k}"]`);

  const q = new URLSearchParams(location.search);
  const st = {
    focus: FOCI.includes(q.get('focus') ?? '') ? q.get('focus')! : '',
    who: data.sel[q.get('who') ?? ''] ? q.get('who')! : root.dataset.defaultWho ?? '',
    person: '',
  };
  st.person = data.person[st.who] ? st.who : Object.keys(data.person).find((n) => n === root.dataset.defaultWho) ?? '';

  const write = () => {
    const u = new URLSearchParams(location.search);
    st.focus ? u.set('focus', st.focus) : u.delete('focus');
    st.who && st.who !== root.dataset.defaultWho ? u.set('who', st.who) : u.delete('who');
    const s = u.toString();
    history.replaceState(null, '', `${location.pathname}${s ? `?${s}` : ''}${location.hash}`);
  };

  const render = () => {
    map.dataset.focus = st.focus;
    for (const b of focusBtns) b.setAttribute('aria-pressed', String(b.dataset.focusBtn === st.focus));
    for (const d of dots) d.setAttribute('aria-pressed', String(d.dataset.dot === st.who));
    const s = data.sel[st.who];
    if (s && card) {
      f('group')!.textContent = s.group;
      f('sample')!.hidden = !s.sample;
      f('name')!.textContent = s.name;
      const label = f('label')!;
      label.textContent = s.label;
      label.className = `chip ${CLS[s.kind]}`;
      const v = f('v')!;
      v.hidden = !s.v;
      v.textContent = s.v ?? '';
      v.className = `chip ver${s.stale ? ' stale' : ''}`;
      f('text')!.textContent = s.text;
      f('evidence')!.textContent = s.evidence;
      const link = f('link') as HTMLAnchorElement;
      link.hidden = !s.link;
      if (s.link) { link.href = s.link.href; link.textContent = s.link.label; }
    }
    const who = data.person[st.person];
    for (const fc of faces) fc.setAttribute('aria-pressed', String(fc.dataset.face === st.person));
    for (const t of trails) t.hidden = t.dataset.trail !== st.person;
    if (who && pcard) {
      const av = p('ini')!;
      av.textContent = who.ini;
      av.className = `av ${CLS[who.kind]}`;
      p('name')!.textContent = who.name;
      p('role')!.textContent = who.role;
      const label = p('label')!;
      label.textContent = who.label;
      label.className = `chip ${CLS[who.kind]}`;
      const v = p('v')!;
      v.textContent = who.v;
      v.className = `chip ver${who.stale ? ' stale' : ''}`;
      p('text')!.textContent = who.text;
      p('quote')!.hidden = !who.quote;
      p('q')!.textContent = who.quote ? `“${who.quote}”` : '';
      p('src')!.textContent = who.src;
      p('pathbox')!.hidden = who.path.length < 2;
      const box = p('path')!;
      box.replaceChildren(...who.path.map((x, i) => {
        const el = document.createElement('span');
        el.className = `chip ${CLS[x.lane]}`;
        el.textContent = `${i ? '→ ' : ''}${LANE[x.lane]} from ${month(x.date)}`;
        return el;
      }));
      (p('url') as HTMLAnchorElement).href = who.url;
    }
    write();
  };

  const pick = (id: string) => {
    st.who = id;
    if (data.person[id]) st.person = id;
    render();
  };
  for (const b of focusBtns) b.addEventListener('click', () => { st.focus = st.focus === b.dataset.focusBtn ? '' : b.dataset.focusBtn!; render(); });
  for (const d of dots) d.addEventListener('click', () => pick(d.dataset.dot!));
  for (const fc of faces) fc.addEventListener('click', () => pick(fc.dataset.face!));
  for (const c of quiet) c.addEventListener('click', () => pick(c.dataset.dotRef!));
  render();
}
