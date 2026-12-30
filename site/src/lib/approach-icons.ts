// One icon per proposal, by its id (site/src/assets/approach-icons/<id>.svg),
// drawn in white; inline, its white becomes the proposal's colour. Golditree
// keeps its own two colours. Used by Compare outcomes and the proposal cards.
const ICONS: Record<string, string> = Object.fromEntries(
  Object.entries(import.meta.glob<string>('../assets/approach-icons/*.svg', { eager: true, query: '?raw', import: 'default' }))
    .map(([path, svg]) => [
      path.split('/').pop()!.replace(/\.svg$/, ''),
      svg.replace('<svg ', '<svg aria-hidden="true" focusable="false" ').replace(/(stroke|fill)="white"/g, '$1="currentColor"'),
    ]),
);

// Each proposal's hue: the icon at full colour on a soft tint of it.
const HUE: Record<string, number> = {
  waystone: 216, 'waystone-bips': 216, hashstone: 285, 'opt-in-tripwire': 160, 'curve-first': 352, 'simply-modernized': 36,
  'two-phases': 62, 'tripwire-vault': 118, 'pq-delegation': 320, joint: 188, hashcover: 250, regscript: 90,
};

/** The proposal's icon as inline SVG, or null. */
export const approachIcon = (id: string): string | null => ICONS[id] ?? null;

/** The style for its tile: the icon's colour and the tile's tint. */
export const approachTint = (id: string): string => {
  const h = HUE[id];
  return h === undefined ? '' : `color: hsl(${h} 80% 72%); background: hsl(${h} 70% 60% / .14)`;
};

/** The proposal's colour on its own, for a line or a mark. */
export const approachColor = (id: string): string => (HUE[id] === undefined ? '#A1A1AA' : `hsl(${HUE[id]} 80% 72%)`);
