/**
 * The debate playground (components/DebatePlayground.astro): the rules for
 * what happens to each of a coin's spend paths at each moment, the verdict
 * for the coin, and the drawing. The rules read only the debate file: a
 * path's kind (curve, hash, hybrid, rescue, vault), whether it is plain
 * secp256k1, and what the approach's Tripwire does.
 */

export type Kind = 'curve' | 'hash' | 'hybrid' | 'rescue' | 'vault';
export type Tripwire = 'none' | 'all' | 'opt-in' | 'delegated' | 'vault';
export interface PathDef { key: string; name: string; kind: Kind; secp_only?: boolean }
export type Status = 'works' | 'safe' | 'off' | 'exposed' | 'depends' | 'pq' | 'swept' | 'gone' | 'idle';
export type Verdict = 'none' | 'risk' | 'depends' | 'stuck' | 'moved' | 'partial' | 'works' | 'fine';

/**
 * What one path does at one moment. `wired`: the owner opted in to an opt-in
 * Tripwire. `vaulted`: the coin has a vault's presigned rescue, which sweeps
 * the whole coin to SHRINCS when a Tripwire trips.
 */
export function pathStatus(tw: Tripwire, moment: string, p: PathDef, o: { wired?: boolean; vaulted?: boolean } = {}): Status {
  const ecc = p.kind === 'curve' || p.kind === 'hybrid';
  if (moment === 'today') return p.kind === 'vault' ? 'idle' : 'works';
  if (moment === 'tripwire') {
    if (tw === 'vault' && o.vaulted) return p.kind === 'vault' ? 'swept' : 'gone';
    if (p.kind === 'vault') return 'idle';
    if (!ecc) return 'works';
    if (tw === 'all' || (tw === 'opt-in' && o.wired)) return 'off';
    if (tw === 'delegated') return 'pq';
    return 'works';
  }
  // Broken quietly: nobody trips a wire, so nothing switches off.
  if (p.kind === 'vault') return 'idle';
  if (p.kind === 'rescue') return 'depends';
  if (p.secp_only) return 'exposed';
  return 'safe';
}

/** The coin as a whole, from its paths and their statuses. */
export function verdict(sts: Status[], moment: string, paths: PathDef[] = []): Verdict {
  const has = (x: Status) => sts.includes(x);
  const live = sts.filter((x) => x === 'works' || x === 'safe' || x === 'pq');
  if (!sts.length) return 'none';
  if (has('exposed')) return 'risk';
  if (has('swept')) return 'moved';
  if (!live.length && has('depends')) return 'depends';
  if (!live.length) return 'stuck';
  if (has('off')) return paths.length === sts.length && sts.every((x, i) => x === 'off' || paths[i]!.kind === 'hash') ? 'moved' : 'partial';
  return moment === 'broken' ? 'fine' : 'works';
}

const ST: Record<Status, { label: string; line: string; fill: string; stroke: string; bg: string; fg: string }> = {
  works: { label: 'Works', line: '#3FBF9A', fill: '#0F1F1A', stroke: '#3FBF9A', bg: '#0B2019', fg: '#7FDDBF' },
  safe: { label: 'Safe', line: '#3FBF9A', fill: '#0F1F1A', stroke: '#3FBF9A', bg: '#0B2019', fg: '#7FDDBF' },
  pq: { label: 'Needs your PQ key', line: '#3FBF9A', fill: '#0F1F1A', stroke: '#3FBF9A', bg: '#0B2019', fg: '#7FDDBF' },
  swept: { label: 'Swept to SHRINCS', line: '#3FBF9A', fill: '#0F1F1A', stroke: '#3FBF9A', bg: '#0B2019', fg: '#7FDDBF' },
  off: { label: 'Switched off', line: '#3F3F46', fill: '#141417', stroke: '#27272A', bg: '#1C1C20', fg: '#A1A1AA' },
  gone: { label: 'Coin moved away', line: '#3F3F46', fill: '#141417', stroke: '#27272A', bg: '#1C1C20', fg: '#A1A1AA' },
  idle: { label: 'Waiting', line: '#3F3F46', fill: '#141417', stroke: '#3F3F46', bg: '#1C1C20', fg: '#A1A1AA' },
  exposed: { label: 'Attacker can spend', line: '#FF8F45', fill: '#2A1608', stroke: '#FF8F45', bg: '#3A1D0A', fg: '#FFB88A' },
  depends: { label: 'Only after fork 2', line: '#F5D76E', fill: '#1F1C0E', stroke: '#F5D76E', bg: '#2A2410', fg: '#F5D76E' },
};
const V: Record<Verdict, { label: string; bg: string; fg: string; ring: string; state: string }> = {
  none: { label: 'No coin', bg: '#141417', fg: '#8A8A93', ring: '#3F3F46', state: 'No paths' },
  risk: { label: 'At risk', bg: '#3A1D0A', fg: '#FFB88A', ring: '#FF8F45', state: 'At risk' },
  depends: { label: 'Depends', bg: '#2A2410', fg: '#F5D76E', ring: '#F5D76E', state: 'Depends' },
  stuck: { label: 'Stuck', bg: '#1C1C20', fg: '#D4D4D8', ring: '#71717A', state: 'Stuck' },
  moved: { label: 'Via SHRINCS', bg: '#0B2019', fg: '#7FDDBF', ring: '#3FBF9A', state: 'Moves via SHRINCS' },
  partial: { label: 'Some paths off', bg: '#0B2019', fg: '#7FDDBF', ring: '#3FBF9A', state: 'Some paths off' },
  works: { label: 'Works', bg: '#0B2019', fg: '#7FDDBF', ring: '#3FBF9A', state: 'Works' },
  fine: { label: 'Safe', bg: '#0B2019', fg: '#7FDDBF', ring: '#3FBF9A', state: 'Safe' },
};

const CURVE = 'M3 19c3 0 5-3 6-7s3-8 12-9';
const ICONS: Record<string, [string, string, number]> = {
  secp: [CURVE, '', 1.6],
  p521: [CURVE, '', 3],
  'p521-secp': [CURVE, 'M8 21c3 0 5-3 6-7s3-7 8-8', 2.6],
  decaf448: ['M3 12c3-7 15-7 18 0c-3 7-15 7-18 0z', '', 2],
  'secp-shrincs': [CURVE, 'M15 15h5v5h-5zM17.5 12v3', 1.6],
  shrincs: ['M12 6v4M12 10l-6 5M12 10l6 5', 'M10 2.5h4v3.5h-4zM4 15h4v4.5H4zM16 15h4v4.5h-4z', 1.6],
  rescue: [CURVE, 'M15 15h6v6h-6zM18 13v2', 1.6],
  vault: ['M5 11h14v10H5zM8 11V7.5a4 4 0 0 1 8 0V11', 'M12 15v2.5', 1.6],
};
const KIND_ICON: Record<Kind, string> = { curve: 'secp', hash: 'shrincs', hybrid: 'secp-shrincs', rescue: 'rescue', vault: 'vault' };
const icon = (p: PathDef) => ICONS[p.key] ?? ICONS[KIND_ICON[p.kind]]!;
const I = {
  check: 'M5 12.5l4.5 4.5L19 7', shield: 'M12 3l7.5 3v5.5c0 4.6-3.2 7.8-7.5 9.5-4.3-1.7-7.5-4.9-7.5-9.5V6zM8.5 12l2.5 2.5 4.5-5',
  alert: 'M12 3.5l9.5 16.5h-19zM12 10v4.5M12 17.5v.3', clock: 'M12 3.5a8.5 8.5 0 1 0 .01 0M12 7.5V12l3 2.5', x: 'M6.5 6.5l11 11M17.5 6.5l-11 11', dash: 'M6 12h12',
};
const MOMENT_ICON: Record<string, [string, string]> = {
  today: ['M12 8a4 4 0 1 0 .01 0M12 2v2M12 20v2M2 12h2M20 12h2', '#7FDDBF'],
  tripwire: ['M3 9l7 2M14 11l7-2M12 4v3M12 15v3', '#F5D76E'],
  broken: ['M3 19c3 0 5-3 6-7s3-8 12-9M10 6l3 4-2 2 3 4', '#FFB88A'],
};
const tint = (c: string) => (c === '#7FDDBF' ? '#0B2019' : c === '#FFB88A' ? '#3A1D0A' : c === '#F5D76E' ? '#2A2410' : '#1C1C20');

interface Approach {
  id: string; name: string; byline: string; url: string; position: string;
  pg: { paths: string[]; blocked?: Record<string, string>; tripwire: Tripwire };
  stages: Record<string, { text: string; quote: { text: string; by: string; url: string } | null }>;
}
interface Data {
  paths: PathDef[];
  moments: { key: string; label: string; text: string }[];
  approaches: Approach[];
  zones: { key: string; label: string; t: number | null }[];
  start: string;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const svgIcon = (d1: string, d2: string, w: number) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d1}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>${d2 ? `<path d="${d2}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>` : ''}</svg>`;
/** A colour on the debate's spectrum, as on the page; asides are grey. */
const zoneColor = (t: number | null) => (t === null ? '#A1A1AA' : `color-mix(in srgb, #59C3F0 ${Math.round((1 - t) * 100)}%, #FF8A5B)`);

/** The coin's paths under an approach: the ones it allows, or all of them when none of the chosen ones is allowed. */
function coinFor(a: Approach, coin: Set<string>, byKey: Map<string, PathDef>): PathDef[] {
  const mine = a.pg.paths.filter((k) => coin.has(k));
  return (mine.length ? mine : a.pg.paths).map((k) => byKey.get(k)!);
}
function evaluate(a: Approach, moment: string, paths: PathDef[], wired: boolean) {
  const vaulted = paths.some((p) => p.kind === 'vault');
  const sts = paths.map((p) => pathStatus(a.pg.tripwire, moment, p, { wired: a.pg.tripwire === 'opt-in' && wired, vaulted }));
  return { sts, v: verdict(sts, moment, paths) };
}

export function mountPlayground(section: HTMLElement) {
  const root = section.querySelector<HTMLElement>('[data-pg-root]');
  const raw = section.querySelector('[data-pg-data]')?.textContent;
  if (!root || !raw) return;
  const data = JSON.parse(raw) as Data;
  const byKey = new Map(data.paths.map((p) => [p.key, p]));
  const start = data.approaches.find((a) => a.id === data.start)!;
  const state = { ap: start.id, moment: 'broken', coin: new Set(start.pg.paths), wired: true };
  const zoneOf = (a: Approach) => data.zones.find((z) => z.key === a.position);

  const render = () => {
    const a = data.approaches.find((x) => x.id === state.ap)!;
    const allowed = a.pg.paths;
    const mine = allowed.filter((k) => state.coin.has(k)).map((k) => byKey.get(k)!);
    const { sts, v: vk } = evaluate(a, state.moment, mine, state.wired);
    const v = V[vk];
    const moment = data.moments.find((m) => m.key === state.moment)!;

    const zones = data.zones.map((z) => `
      <div class="zone" style="--zc: ${zoneColor(z.t)}">
        <span class="zl"><i></i>${esc(z.label)}</span>
        <div class="row">${data.approaches.filter((x) => x.position === z.key).map((x) =>
          `<button type="button" class="pb" data-ap="${x.id}" aria-pressed="${x.id === a.id}">${esc(x.name)}</button>`).join('')}</div>
      </div>`).join('');
    const shown = data.paths.filter((p) => allowed.includes(p.key) || a.pg.blocked?.[p.key]);
    const chips = shown.map((p) => {
      const ok = allowed.includes(p.key);
      const on = ok && state.coin.has(p.key);
      const [d1, d2, w] = icon(p);
      return `<button type="button" class="pb path" data-path="${p.key}" aria-pressed="${on}" ${ok ? '' : 'disabled'} title="${esc(ok ? (on ? 'Remove this path' : 'Add this path') : a.pg.blocked![p.key]!)}">${svgIcon(d1, d2, w)}${esc(p.name)}</button>`;
    }).join('');
    const blocked = shown.filter((p) => !allowed.includes(p.key)).map((p) => a.pg.blocked![p.key]!);
    const others = data.approaches.map((x) => {
      const r = V[evaluate(x, state.moment, coinFor(x, state.coin, byKey), state.wired).v];
      return `<button type="button" class="orow" data-ap="${x.id}" aria-current="${x.id === a.id}"><span>${esc(x.name)}</span><span class="chip" style="--vb: ${r.bg}; --vf: ${r.fg}">${r.label}</span></button>`;
    }).join('');
    const moments = data.moments.map((m) => {
      const on = m.key === state.moment;
      const [d, ink] = MOMENT_ICON[m.key] ?? [I.dash, '#D4D4D8'];
      return `<button type="button" class="mb" data-moment="${m.key}" aria-pressed="${on}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}" fill="none" stroke="${on ? '#0A0A0B' : ink}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>${esc(m.label)}</button>`;
    }).join('');

    // The drawing: the coin at the top, a box per path below it.
    const n = mine.length, gap = 172;
    const xs = mine.map((_, i) => 380 + (i - (n - 1) / 2) * gap);
    const boxes = mine.map((p, i) => {
      const k = sts[i]!, st = ST[k], cx = xs[i]!, off = k === 'off' || k === 'idle' || k === 'gone', hot = k === 'exposed';
      const pw = Math.max(70, st.label.length * 7 + 22);
      const [d1, d2, w] = icon(p);
      const ink = off ? '#52525B' : p.kind === 'hash' ? '#7FDDBF' : hot ? '#FFB88A' : '#A9C9FF';
      return `<g opacity="${off ? 0.6 : 1}">
        <path d="M${cx} 176V208" fill="none" stroke="${st.line}" stroke-width="2" stroke-dasharray="${off ? '4 5' : 'none'}"/>
        <rect x="${cx - 75}" y="208" width="150" height="138" rx="16" fill="${st.fill}" stroke="${st.stroke}" stroke-width="${hot ? 2.5 : 1.5}"/>
        <g transform="translate(${cx - 24} 222) scale(2)" color="${ink}">${svgIcon(d1, d2, w / 1.6).replace(/<\/?svg[^>]*>/g, '')}</g>
        <text x="${cx}" y="296" text-anchor="middle" font-size="14" font-weight="600" fill="#F2F2F3" text-decoration="${k === 'off' ? 'line-through' : 'none'}">${esc(p.name)}</text>
        <rect x="${cx - pw / 2}" y="308" width="${pw}" height="24" rx="12" fill="${st.bg}"/>
        <text x="${cx}" y="324.5" text-anchor="middle" font-size="12" font-weight="600" fill="${st.fg}">${st.label}</text>
        ${hot ? `<path d="M${cx + 40} 214l-10 18 8 4-12 20" fill="none" stroke="#FF8F45" stroke-width="2.5" stroke-linejoin="round"/>` : ''}
      </g>`;
    }).join('');
    const bus = n ? `M380 120V176${n > 1 ? `M${xs[0]} 176H${xs[n - 1]}` : ''}` : 'M380 120V150';
    const anyEcc = mine.some((p) => p.kind === 'curve' || p.kind === 'hybrid' || p.kind === 'vault');
    const wire = state.moment === 'tripwire'
      ? (a.pg.tripwire !== 'none' && (a.pg.tripwire !== 'opt-in' || state.wired) && anyEcc
        ? `<path d="M28 152v36M732 152v36" stroke="#52525B" stroke-width="4" stroke-linecap="round"/><path d="M28 160L556 168M604 168L732 160" fill="none" stroke="#F5D76E" stroke-width="3"/><path d="M580 150v-10M568 156l-8-7M592 156l8-7M580 186v10M568 180l-8 7M592 180l8 7" stroke="#F5D76E" stroke-width="2.5" stroke-linecap="round"/><circle cx="580" cy="168" r="7" fill="#2A2410" stroke="#F5D76E" stroke-width="2"/><text x="36" y="148" font-size="12" font-weight="600" fill="#F5D76E">TRIPWIRE TRIPPED</text>`
        : `<text x="36" y="148" font-size="12" font-weight="600" fill="#8A8A93">NO TRIPWIRE HERE · NOTHING CHANGES</text>`)
      : '';
    const attacks = mine.map((_, i) => (sts[i] === 'exposed' ? `<path d="M690 70V190H${xs[i]! + 44}V204" fill="none" stroke="#FF8F45" stroke-width="2" stroke-dasharray="6 5" marker-end="url(#pg-atk)"/>` : '')).join('');
    const attacker = state.moment === 'broken' && n
      ? `${attacks}<circle cx="690" cy="40" r="26" fill="#2A1608" stroke="#FF8F45" stroke-width="2"/><path d="M680 36a10 10 0 0 1 20 0v8h-20z" fill="#FF8F45"/><path d="M676 58c3-8 25-8 28 0" fill="none" stroke="#FF8F45" stroke-width="2.5" stroke-linecap="round"/><text x="642" y="44" text-anchor="end" font-size="12" font-weight="600" fill="#FFB88A">Attacker</text><text x="642" y="60" text-anchor="end" font-size="11" fill="#A1A1AA">can sign for any secp256k1 key</text>${attacks ? '' : '<text x="642" y="78" text-anchor="end" font-size="12" font-weight="600" fill="#7FDDBF">finds nothing to sign for</text>'}`
      : '';
    const svg = `<svg class="stage" viewBox="0 0 760 372" role="img" aria-label="${esc(`Your coin under ${a.name}, ${moment.label}: ${v.state}`)}">
      <defs><pattern id="pg-dots" width="20" height="20" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1" fill="#1C1C20"/></pattern>
      <marker id="pg-atk" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="#FF8F45"/></marker></defs>
      <rect width="760" height="372" fill="url(#pg-dots)"/>
      <path d="${bus}" fill="none" stroke="#3F3F46" stroke-width="2"/>
      ${boxes}
      <circle cx="380" cy="74" r="54" fill="none" stroke="${v.ring}" stroke-width="2" opacity="0.35"/>
      <circle cx="380" cy="74" r="46" fill="#18181B" stroke="${v.ring}" stroke-width="3"/>
      <text x="380" y="72" text-anchor="middle" font-size="15" font-weight="650" fill="#F2F2F3">Your coin</text>
      <text x="380" y="92" text-anchor="middle" font-size="12" font-weight="600" fill="${v.fg}">${v.state}</text>
      ${wire}${attacker}
      ${n ? '' : '<text x="380" y="270" text-anchor="middle" font-size="14" fill="#8A8A93">Add a path on the left</text>'}
    </svg>`;

    // The two answers under the drawing.
    const live = sts.filter((x) => x === 'works' || x === 'safe' || x === 'pq');
    let spend = 'Yes', sc = '#7FDDBF', si = I.check;
    if (!n) { spend = 'No coin yet'; sc = '#8A8A93'; si = I.dash; }
    else if (vk === 'moved') spend = sts.includes('swept') ? 'Yes, the vault moved it to SHRINCS' : 'Yes, through SHRINCS';
    else if (!live.length && sts.includes('depends')) { spend = 'Yes, until fork 2'; sc = '#F5D76E'; si = I.clock; }
    else if (!live.length && !sts.includes('exposed')) { spend = 'No, every path is off'; sc = '#D4D4D8'; si = I.x; }
    else if (!live.length) { spend = 'Yes, and so can they'; sc = '#FFB88A'; si = I.alert; }
    else if (sts.includes('pq')) spend = 'Yes, if you kept your PQ key';
    else if (vk === 'partial') spend = 'Yes, through other paths';
    let steal = 'No', tc = '#7FDDBF', ti = I.shield;
    if (!n) { steal = 'Nothing to take'; tc = '#8A8A93'; ti = I.dash; }
    else if (sts.includes('exposed')) { steal = 'Yes, the whole coin'; tc = '#FFB88A'; ti = I.alert; }
    else if (sts.includes('depends')) { steal = 'If the break comes first'; tc = '#F5D76E'; ti = I.clock; }
    const ans = (q: string, a2: string, c: string, d: string) =>
      `<div class="ans" style="--ab: ${tint(c)}; --ac: ${c}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}" fill="none" stroke="${c}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg><div><span class="q">${q}</span><span class="a">${esc(a2)}</span></div></div>`;
    const words = a.stages[state.moment];
    const zc = zoneColor(zoneOf(a)?.t ?? null);

    root.innerHTML = `
      <aside class="pgside">
        <div class="grp"><span class="lab">1 · Proposal</span>${zones}
          <span class="by">${esc(a.byline)} · <a href="${esc(a.url)}" rel="noopener">Read it</a> · <a href="#a-${a.id}">Details</a></span></div>
        <div class="grp" style="--zc: ${zc}"><span class="lab">2 · Your coin's paths</span>
          <div class="row">${chips}</div>
          ${blocked.length ? `<p class="note">${blocked.map(esc).join(' ')}</p>` : ''}
          ${a.pg.tripwire === 'opt-in' ? `<button type="button" class="pb wire" data-wire aria-pressed="${state.wired}">${state.wired ? 'Tripwire on: my curve paths switch off if a break is proven' : 'Tripwire off: my curve paths never switch off'}</button>` : ''}
        </div>
        <div class="grp others"><span class="lab">This moment, every proposal</span>${others}</div>
      </aside>
      <div class="pgmain">
        <div class="moments" role="group" aria-label="Moment">${moments}</div>
        <p class="cap" aria-live="polite">${esc(moment.text)}</p>
        ${svg}
        <div class="answers">${ans('Can you spend it?', spend, sc, si)}${ans('Can an attacker take it?', steal, tc, ti)}</div>
        ${words ? `<p class="words"><strong>${esc(a.name)}:</strong> ${esc(words.text)}.${words.quote ? ` “${esc(words.quote.text)}” <a href="${esc(words.quote.url)}" rel="noopener">${esc(words.quote.by)}</a>` : ''}</p>` : ''}
      </div>`;
  };

  // One listener for every control, so redrawing keeps them working; focus
  // returns to the control that was used.
  root.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('button');
    if (!b || b.disabled) return;
    let focus = '';
    if (b.dataset.ap) {
      state.ap = b.dataset.ap;
      // Keep the coin's paths the new proposal allows; with none left, give it all of them.
      const allowed = data.approaches.find((x) => x.id === state.ap)!.pg.paths;
      if (!allowed.some((k) => state.coin.has(k))) for (const k of allowed) state.coin.add(k);
      focus = `[data-ap="${b.dataset.ap}"]`;
    }
    else if (b.dataset.path) { const k = b.dataset.path; if (state.coin.has(k)) state.coin.delete(k); else state.coin.add(k); focus = `[data-path="${k}"]`; }
    else if (b.dataset.moment) { state.moment = b.dataset.moment; focus = `[data-moment="${b.dataset.moment}"]`; }
    else if ('wire' in b.dataset) { state.wired = !state.wired; focus = '[data-wire]'; }
    else return;
    const inSide = !!b.closest('.others');
    render();
    root.querySelector<HTMLElement>(inSide ? `.others ${focus}` : focus)?.focus();
  });
  render();
}
