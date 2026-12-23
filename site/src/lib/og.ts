// Social preview images (Open Graph), drawn at build time: satori lays out a
// tree of boxes as SVG, sharp turns it into a PNG. They are rebuilt with the
// site, so a debate's picture shows the positions as of the last build.
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import satori from 'satori';
import sharp from 'sharp';
import { debateLink, type Debate, type DebateReader, type DebateStance } from '@bipwatch/data';
import { GROUP, GROUP_ORDER, byActivity, current, day, isPartial, lastUpdated, split } from './debates.ts';
import { GEO, VIEW, at } from './glance.ts';
import { glanceModel, labelAt } from './glance-model.ts';
import { avatarTint, initials } from './readers.ts';
import logoSvg from '../assets/bipwatch-logo.svg?raw';

export const OG = { width: 1200, height: 630 } as const;

// The build runs in site/ (npm workspaces); tests may run from the repo root.
const assets = [resolve('src/assets/og'), resolve('site/src/assets/og')].find((p) => existsSync(p)) ?? resolve('src/assets/og');
const font = (file: string) => readFileSync(join(assets, file));
let fonts: Parameters<typeof satori>[1]['fonts'] | undefined;
const loadFonts = () =>
  (fonts ??= [
    { name: 'Geist', data: font('Geist-Regular.ttf'), weight: 400, style: 'normal' },
    { name: 'Geist', data: font('Geist-SemiBold.ttf'), weight: 600, style: 'normal' },
    { name: 'Geist', data: font('Geist-Bold.ttf'), weight: 700, style: 'normal' },
    { name: 'Geist Mono', data: font('GeistMono-Regular.ttf'), weight: 400, style: 'normal' },
    { name: 'Geist Mono', data: font('GeistMono-Medium.ttf'), weight: 500, style: 'normal' },
  ]);

// The site's colours (global.css).
const C = { bg: '#000000', panel: '#161619', line: '#26262B', fg: '#F2F2F3', muted: '#A1A1AA', faint: '#8A8A93', accent: '#FF8F45' };
const STANCE_COLOR = { for: '#3FD07F', conditional: '#F5B342', research: '#B8A6FF', against: '#FF5A5F' } as const;

/** `a` over `b`, both #rrggbb, with `a` at the given share. */
const mix = (a: string, b: string, share: number) =>
  `#${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * share + parseInt(b.slice(i, i + 2), 16) * (1 - share)).toString(16).padStart(2, '0')).join('')}`;

type Node = { type: string; props: Record<string, unknown> };
type Child = Node | string | null | false | undefined;
/** A box for satori: like a React element, without React. */
const h = (type: string, style: Record<string, unknown>, ...children: Child[]): Node => {
  const kids = children.filter((c): c is Node | string => !!c);
  return { type, props: { style: { display: 'flex', boxSizing: 'border-box', ...style }, children: kids.length === 1 ? kids[0] : kids } };
};
const img = (src: string, style: Record<string, unknown>): Node => ({ type: 'img', props: { src, style } });

const logo = `data:image/svg+xml;base64,${Buffer.from(logoSvg.replaceAll('currentColor', C.fg)).toString('base64')}`;
const LOGO_H = 30;
const LOGO_W = Math.round((291 / 61) * LOGO_H);

async function png(tree: Node): Promise<Uint8Array> {
  const svg = await satori(tree as Parameters<typeof satori>[0], { ...OG, fonts: loadFonts() });
  return new Uint8Array(await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toBuffer());
}

const frame = (...children: Child[]) =>
  h('div', { width: OG.width, height: OG.height, flexDirection: 'column', background: C.bg, color: C.fg, fontFamily: 'Geist', padding: '52px 64px 48px' }, ...children);

const top = (right?: string) =>
  h('div', { justifyContent: 'space-between', alignItems: 'center' }, img(logo, { width: LOGO_W, height: LOGO_H }), right && h('div', { fontFamily: 'Geist Mono', fontSize: 20, color: C.faint }, right));

/** Room for one row's dots, in pixels: the card's inner width less the name column. */
const DOTS_W = 760;
/** Dot pitch (dot plus gap): as large as fits the fullest row, never smaller than MIN_PITCH. */
const MAX_PITCH = 25;
const MIN_PITCH = 13;

/**
 * At most `cap` of a row's people, keeping each group's share (largest
 * remainder), so cutting a long row never hides one side. `ps` is sorted by
 * group, and so is the result.
 */
export function sampleRow<T>(ps: T[], cap: number, key: (p: T) => string): T[] {
  if (ps.length <= cap) return ps;
  const groups = new Map<string, T[]>();
  for (const p of ps) groups.set(key(p), [...(groups.get(key(p)) ?? []), p]);
  const share = [...groups.values()].map((g) => {
    const exact = (g.length * cap) / ps.length;
    return { g, exact, n: Math.floor(exact) };
  });
  let left = cap - share.reduce((sum, x) => sum + x.n, 0);
  for (const x of [...share].sort((p, q) => (q.exact % 1) - (p.exact % 1))) if (left-- > 0) x.n++;
  return share.flatMap((x) => x.g.slice(0, x.n));
}

/** Most approaches the picture lists. */
const MAX_ROWS = 6;

/** One row per approach still on the table: its name and one dot per person, by their latest stance. */
export function debateRows(d: Debate, stances: DebateStance[]) {
  const main = d.spectrum.positions.filter((p) => !p.aside).map((p) => p.key);
  const asides = d.spectrum.positions.filter((p) => p.aside).map((p) => p.key);
  const rank = (a: Debate['approaches'][number]) => [...main, ...asides].indexOf(a.position);
  const rows = current(d)
    .map((a) => {
      const t = split(stances.filter((s) => s.approach === a.id));
      const people = [...t.latest.values()].sort(
        (x, y) => GROUP_ORDER.indexOf(GROUP[x.stance]) - GROUP_ORDER.indexOf(GROUP[y.stance]) || Number(isPartial(y)) - Number(isPartial(x)),
      );
      return { a, people };
    })
    .filter((r) => r.people.length);
  // The most-discussed approaches, shown in the page's order.
  const kept = new Set([...rows].sort((x, y) => y.people.length - x.people.length).slice(0, MAX_ROWS).map((r) => r.a.id));
  return rows.filter((r) => kept.has(r.a.id)).sort((x, y) => rank(x.a) - rank(y.a));
}

/** The debate's "Where people stand" table, as a 1200×630 picture. */
export function debateImage(d: Debate, stances: DebateStance[]): Promise<Uint8Array> {
  const rows = debateRows(d, stances);
  const people = new Set(stances.map((s) => s.subject.name)).size;
  // One dot size for every row, as large as lets the fullest row fit.
  const most = Math.max(1, ...rows.map((r) => r.people.length));
  const pitch = Math.max(MIN_PITCH, Math.min(MAX_PITCH, DOTS_W / most));
  const size = Math.round(pitch * 0.72);
  const gap = Math.round(pitch - size);
  // Only a row too long even at the smallest dot shows a sample and "+N".
  const fit = Math.floor((DOTS_W + gap) / pitch);
  const cut = (ps: DebateStance[]) => (ps.length <= fit ? ps : sampleRow(ps, fit - 2, (s) => `${GROUP[s.stance]}${isPartial(s) ? '-part' : ''}`));
  const dot = (s: DebateStance) => {
    const c = STANCE_COLOR[GROUP[s.stance]];
    return h('div', { width: size, height: size, borderRadius: '50%', flexShrink: 0, ...(isPartial(s) ? { border: `${size > 14 ? 3 : 2}px solid ${c}` } : { background: c }) });
  };
  // The key lists only what the picture shows.
  const shown = rows.flatMap((r) => cut(r.people));
  const rowH = rows.length > 5 ? 46 : 54;
  const table = h(
    'div',
    { flexDirection: 'column', marginTop: 30, background: C.panel, border: `1px solid ${C.line}`, borderRadius: 20, padding: '18px 28px' },
    h('div', { fontSize: 24, fontWeight: 600, marginBottom: 6, alignItems: 'baseline' }, 'Where people stand', h('span', { fontSize: 20, color: C.faint, fontWeight: 400, marginLeft: 12 }, `· ${people} people · ${stances.length} posts`)),
    ...rows.map(({ a, people: ps }, i) =>
      h(
        'div',
        { alignItems: 'center', height: rowH, borderTop: i ? `1px solid ${C.line}` : 'none' },
        h('div', { width: 250, flexDirection: 'column', paddingRight: 16 }, h('div', { fontSize: 22, fontWeight: 600 }, a.name), h('div', { fontSize: 16, color: C.faint, fontFamily: 'Geist Mono' }, `${ps.length} ${ps.length === 1 ? 'person' : 'people'}`)),
        h('div', { flex: 1, gap, alignItems: 'center' }, ...cut(ps).map(dot), ps.length > cut(ps).length && h('div', { fontSize: 17, color: C.muted, fontFamily: 'Geist Mono', marginLeft: 4 }, `+${ps.length - cut(ps).length}`)),
      ),
    ),
  );
  const legend = h(
    'div',
    { marginTop: 'auto', paddingTop: 18, gap: 22, fontSize: 17, color: C.muted, alignItems: 'center' },
    ...(['for', 'conditional', 'research', 'against'] as const)
      .filter((g) => shown.some((s) => GROUP[s.stance] === g && !isPartial(s)))
      .map((g) => h('div', { alignItems: 'center', gap: 8 }, h('div', { width: 12, height: 12, borderRadius: 6, background: STANCE_COLOR[g] }), { for: 'For', conditional: 'Conditional', research: 'More research', against: 'Against' }[g])),
    shown.some(isPartial) && h('div', { alignItems: 'center', gap: 8 }, h('div', { width: 12, height: 12, borderRadius: '50%', border: `2.5px solid ${STANCE_COLOR.against}` }), 'Against a part'),
    h('div', { marginLeft: 'auto', fontFamily: 'Geist Mono', color: C.faint }, debateLink(d)),
  );
  return png(
    frame(
      top(`Debate · updated ${day(lastUpdated(d, stances)).replace(/ \d{4}$/, '')}`),
      h('div', { marginTop: 28, fontSize: 54, fontWeight: 700, letterSpacing: '-0.03em', lineHeight: 1 }, d.title),
      table,
      legend,
    ),
  );
}

// Readers' pictures, copied into the site before the build (npm run reader-avatars).
const avatars = [resolve('public/avatars/x'), resolve('site/public/avatars/x')].find((p) => existsSync(p));
/**
 * A reader's picture as a PNG data URL, or null when it can't be read. X
 * serves JPEGs and PNGs, all saved as .jpg, and satori crashes on a picture
 * labelled as the wrong format, so sharp reads the real one from the bytes.
 */
export async function pictureData(bytes: Uint8Array, size: number): Promise<string | null> {
  try {
    return `data:image/png;base64,${(await sharp(bytes).resize(size, size, { fit: 'cover' }).png().toBuffer()).toString('base64')}`;
  } catch {
    return null;
  }
}
const avatarData = async (handle: string, size: number): Promise<string | null> => {
  const f = avatars && join(avatars, `${handle.toLowerCase()}.jpg`);
  if (!f || !existsSync(f)) return null;
  const data = await pictureData(readFileSync(f), size);
  if (!data) console.warn(`og: ${handle}'s picture can't be read; drawing initials`);
  return data;
};

/**
 * The debate's title and its half-circle chart (DebateGlance), as large as
 * fits: every current approach, its people and the readers who lean to it. Falls back to the table (debateImage) for
 * a debate nobody has taken a position in yet.
 */
export async function debateGlanceImage(d: Debate, stances: DebateStance[], readers: DebateReader[], known: ((name: string) => boolean) | null = null): Promise<Uint8Array> {
  const { ordered, geo } = glanceModel(d, stances, byActivity(d, stances), readers);
  if (!geo) return debateImage(d, stances);
  // As large as the room under the title allows: 630 less the frame's
  // padding, the title row and the names above the arc.
  const LT = 54; // room above the arc for the top names
  const PW = Math.min(1200 - 128 - 2 * 116, Math.round(((630 - 100 - 56 - 22 - LT) * VIEW.w) / VIEW.h));
  const k = PW / VIEW.w;
  const PH = Math.round(VIEW.h * k);
  const M = 116; // room each side for the sector names
  const px = (x: number) => (x - VIEW.x) * k;
  const py = (y: number) => (y - VIEW.y) * k;
  const arc = (r: number, extra = '') => `<path d="M${GEO.cx - r} ${GEO.cy} A${r} ${r} 0 0 1 ${GEO.cx + r} ${GEO.cy}" fill="none" stroke="#2C2C30" stroke-width="1.6"${extra}/>`;
  const shapes = [
    arc(GEO.outer),
    readers.length ? arc(GEO.dashed, ' stroke-dasharray="5 6"') : '',
    ...geo.sectors.slice(1).map((s) => {
      const p = at(s.from, GEO.inner + 22), q = at(s.from, GEO.outer);
      return `<line x1="${p.x}" y1="${p.y}" x2="${q.x}" y2="${q.y}" stroke="#2C2C30" stroke-width="1.6"/>`;
    }),
    `<circle cx="${GEO.cx}" cy="${GEO.cy}" r="5" fill="#6B6B70"/>`,
    ...geo.sectors.flatMap((s, i) =>
      ordered[i].latest.map((st, j) => {
        const p = s.people[j];
        const full = STANCE_COLOR[GROUP[st.stance]];
        // Fainter for someone new to the archive, as on the page.
        const c = known && !known(st.subject.name) ? mix(full, C.bg, 0.38) : full;
        return isPartial(st)
          ? `<circle cx="${p.x}" cy="${p.y}" r="${geo.dot / 2 - 1}" fill="${C.bg}" stroke="${c}" stroke-width="2"/>`
          : `<circle cx="${p.x}" cy="${p.y}" r="${geo.dot / 2}" fill="${c}" stroke="${C.bg}" stroke-width="1.2"/>`;
      }),
    ),
  ].join('');
  const chartSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}" width="${PW}" height="${PH}">${shapes}</svg>`;
  const av = Math.round(geo.avatar * k);
  const labels = geo.sectors.map((s, i) => {
    const l = labelAt(s.mid);
    const x = px(l.x) + M, y = py(l.y) + LT;
    const text = { fontSize: 21, fontWeight: 600, color: '#D4D4D8', lineHeight: 1.15 };
    if (l.anchor === 'middle') return h('div', { position: 'absolute', left: x - 110, top: y - LT, width: 220, height: LT, justifyContent: 'center', alignItems: 'flex-end', textAlign: 'center', ...text }, ordered[i].a.name);
    const w = 110;
    return h('div', { position: 'absolute', left: l.anchor === 'start' ? x : x - w, top: y - 36, width: w, height: 72, flexDirection: 'column', justifyContent: 'center', alignItems: l.anchor === 'start' ? 'flex-start' : 'flex-end', textAlign: l.anchor === 'start' ? 'left' : 'right', ...text }, ordered[i].a.name);
  });
  // Twice the drawn size, so faces stay sharp.
  const pictures = new Map(await Promise.all(readers.map(async (r) => [r.handle, await avatarData(r.handle, av * 2)] as const)));
  const faces = geo.sectors.flatMap((s, i) =>
    ordered[i].readers.map((r, j) => {
      const p = s.readers[j];
      const box = { position: 'absolute', left: px(p.x) + M - av / 2, top: py(p.y) + LT - av / 2, width: av, height: av, borderRadius: '50%' };
      const src = pictures.get(r.handle);
      return src
        ? img(src, { ...box, objectFit: 'cover' })
        : h('div', { ...box, backgroundImage: avatarTint(r.handle), alignItems: 'center', justifyContent: 'center', fontSize: Math.round(av * 0.38), fontWeight: 700, color: '#0A0A0B' }, initials(r.name, r.handle));
    }),
  );
  const chart = h(
    'div',
    { position: 'relative', width: PW + 2 * M, height: PH + LT, flexShrink: 0 },
    img(`data:image/svg+xml;base64,${Buffer.from(chartSvg).toString('base64')}`, { position: 'absolute', left: M, top: LT, width: PW, height: PH }),
    ...labels,
    ...faces,
  );
  return png(
    frame(
      h(
        'div',
        { justifyContent: 'space-between', alignItems: 'flex-start' },
        h('div', { fontSize: 56, fontWeight: 700, letterSpacing: '-0.035em', lineHeight: 1, maxWidth: 700 }, d.title),
        h('div', { flexDirection: 'column', alignItems: 'flex-end', gap: 10 }, img(logo, { width: Math.round((291 / 61) * 48), height: 48 }), h('div', { fontFamily: 'Geist Mono', fontSize: 17, color: C.faint }, debateLink(d))),
      ),
      h('div', { flex: 1, alignItems: 'flex-end', justifyContent: 'center' }, chart),
    ),
  );
}

/** The picture for every other page: the name and what the site is. */
export function siteImage(): Promise<Uint8Array> {
  return png(
    frame(
      top(),
      h('div', { marginTop: 'auto', fontSize: 76, fontWeight: 700, letterSpacing: '-0.035em', lineHeight: 1.02, maxWidth: 980 }, 'Bitcoin proposals, tracked in the open.'),
      h('div', { marginTop: 26, fontSize: 30, color: C.muted, lineHeight: 1.35, maxWidth: 940 }, 'An open layer of data, metadata and evidence on top of the Bitcoin BIP repository.'),
      h('div', { marginTop: 'auto', fontFamily: 'Geist Mono', fontSize: 22, color: C.accent }, 'bipwatch.com'),
    ),
  );
}
