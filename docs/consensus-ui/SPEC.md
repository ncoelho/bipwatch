# Consensus UI · build spec

UI only. Build four views of soft-fork consensus on the BipWatch site, using real data where it exists and the sample fixtures in `fixtures/` where it does not. How each group declares its stance (signatures, coinbase tags, domain files, polls) is defined later. Leave a placeholder for it, and build nothing that verifies or collects stances.

Read `docs/SPEC.md` and `AGENTS.md` in the repo first. Their rules hold: no tallies of positions presented as a vote, every number traceable to its source, and machine-written claims shown as pending review.

The design reference is the four boards in `reference/boards/`. Their copy, layout and colours are the target; their code is not (see `reference/README.md`).

---

## 1. What to build

| # | View | Where | Shown for |
|---|------|-------|-----------|
| 1 | **Consensus tab** | New tab in BIP Details (`site/src/templates/Frame.astro`), after Positions | Every BIP with `layer: Consensus (soft fork)` |
| 2 | **Consensus page** | New route `/consensus/`, new nav item between Proposals and What needs doing (`site/src/layouts/Base.astro`) | All soft-fork BIPs |
| 3 | **Consensus widget** | BIP page, between the lifecycle bar and the hero (`Frame.astro`) | Every soft-fork BIP |
| 4 | **Homepage module** | `site/src/pages/index.astro`, after the week title, before the lead story | Always |

Out of scope:
- **Stance declaration and verification:** signing statements, checking signatures, reading `/.well-known` files, parsing coinbase tags, Nostr or forum polls. Every "How they tell us" box becomes a placeholder slot (section 5.6).
- **Collecting the chain series:** use `fixtures/chain-period.sample.json` behind a loader (section 6.2).
- **Any change to claims, `needs.yaml` or the JSON Schemas.** Exception: if the work needs a new field, add it the AGENTS.md way, in one commit with the schema, types, validator and existing data.

---

## 2. Files and components

Keep logic pure and tested, and keep templates thin, as the rest of the site does.

```
site/src/lib/consensus.ts                 pure functions: gates, ordering, signal-map model, timeline model, chain model
site/src/lib/consensus-explorer.ts        the one island script: tab focus, selections, lens toggle, accordions, URL state
site/src/data/consensus-sample.ts         loads fixtures/*.sample.json and marks everything sample:true (section 6.2)
site/src/components/consensus/
  BlockCube.astro          isometric block (section 3.3)
  GateTrack.astro          7 bars + labels (widget, homepage)
  GateList.astro           7 rows with icon, evidence, state chip (Consensus page detail)
  Verdict.astro            verdict text + 4 group rows + gate strip (tab)
  SignalMap.astro          the wheel (section 5.1.3)
  StanceTimeline.astro     developers and companies lanes (section 5.1.6)
  ChainStrip.astro         row of cubes + ghost next block (page: 10 large; widget: 12 mini)
  PeriodGrid.astro         2,016-block difficulty period grid
  PoolBars.astro           per-pool valid / would-fail bars
  SampleBadge.astro        the dashed "Sample" pill (section 3.4)
  HowTheyTellUs.astro      placeholder slot (section 5.6)
  ConsensusWidget.astro    view 3
  ConsensusHome.astro      view 4
site/src/pages/consensus/index.astro      view 2
```

Tests (`npm test`) for `consensus.ts`:
- the gate rules and the expected output in `expected/gates.expected.json`;
- ordering, latest-stance-per-person, handle merging, silent participants;
- timeline placement and the chain model counts.

---

## 3. Shared visual language

### 3.1 Tokens
Use the existing tokens in `site/src/styles/global.css` (`--bg #000`, `--panel #161619`, `--card #202024`, `--inset #1C1C20`, `--line #26262B`, `--line-strong #303036`, `--panel-border #ffffff10`, `--fg`, `--fg-2`, `--muted`, `--faint`, `--accent*`, `--info*`, `--good*`, `--warn*`, `--layer*`, `--link*`) and the existing `.pill` variants. Add only the tokens below.

### 3.2 Stance palette (signal map, timeline, chips)
| Meaning | Fill | Chip |
|---|---|---|
| Concept ACK, Approach ACK, ACK, signaling, enforcing | `#5E9BFF` | `rgba(94,155,255,.16)` / `#A9C9FF` |
| Conditional, needs research, committed | `#B8A6FF` | `rgba(184,166,255,.16)` / `#D4CAFF` |
| NACK, objection, opposed | `#FF8F45` | `rgba(255,143,69,.16)` / `#FFB88A` |
| Took part, no stance yet / no statement | outline 1.5px `#7C8596` on `--panel` | `rgba(255,255,255,.07)` / `#B4BBC8` |
| Stance made before the current spec | same fill at 40% opacity | add a warn pill "spec changed since" |

### 3.3 Chain palette and the block cube
The cube is an SVG with `viewBox="0 0 84 92"` and three polygons:
- top `42,4 80,23 42,42 4,23`
- left `4,23 42,42 42,88 4,69`
- right `42,42 80,23 80,69 42,88`

| State | top | left | right | glyph |
|---|---|---|---|---|
| Valid under the rule / signaling | `#6FE0BE` | `#2FA383` | `#1D6F58` | ✓ on top face (large size only) |
| Would be invalid | `#FFB07A` | `#E0702E` | `#8F4419` | ✕ |
| Nothing to check / no signal | `#3A3A42` | `#2A2A30` | `#1E1E22` | none |
| Not mined yet (ghost) | none, stroke `#5A5A63` dashed | | | none |

Flat colours in grids and bars: valid `#3FBF9A`, would fail `#E0702E`, no signal `#2A2A30`, not mined = 1px inset `--line`. Links between cubes are 3–4px rounded bars in `--line-strong`.

Sizes:
- Consensus page: 84×92 cubes.
- Widget: 28×31 cubes.
- Miners panel: a single 46×50 cube as an icon.

### 3.4 Gate states
| State | Icon | Chip text | Meaning |
|---|---|---|---|
| `pass` | filled `--good`, ✓ | Passed | evidence meets the rule |
| `part` | `--info-ground`, 2px `--info` ring, ½ | Part-way | some evidence, not all |
| `open` | `--accent-ground`, 2px `--accent` ring, ! | Blocking | the rule fails now and it is the current blocker |
| `unmeasured` | transparent, 1.5px `#8A7A3A` ring, ? | Not measured | the data to judge it doesn't exist yet |
| `todo` | transparent, 1.5px `--line-strong` ring | Later | not reached yet |
| `nodata` | 135° hatch `#26262B` | No data yet | tracked, nothing extracted |
| `history` | as `todo` | History not tracked | deployed BIP, not reconstructed |

Gate bars (widget, homepage, tab strip) use the same colours as 5–8px rounded bars. A `part` bar is half `--info`, half `--line`.

### 3.5 Sample treatment (required)
Anything fed by `consensus-sample.ts` must say so on screen:
- **Pills:** a dashed pill, `border: 1px dashed #6A6488; color: #C9C3E8`, reading "Sample" or "Sample · until the chain series is collected".
- **Dots and cards:** sample dots get a 1px dashed outline; sample cards and lanes get dashed borders.
- **Removal:** when a real source replaces a fixture, the badge disappears because `sample` is false. Never hard-code the badge.

### 3.6 Motion
Motion is limited to three things:
- the widget accordion: `grid-template-rows: 0fr → 1fr`, 350ms ease, with content opacity 0 → 1;
- the chevron rotating 180°;
- focus fades on the signal map (200ms opacity).

All of it is off under `prefers-reduced-motion: reduce`.

---

## 4. Readiness gates (the state engine)

Seven gates, in this order:

| # | key | Label | Rule (pass) | Otherwise |
|---|-----|-------|-------------|-----------|
| 1 | `spec_complete` | Spec complete | `bip.status` is Complete or Deployed | `open` (a Draft is blocked on its own spec) |
| 2 | `runs_in_full_node` | Runs in a full node | an implementation claim for Bitcoin Core with state `shipped` or `merged` | `part` if any implementation is shipped, merged, partial, proof-of-concept or in review (for example signet in Inquisition); `todo` if none; `nodata` if nothing extracted |
| 3 | `objections_answered` | Objections answered | no objection claim with `status != addressed` | `open`, with the count |
| 4 | `every_group_spoken` | Every group has spoken | each stakeholder group has at least one proposal-scope stance on the current spec | `unmeasured` while `people.yaml` has no groups (true today) |
| 5 | `activation_method` | Activation method in the spec | the spec has a deployment (mechanism + parameters) | `open` when the BIP is Complete without one (BIP 54: from `road.yaml`'s gap step); `todo` for Drafts |
| 6 | `signaling_lockin` | Signaling and lock-in | locked in | `part` while a signaling window is open; `todo` before a deployment |
| 7 | `active_mainnet` | Active on mainnet | `bip.status` is Deployed | `todo` |

Rules:
- **Deployed overrides:** when gate 7 passes, gates 1, 2, 5 and 6 pass, and gates 3 and 4 show `history`. The BIP leaves the ranking and is listed under "Already active".
- **Ordering** (Consensus page and homepage): gates passed (desc), then part-way (desc), then BIPs with positions before those without, then fewer open objections, then BIP number. Positions never change the order beyond that tie-break.
- **Verdict label:**
  - Draft: "Gathering positions".
  - Complete and not Deployed: "Not yet" (the BIP is in consensus mode).
  - Deployed: "Active".
- **Blocking line:** list the gates in `open`, in gate order ("Blocked by objections answered and activation method").

`expected/gates.expected.json` holds the expected output at commit `c70f0fb`. Use it as a test fixture. The data has moved since the boards were drawn, so where the two differ the data wins:
- 360 now has 86 open objections;
- 361 and 460 now have claims;
- 141 and 341 are tracked and Deployed.

---

## 5. The views

### 5.1 Consensus tab (BIP page)
Reference: `reference/boards/CTab.dc.html`. The tab label is "Consensus", and its count pill shows the verdict label.

Order inside the tab:

**5.1.1 Data-check banner** (`--accent-ground`).
- Shown only when `handle-merges` for this BIP is non-empty.
- Copy: "N developers appear under more than one handle (A / a, B / b …). This view treats them as one person each, which brings X stances down to Y."
- Link: "Merge them in people.yaml".
- `fixtures/handle-merges.bip54.json` is a real observation. Move it into whatever data-check mechanism the site already has, or compute it.

**5.1.2 Header.** Eyebrow "Consensus · soft fork", h2 "Is it safe to activate?", a lead line, and two pills: "Real: developers" and "Sample: companies, miners, economic nodes, sentiment".

**5.1.3 Signal map + verdict: one panel, two columns.**

Left column, the wheel, titled "Signal map" (eyebrow) / "Who stands where" (h3):
- **Geometry:** 510×564 at desktop, centre (255, 282). Draw it as SVG with a viewBox so it scales down on phones.
- **Sectors** (degrees clockwise from 12 o'clock):
  - Miners 6–114, ring r=168;
  - Economic nodes 126–234, r=168;
  - Devs & companies 246–354, three rows at r = 192, 165, 138.
- **Sector labels** are buttons: top-left, top-right and bottom-centre.
- **Inner ring:** r=168, 1px `--line`.
- **Core:** a 120px `--card` circle reading "Verdict / Not yet".
- **Outer ring, public sentiment:** 120 ticks, 2×19px, every 3° at r=240, coloured support/unsure/oppose from the sentiment fixture. Opacity 0.4, or 0.95 when sentiment is focused.
- **Dots:** sorted within each sector by stance (ACK, conditional, NACK, silent), then current-spec first, then weight.
  - Sizes: miners 8 + share×0.9; economic nodes 11–13; developers 7 + statements×0.25 (max 13); all ×1.3.
  - Before-current-spec dots at 40% opacity.
  - Sample dots with a dashed outline.
  - Silent participants as hollow dots.
  - Selected dot: a 2px ring with a 2px gap.
- **Focus:** tapping a sector label or a verdict group row dims the other sectors to 12%.

Right column (`border-left: 1px --line`), the verdict:
- "Verdict", then "Not yet." at 44px, then the computed sentence.
- **Four group rows:** Miners, Economic nodes, Devs & companies, Public sentiment. Each has an icon, title, Real/Sample tag, a sub-line, a value and a status. They are toggles that share focus state with the wheel.
- **Gate strip:** "Readiness gates 1 of 7 · 2 blocking", 7 bars, and the blocking line.

Below both columns, in the same panel:
- **Selection card:** group, name, stance chip, version chip, statement, evidence and link. For real developers the evidence line ends "· not signed" (placeholder for a future signed state).
- **Legend:** seven items, as on the board.

**5.1.4 Section header.** "Four groups, four ways to say where they stand" / "How each group tells BipWatch", with one lead line. Keep the header; the "how" content itself is the placeholder (5.6).

**5.1.5 Group sections**, in this order:
1. **Miners** and **Economic nodes** side by side, wrapping on narrow screens.
2. **Developers & companies**, full width.
3. **Public sentiment**, full width, in a dashed `#0B0B0D` box.

Miners (sample):
- **Headline row** on `--inset`: a 46px valid cube, then "94% of this period's blocks already valid", then "1,206 of 1,284 … · 78 would fail, most from Tern Mining", then "See every block →" linking to `/consensus/`.
- **Pool rows:** sorted by blocks this period. Each row has the name, "N blocks", a stance chip, a green/orange bar scaled to the largest pool, "% valid" (orange text if any would fail) and the pool's note.
- **Version-bit signaling row:** two grey cubes plus a ghost, "Version-bit signaling: nothing to signal yet", "Waits for gate 5", and an empty bar with a 90% mark.

Economic nodes (sample): the four-part bar (enforcing, committed, silent dashed, opposed), the four counts, the line "counted, not weighted", and the entity rows.

Public sentiment (sample): the support/unsure/oppose bar, its numbers, the response counts, an 8-week trend of bars, "One person can vote many times…", and an "Add your view" button (disabled, or linking to the explanation page).

**5.1.6 Developers & companies: stance timeline (real developers, sample companies)**
- **Lanes:** ACK, Conditional, NACK. Each lane label shows "N people · M on vCURRENT".
- **Companies lane:** a dashed sample lane at the bottom.
- **X axis:** dates of each person's latest proposal-scope stance. A 7% "earlier" gutter on the left holds anything before 2024-01-01; 2024-01-01 → 2027-01-01 spans the remaining 91%. Ticks every 6 months.
- **Current spec band:** a green 2px line plus a 7%-opacity band from the date the current version reached Complete (BIP 54: 2026-05-22), labelled "v1.0.0 · Complete".
- **Faces:** a 30px circle with initials per person, filled when on the current spec and faded with a coloured ring when earlier. Avoid collisions by stacking within the lane (minimum horizontal gap about 3.4% of the track); lane height grows with the number of stack levels.
- **Changed stances:** a white 9px badge on people whose stance moved lanes over time.
- **Selection:** tapping a face draws that person's earlier stances as faint dots in their lanes, and fills the card below:
  - avatar, name, role line ("Author · N stances on the proposal · M claims on BIP 54");
  - stance chip, version chip, and a provenance chip reading "Extracted · not signed";
  - statement, quote with source and date ("quote matched" when verified);
  - "How their stance moved": a run of lane changes with their month;
  - buttons: a primary action (placeholder, see 5.6) and "Open the message".
- **Took part, no stance yet:** chips for people with two or more claims on the BIP and no proposal-scope stance, each with their claim count.
- **Open objections:** the four newest, then a link to What it needs.

### 5.2 Consensus page `/consensus/`
Reference: `reference/boards/CAll.dc.html`.

1. **Title block:** eyebrow "Consensus · soft forks", h1 "Which soft forks are closest to activation", lead, pills.
2. **Four tiles:**
   - open soft forks (tracked and not yet tracked);
   - closest to activation (`--info-ground`);
   - people with a position;
   - active on mainnet.
3. **Chain view** (sample until the chain series exists):
   - **Header:** eyebrow "The chain, block by block". The h2 is computed: "If BIP 54 activated now, P of every 100 blocks would already be valid". Under the bits lens: "No block is signaling for a soft fork right now".
   - **Lens toggle:** "BIP 54 · coinbase rule" | "Version-bit signaling".
   - **Chain strip:** the 10 latest blocks as 84×92 cubes linked left to right; the newest is labelled "tip · N min ago"; then a ghost "next block · ~10 min". Each cube is a button showing height, pool and age.
   - **Selected block card:** "Block H · pool · age", a verdict chip, and three checks.
     - BIP 54 lens: coinbase nLockTime (`height − 1` passes, `0` fails); coinbase nSequence (not final passes, `0xffffffff` fails); readiness tag.
     - Bits lens: version bits, active deployments (none), closest to one (BIP 54).
   - **Legend:** four entries.
   - **Period grid:** "This difficulty period, all 2,016 blocks", with mined / to go / period number. 84 columns × 24 rows, one cell per block, read left to right then top to bottom. Footer: first height, and ready vs not ready.
   - **Pool bar:** per pool, a valid segment then a would-fail segment, with a key below sorted by most failing. Under the bits lens it is grey with block counts.
4. **The road, BIP by BIP:** a matrix with one row per ranked BIP:
   - BIP column: number, title, and "Closest · N of 7 passed · blocked by …";
   - seven gate cells;
   - "Who has spoken": one 8px dot per person, coloured by stance, faded when before the current spec.

   Then three greyed rows of soft forks not tracked yet, and a row "Show N more open soft forks not tracked yet". A "How the order works" disclosure explains section 4's rule in one sentence.
5. **Selected BIP detail:** a lead sentence and the seven gate rows with evidence, linking to its Consensus tab.
6. **Already active on mainnet:** deployed soft forks, newest first, each with a green dot.

### 5.3 Consensus widget (BIP page)
Reference: `reference/boards/CWidget.dc.html`. The widget sits under the lifecycle bar and has three states, chosen by section 4's verdict label.

| State | When | Look | Headline |
|---|---|---|---|
| Gathering positions | Draft soft fork | `--panel`, grey eyebrow | "Still a Draft: the spec has to settle first" + facts |
| Consensus mode | Complete, not Deployed | `--panel`, orange eyebrow "Consensus mode · soft fork" (no coloured top border) | "Not ready to activate: N gates are blocking" |
| Reached | Deployed | `#0B1A14` with a `#1F4A3A` border, green eyebrow | "Enforced on mainnet since block H", plus lock-in and method facts |

Every state contains:
- **Header:** left, eyebrow, h2 and lead; right, a big figure ("1 of 7 gates passed", or "Active since …") and tags.
- **Gate track:** 7 columns, each with a bar, an 18px icon, the label and an evidence line.
- **Mini chain row** on `--inset`, with an accordion:
  - **Folded:** 12 mini cubes, a ghost, a one-line reading, a sub-line, and a "Show blocks ▾" button (`aria-expanded`, `aria-controls`).
  - **Unfolded:** the 350ms reveal (3.6), then a compact period grid with a title and meta, a pool bar (consensus mode only), a sample pill, and "Open the chain view on the Consensus page →".
  - **Per state:** gathering positions shows grey cubes and "Nothing to read in blocks yet"; consensus mode shows green/orange cubes, the readiness reading, and opens by default; reached shows green cubes, "Every block since H enforces …", and the lock-in period (marked illustrative until real data exists).
- **Footer:** three facts and a CTA ("Open the Consensus tab →", or "See how activation went →").

Taproot facts come from `fixtures/taproot-activation.historical.json`. Verify them before shipping.

### 5.4 Homepage module
Reference: `reference/boards/CHome.dc.html`.
- **Header:** eyebrow "Soft forks · road to activation". The h2 is computed: "BIP N is closest to activation, but [first blocking gate in plain words]". Plus a live-data pill and "All N open soft forks →".
- **Left card:** a link to the closest BIP's Consensus tab. It shows chips, the title, "N of 7 gates", a large gate track with labels, the "Blocked by …" line, and "This week:" (claims dated within the week export's range, summarised by kind and person).
- **Right column, "Next in line":** ranked BIPs 2–5, each with a 7-bar mini track, why it is where it is, and an optional orange "this week" line when it was the busiest. Then "N more open soft forks not tracked yet →".
- **Footer:** "Last soft fork activated: …", and "Ordered by gates passed, never by how many people agree."

### 5.5 Copy rules
- Sentence case, short sentences, no exclamation marks.
- Numbers come from data, and dates are written as "22 May 2026".
- Never write that a group "supports" or "rejects" as a whole, and never show a support percentage outside the sentiment box.

### 5.6 "How they tell us" placeholder
Every group section ends with a `HowTheyTellUs` slot. Until the protocol is defined, render a quiet `--inset` box: "How [group] tells BipWatch · coming soon". The developer card's "Ask to sign" button and the companies' "Verify" button render as disabled, with a tooltip "Not available yet".

Do not ship the proposal copy from the boards: the statement format, `/.well-known/bipwatch.json`, `/bip54:ready/` tags, Nostr polls. It is there only to show where the slot sits.

---

## 6. Data

### 6.1 Real (from `data/`, at build time)
| Need | Source |
|---|---|
| BIP status, version, title, layer | `bip.yaml` |
| Latest stance per person | claims with `kind: stance`, `scope: proposal`, latest `source.date` per `canonicalName(subject.name)`, plus any handle-merge list |
| Statements per person, history of lane changes | the same claims, all of them, sorted by date |
| Silent participants | people with ≥ 2 claims of any kind on the BIP and no proposal-scope stance |
| Open objections | `kind: objection`, `status != addressed`, newest first |
| Implementations (gate 2) | `kind: implementation` and its `implementation.state` |
| Gate 5 for BIP 54 | `road.yaml` activation-method step (`gap`) |
| Version currency | `isStale(applies_to_version, bip.version)` and `versionLabel` from `view.ts`. "Current spec band" starts on the date of the status change to Complete (from the spec history) |
| This week (homepage) | claims whose `source.date` falls in the week export's range |

### 6.2 Sample (from `fixtures/`, until real feeds exist)
| File | Feeds | Replaced by |
|---|---|---|
| `chain-period.sample.json` | chain strip, period grid, pool bars, miners headline | the chain series export (SPEC.md 6.3): per block height, pool, version, coinbase nLockTime, coinbase nSequence, tag |
| `pools.sample.json` | miner rows, miner dots | pool attribution + stances from the future protocol |
| `economic-nodes.sample.json` | economic node panel and dots | future protocol |
| `companies.sample.json` | company dots, companies lane | future protocol |
| `sentiment.sample.json` | outer ring, sentiment panel | future protocol |
| `taproot-activation.historical.json` | widget "reached" state | the chain series, or a reviewed data file |

`consensus-sample.ts` wraps each fixture as `{ sample: true, data }`. Components read only that shape, so swapping in a real source is one loader change.

---

## 7. Interaction and URL state

| State | Where | URL |
|---|---|---|
| Active tab | BIP page | `#consensus` (same hash pattern as the other tabs) |
| Signal map focus group | tab | `?focus=miners\|econ\|signed\|sentiment` |
| Selected dot / person | tab | `?who=<name or id>` |
| Lens | `/consensus/` | `?lens=bip54\|bits` |
| Selected block | `/consensus/` | `?blk=<height>` |
| Selected BIP | `/consensus/` | `?bip=<n>` |
| Widget accordion | widget | not in the URL. Consensus mode starts open; the others start folded |

Without JavaScript every view renders complete: the first selection is pre-rendered, accordions are open, and tabs fall back to the site's existing no-JS pattern.

## 8. Accessibility and layout
- **Controls:** every control is a real `<button>` or `<a>`. Toggles use `aria-pressed`; accordions use `aria-expanded` + `aria-controls`; selection cards use `aria-live="polite"`.
- **Labels:** each dot, face and cube carries an `aria-label` (name, stance, version or height, pool, valid). The period grid is `role="img"` with a summary label.
- **Colour:** never the only carrier. Cubes carry ✓ or ✕, rings mark conditional and NACK, and "spec changed since" is written out.
- **Targets:** at least 44px for tiles, rows and cubes. Timeline faces are 30px with a 44px hit area.
- **Layout:**
  - Width up to 1240px with 20px gutters.
  - Below about 960px the wheel and verdict stack (wheel first), the miners and economic-node panels stack, and the timeline scrolls sideways inside its box (min-width 900).
  - On phones the chain strip scrolls sideways and the period grid keeps its 84 columns.
  - Nothing scrolls the page sideways.

## 9. Open decisions (do not guess; leave a TODO and keep the default)
1. **Period grid granularity in the widget:** the board groups 6 blocks per cell and colours a cell orange if any block fails, which overstates failures. Default to one cell per block (as on the Consensus page) unless told otherwise.
2. **Pool bar labels:** the bar is unlabelled on the boards. Default to labelling segments on hover, plus the key list.
3. **Consensus tab vs Positions:** both tabs exist on soft-fork BIPs for now.
4. **Homepage ordering:** this week's activity does not affect it.

## 10. Acceptance
- [ ] The tab, page, widget and homepage module match the boards' layout and copy at 1440px and at 390px.
- [ ] `consensus.ts` reproduces `expected/gates.expected.json` for the data at `c70f0fb`, with unit tests.
- [ ] Every sample-fed element shows the Sample treatment, and removing a fixture's `sample` flag removes it.
- [ ] No support or opposition percentage appears outside the sentiment box, and no gate depends on a count of ACKs.
- [ ] All selections and lenses survive reload through the URL.
- [ ] axe reports no violations; everything works by keyboard; nothing animates under reduced motion.
- [ ] `npm run build` and `npm test` pass, with no runtime network calls.
