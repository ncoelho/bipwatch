# BipWatch

An open layer for Bitcoin development and Bitcoin Improvement Proposals: data, metadata and evidence on top of the BIP repository, rendered as a static site.

Git holds the truth (`data/`), Postgres holds the work (an archive of the discussion around the BIPs), and the site is a static render of `data/`. Everything public has a source and a verbatim quote, and nothing a machine proposes reaches `data/` without a person merging it.

The full product and technical spec, with decisions and next work, is in [`docs/SPEC.md`](docs/SPEC.md).

## How it works

```
bitcoin/bips · GitHub · Delving Bitcoin · bitcoin-dev list
        │  collectors (scheduled GitHub Actions)
        ▼
Neon Postgres: raw archive, documents, BIP-mention index, extraction log
        │  LLM extractors (Claude API), validated against the archive
        ▼
data/  YAML claims with reviewed_by: null  ──  a person reviews and merges
        │
        ▼
site/  static pages + JSON API
```

- **Collectors** archive every source in full, not only threads about tracked BIPs, and tag each document with the BIPs it mentions (by number, by link to the spec or its pull requests, and by alias for tracked BIPs).
- **Header sync** keeps each `bip.yaml` in step with its spec header and opens a pull request that merges itself once CI passes.
- **Extractors** read archived documents about a tracked BIP and propose claims. Code, not the model, decides who a claim is about and which spec version it applies to, and every quote must match the archived text.
- **Review** is a person setting `provenance.reviewed_by` in a pull request. Until then the site marks a claim as pending.

## Where we are (2026-11-06)

**Live**
- Archive in Neon: the whole bitcoin-dev list since 2011 (~24.7k messages), every public Delving Bitcoin post (~4.9k), every bitcoin/bips pull request, review and comment (~24k), and the bitcoin/bips commits for BIPs we hold records for (~100). About 270 BIP numbers are indexed across it.
- Collectors on schedule: `bips-repo` every 30 min, `delving` every 30 min, `github` and `mailing-list` hourly. A freshness check runs hourly and fails (GitHub emails the owner) when a source falls behind.
- Header sync: proven end to end (bitcoin/bips bumped BIP 375 to 0.1.3; the bot opened #2 and it merged itself after `validate`).
- Tracking a new BIP uses its whole history: mentions are re-tagged when aliases change, its full commit history is collected, and extraction starts from the beginning of the archive for it.

**In progress**
- Tracked BIPs: 352 (18 hand-written claims, 108 extracted stances and a needs assessment, all pending review), and since 2026-11-13 the other focus BIPs, 54, 448, 360, 77, 353 and 321, plus one example per remaining layer: 324 (Peer Services) and 22 (API/RPC). These have records only so far.
- LLM extraction (SPEC 6.2): the `stance` task (v2) ran over the ~1,580 archived documents about BIP 352 and its stances were merged (#3, #5), all pending review. A daily workflow that opens one pull request per tracked BIP with new stances is built and switched off (see Extraction below). Each is scoped to the proposal, one change to its text, or an implementation, so an ACK of an amendment is not shown as support for the BIP. The BIP 352 page shows them under "Who has taken a position". The pull-request bot that opens such PRs on its own is not built yet.

**Not started**
- The site is live at https://bipwatch.com, deployed to Cloudflare Pages on every push to `main` (see Deployment below).
- The other initial BIPs (353, 54, 448, and two still to choose).
- Stage templates other than `complete`, and the rest of the consensus signaling module (stakeholder groups, coverage, signed attestations).
- Chain and network series for consensus BIPs; signed contribution intake.

## Repo

```
data/              the open data layer (CC0); see data/README.md
  bips/<NNNN>/       bip.yaml, claims/*.yaml, needs.yaml
  people.yaml        one identity per person with several names or logins
  schemas/           JSON Schemas for all of the above
packages/data/     TypeScript loader + validator for data/
packages/collect/  collectors, Postgres migrations, mention index, header sync, freshness
packages/extract/  LLM extractors that propose claims (stance so far)
site/              Astro site: BIP pages, a Sources section, static JSON API
docs/SPEC.md       product and technical spec
.github/workflows/ validate (every PR, required on main), build, one per collector,
                   freshness, reindex-mentions
```

## Setup

```sh
nvm use                                # Node 22.23.4 from .nvmrc (Astro needs >=22.23.4)
npm install
git clone --no-checkout https://github.com/bitcoin/bips.git ../bips
```

Credentials, all git-ignored:

| What | Where | Used by |
|---|---|---|
| `DATABASE_URL`, `DATABASE_URL_UNPOOLED` | `.env.local`, written by `neon env pull` after `neon login` | collectors, migrations, freshness, extraction |
| `ANTHROPIC_API_KEY` | `.env.anthropic` (owner-only; not touched by `neon env pull`) | extraction only |
| `GITHUB_TOKEN` | `export GITHUB_TOKEN=$(gh auth token)` | the `github` collector |

In CI the repository has these secrets: `DATABASE_URL` and `BOT_TOKEN` (a fine-grained token the header-sync bot opens pull requests with, so `validate` runs on them and auto-merge works). Deployment will add `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. A ruleset on `main` requires `validate`; repository admins can bypass it.

npm is pinned to 11.21.1 (`packageManager` in `package.json`; Node 22's bundled npm 10 crashes resolving vitest 4's peer dependencies). Every workflow sets up Node and npm through `.github/actions/setup`.

## Deployment

`build.yml` builds the site on every push to `main` and nightly, and uploads `site/dist` to Cloudflare Pages (project `bipwatch`) with `wrangler`. It deploys only when the repository variable `DEPLOY_ENABLED` is `true`, using the repository secrets `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` (a custom token with **Account · Cloudflare Pages · Edit**, limited to that account).

The site is at `https://bipwatch.com`. The domain is registered at Namecheap with its DNS on Cloudflare (Namecheap points at Cloudflare's nameservers), which Pages needs to serve the bare domain. The other addresses send readers there:

- **`www.bipwatch.com`**: a custom domain on the Pages project, redirected by a Redirect Rule on the `bipwatch.com` zone (the "Redirect from WWW to root" template: `https://www.*` → `https://${1}`, 301, query string kept).
- **`bipwatch.pages.dev`**: redirected by an account-level Bulk Redirect (Bulk Redirects → create a list with source `bipwatch.pages.dev`, target `https://bipwatch.com`, status 301, and **Preserve query string**, **Subpath matching** and **Preserve path suffix** on; then a Bulk Redirect rule that uses the list). Preview deployments at `<hash>.bipwatch.pages.dev` are not redirected. A Pages Function would work too, but it would run on every request and count against the Functions quota.

## Public sentiment
## Public sentiment

A debate with `public_sentiment: { open: true }` lets readers say which approach they lean to. They post on X with the debate's link, then paste the post's link into the form on the page. The endpoint `functions/api/sentiment.ts` (a Cloudflare Pages Function, deployed with the site) reads the post and opens a pull request through a GitHub App. The link the form gives them names the approach (`?v=<approach id>`), and the endpoint takes the choice only from there and only from a post newer than the one on file: posts are public, so anyone could otherwise send in someone else's with another choice. Entries from before 28 Dec 2026 have no choice in their link; they stay until their author posts again. The pull request merges itself once `validate` passes. Readers show in their own column under "Where people stand" and never count in the debate's positions. Plan: `docs/plans/public-sentiment.md`.

**What is stored**, in `data/debates/<slug>/readers/<handle>.yaml`, public in this repository: the X handle, display name and profile picture link, the approach, and the post's text, link and date. Pictures are copied to the site at build time, so visitors load nothing from X. **To be removed**, delete the post: `readers-recheck` (daily) removes the entry. The owner can also delete the file, or add the handle to the debate's `public_sentiment.blocked`.

Setup, once, by the owner:

1. Create a GitHub App (Settings → Developer settings → GitHub Apps). Turn the webhook off. Give it the repository permissions **Contents: write** and **Pull requests: write**, and install it on this repository only. Note its App ID and generate a private key.
2. Create a Turnstile widget in Cloudflare (Turnstile → Add widget, managed mode) with the hostnames `bipwatch.com`, `www.bipwatch.com` and `bipwatch.pages.dev`.
3. On the Cloudflare Pages project `bipwatch` (Settings → Variables and secrets), add the secrets `GITHUB_APP_ID`, `GITHUB_APP_PRIVATE_KEY` (the whole `.pem` file) and `TURNSTILE_SECRET`. Optionally bind a KV namespace as `SENTIMENT_KV` for a per-IP rate limit (20 tries an hour). Also consider a Cloudflare rate-limiting rule on `/api/sentiment`.
4. Add the repository variable `TURNSTILE_SITE_KEY` (the widget's site key). The "Share your opinion" button shows only once it is set.
5. Check that `main` allows auto-merge with `validate` as a required check, as the other bot pull requests use, and that merged branches are deleted.

To try it locally: `npm run build`, then `npx wrangler pages dev site/dist --binding SENTIMENT_DRY_RUN=1`. This reads real posts but opens nothing; build with `PUBLIC_TURNSTILE_SITE_KEY=1x00000000000000000000AA` (Cloudflare's test key) to show the button.

## Commands

Data and site:

```sh
npm run validate -- --bips ../bips     # schemas, consistency, spec quotes at their cited revision
npm run dev                            # local site at http://localhost:4321
npm run build                          # validate, then build site/dist
# Both refresh data/freshness.json (the Sources section) first when a
# database is configured and reachable; otherwise they keep the old snapshot.
npm test                               # unit tests
```

Archive (needs the database):

```sh
npm run migrate                        # apply SQL migrations
npm run collect -- --source delving    # one collector (bips-repo, github, delving, mailing-list) or --all
npm run sync-headers -- --bips ../bips # re-sync bip.yaml facts from spec headers (--dry-run to preview)
npm run freshness                      # fail if a source is overdue; --export data/freshness.json for the site
npm run reindex-mentions -- --if-changed   # re-tag the archive after a BIP's aliases or tracking change
npm run test:db --workspace @bipwatch/collect   # tests against Neon, in a throwaway schema
```

Extraction (spends Claude API tokens; try `--dry-run` with a small `--limit` first):

```sh
npm run extract -- --task stance --bip 352 --limit 20 --dry-run
npm run extract -- --task stance --bip 352 --limit 200 --budget 600000
```

Each run is per BIP and resumes where that BIP's last run stopped. A dry run writes no files and does not move the cursor; `--source` and `--doc` pick a sample for it. `--summary <file>` writes a pull request description for the claims written.

## Extraction

`.github/workflows/extract.yml` runs the stance extractor every day for each tracked BIP and opens one pull request per BIP with the claims it proposed (labelled `claims`, never merged automatically). It is **off**. To switch it on (Settings → Secrets and variables → Actions):

1. Secret `ANTHROPIC_API_KEY`: a Claude API key, ideally a dedicated one with a spend limit in the Anthropic Console.
2. Variable `EXTRACT_ENABLED` = `true`.
3. Optional variables: `EXTRACT_BUDGET_TOKENS` (per BIP per run, default 300000, about $1.30) and `EXTRACT_LIMIT_DOCS` (default 200).

A newly tracked BIP starts from the beginning of the archive, so its first days spend up to the budget each day until it catches up. "Run workflow" on the Actions tab runs it on demand, optionally for one BIP.

## What the build produces

- `/` tracked proposals, the rest of the dataset, and when each source was last collected
- `/bip/<n>/` one page per BIP, rendered with its stage template (only `complete` exists so far)
- `/api/bips.json` and `/api/bips/<n>.json` the same data the pages use
- `/api/freshness.json` when each source last succeeded and how much it holds (empty when built without a database)

## Reviewing claims

A claim is reviewed when a person sets `provenance.reviewed_by` to their handle and `provenance.reviewed` to the date, in a pull request. Before that:

1. Open `source.url` and find `source.quote` there, word for word.
2. Check that `statement` is a fair reading of the quote, not stronger than it.
3. For stances, check `scope`: an ACK on a pull request that amends the BIP is `change`, not `proposal`.
4. Fix or delete the claim in the same pull request if it is wrong.

## Tracking a new BIP

1. Add `data/bips/<NNNN>/bip.yaml` with `tracked: true`, its category, template and `aliases` (names people use for it), and merge it.
2. The `reindex-mentions` workflow re-tags the archive with the new aliases, and the next `bips-repo` run collects its full commit history.
3. Run extraction with `--bip <NNNN>` (estimate the cost first from how many documents mention it).

## Adding a claim by hand

1. Create `data/bips/<NNNN>/claims/<id>.yaml`, with the filename matching `id`.
2. Fill `source` with a URL and a short verbatim quote. For spec sources, add the bitcoin/bips commit as `revision`.
3. Run `npm run validate -- --bips ../bips` and open a pull request.

## Status

- [x] Data schemas and validator
- [x] BIP 352 hand-filled record (18 claims, needs assessment, pending review)
- [x] Static site and JSON API
- [x] Collectors for the BIP repo, GitHub, Delving Bitcoin and the mailing list, with mention index and freshness monitor
- [x] Header sync with self-merging pull requests
- [ ] LLM extractors behind a pull-request review queue (stance task and daily PR bot built; bot switched off; other tasks not yet)
- [ ] Review of the BIP 352 claims
- [x] Deployment (Cloudflare Pages, at bipwatch.com)
- [x] Track the focus BIPs: 54, 448, 360, 352, 77, 353 + 321 (records; claims and needs assessments to come)
- [ ] Chain and network series for consensus BIPs
- [ ] Signed contribution intake
- [ ] Public sentiment on debates (built; waits for the GitHub App, Turnstile and the Cloudflare secrets)

## Licence

Code is MIT (see `LICENSE`). Everything under `data/` is CC0.
