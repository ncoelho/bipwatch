/**
 * Drives the debate walkthrough (components/DebateWalkthrough.astro). The
 * coin scene is built once and then updated in place, so tiles, the coin,
 * the wire and the attacker animate between steps instead of re-mounting.
 * State is { step, moment }, kept in the URL (?step=7&moment=broken).
 *
 * On desktop, where the scene and the step panel sit side by side, the
 * walkthrough keeps one height: that of its tallest step (see steady()), so
 * nothing below it jumps while stepping through.
 */
import { TONE, armTransforms, isWide, attackSvg, dropPath, attackerName, attackerSub, sceneLabel, sceneSvg, tileSvg, type CoinScene, type HudItem, type TileModel, type WalkthroughView } from './walkthrough.ts';

type Data = WalkthroughView & { tags: Record<string, string> };
type MomentChoice = 'tripwire' | 'broken';
const SVG = 'http://www.w3.org/2000/svg';
const PREFIX = 'wt';

export function mountWalkthrough(root: HTMLElement) {
  const raw = root.querySelector('[data-wt-data]')?.textContent;
  const app = root.querySelector<HTMLElement>('[data-wt-app]');
  if (!raw || !app) return;
  const data = JSON.parse(raw) as Data;
  const n = data.steps.length;
  const $ = <T extends Element = HTMLElement>(sel: string) => root.querySelector<T>(sel)!;
  const $$ = <T extends Element = HTMLElement>(sel: string) => [...root.querySelectorAll<T>(sel)];

  const q = new URLSearchParams(location.search);
  let step = Math.min(n, Math.max(1, Number.parseInt(q.get('step') ?? '1', 10) || 1)) - 1;
  let moment: MomentChoice = q.get('moment') === 'broken' ? 'broken' : 'tripwire';
  let first = true;

  // Build the SVG once, from the first coin scene, then keep it.
  const firstCoin = data.steps.find((s) => s.scene.kind === 'coin')!;
  const fc = firstCoin.scene.kind === 'coin' ? firstCoin.scene.tripwire : null;
  const wrap = $('[data-wt-svg]');
  if (fc) wrap.innerHTML = sceneSvg(fc, sceneLabel(firstCoin.title, fc), PREFIX);
  const svg = wrap.querySelector('svg');
  const r = <T extends Element = SVGElement>(name: string) => svg?.querySelector<T>(`[data-r="${name}"]`) ?? null;
  const rs = (name: string) => [...(svg?.querySelectorAll<SVGElement>(`[data-r="${name}"]`) ?? [])];
  app.hidden = false;

  const style = (el: Element | null, props: Record<string, string>) => {
    if (el) for (const [k, v] of Object.entries(props)) (el as SVGElement | HTMLElement).style.setProperty(k, v);
  };
  const fromMarkup = (markup: string) => {
    const g = document.createElementNS(SVG, 'g');
    g.innerHTML = markup;
    return g.firstElementChild as SVGGElement;
  };

  /** Restart the fade-up on text that changes with the step. */
  const enter = () => {
    const els = $$('.wt-enter');
    for (const el of els) el.classList.add('pre');
    void root.offsetWidth;
    requestAnimationFrame(() => { for (const el of els) el.classList.remove('pre'); });
  };
  const replay = (el: Element) => {
    el.classList.remove('wt-pop');
    void (el as HTMLElement).offsetWidth;
    el.classList.add('wt-pop');
  };

  function updateTile(g: SVGGElement, t: TileModel) {
    const lk = t.look;
    const dim = t.status === 'off' || t.status === 'gone';
    const p = (name: string) => g.querySelector<SVGElement>(`[data-p="${name}"]`);
    style(g, { transform: `translate(${t.x}px, 0px)` });
    style(p('tie'), { opacity: t.tied ? '0.8' : '0' });
    // The drop starts where the diagonal crosses this leaf's column, so it
    // follows the leaf as it moves (CSS d animates it where supported).
    const drop = p('drop');
    drop?.setAttribute('d', dropPath(t.x, t.flat));
    if (drop) drop.style.setProperty('d', `path("${dropPath(t.x, t.flat)}")`);
    drop?.setAttribute('stroke-dasharray', dim ? '4 5' : 'none');
    style(p('drop'), { stroke: lk.line });
    style(p('body'), { opacity: dim ? '0.6' : '1' });
    style(p('left'), { fill: lk.left });
    style(p('right'), { fill: lk.right });
    style(p('top'), { fill: lk.top });
    for (const k of ['edge', 'topline', 'outline', 'tag']) style(p(k), { stroke: lk.stroke });
    style(p('glyph'), { stroke: lk.ink });
    p('name')?.setAttribute('text-decoration', t.struck ? 'line-through' : 'none');
    const st = p('status');
    if (st) { st.textContent = lk.label; style(st, { fill: lk.ink }); }
  }

  function updateScene(s: CoinScene, label: string) {
    if (!svg) return;
    svg.setAttribute('aria-label', label);
    armTransforms(s.bus).forEach((tr, i) => style(r(`arm${i}`), { transform: tr }));
    style(r('chain'), { opacity: s.chain ? '1' : '0' });
    style(r('wire'), { opacity: s.wire === 'none' ? '0' : '1' });
    style(r('intact'), { opacity: s.wire === 'quiet' ? '1' : '0' });
    style(r('snapped'), { opacity: s.wire === 'tripped' ? '1' : '0' });
    style(r('spark'), { opacity: s.wire === 'tripped' ? '1' : '0' });
    const wl = r('wirelabel');
    if (wl && s.wire !== 'none') wl.textContent = s.wire === 'tripped' ? 'TRIPWIRE TRIPPED' : 'TRIPWIRE · UNTOUCHED';

    // Tiles keep their identity by path key: move, recolour, enter, leave.
    const layer = r<SVGGElement>('tiles')!;
    const have = new Map([...layer.querySelectorAll<SVGGElement>('[data-tile]')].map((g) => [g.dataset.tile!, g]));
    for (const t of s.tiles) {
      let g = have.get(t.key);
      if (g) {
        g.classList.remove('out');
        clearTimeout(Number(g.dataset.timer));
        updateTile(g, t);
      } else {
        g = fromMarkup(tileSvg(t, PREFIX));
        layer.append(g);
      }
      have.delete(t.key);
    }
    for (const g of have.values()) {
      if (g.classList.contains('out')) continue;
      g.classList.add('out');
      g.dataset.timer = String(setTimeout(() => g.remove(), 260));
    }

    const v = s.coin.look;
    style(r('cointop'), { fill: v.top });
    for (const el of rs('coinring')) style(el, { stroke: v.ring });
    const cs = r('coinstate');
    if (cs) { cs.textContent = v.label.toUpperCase(); style(cs, { fill: v.ink }); }

    style(r('attacker'), { opacity: s.attacker === 'none' ? '0' : s.attacker === 'claim' ? '0.6' : '1', transform: `translate(${s.attacker === 'none' ? 40 : 0}px, 0px)` });
    const an = r('atkname'), sub = r('atksub');
    if (s.attacker !== 'none') {
      if (an) an.textContent = attackerName(s);
      if (sub) sub.textContent = attackerSub(s);
    }
    const arrows = r<SVGGElement>('arrows')!;
    style(arrows, { opacity: s.attacker === 'none' ? '0' : '1' });
    const want = s.attacks.map((a) => a.d).join('|');
    if (arrows.dataset.paths !== want) {
      arrows.dataset.paths = want;
      arrows.replaceChildren(...s.attacks.map((a) => fromMarkup(attackSvg(a, PREFIX))));
    }
    style(r('crack'), { opacity: s.crack ? '1' : '0' });
    style(r('stage'), { transform: `translate(${s.stage[0]}px,${s.stage[1]}px)` });
    // The picture rides up by its empty top band (see frame()).
    ($('[data-wt-svg]') as HTMLElement).style.setProperty('--wt-lift', String(s.lift));
  }

  function hud(items: HudItem[]) {
    $('[data-wt-hud]').classList.toggle('wt-hud-empty', !items.length);
    if (!items.length) return; // keep the last boxes, invisible, so the row holds its height
    $$('[data-wt-huditem]').forEach((el, i) => {
      const it = items[i];
      el.hidden = !it;
      if (!it) return;
      el.querySelector('[data-wt-hudlabel]')!.textContent = it.label;
      el.querySelector('[data-wt-hudvalue]')!.textContent = it.value;
      el.style.setProperty('--wt-ink', TONE[it.tone].ink);
    });
  }

  /** measuring: only the text and panels that set the height; no animation, URL or announcement. */
  function render(measuring = false) {
    const s = data.steps[step]!;
    const scene = s.scene;
    const sceneEl = $('[data-wt-scene]');
    const dots = $('[data-wt-dots]'), score = $('[data-wt-score]');
    const wasDots = !dots.hidden, wasScore = !score.hidden;

    if (scene.kind === 'coin') {
      const cs = moment === 'broken' && scene.broken ? scene.broken : scene.tripwire;
      sceneEl.classList.remove('flat');
      // A wide row of paths takes the scene's width; the step box moves to the top left.
      sceneEl.classList.toggle('wt-wide', isWide(cs.tiles.length));
      dots.hidden = true;
      score.hidden = true;
      if (!measuring) updateScene(cs, sceneLabel(s.title, cs));
      hud(cs.hud);
      const mo = $('[data-wt-moments]');
      mo.hidden = !cs.momentToggle;
      for (const b of $$('[data-wt-moment]')) b.setAttribute('aria-pressed', String(b.dataset.wtMoment === (cs.momentToggle ? moment : '')));
    } else {
      sceneEl.classList.add('flat');
      sceneEl.classList.remove('wt-wide');
      $('[data-wt-moments]').hidden = true;
      dots.hidden = scene.kind !== 'dots';
      score.hidden = scene.kind !== 'scorecard';
      if (!measuring && scene.kind === 'dots' && !wasDots) replay(dots);
      if (!measuring && scene.kind === 'scorecard' && !wasScore) replay(score);
      hud(scene.hud);
    }

    // Callout.
    const call = $('[data-wt-callout]');
    call.hidden = !s.callout;
    if (s.callout) {
      $('[data-wt-calltitle]').textContent = s.callout.title;
      $('[data-wt-calllines]').replaceChildren(...s.callout.lines.map((l) => {
        const el = document.createElement('span');
        el.className = 'wt-enter';
        el.textContent = l.text;
        if (l.mark) el.dataset.mark = l.mark;
        return el;
      }));
    }

    // Step panel.
    $('[data-wt-stepno]').textContent = `STEP ${step + 1} / ${n}`;
    const tag = $('[data-wt-tag]');
    tag.dataset.tag = s.tag;
    tag.textContent = data.tags[s.tag] ?? s.tag.toUpperCase();
    $('[data-wt-title]').textContent = s.title;
    $('[data-wt-body]').replaceChildren(...s.body.map((t) => {
      const p = document.createElement('p');
      p.textContent = t;
      return p;
    }));
    const quote = $('[data-wt-quote]');
    quote.hidden = !s.quote;
    if (s.quote) {
      $('[data-wt-quotetext]').textContent = `“${s.quote.text}”`;
      const a = $<HTMLAnchorElement>('[data-wt-quoteby]');
      a.textContent = s.quote.by;
      a.href = s.quote.url;
    }
    $<HTMLButtonElement>('[data-wt-back]').disabled = step === 0;
    // The arrow says "next"; the visible label is the next step's title, the accessible name says both.
    const nextTitle = step === n - 1 ? 'Start again' : data.steps[step + 1]!.title;
    const nextName = step === n - 1 ? 'Start again' : `Next: ${nextTitle}`;
    $('[data-wt-nextlabel]').textContent = nextTitle;
    $('[data-wt-next]').title = nextName;
    $('[data-wt-next]').setAttribute('aria-label', nextName);

    // You'll learn.
    data.learn.forEach((l, i) => {
      const li = $$('[data-wt-learn]')[i];
      if (!li) return;
      const done = step >= l.after;
      li.toggleAttribute('data-done', done);
      li.querySelector('[data-wt-learnstate]')!.textContent = done ? ' (covered)' : '';
    });

    // Stepper.
    $$<HTMLButtonElement>('[data-wt-go]').forEach((b, i) => {
      b.dataset.state = i < step ? 'past' : i === step ? 'current' : 'future';
      if (i === step) b.setAttribute('aria-current', 'step');
      else b.removeAttribute('aria-current');
    });
    $('[data-wt-progress]').style.width = `calc((100% - 30px) * ${step / Math.max(1, n - 1)})`;
    $('[data-wt-count]').textContent = `Step ${step + 1} of ${n}`;
    $('[data-wt-steptitle]').textContent = s.title;
    $('[data-wt-steptag]').textContent = data.tags[s.tag] ?? s.tag.toUpperCase();

    if (measuring) return;
    if (!first) {
      $('[data-wt-live]').textContent = `Step ${step + 1} of ${n}: ${s.title}`;
      enter();
      const url = new URL(location.href);
      if (step === 0 && moment === 'tripwire') { url.searchParams.delete('step'); url.searchParams.delete('moment'); }
      else {
        url.searchParams.set('step', String(step + 1));
        if (scene.kind === 'coin' && scene.broken && moment === 'broken') url.searchParams.set('moment', 'broken');
        else url.searchParams.delete('moment');
      }
      if (url.search) url.hash = 'walkthrough';
      history.replaceState(history.state, '', url);
    }
    first = false;
  }

  const go = (i: number) => {
    const next = ((i % n) + n) % n;
    if (next === step) return;
    step = next;
    moment = 'tripwire';
    render();
  };

  $('[data-wt-back]').addEventListener('click', () => step > 0 && go(step - 1));
  $('[data-wt-next]').addEventListener('click', () => go(step === n - 1 ? 0 : step + 1));
  for (const b of $$<HTMLButtonElement>('[data-wt-go]')) b.addEventListener('click', () => go(Number(b.dataset.wtGo)));
  for (const b of $$<HTMLButtonElement>('[data-wt-moment]')) {
    b.addEventListener('click', () => {
      const m = b.dataset.wtMoment as MomentChoice;
      if (m === moment) return;
      moment = m;
      first = false;
      render();
    });
  }
  // Arrow keys move between steps only while focus is inside the walkthrough.
  app.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (e.key === 'ArrowRight' && step < n - 1) { e.preventDefault(); go(step + 1); }
    if (e.key === 'ArrowLeft' && step > 0) { e.preventDefault(); go(step - 1); }
  });

  /**
   * Desktop: draw every step (and both moments where there are two) into
   * the real layout, keep the tallest height and hold the walkthrough at it.
   * It all happens between two paints, so nothing flickers. Stacked (narrow)
   * layouts keep their natural height.
   */
  const main = $('.wt-main'), aside = $('.wt-aside');
  function steady() {
    app.style.minHeight = '';
    if (Math.abs(main.getBoundingClientRect().top - aside.getBoundingClientRect().top) > 1) return;
    const keep = { step, moment };
    let tallest = 0;
    data.steps.forEach((s, i) => {
      const moments: MomentChoice[] = s.scene.kind === 'coin' && s.scene.broken ? ['tripwire', 'broken'] : ['tripwire'];
      for (const m of moments) {
        step = i;
        moment = m;
        render(true);
        tallest = Math.max(tallest, app.getBoundingClientRect().height);
      }
    });
    step = keep.step;
    moment = keep.moment;
    render(true);
    app.style.minHeight = `${Math.ceil(tallest)}px`;
  }

  render();
  steady();
  let width = window.innerWidth;
  let timer = 0;
  window.addEventListener('resize', () => {
    if (window.innerWidth === width) return;
    width = window.innerWidth;
    clearTimeout(timer);
    timer = window.setTimeout(steady, 150);
  });
  document.fonts?.ready.then(steady);
}
