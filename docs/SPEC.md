# BipWatch: product and technical spec

This is the handoff document for anyone, human or coding agent, picking up BipWatch. It records what the project is, what has been decided and why, what exists in this repo today, and what to build next with acceptance criteria.

Read it top to bottom once. After that, section 6 (next work) is the part you will come back to.

Last updated 2026-11-05, at commit `26c3993`.

---

## 1. What BipWatch is

BipWatch (bipwatch.com) makes Bitcoin Improvement Proposals easier to understand, evaluate and contribute to.

It is an **open layer of data, metadata and evidence on top of the BIP repository** (github.com/bitcoin/bips). The BIP repo holds the specs. BipWatch adds sourced context around each spec: what problem it solves and how well that problem is evidenced, who is implementing it, what objections and open questions exist, who has taken a position, and what the proposal still needs.

That layer is rendered through **stage templates**, so each page answers the question that matters for the proposal's stage of life.

### The main job: what is there to do

The site's most important job (owner, 2026-11-13) is to show **what work would move each BIP forward**: which tasks, of which type of work (protocol design, spec writing, engineering, testing, review, research, UX and design, coordination, activation: grouped by who would pick it up), raised by whom, and whether they are still open. A visitor who wants to help should leave a BIP page knowing what to pick up.

Everything else serves that. Stances matter as input: a conditional stance names a task, a NACK or "needs research" names a blocker, and for consensus BIPs who has not yet spoken is itself the work. Extraction priorities follow from this: open work (tasks, open questions, objections, each with an area and a status) comes before more stances.

Status (2026-11-13): claims have a `task` kind and an `area` field. The `work` extractor (`npm run extract -- --task work`, prompt v2) reads each document with the current spec text (cached) and the later replies in its thread, so it can mark items the spec or the thread already settled as `addressed`; work on companion BIPs is left to them. A dry run on 21 BIP 352 documents gave 10 items at about 4.7k billed-equivalent tokens per document. BIP pages show the items under "What needs doing", by area, open first. The stance bot is paused (`EXTRACT_ENABLED=false`) until the work task joins it.

Prompt v3 (same day) also records work on what the BIP needs to be used: companion BIPs (BIP 375 and 376 for PSBTs), draft specs built for it (the light-client specification) and ecosystem support, each named in a claim's `part_of`. The companions' current text is cached context for judging their status, names already in use are passed back so they stay consistent, and commit messages are skipped. A 30-document BIP 352 dry run gave 34 items at about 8k billed-equivalent tokens per document.

Prompt v4 (same day, owner's request): the `area` values are types of work by contributor. `spec` split into `design` (deciding how it works) and `writing` (editing the document), and `implementation` became `engineering`; the 105 existing `spec` items were relabelled by `npm run relabel-areas` (statement and quote only, 18k tokens), giving 101 design and 4 writing. Pages group by type of work, then by piece (the BIP itself first).

The daily extraction bot (`.github/workflows/extract.yml`) runs both tasks, open work and stances, for every tracked BIP, one pull request per BIP and task. Work v4 declares `continuesFrom: [3]`, so it carries on from v3's cursor instead of re-reading documents (a task version only does this when its change does not call for re-reading).

"What it needs" (2026-11-14) is the overview above the open work, and is now generated rather than written once. `npm run needs` gives the model a one-line-per-claim digest of the BIP (problems and evidence, implementations, open and addressed work with type and piece, dissenting positions) and gets back a 0-5 score, a short rationale and the claim ids for each dimension; code checks the ids exist. `NEED_AREAS` (in `@bipwatch/data`) says which types of work bear on each dimension, so each card links to its open items below. The `needs` workflow reassesses BIPs whose claims changed (or that have no assessment yet) and opens a PR on the `bot/needs` branch, so an unmerged one is replaced rather than duplicated. It ran weekly until 2026-12-08 and now runs daily at 06:41 UTC, so a page says "claims are newer" for a day at most once its PR is merged. About 6k billed tokens per changed BIP.

Open work is closed by `npm run recheck` (the `recheck` workflow), only with a verbatim quote that code finds in a message or the spec. Weekly (Mondays) it reads the threads of open items with new messages. Since 2026-12-10 it also runs daily for spec changes: for each tracked BIP whose `spec.synced` moved since the last check (a merged pull request moves it), the open items raised before that day are checked against the new spec text (`--spec-changed`; the daily run adds `--no-threads`). Those runs are recorded as task `recheck-spec`, with the day of the change as cursor.

### Principles

These came out of the design work and should constrain every implementation decision.

1. **Nothing public without a source.** Every claim links to where it came from and carries a short verbatim quote as proof. The statement is BipWatch's reading; the quote is the evidence.
2. **Code first, LLMs only for language.** Anything a program can determine on its own (status, dates, authors, signaling counts, mentions of a BIP number) is done in code. LLMs only read prose: stances, objections, summaries.
3. **People approve, machines propose.** Automated output is marked as proposed until a person reviews it (`reviewed_by: null` shows as pending review), except facts that code can verify alone. Since 2026-12-08 the bot pull requests (claims, needs, topics, rechecks, the lead story and header sync) merge themselves once validation passes, because there is too much output to review before it lands; review happens afterwards, and a review tool is future work.
4. **Consensus is not a vote.** Never show support percentages. Show who has spoken, what they said, how verifiable it is, and who has not spoken.
5. **Low maintenance.** Static site, scheduled jobs, one database. No servers to babysit beyond what is strictly needed.
6. **Open by default.** Data is CC0, the API is the same data the site uses, and anyone can fork the record.

### Initial scope: the focus BIPs

Chosen by the owner on 2026-11-13: three consensus proposals and three application-layer ones (353 and 321 count as one pair).

| BIP | Title (from the spec header) | Layer | Status | Record |
|---|---|---|---|---|
| 54 | Consensus Cleanup | Consensus (soft fork) | Complete | tracked |
| 448 | Taproot-native (Re)bindable Transactions | Consensus (soft fork) | Draft | tracked |
| 360 | Pay-to-Merkle-Root (P2MR) | Consensus (soft fork) | Draft | tracked |
| 352 | Silent Payments | Applications | Complete | tracked |
| 77 | Async Payjoin | Applications | Draft | tracked |
| 353 + 321 | DNS Payment Instructions + URI Scheme | Applications | Complete | tracked (as a pair) |
| 324 | Version 2 P2P Encrypted Transport Protocol | Peer Services | Deployed | tracked (layer example) |
| 22 | getblocktemplate - Fundamentals | API/RPC | Deployed | tracked (layer example) |
| 375 | Sending Silent Payments with PSBTs | Applications | Draft | tracked 2026-12-07 |
| 361 | Post Quantum Migration and Legacy Signature Sunset | Consensus (soft fork) | Draft | tracked 2026-12-07 |
| 322 | Generic Signed Message Format | Applications | Complete | tracked 2026-12-07 |
| 93 | codex32: Checksummed SSSS-aware BIP32 seeds | Applications | Draft | tracked 2026-12-07 |
| 458 | Half-Aggregation of BIP 340 Signatures | Applications | Draft | tracked 2026-12-07 |
| 460 | CISA for Taproot Key Path Spends in SegWit v2 | Consensus (soft fork) | Draft | tracked 2026-12-07 |
| 141 | Segregated Witness (Consensus layer) | Consensus (soft fork) | Deployed | tracked 2026-12-07 |
| 341 | Taproot: SegWit version 1 spending rules | Consensus (soft fork) | Deployed | tracked 2026-12-07 |
| 139 | Wallet Metadata Export Format | Applications | Draft | tracked 2026-12-11 |
| 138 | Compact Encryption Scheme for Non-seed Wallet Data | Applications | Draft | tracked 2026-12-11 |
| 329 | Wallet Labels Export Format | Applications | Draft | tracked 2026-12-11 |
| 392 | Silent Payment Output Script Descriptors | Applications | Draft | tracked 2026-12-11 |
| 39 | Mnemonic code for generating deterministic keys | Applications | Deployed | tracked 2026-12-11 |
| 32 | Hierarchical Deterministic Wallets | Applications | Deployed | tracked 2026-12-11 |

Added by the owner on 2026-12-07, ranked by archive activity in the last 90 days and the last year (Deployed BIPs and numbers without a spec left out): 375 (BIP 352's PSBT companion), 361 (the migration that pairs with 360), 322 (Complete; adoption is the question), then 93, 458 and 460. Summaries come from each spec's abstract and, with the aliases, are pending owner review. Until the needs job has run, their pages say tracking has just started.

Also added by the owner on 2026-12-07: 141 (SegWit) and 341 (Taproot), the two most recent soft forks, so the consensus page has finished activations to learn from: who spoke, which objections came up, and how activation was settled. Their aliases name the activation debates rather than the bare words "segwit" and "taproot", which appear in thousands of threads about other proposals (about 1,850 and 2,270 archive documents).

Added by the owner on 2026-12-11, for user-facing wallet work, chosen from the untracked Applications BIPs with the most people posting in threads about them over the last 90 days: 139 (wallet metadata export), 138 (encrypted wallet backups) and 329 (labels export), which together cover moving a wallet between apps; 392 (silent payment descriptors, next to 352 and 375); and 39 (seed phrases) and 32 (HD wallets), the base every wallet builds on, which are discussed again around post-quantum migration. 39 and 32 are `standard-everywhere`, so they stay out of the proposals page's most active ranking, and they have no aliases: "mnemonic", "seed phrase" and "HD wallet" appear in hundreds of threads about other proposals. Summaries come from each spec's abstract and, with the aliases, are pending owner review.

**One BIP per layer** (owner, 2026-11-13), because each layer will get its own page design: what a proposal needs, and what "adopted" means, differ by layer. Consensus (soft fork) has 54, 448 and 360; Applications has 352, 77 and 353 + 321; Peer Services has 324; API/RPC has 22. Consensus (hard fork) has no open BIPs, so none is tracked. The examples also cover the stages: Draft (448, 360, 77), Complete (54, 352, 353, 321) and Deployed (324, 22).

All are tracked since 2026-11-13: `bip.yaml` facts generated from each spec header (the header sync confirms they match), with a BipWatch category, stage template, adoption measure, summary and aliases written by hand (summaries and aliases pending owner review). `people.yaml` maps the authors' GitHub logins to their names. None has claims or a needs assessment yet; the extraction bot backfills stances from the archive (about 2,250 documents across the six, roughly $20 over a week at the default daily cap). 448, 360 and 77 are Drafts, so they need the `draft` stage template; 54 and 448 and 360 are consensus changes, so they are where the consensus signaling module and the chain series (6.3) matter.

---

## 2. Concepts

### Official BIP statuses (BIP 3)

`Draft`, `Complete`, `Deployed`, `Closed`. BipWatch stores the official status untouched, then adds its own classification.

### BipWatch categories (user-facing)

Stored in `bip.yaml` as `bipwatch.category`. They exist because the four official statuses do not tell a reader the practical state of a proposal.

| Category | Typical official status | Meaning |
|---|---|---|
| `idea` | none yet / Draft | Is this a real problem? |
| `in-development` | Draft | Spec still moving, needs review |
| `needs-consensus` | Complete, Layer is a consensus change | Only consensus (activation) is missing |
| `ready-to-build` | Complete | Can ship wallet by wallet or node by node |
| `live-patchy-adoption` | Deployed | Shipped but adoption is uneven |
| `standard-everywhere` | Deployed | Broadly supported |
| `fading` | Deployed | Officially live, but the ecosystem is moving away (e.g. BIP 70, 37, 125) |
| `closed-replaced` | Closed | Withdrawn or superseded |

### Stage templates

(Superseded 2026-11-14 by the page templates spec: one shared frame for every BIP, plus layer modules chosen by `bipwatch.page` — `default`, `applications` or `consensus` — set only once the data those modules read exists. `bipwatch.template` was removed.) Each stage template was one page layout answering one question. The **layer** changes what a stage means: "deployed" for a soft fork means activation plus onchain usage; for BIP 352 it means wallet coverage, because silent payment outputs cannot be told apart onchain. That is recorded as `bipwatch.adoption_measure`.

| Template | Question | Modules (planned) |
|---|---|---|
| `idea` | Is this a real problem? | Problem-evidence board, prior-art lineage |
| `draft` | Is the design converging? | Spec-stability chart, review heatmap by section, design-space map of competing proposals, author heartbeat |
| `complete` | Is it getting built? | Implementation matrix, test-vector conformance, interop matrix, adoption funnel; consensus signaling module for consensus-layer BIPs |
| `deployed` | How much is it used? | Adoption curve, errata log, "built on this" dependency graph |
| `closed` | Why did it end? | Post-mortem card, revival signals |

Every template also shows the **needs assessment** (below). Only `complete` is implemented so far.

### Needs assessment

Six dimensions, each scored 0 to 5 (5 = no help needed, `null` = not enough evidence to score). Every score must cite claim ids from the same BIP. Optional `help_wanted` lists concrete asks for contributors.

`problem_evidence`, `technical_maturity`, `ux_exploration`, `implementations`, `ecosystem_awareness`, `coordination`.

### Consensus signaling module (designed, not built)

For BIPs in `needs-consensus`. **Planned in `docs/CONSENSUS.md` (2026-12-08)**: four groups, how each one signals, and the order of work. The UI is specified in `docs/consensus-ui/SPEC.md` (four views: a Consensus tab, `/consensus/`, a widget on BIP pages and a homepage module), built 2026-12-08 in `site/src/components/consensus/` with the gates and positions in `site/src/lib/consensus.ts`; miners, economic nodes, companies and sentiment still read the sample fixtures and say so. Design decisions already made:

- Rows are four stakeholder groups (owner, 2026-12-08; replaces the earlier six): devs & companies, miners, economic nodes, public sentiment. Sentiment is context only, never part of a verdict.
- Vocabulary is Bitcoin Core's review language: Concept ACK, Approach ACK, ACK, NACK, conditional (condition stated), needs research, no public position. Objections get their own list with status open / addressed / disputed.
- Signals are ranked by verifiability: (1) onchain or network data, (2) signed attestations (nostr, PGP, BIP-322), (3) sourced public statements, (4) unverified sentiment, shown separately and never counted.
- Every signal is pinned to a spec version. When the spec changes materially, earlier signals are flagged as possibly stale.
- Show coverage ("4 of the 10 largest pools have said anything"), not support ratios.
- Economic node identity and weight: published reserve addresses with BIP-322 signatures are the strongest mechanism. Self-reported volumes and node counts are unreliable; exclude them or show ranges.
- v1 ships only sourced statements and signed attestations.
- **First version built (2026-11-06)**, `site/src/components/Positions.astro`, on the `complete` template as "Who has taken a position". It shows stance claims only (sourced statements; no signed attestations, chain data or stakeholder groups yet), in three blocks: positions on the proposal (latest per person, earlier ones listed under it), on changes to the spec, and on implementations (grouped by pull request or discussion thread, collapsed, newest first). No counts per stance and no colours that read as a score. Each position shows its quote, source, review state and the spec version it was made against; proposal positions get a "spec changed since" flag when the spec's MAJOR or MINOR version moved after them (BIP 352's changelog makes PATCH non-material). Not yet: stakeholder groups, coverage ("4 of the 10 largest pools"), who has not spoken, objections with status alongside.

---

## 3. Architecture

Git holds the truth, Postgres holds the work, the site is static.

```mermaid
flowchart TD
  subgraph Sources
    S1[BIP repo]
    S2[GitHub PRs and reviews]
    S3[Delving Bitcoin]
    S4[bitcoin-dev mailing list]
    S5[Chain and network]
    S6[Builders]
  end

  subgraph Collect["Schedule and collect (code)"]
    SCH[Scheduler<br/>GitHub Actions cron]
    COL[Collectors<br/>one per source, cursor-based]
    FR[Freshness monitor]
  end

  subgraph Process
    RAW[(Raw archive<br/>Postgres)]
    NORM[Normalize and link<br/>BIP mention tagging]
    IDX[(Indexes<br/>mentions, full text, pgvector)]
    LLM[LLM extractors<br/>fixed JSON output]
    VAL[Validator<br/>quote must match source]
  end

  subgraph Review
    AUTO[Auto-accept<br/>facts code can verify]
    PR[Bot PRs<br/>merge once valid, pending review]
    IN[Contribution intake<br/>signed statements]
  end

  subgraph Open["Open layer"]
    TS[(Time-series store<br/>daily CSV snapshots)]
    REPO[(data/ in git<br/>source of truth)]
  end

  subgraph Publish
    BUILD[Static build<br/>Astro]
    OUT[BIP pages · JSON API · feeds · search]
  end

  S1 & S2 & S3 & S4 & S5 & S6 --> COL
  SCH --> COL
  COL -.-> FR
  COL --> RAW --> NORM --> IDX --> LLM --> VAL
  VAL -- retry once --> LLM
  NORM -- facts --> AUTO
  VAL -- proposals --> PR
  S6 -. signed .-> IN --> PR
  AUTO --> TS
  AUTO --> REPO
  PR -- merge --> REPO
  IN --> REPO
  TS --> BUILD
  REPO --> BUILD --> OUT
```

### Decisions

| Question | Decision | Why |
|---|---|---|
| Source of truth | YAML files in `data/`, JSON Schema checked in CI | Versioned, reviewable, forkable; review happens as pull requests |
| Database | One Postgres (managed, with pgvector) | Working memory only: raw archive, job state, indexes, time series. Never queried by the site. Rebuildable from sources plus `data/` |
| Indexes | BIP-mention index (code), Postgres full text, pgvector embeddings; Pagefind for public search | No separate search engine or vector DB |
| LLM use | Small single-purpose functions with structured JSON output. One retry on validation failure, then drop and log | Every claim must be traceable to a quote; no autonomous agent writes to the record |
| Review | Bot opens one PR per BIP per run against `data/`; merge is approval | Public audit trail, no admin UI to build |
| Jobs | GitHub Actions scheduled workflows in v1 | Free, logged, no server. Move to a worker with pg-boss when anything needs to run every few minutes |
| Site | Astro, static output, React islands later for charts | Nothing to run in production |
| Hosting | Cloudflare Pages, direct upload from `build.yml` with wrangler (project `bipwatch`) | Static CDN; Workers later for intake |
| Chain data | Public explorer API for headers, crawler data for node versions in v1 | Own Bitcoin Core node with ZMQ once an activation is live |
| Language | TypeScript end to end | Shared types between collectors, schemas and site |

### Job cadences (proposed)

| Job | Trigger | Cadence |
|---|---|---|
| BIP repo fetch | schedule | 30 min |
| GitHub reviews and issues | schedule | hourly |
| Delving Bitcoin | schedule | 30 min |
| Mailing list | schedule | hourly |
| Chain blocks (coinbase rules, version bits) | schedule | 30 min |
| Node versions | schedule | daily |
| LLM extraction | new linked items | hourly batch |
| Spec-change check | commit touching a tracked BIP | on event |
| Lead story check (model only when out of date) | schedule | daily |
| Site build | merge to main, plus nightly | on event |

---

## 4. What exists in this repo

```
data/                       open data layer (CC0)
  schemas/                  bip, claim, needs (JSON Schema 2020-12)
  bips/0352/                tracked: bip.yaml, needs.yaml, claims/*.yaml (18)
  bips/<NNNN>/              every BIP in bitcoin/bips has one; untracked ones are bip.yaml only
                            (header facts, `tracked: false`), written by `sync-headers --add-missing`
packages/data/              @bipwatch/data: loader (src/index.ts), types, validator CLI
packages/collect/           @bipwatch/collect: migrations, runner, mention index (6.1, in progress)
site/                       Astro 7.4.2 static site
  src/pages/index.astro     tracked proposals + rest of dataset
  src/pages/bip/[number]    picks a stage template per BIP
  src/templates/            Complete.astro, Basic.astro (fallback)
  src/pages/api/            /api/bips.json, /api/bips/<n>.json
.github/workflows/          validate.yml (PRs + main), build.yml (main + nightly)
docs/SPEC.md                this file
```

Commands:

```sh
nvm use                               # Node 22.23.4 from .nvmrc (Astro 7.4.2 needs >=22.23.4)
npm install
npm run validate                      # schema + consistency
npm run validate -- --bips ../bips    # + match spec quotes at the cited revision
npm run dev                           # http://localhost:4321
npm run build                         # validate, then build site/dist
```

The quote check needs a clone of bitcoin/bips next to this repo:
`git clone --no-checkout https://github.com/bitcoin/bips.git ../bips`

### Data model

**`bips/<NNNN>/bip.yaml`**: facts copied from the spec header (number, title, layer, type, status, version, assigned, license, authors as names only, requires, related, discussion links), `spec.revision` (the bitcoin/bips commit it was synced against), and the `bipwatch` block (`tracked`, `category`, `template`, `adoption_measure`, `summary`).

**`bips/<NNNN>/claims/<id>.yaml`**: one claim per file, filename equals `id`.

- `kind`: `problem`, `evidence`, `tradeoff`, `open-question`, `objection`, `stance`, `implementation`, `adoption`.
- `statement`: our words, 10 to 500 chars.
- `source`: `url`, `type` (`spec`, `mailing-list`, `forum`, `github`, `release-notes`, `chain`, `aggregator`, `press`), `retrieved`, optional `revision`, `quote`, `verified`.
  - `quote` is required for problem, evidence, tradeoff, open-question, objection and stance.
  - `spec` sources must cite `revision`; CI matches the quote against that revision (whitespace-normalized, mediawiki bold and italic markers stripped).
  - `verified: true` only once code has matched the quote. Non-spec sources stay `false` until the raw archive exists to check them against.
  - `aggregator` and `press` render as "secondary source". Replace them with primary sources.
- `provenance`: `extracted_by` (`human:<handle>`, `model:<id>`, `bot:<name>`), `extracted`, `reviewed_by` (null until a person approves), `reviewed`.
- Kind-specific: `status` for objections and open questions; `stance`, `scope`, `subject` and `applies_to_version` for stances (`condition` when conditional); `subject` and `implementation` (`state`, `send`, `receive`, `scanning`, `platforms`) for implementations.
- Stance `scope` (added 2026-11-06): `proposal` (the BIP as a whole or its approach), `change` (one edit to its text, usually a bitcoin/bips PR amending it) or `implementation` (code implementing it). An ACK of an amendment is review of that change, not support for the proposal, and the consensus module must show it that way. `change` links the PR when there is one.

**`people.yaml`**: one identity per person who appears under several names or logins (`name` plus `aliases`, matched case-insensitively). Claims use `name`; the validator rejects a subject that is an alias, and extractors map aliases to the name.

**`bips/<NNNN>/needs.yaml`**: the six dimensions with `score`, `rationale`, `evidence` (claim ids), optional `help_wanted`, plus `provenance`.

### State of the BIP 352 seed

- 8 claims quote the spec at `f827c44` and are verified.
- 7 wallet implementation claims come from one aggregator page (spark.money, data as of mid-2026). They are flagged secondary and need primary sources: each wallet's release notes or code.
- Bitcoin Core claim is from PR #35301 via the b10c mirror (depends on secp256k1#1765).
- The needs scores were drafted by Claude and are pending review.
- All 18 claims have `reviewed_by: null`.

### Known gotchas

- Node is pinned in `.nvmrc` (22.23.4) and `engines`; both CI workflows read `.nvmrc`. Astro 7.4.2 refuses to start on older Node. Bump all three together when upgrading Astro.
- npm runs workspace scripts from `packages/data`; the validator resolves `--bips` against `INIT_CWD`.
- Ajv runs in strict mode with `strictRequired: false` (if/then blocks require parent properties) and `allowUnionTypes: true`.
- `@bipwatch/data` ships TypeScript source; the site sets `vite.ssr.noExternal` for it. The loader finds `data/` by walking up from the working directory; `BIPWATCH_DATA` overrides that.
- `site/src/lib/view.ts` holds `API_VERSION`. Bump it on any breaking change to the JSON shape.
- `packages/data/src/types.ts` is hand-written to mirror the schemas. Keep them in step (or generate types from the schemas later).

---

## 5. Working rules

1. Run `npm run validate -- --bips ../bips` before every commit that touches `data/` or `packages/data/`.
2. Never write a claim without a source URL. Never invent or paraphrase inside `quote`.
3. Keep quotes short (well under 300 chars, ideally one clause).
4. Machine-written claims always have `reviewed_by: null`. Only a person sets it.
5. Store author names, not email addresses.
6. One claim per file. New claims go in new files; corrections edit the existing file.
7. Schema changes: update the JSON Schema, `types.ts`, and the validator together, and migrate existing data in the same commit.
8. Facts change in `bip.yaml` only by re-syncing from the spec header at a new `spec.revision`.
9. Small commits with clear messages. CI must stay green on `main`.

---

## 6. Next work

The build order is: (1) schemas and seed, done; (2) static site, done; **(3) collectors and mention index, next**; (4) LLM extractors behind the PR queue; (5) chain and network series; (6) signed contribution intake. Finish the remaining four picks alongside 3 and 4.

### 6.1 Collectors and mention index

Goal: every new item from the four text sources lands in Postgres, is normalized, and is linked to the BIPs it mentions. Status changes on tracked BIPs reach `data/` automatically.

**Postgres host:** Neon (decided 2026-11-05), project `frosty-forest-51716423`, branch `production`, Postgres 18 with pgvector available. `neon.ts` holds the project config; `neon env pull` writes `DATABASE_URL` (pooled, used by collectors) and `DATABASE_URL_UNPOOLED` (used by migrations) to `.env.local`. CI gets `DATABASE_URL` as a repository secret. `001_init.sql` is applied to `production`.

**Progress:** done: package, migrations (`001_init.sql`), runner (cursor, `source_runs`, idempotent storage), mention detection with tests, `bipwatch.aliases`, Neon wiring with an integration test (`npm run test:db --workspace @bipwatch/collect`), the `bips-repo` collector, header sync and its workflow (`.github/workflows/bips-repo.yml`). All four collectors and their workflows (`bips-repo`, `delving`, `mailing-list`, `github`), and the freshness monitor. The runner stores items in batches of 200 (one transaction each, multi-row inserts). Open: done-when item 5 (24 hours of green scheduled runs; started 2026-11-05). `documents` also has `external_id` (unique per source) so edited posts update their row.

**Package:** `packages/collect` (`@bipwatch/collect`), TypeScript, run with `tsx`. CLI: `npm run collect -- --source <id>` and `--all`.

**Tables (migrations in `packages/collect/migrations/`, plain SQL):**

- `source_runs`: `id`, `source`, `started_at`, `finished_at`, `ok`, `items_new`, `items_seen`, `error`, `cursor_before`, `cursor_after`. Drives the freshness monitor.
- `raw_items`: `id`, `source`, `external_id`, `url`, `content_hash` (unique), `fetched_at`, `content_type`, `body` (text), `meta` (jsonb). Append-only.
- `documents`: `id`, `raw_item_id`, `source`, `thread_key`, `author`, `posted_at`, `title`, `body_text`, `url`. One row per post, comment or message.
- `bip_mentions`: `document_id`, `bip`, `method` (`number`, `link`, `alias`, `thread-title`), `snippet`. Primary key (`document_id`, `bip`, `method`).
- Full-text: a `tsvector` column on `documents` with a GIN index. Embeddings come in 6.2.

**Collector contract:**

```ts
interface Collector {
  source: 'bips-repo' | 'github' | 'delving' | 'mailing-list';
  // Yields raw items newer than the cursor and the cursor to store after them.
  fetch(cursor: string | null): AsyncIterable<{ item: RawItemInput; cursor: string }>;
  // Pure function: raw item to zero or more documents.
  normalize(raw: RawItem): DocumentInput[];
}
```

Re-running any collector with the same cursor must not create duplicates (`content_hash` upsert). A failed run records `ok = false` and its error, and does not advance the cursor. A run whose process died before recording a result is marked failed ("abandoned") by the next run of that source once it has been open for an hour. Pools have an `error` listener, so Neon closing an idle connection no longer ends the process.

**Sources:**

- `bips-repo`: git fetch of bitcoin/bips. For each new commit touching a tracked BIP's file, store the diff. If the header changed (status, version, authors, requires), regenerate that `bip.yaml` and open a PR labelled `auto-accept`. These PRs may auto-merge once CI passes.
  - Built as two parts. The collector (`src/collectors/bips-repo.ts`) archives every commit touching the spec file or companion folder of **any** BIP under `data/bips`, not only tracked ones, because every `bip.yaml` copies header facts. The cursor is `{"sha", "bips"}`: the last stored commit and the BIPs it covers. A BIP added to `data/` later gets its whole commit history on the next run; covered BIPs continue from the sha. Documents link each changed file at the commit, so mentions come from links and the message, not from spec text inside the diff. Merge commits are kept for their PR numbers.
  - `npm run sync-headers` (`src/sync-headers.ts`) compares each record's facts (title, layer, type, status, version, assigned, license, authors, requires, discussion) with the header at `origin/master`, follows mediawiki/markdown renames, and rewrites only the changed fields as text edits, so comments and formatting stay. `spec.revision` moves to the last commit touching the spec. Discussion entries are matched by URL so hand-written titles survive. With `--add-missing` (on in the workflow) it also writes a record for any spec without one, untracked, so every BIP has a page (2026-12-07: 207 added, 219 in all). The clone is full, not blobless: the spec history reads every past version of every spec, which a blobless clone fetches one at a time.
  - The workflow runs both every 30 minutes. The sync job validates and builds before opening the PR, opens it with the `BOT_TOKEN` secret (a fine-grained PAT; PRs opened with `GITHUB_TOKEN` would not trigger CI), and enables squash auto-merge. A ruleset on `main` requires the `validate` check, so auto-merge waits for CI. Secrets: `DATABASE_URL`, `BOT_TOKEN`.
- `github`: PRs, issues and review comments on bitcoin/bips, plus repos named in implementation claims' `subject.url`. Poll by `updated_at`. Token from `GITHUB_TOKEN`.
  - bitcoin/bips has issues turned off, so it is PRs. They come from GraphQL, 25 per query with changed files, labels and up to 100 review summaries each, newest first back to the cursor. Conversation and inline review comments come from the REST list endpoints with `since=`. The cursor is a JSON object with the newest `updated_at` per stream. A PR's document links its changed files, and an inline comment links the file it is on, so mentions come from links as well as titles; review summaries with a body are documents of their own.
  - Outside bitcoin/bips it does not mirror whole repos (bitcoin/bitcoin would be most of the archive). It follows each PR or issue a claim links to (`subject.url` or `source.url`, today only bitcoin/bitcoin#35301): the item, its first 100 comments and its inline review comments.
  - Logins are stored, not names or emails. CI uses the workflow's read-only `GITHUB_TOKEN`; locally `export GITHUB_TOKEN=$(gh auth token)`.
- `delving`: Discourse JSON endpoints (latest topics, then new posts per topic). Store each post.
  - Built on `/posts.json` instead (site-wide public posts, newest first, paged with `?before=<id>`), which returns each post's Markdown `raw` and its topic title in one call. The cursor is the highest stored post id; the first run backfilled the whole forum. Only stable fields are stored, so counters like reads do not change the hash. `[quote]` blocks are dropped from `body_text` so quoting a post does not count as mentioning its BIPs; the raw item keeps them. Edits to old posts are not picked up. Requests wait 300 ms and back off on 429/5xx.
- `mailing-list`: the public-inbox archive at gnusha.org/pi/bitcoindev. Check which endpoints it exposes (Atom feed for new messages, per-thread mbox) before writing the parser. Key on Message-ID.
  - Built on the archive's git mirror (`git://gnusha.org/pi-bitcoindev`, public-inbox v1: one commit per message, 2011 to now, about 25k messages). A bare clone sits next to the repo (`../bitcoindev-archive.git`, or `BITCOINDEV_ARCHIVE`); CI caches it weekly. The cursor is the last commit stored. Messages are parsed with postal-mime and stored reduced: Message-ID, In-Reply-To, References, sender name (no address), date, subject, list and plain text; transport headers and attachments are dropped to keep Neon small. `thread_key` is the first References id. `body_text` drops quoted lines, the "wrote:" attribution and list footers. Google Groups rewrites senders from strict-DMARC domains to "'Name' via Bitcoin Development Mailing List"; the sender name is taken from before " via" (since 2026-11-13; 457 archived messages were corrected by a re-index). HTTPS cloning from gnusha.org broke off locally ("early EOF"); git:// worked.

**Mention detection (code only):**

- Numbers: `BIP[- ]?0*(\d{1,4})` (case-insensitive), with care around ranges and unrelated numbers.
- Links to `bip-NNNN.mediawiki` / `.md` and to bips PR URLs.
- Aliases: add an optional `aliases` list to `bip.yaml` (schema change: e.g. 352 gets "silent payments", "sp1", "BIP352"). Alias matches count only for tracked BIPs.
- Thread inheritance: a reply inherits mentions from its thread title.

**Re-indexing mentions:** mentions are tagged when a document is stored, with the aliases of the BIPs tracked then. `npm run reindex-mentions` re-derives every archived document with its collector's own `normalize()` from its raw item and re-tags it with the current rules (nothing is fetched). A fingerprint of the alias set is kept in `index_state`; `--if-changed` skips the run when the rules are unchanged. When a collector's `normalize()` has changed (a parser fix), the re-index also updates the stored document fields, so the fix covers the whole archive; run it for that source after such a change. `.github/workflows/reindex-mentions.yml` runs it on every push to `main` that touches a `bip.yaml`.

**Tracking a new BIP (all history is used):**
1. Add `data/bips/<NNNN>/bip.yaml` with `tracked: true`, `category`, `template` and `aliases` (names people use for it in discussion), and merge it.
2. The `reindex-mentions` workflow re-tags the whole archive with the new aliases; mentions by number and link were already indexed.
3. The next `bips-repo` run archives the BIP's full commit history.
4. Extraction keeps a cursor per task version and BIP (`extract_runs.bip`, `003_extract_bip.sql`), so `npm run extract -- --task stance --bip <n>` starts from the beginning of the archive. This spends Claude API tokens: estimate first from the number of documents mentioning the BIP.

**Scheduling:** one workflow per cadence in `.github/workflows/collect-*.yml`, `DATABASE_URL` and `GITHUB_TOKEN` as repository secrets, using `concurrency` so runs of the same source never overlap.

**Freshness:** `npm run freshness` reads `source_runs` and exits non-zero when a source has not succeeded within twice its cadence. Export the last success per source to `data/freshness.json` at build time so pages can show "updated N min ago".
  - Built in `packages/collect/src/freshness.ts`, cadences: bips-repo and delving 30 min, github and mailing-list 60 min. `.github/workflows/freshness.yml` runs the check hourly at :55, so a stale source shows up as a failed run (GitHub emails the owner). `build.yml` exports `data/freshness.json` (git-ignored; sources, last success, stale flag, document counts, no error text) before building; the home page shows it in a "Sources" section with relative times computed in the browser, and `/api/freshness.json` serves it. The page is only as current as the last build, so this matters once deploys run often.

**Tests:** vitest with recorded fixtures (a real Delving topic JSON, a real mbox message, a real bips commit diff). Normalizers and mention detection must be covered by unit tests; network calls must not run in tests.

**Done when:**

1. All four collectors run from the CLI against a fresh database and populate `raw_items`, `documents` and `bip_mentions`.
2. A second run with no new upstream data adds zero rows.
3. Searching `bip_mentions` for 352 returns the Delving and mailing list threads cited in `data/bips/0352/bip.yaml`.
4. A simulated status change in a tracked BIP produces a PR that edits only that `bip.yaml` and passes CI.
5. Scheduled workflows run green for 24 hours.

### 6.2 LLM extractors (after 6.1)

- Package `packages/extract`. Each task is a module with a versioned prompt file, an input selector (documents linked to a tracked BIP since the last run), and an output that is a subset of `claim.schema.json`.
- Tasks, in order of value: stance extraction, objections and open questions with status, relevance triage, weekly thread delta, needs-assessment suggestions, spec-change materiality (flags stances whose `applies_to_version` is older than a material change).
- Validator for model output: schema passes; `source.quote` appears verbatim in the document's `body_text`; the document exists in `raw_items`; no existing claim with the same subject, kind and quote. On failure, retry once with the error message, then drop and log.
- Passing claims are written as files with `provenance.extracted_by: model:<id>` and `reviewed_by: null`, and the bot opens one PR per BIP per run with each claim's source link in the PR description.
- Models: a small fast model for triage, a larger one for extraction, via the Claude API with structured output. Batch jobs for backfills. Per-run token budget with a hard stop.
- Track, per task, how often reviewers edit or reject claims. That becomes the eval set.
- Embeddings (pgvector) are added here, for retrieving context and for related-discussion links.

**Progress (2026-11-06):** `packages/extract` with the first task, `stance`, built and tested against a scripted model; not yet run against the Claude API (no credentials configured yet, and a full pass spends money, so it waits for the owner).
- `npm run extract -- --task stance [--bip 352] [--limit 50] [--budget 200000] [--dry-run [--source <id>] [--doc <ids>]]`. One run per BIP; the cursor is per task version and BIP, so a new prompt version or a newly tracked BIP reads every document. `--limit` and `--budget` apply to each BIP's run. Selects documents that mention a tracked BIP and have an author, joined to `raw_items`, after the last run's cursor (document id), in id order. `--dry-run` calls the model and validates but writes nothing and keeps the cursor.
- Each task is a module with a versioned prompt file (`src/tasks/stance/prompt.v1.md`), a zod output schema and a `toClaims` mapping. The model only judges what the author says; code sets `subject` (the document's author, so a stance is never attributed to someone who did not write it), `source`, `provenance` (`model:<id>`, `reviewed_by: null`) and `applies_to_version`, which is the version in force at the document's date: from the spec's own Changelog section when it has one (authors date every version there, including versions from before BIP 3 added the Version header; BIP 352 only got the header in 2026, at 1.0.2), else from the Version header in the bitcoin/bips history; `0.0.0` before the first version (BIP 352's 2022 threads).
- Model call: `claude-opus-5-5`, effort `medium`, structured output (`client.beta.messages.parse` with `betaZodOutputFormat`), system prompt cached across documents, and server-side refusal fallback (`fallbacks: "default"`) so a classifier false positive on security discussion is retried on another model.
- Validator: claim schema, `source.quote` verbatim in `body_text` (whitespace normalized only), BIP is one the document mentions, no claim with the same kind, subject and quote. One retry shows the model its errors; failures are dropped and logged.
- Bookkeeping in `002_extract.sql`: `extract_runs` (task, version, model, tokens, cursor, how it stopped) and `extract_log` (per document: outcome, attempts, claim ids, rejected proposals with errors), which is the start of the eval set. The token budget is a hard stop between documents. Only transient API errors (connection, rate limit, 5xx) skip a document; anything else stops the run.
- Stance v1 ran once over BIP 352 (1,578 documents, 45 stances, ~$12) and was set aside: it recorded ACKs of amendment PRs as ACKs of the BIP, split people across names, and dropped a second bare "ACK" as a duplicate. v2 adds `scope`, `people.yaml`, a duplicate key that includes the source URL, and changelog-based versions; a dry run of v2 on the 45 documents v1 drew stances from scoped 32 of 46 as change or implementation.
- **PR bot (built 2026-11-13)**, `.github/workflows/extract.yml`: daily at 05:23 UTC (and on demand, optionally for one BIP), a `plan` job lists the tracked BIPs (`npm run tracked-bips`) and a matrix job per BIP runs `extract --task stance --bip <n>` from that BIP's cursor, validates, and opens a pull request with `--summary` as its description (every claim with its source link, positions on the proposal first), labelled `claims`, from branch `bot/stance/bip-<n>/run-<run id>`. It uses `BOT_TOKEN` so `validate` runs on the PR, and the PR merges itself once that check passes (since 2026-12-08, like every bot PR). Off until the repository variable `EXTRACT_ENABLED` is `true`; needs the `ANTHROPIC_API_KEY` secret; spend per BIP per run is capped by `EXTRACT_BUDGET_TOKENS` (default 300,000 input + output tokens, about $1.30 at Opus 5.5 prices) and `EXTRACT_LIMIT_DOCS` (default 200). Two BIPs run at a time. Known gap: the run moves the BIP's cursor before the PR is opened, so if validation or the PR step fails those claims are only in `extract_log` until the cursor is reset.
- Not done: Batches for backfills, the other tasks, reviewer-edit tracking, embeddings.

### 6.3 Chain and network series

Only for consensus BIPs (54, 448 and later picks). Version-bit signaling per retarget window from block headers, node client-version shares from a crawler, written to Postgres and exported as daily CSV into `data/series/`. **Blocks built 2026-12-08** (`packages/collect/src/chain.ts`, workflow `chain.yml`): every 30 minutes, each new block of the current and previous difficulty period from the public mempool.space API (pool attribution, version, coinbase nLockTime and nSequence, coinbase tag) into `chain_blocks`; code checks BIP 54's coinbase rule itself and warns when the API's own reading disagrees. The build exports the current period to `data/generated/chain-period.json` (not committed) instead of a CSV; the consensus views read it and drop the Sample badge. Node versions are not collected yet. Not needed for BIP 352, whose adoption is wallet coverage.

### 6.4 Signed contribution intake

A small Cloudflare Worker that accepts a statement signed with nostr, PGP or BIP-322, verifies the signature, and opens a PR adding a `stance` or `implementation` claim with the signer as `subject`. Unsigned submissions open a PR flagged for review.

### Also pending

- Templates `idea`, `draft`, `deployed`, `closed`, and the consensus signaling module (plan: `docs/CONSENSUS.md`).
- Deploy step in `build.yml` (Cloudflare Pages, wrangler) is on: it runs when the repository variable `DEPLOY_ENABLED` is `true`, with the `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` secrets. The site is at bipwatch.com (custom domain since 2026-12-18); www and bipwatch.pages.dev redirect there (README, Deployment).
- Choose the remaining two BIPs, and seed 353, 54 and 448 the same way as 352.
- Replace the aggregator sources in the 352 seed with primary ones.
- Review the 352 claims and needs scores (set `reviewed_by`).

---

## 7. Design system for the site

Defined in `site/src/styles/global.css` (page templates spec, 2026-11-14). Keep new UI on these tokens. Dark only for now; a light variant would be designed separately.

- Grounds: `--bg #000000` page, `--panel #0F0F11` section panels, tab bar and rail cards, `--card #18181B` cards and selected rows, `--inset #141417` empty states and tracks. Separate things by these fill steps, not borders. The only lines are 1 px `--line #1C1C20` rules above major section headers.
- Text: `--fg #F2F2F3`, `--fg-2 #D4D4D8` secondary and chips, `--muted #A1A1AA` leads and inactive tabs, `--faint #8A8A93` labels and dates. Links `#9CC2FF` (hover `#C8DCFF`), also the focus ring.
- Meaning: orange `--accent #FF8F45` (ink `#FFB88A`, ground `#1F140B`) for open work, needs, blockers and eyebrows; blue `--info #5E9BFF` (ink `#A9C9FF`, ground `#0E1A33`) for the current lifecycle step, the short answer and selection; green `--good #3FBF9A` (ink `#7FDDBF`) for shipped, addressed and live data; yellow `--warn #F5D76E` for pending review and stale; violet `--layer #D4CAFF` for the BipWatch category. Stances have their own colours (since 2026-12-11, `.sc-*` in `site/src/styles/global.css`): Concept ACK cyan, Approach ACK lime, ACK green, Conditional amber, Needs research violet, NACK red, on circles and on their labels, with a key beside each map. Still never tally positions, and never carry state by colour alone: the label or the modal names the stance.
- Type: Geist for text, Geist Mono for numbers, versions and dates. h1 clamp(38px, 6vw, 60px) weight 650, section h2 34 px, panel titles 17 px, eyebrows 12 px uppercase, tracking 0.1em, weight 600, orange.
- Radii: 18 px panels, 14 px cards and tab bar, 10 to 12 px rows and buttons, 999 px chips. Container 1240 px with 20 px gutters.
- Ideas (`/ideas/`, since 2026-12-14, listed since 2026-12-14: the last nav item, in the sitemap and in site search; plan in `docs/plans/ideas.md`): proposals that have no BIP number yet. Step 1 is debates: `data/debates/<slug>.yaml` holds one problem and its competing approaches, each with a position on one spectrum (drawn as columns), a value per comparison axis (a table), a reception label (a reading of the replies, not a count) and verbatim quotes, then what is settled and what is open. Model-written from archived threads, pending review until a person sets `provenance.reviewed_by`. The validator checks the schema and that every approach has every axis; `npm run debate-quotes` checks every quote against the archived post at its url, and its author. The first debate is "Preparing for an ECC break" (`/ideas/ecc-break/`). Step 2 adds stances: `npm run debate-stances` (daily in the `debate-stances` workflow) reads every post in the debate's `threads` and writes `data/debates/<slug>/stances/<id>.yaml`, one person's position on one approach from one post, in the claim stance vocabulary with a verbatim quote checked against the post before the file is written; the page draws one lane per approach and counts people by their latest position. An approach may list `parts` people object to on their own (for the Core 10 design, its mandatory switch-off); an objection names the parts it is about, so the page shows objections to a part apart from objections to the whole (`npm run debate-parts` tags those already on file). Since 2026-12-16 every approach with objections lists its parts, so the split is the same for all of them; an approach added later gets parts once people object to it. Approaches live inside the debate file. Since 2026-12-18 an approach its authors replaced with a revision has `superseded_by` (the new approach and the date; the validator checks both): it keeps its stances as history, stays in its column on the proposal map struck through, follows its successor in the lists, and leaves the main approaches, the counts and the scorecard; the successor says how many people with a position on the old version have taken one on the new. The first is the Core 10 design, replaced by Waystone on 2026-12-17. The stance reader keeps one cursor per debate, so a thread added after its posts were archived needs `--backfill <thread url>` (a `backfill` input on the `debate-stances` workflow) to read the posts behind the cursor. Since 2026-12-16 a debate may have a `playground` (a test of whether less technical readers find it useful): the kinds of spend path a coin can have and one sentence per path stage; each approach lists the paths it allows, why others are not, and what its Tripwire does (`none`, `all`, `opt-in`, `delegated`, `vault`). `site/src/lib/playground.ts` turns that into what happens to each path at each moment. Since 2026-12-17 a debate with a playground may also have a `walkthrough`, which replaces the playground on the debate page: twelve steps for ECC break (the problem, what is settled, the weakest path, the Tripwire, the quiet break, the families of answers, including the Core 10 design and its revision Waystone, and a scorecard; where people stand is the section below, not a step), each with a short text and one animated coin scene (`site/src/lib/walkthrough.ts`, driven by `walkthrough-client.ts`); option steps take their paths and Tripwire from an approach's playground and toggle between a Tripwire tripping and a quiet break. Counts in its text are `{tokens}` filled from the stances at build time, and the validator checks that every token resolves and that every step quote is one already in the debate. It is BipWatch's reading, pending review. Since 2026-12-17 a debate may take public sentiment (`public_sentiment`, plan in `docs/plans/public-sentiment.md`): readers post on X with the debate's link and paste the post into a form on the page; a Cloudflare Pages Function (`functions/api/sentiment.ts`) reads the post and opens an auto-merging pull request through a GitHub App with `data/debates/<slug>/readers/<handle>.yaml` (schema `debate-reader.schema.json`; the rules are in `packages/data/src/readers.ts`, shared with the validator). Readers show in their own column, past a dashed line, under Where people stand, and never count in the debate's positions; `npm run readers-recheck` (daily) removes entries whose post is gone. Since 2026-12-21 "Most developer support" counts only people with a post in the archive from before the debate's `started` date (`data/generated/known-before.json`, from `site-exports`, matched through `people.yaml`), so accounts made for a debate cannot decide who leads. Everyone else still shows, fainter and labelled "new to the archive", and the page states the rule. Without that file everyone counts. Since 2026-12-22 a person's support for an approach is left out of the charts and counts once they back an approach proposed after they gave it (`standing` in `site/src/lib/debates.ts`): they have moved on. Support for two proposals that both existed stays, as do objections and everything on a replaced approach; the stance files are kept. A debate with a short address also has a metrics page (`/<path>/metrics/`, since 2026-12-23, `site/src/lib/debate-metrics.ts` and `race.ts`): support day by day as a race that adds readers to developers, each person once per proposal, then the last day and the last 7 days: who gained and lost support and objections, who switched to a newer proposal (with their post) and how many readers shared. It ends on the last full day before the newest reading. The share form also has a quiz for readers with no opinion yet (since 2026-12-23; plan in `docs/plans/debate-quiz.md`): the debate's `quiz` holds plain questions, which proposals each answer fits and one plain line per proposal; `packages/data/src/quiz.ts` scores it in the browser, and nothing is sent. The validator runs every path and fails when a current proposal has no plain line or can never come out first, so adding or replacing a proposal means updating the quiz in the same commit. Step 3 adds single ideas: `npm run ideas` (daily in the `ideas` workflow) reads Delving and bitcoin-dev threads with at least 4 posts from 2 people, active in the last 90 days, whose title names no BIP number, and a model decides whether each proposes something no numbered BIP specifies (`idea`), is about a numbered BIP (`numbered`) or is not a proposal (`not-idea`); every verdict goes in `data/ideas/screened.yaml`, so a thread is read once. An idea is `data/ideas/<slug>/idea.yaml` (schema `idea.schema.json`): name, summary, the problem with a verbatim quote from the first post (checked before writing and by `npm run debate-quotes`), layer, debate and approach when it is one; code sets the stage (`drafting` when a BIP draft or a bitcoin/bips pull request is involved, else `proposed`), the starter, the date and the related BIPs (mentioned in two or more posts). A later thread on the same proposal joins the idea's `threads`. `site-exports` writes each idea's and debate's activity (people and posts, all time, 7 and 30 days) to `data/generated/ideas-activity.json`. `/ideas/` shows the debates, the most discussed ideas outside a debate (people in 30 days), the new ones this month and a table of all of them; `/ideas/<slug>/` is a debate or an idea. Step 4 adds the way out and the way forward. Graduation is code: `npm run ideas` finds an idea's bitcoin/bips pull request (one that links its thread, or one its thread links that is named like it and newer) and the number a BIP editor gave it (an "assigning BIP N" comment, a bips commit, or the title), and sets `bips_pr`, `numbered` and stage `numbered`; the idea leaves the lists for Exits. Each layer has gates (`packages/data/src/idea-gates.ts`): problem, discussed by 5 people and BIP draft are checked by code, the rest (code, measurement, security analysis, users with the problem, a project that will use it) by evidence: `npm run idea-evidence` reads the idea's threads and writes `data/ideas/<slug>/evidence/<id>.yaml` for each post that shows one, with a verbatim quote checked before writing and by `npm run debate-quotes`. The idea page shows the checklist and the next step; an idea with no post in 90 days is dormant (worked out at build time) and moves to Exits.
- Pages: every BIP uses one frame (title, lifecycle bar, hero, "BIP Details" with a fact rail and the Overview and What it needs tabs). Positions sit on the Overview below the spec as a map of circles by date (no list); tapping one opens the statement in a modal, and `#positions?item=<id>` links open it there (since 2026-12-11). The map and BIP 54's argument lanes are one component (`LaneMap`): tapping a lane opens it taller on its own date range, zoomed in when its marks need room, and `#positions?lane=<key>` links open it. Modules come in three sets: CORE (any BIP), TRACKED (needs `tracked` and a needs assessment) and LAYER (`bipwatch.page`: applications or consensus).
- Build-time facts: `npm run site-exports` (run by predev and prebuild) writes `data/generated/` (not committed): `spec-history/<n>.json` from the bitcoin/bips git history, each change typed says, edit or process by its pull request's labels or else its diff, and `github-prs.json` with the state of every PR a claim links to. The header sync also keeps `status_since` in `bip.yaml`. The data-check banner (`dataChecks` in `@bipwatch/data`) compares claims with these.
- Applications layer (`bipwatch.page: applications`, BIP 352): the hero asks "Is it actually getting built?" with "Can I use it on my setup?", a grid of platforms by send and receive built from implementation claims (shipped, proof of concept or merged, in review, being built when an open engineering task names the wallet). Overview reads the spec history as "Is the spec settled enough to build on?" and adds the Bitcoin Core track from the archived PR and the statements on it. Wallet claims cite the wallet's own release notes or repository.
- Consensus layer (`bipwatch.page: consensus`, BIP 54) reads two reviewed files beside the claims: `fixes.yaml` (each bundled fix: rule, threat, a spec quote and an "already safe in" quote the validator checks at the spec revision, who acts, and how it changed in discussion) and `road.yaml` (dated steps by lane, states done, now, gap or todo, each with a source; and readiness rows for the fix others must act on). Claims carry `fix:<key>` or `topic:activation` tags (`npm run tag-fixes`, model-assisted from statement and quote). The hero is the road to activation; Overview shows the fixes and pool readiness, with the readiness row marked `measure: chain` filled at build time from the real blocks of the current difficulty period (share that follows the coinbase rule, and which pools do on every, some or no blocks; the sample period never fills it), then argument lanes per fix, each mark opening in a modal (the "Who has spoken" box was removed 2026-12-11). `people.yaml` can give a stakeholder `group`, only with a `group_source`.
- Homepage (`/`, "What changed in BIPs this week?"): the 7 days up to the build, from `data/generated/week.json` (`npm run site-exports`: status changes and commits from bitcoin/bips git; merged PRs, new drafts, posts, threads and open PRs from the archive) and the claims (open work). The lead story is the newest `data/lead/<date>.yaml` from the last 7 days. The lead workflow runs daily: code picks the busiest thread of the last 7 days about one tracked BIP (a thread is about a BIP when that is its only BIP, or, since 2026-12-14, when it is a tracked BIP mentioned in at least 3 of the thread's posts that week and at least twice as many as any other BIP, so passing citations of older BIPs do not hide what a thread is about) and keeps the current story unless it is out of date (another thread leads, it is a week old, its BIP changed status, or its pull request was merged; `basis` records the last two, and a story without `basis`, written by the weekly digest, is out of date once its pull request merges after the story's date). Only then does `npm run lead-story` ask the model for the headline and lead; its tiles are keys the site fills from data. When the story's thread is one a debate follows (`threads` in `data/debates/<slug>.yaml`; since 2026-12-14), the homepage tells it as that debate: the story's headline, then the debate's question and summary in place of the story's text about one BIP, its related BIPs, where people stand on its three main approaches, and a primary link to `/ideas/<slug>/` instead of the BIP page. "Needs attention" shows one open-work row per area (decided 2026-12-07, so protocol design does not crowd out the rest): in each area the newest row that needs attention, or the newest important one when there is none, spread across BIPs where an area has rows about a BIP not shown yet; each says how many more its area has. At the bottom, below all activity, one box per source with its document count and when it was last collected (`data/freshness.json`; moved from `/proposals/` on 2026-12-07). Its pull request merges itself once validation passes (decided 2026-12-07: model text reaches the homepage unreviewed), so the story keeps `reviewed_by: null` and the homepage marks it pending review until a person sets a reviewer. The weekly files before this moved to `data/lead/`, named by the day they were written. `/api/week.json` has the same data. The proposals list moved to `/proposals/`: first the three tracked BIPs the most people posted about in the last 7 days (then posts, then the last 30 days; `activity` in `week.json`; a post counts for a BIP only when its thread is about it, and a thread whose title names BIPs is about those alone; BIPs in category `standard-everywhere` or `fading` are left out, decided 2026-12-10, as settled and cited as background; `live-patchy-adoption` ones still count), each with people and posts, posts per day and its busiest thread, then a table of every BIP (number, title, layer, status, since) grouped tracked first, then Draft, Deployed, Complete and Closed, latest status change first in each group, filtered by text, status, layer and tracked only, mirrored in the query string. Every BIP has a page; untracked ones show the core modules only. Search is Pagefind, built after the site; tracked BIP pages carry `tracked: yes` meta and get a small score boost (1.15) so they win near-ties.
- Mark every unverified or unreviewed item visibly. Label placeholder data as placeholder.
