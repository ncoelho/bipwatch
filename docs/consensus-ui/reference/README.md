# Design references

These four files are the boards from the "BIP Consensus Signals" design canvas, row "Consensus · Signal map on the live site's frame":

| File | View | Canvas |
|---|---|---|
| `CTab.dc.html` | 1 · Consensus tab on a BIP page (BIP 54) | https://claude.ai/artifact/6oQQetxXpJSaviTedV27NJ#artboard-CTab |
| `CAll.dc.html` | 2 · Consensus page, chain view and the road | https://claude.ai/artifact/6oQQetxXpJSaviTedV27NJ#artboard-CAll |
| `CWidget.dc.html` | 3 · BIP page widget, three states | https://claude.ai/artifact/6oQQetxXpJSaviTedV27NJ#artboard-CWidget |
| `CHome.dc.html` | 4 · Homepage module | https://claude.ai/artifact/6oQQetxXpJSaviTedV27NJ#artboard-CHome |

How to use them:
- **Read them for layout, copy, colours, sizes and states.** Each is one HTML file: markup with `{{holes}}`, `<sc-for>` and `<sc-if>`, plus a `class Component` script at the bottom whose `renderVals()` computes every value. It is a design-tool format, not code to port. Rebuild in Astro with the site's components and tokens.
- **They need the canvas runtime to render.** Open the canvas links to see them working.
- **Data inside them is a snapshot from 7 December 2026.** Real parts came from `data/`; the rest is sample, the same sample as `../fixtures/`. Where they disagree with today's data, the data wins.
- **The "Proposal · how they tell us" boxes are out of scope** (SPEC.md 5.6). Build the placeholder slot instead.
