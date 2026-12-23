// The race on a debate's metrics page: one smooth line per proposal, its
// icon at the front. The build draws the finished race; the browser draws the
// same picture frame by frame.
export interface Runner { id: string; name: string; color: string; icon: string; devs: number[]; readers: number[] }
export interface Race { days: string[]; runners: Runner[] }

const total = (r: Runner, i: number) => r.devs[i] + r.readers[i];
/** The first day a proposal has any support; -1 when it never does. */
export const startOf = (r: Runner) => r.devs.findIndex((_, i) => total(r, i) > 0);

/**
 * Smooth interpolation that never overshoots (monotone cubic): the line goes
 * through every day's number and shows no peak or dip that isn't there.
 */
export function smooth(ys: number[]): (x: number) => number {
  const step = ys.slice(1).map((y, i) => y - ys[i]);
  const slope = ys.map((_, i) =>
    i === 0 ? (step[0] ?? 0) : i === ys.length - 1 ? step[i - 1] : step[i - 1] * step[i] <= 0 ? 0 : (2 * step[i - 1] * step[i]) / (step[i - 1] + step[i]));
  return (x) => {
    const i = Math.min(Math.max(Math.floor(x), 0), ys.length - 1);
    if (i === ys.length - 1) return ys[i];
    const t = x - i, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * slope[i] + (3 * t2 - 2 * t3) * ys[i + 1] + (t3 - t2) * slope[i + 1];
  };
}

/** Round axis steps, at most five of them, that reach `max`. */
export function ticks(max: number): number[] {
  const step = [1, 2, 5].flatMap((b) => [1, 10, 100, 1000].map((p) => b * p)).sort((a, b) => a - b).find((s) => max / s <= 5) ?? max;
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step);
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const short = (day: string) => `${Number(day.slice(8))} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(day.slice(5, 7)) - 1]}`;

export function frame(race: Race, narrow: boolean) {
  const w = narrow ? 360 : 1100, h = narrow ? 380 : 440;
  const L = 28, R = narrow ? 74 : 210, T = 16, B = 30, last = Math.max(1, race.days.length - 1);
  return { w, h, L, R, T, B, x: (i: number) => L + (i / last) * (w - L - R), day: (px: number) => Math.min(race.days.length - 1, Math.max(0, Math.round(((px - L) / (w - L - R)) * last))) };
}

/** The race as SVG up to day `at` (a fraction is between two days). */
export function raceSvg(race: Race, at: number, narrow: boolean): string {
  const g = frame(race, narrow), size = narrow ? 24 : 28, n = race.days.length;
  const runners = race.runners.map((r) => ({ r, from: startOf(r), at: smooth(r.devs.map((_, i) => total(r, i)).slice(Math.max(0, startOf(r)))) })).filter((x) => x.from >= 0);
  const marks = ticks(Math.max(1, ...runners.flatMap(({ r }) => r.devs.map((_, i) => total(r, i)))));
  const y = (v: number) => g.h - g.B - (v / marks.at(-1)!) * (g.h - g.B - g.T);
  const f = (v: number) => v.toFixed(1);
  const heads = runners.filter((x) => x.from <= at).map((x) => ({ ...x, v: x.at(at - x.from), y: 0 })).sort((a, b) => b.v - a.v);
  // Labels keep their distance: pushed down from the top, then up from the axis.
  let edge = -Infinity;
  for (const o of heads) edge = o.y = Math.max(y(o.v), edge + size + 4);
  edge = g.h - g.B + 3 + size / 2 + 4;
  for (const o of [...heads].reverse()) edge = o.y = Math.min(o.y, edge - size - 4);

  let s = marks.map((v) => `<line x1="${g.L}" x2="${g.w - g.R}" y1="${f(y(v))}" y2="${f(y(v))}" class="grid"/><text x="${g.L - 7}" y="${f(y(v) + 4)}" text-anchor="end" class="ax">${v}</text>`).join('');
  const every = Math.max(1, Math.ceil((n - 1) / (narrow ? 2 : 7)));
  for (let i = n - 1; i >= 0; i -= every) s += `<text x="${f(g.x(i))}" y="${g.h - 8}" text-anchor="middle" class="ax">${short(race.days[i])}</text>`;
  for (const o of [...heads].reverse()) {
    const p: string[] = [];
    for (let k = 0; o.from + k / 12 < at; k++) p.push(`${f(g.x(o.from + k / 12))} ${f(y(o.at(k / 12)))}`);
    s += `<path d="M${[...p, `${f(g.x(at))} ${f(y(o.v))}`].join('L')}" fill="none" stroke="${o.r.color}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>`;
  }
  const hx = g.x(at), ix = hx + 16;
  for (const o of heads) {
    const c = o.r.color, i = size * 0.68;
    s += `<path d="M${f(hx)} ${f(y(o.v))}L${f(ix)} ${f(o.y)}" stroke="${c}" stroke-opacity=".5"/><circle cx="${f(hx)}" cy="${f(y(o.v))}" r="4.5" fill="${c}" class="ring"/>`
      + `<g transform="translate(${f(ix)} ${f(o.y - size / 2)})" style="color:${c}"><rect width="${size}" height="${size}" rx="8" class="tile"/><rect width="${size}" height="${size}" rx="8" fill="${c}" fill-opacity=".16"/>${o.r.icon.replace(/<svg\b([^>]*)>/, (_, a: string) => `<svg x="${f((size - i) / 2)}" y="${f((size - i) / 2)}" width="${f(i)}" height="${f(i)}"${a.replace(/\s(width|height)="[^"]*"/g, '')}>`)}</g>`
      + `<text x="${f(ix + size + 8)}" y="${f(o.y + 5)}" class="who"><tspan class="n">${Math.round(o.v)}</tspan>${narrow ? '' : `<tspan dx="7">${esc(o.r.name)}</tspan>`}</text>`;
  }
  const said = heads.map((o) => `${esc(o.r.name)} ${Math.round(o.v)}`).join(', ');
  return `<svg viewBox="0 0 ${g.w} ${g.h}" role="img" aria-label="People who back each proposal, day by day. On ${short(race.days[Math.round(at)])}: ${said}.">${s}<line class="cross" y1="${g.T}" y2="${g.h - g.B}" visibility="hidden"/></svg>`;
}

const RUN_MS = 6500;
export function initRace(root: HTMLElement) {
  const race = JSON.parse(root.querySelector('[data-race-data]')!.textContent!) as Race;
  const stage = root.querySelector<HTMLElement>('[data-stage]')!, tip = root.querySelector<HTMLElement>('[data-tip]')!;
  const date = root.querySelector<HTMLElement>('[data-date]')!, again = root.querySelector<HTMLButtonElement>('[data-replay]')!;
  const end = race.days.length - 1, small = matchMedia('(max-width: 760px)'), still = matchMedia('(prefers-reduced-motion: reduce)');
  let at = end, raf = 0;
  const draw = () => {
    stage.innerHTML = raceSvg(race, at, small.matches);
    date.textContent = short(race.days[Math.round(at)]);
  };
  const play = () => {
    cancelAnimationFrame(raf);
    raf = 0;
    hide();
    if (still.matches) { at = end; return draw(); }
    let t0 = 0;
    const tick = (t: number) => {
      t0 ||= t;
      at = Math.min(end, ((t - t0) / RUN_MS) * end);
      raf = at < end ? requestAnimationFrame(tick) : 0;
      draw();
    };
    raf = requestAnimationFrame(tick);
  };
  const hide = () => {
    tip.hidden = true;
    stage.querySelector('.cross')?.setAttribute('visibility', 'hidden');
  };
  const show = (e: PointerEvent) => {
    const svg = stage.querySelector('svg');
    if (raf || !svg) return;
    const g = frame(race, small.matches), box = svg.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * g.w;
    if (px > g.w - g.R + 10) return hide();
    const i = g.day(px), cross = svg.querySelector('.cross')!;
    for (const k of ['x1', 'x2']) cross.setAttribute(k, String(g.x(i)));
    cross.setAttribute('visibility', 'visible');
    const head = document.createElement('b');
    head.textContent = short(race.days[i]);
    tip.replaceChildren(head, ...race.runners.filter((r) => startOf(r) >= 0 && startOf(r) <= i).sort((a, b) => total(b, i) - total(a, i)).map((r) => {
      const row = document.createElement('div'), dot = document.createElement('i'), name = document.createElement('span'), v = document.createElement('span'), by = document.createElement('small');
      dot.style.background = r.color;
      name.textContent = r.name;
      v.textContent = String(total(r, i));
      by.textContent = r.readers[i] ? `${r.devs[i]} dev${r.devs[i] === 1 ? '' : 's'}, ${r.readers[i]} reader${r.readers[i] === 1 ? '' : 's'}` : '';
      row.append(dot, name, v, by);
      return row;
    }));
    tip.hidden = false;
    const at0 = root.getBoundingClientRect(), left = e.clientX - at0.left;
    tip.style.left = `${Math.max(8, left + tip.offsetWidth + 24 > at0.width ? left - tip.offsetWidth - 14 : left + 14)}px`;
    tip.style.top = `${Math.max(8, e.clientY - at0.top - 20)}px`;
  };
  stage.addEventListener('pointermove', show);
  stage.addEventListener('pointerdown', show);
  stage.addEventListener('pointerleave', hide);
  again.hidden = still.matches;
  again.addEventListener('click', play);
  small.addEventListener('change', draw);
  draw();
  if (document.hidden) document.addEventListener('visibilitychange', play, { once: true });
  else play();
}
