# Consensus signaling: plan

Status: planning (decided with the owner 2026-12-08). This replaces the six
stakeholder groups in `SPEC.md` ("Consensus signaling module") with four. The
UI is specified separately in `docs/consensus-ui/SPEC.md`, which leaves "how
each group tells BipWatch" as a placeholder; this document fills that gap.

## 1. The four groups

| Group | What its signal means | Verifiability tier |
|---|---|---|
| Devs & companies | Judgement of the proposal: ACK, NACK, conditional | Sourced statements; signed statements on top |
| Miners | Readiness: would their blocks break, or follow, the new rule | Chain data |
| Economic nodes | Enforcement: will they run nodes that reject invalid blocks | Signed statements; size from chain data |
| Public sentiment | Context only, never part of the verdict or a gate | Unverified |

The groups are never blended into one score. Each answers a different
question, and the UI shows coverage ("4 of 10 pools") rather than support
ratios (SPEC principle 4).

## 2. Decisions

1. **Passive first.** Every group has a base signal that needs nothing from
   them (what they already say or do in public). Acting for BipWatch
   (signing, publishing a file) upgrades how verifiable the signal is; it is
   never required to appear.
2. **One statement format for everyone** (section 3). What differs per group
   is the proof that it is really them.
3. **No invented conventions for miners.** No coinbase tags of our own. A
   pool that wants to state a position (including objections while being
   ready) uses the company path.
4. **Block data from a public API for now** (mempool.space). Our own node
   later, if the API becomes a limit.
5. **Company statements live in the company's GitHub organisation.** Only
   members with write access can publish there, which proves authority better
   than one employee's personal key. A PGP or SSH signature on the file is
   optional, on top.
6. **Public sentiment through Nostr.** People publish a small signed event;
   BipWatch reads it from relays at build time. No accounts, no server of our
   own. Shown as unverified context.
7. **No server in the MVP.** Statements reach `data/` through pull requests
   (developers) or collectors that read public places (organisation files,
   relays, the chain). Everything still lands through the validator, and
   machine-read content stays pending review until a person reviews it.

## 3. The statement

Plain text, so it can be signed as is and read by a person:

```
bipwatch-statement: 1
bip: 54
spec: 1.0.0 @8d36efb
stance: concept-ack
condition: none
scope: proposal
by: github:<login>            (or org:<github-org>)
date: 2026-12-08
note: One or two sentences, optional.
```

- `stance` uses the claim vocabulary (concept-ack, approach-ack, ack, nack,
  conditional, needs-research). `condition` is required for conditional.
- `spec` pins the version and commit; when the spec changes materially the
  statement is flagged "spec changed since", like extracted stances.
- A newer statement by the same signer for the same BIP replaces the older
  one; the history stays visible.
- Deleting an organisation's file withdraws its statement; the page says
  when it was withdrawn.

It becomes a `stance` claim like the extracted ones, with a source type for
signed statements and the verification result. That is a schema change, made
the AGENTS.md way (schema, types, validator and data in one commit).

## 4. Each group in the MVP

### Devs & companies

**Developers.** Base: stances extracted from GitHub, Delving and the mailing
list (exists). Upgrade: the developer signs the statement with an SSH or GPG
key on their GitHub account and opens a pull request adding it under
`data/bips/<n>/statements/`. CI fetches `github.com/<login>.keys` and
`github.com/<login>.gpg`, verifies the signature, and the PR merges itself
like the other bot PRs. A signed statement outranks extracted stances by the
same person and is shown as "signed".

**Companies** (wallets, L2s, infrastructure, and pools speaking as
companies). No base signal in the MVP. Upgrade: the company publishes the
statement at `bipwatch/bip-<nnnn>.txt` in the public `.github` repository of
its GitHub organisation. A collector reads the files of the organisations in
the registry (`data/entities/`) and opens a PR when one appears, changes or
disappears. GitHub's verified-domain badge on the organisation is recorded
when present. Companies without a GitHub organisation cannot take part yet.

Before either: merge the duplicate handles in `people.yaml`
(`docs/consensus-ui/fixtures/handle-merges.bip54.json` lists BIP 54's), or
one person counts as several.

### Miners

Readiness only, read from blocks:
- A collector fetches each new block's header, pool attribution and coinbase
  transaction from the public API and keeps the series per 2,016-block
  period (SPEC 6.3), exported to `data/series/`.
- For a BIP whose rule shows in blocks before activation, code checks each
  block against it. BIP 54 is the first: the coinbase nLockTime and nSequence
  rule (check the exact rule against the spec when building).
- For most soft forks nothing shows in blocks until there is a deployment;
  the panel says so. Once a deployment exists, version bits per period.
- The list of who we expect to hear from comes from the chain: the pools that
  mined in the period, by blocks found. Version-bit signaling means "ready",
  not "support", and the copy says so.

### Economic nodes

- **Who is in the group:** custodians and exchanges that publish proof of
  reserves, each with the source of that publication, in `data/entities/`
  (kind `custodian`). A curated list; every entry needs a source.
- **Size:** the balance of their published reserve addresses, read from the
  chain through the same API. Shown as coverage ("custodians holding about
  N BTC have committed"), never as a percentage.
- **How they speak:** the company path (organisation file). Signing with a
  reserve key (BIP-322) is accepted as the strongest proof, but not expected:
  it is costly for cold storage.
- Payment processors and merchants that hold little can be added to the list
  with a source; they count, with no size.

### Public sentiment

- A Nostr event per person and BIP, replaceable so the latest one counts
  (exact kind and tags decided when building).
- A collector reads it from a configured list of relays at build time and
  keeps aggregates and the weekly trend in `data/series/`.
- One key can be many people, and one person many keys: shown only as
  unverified context, in the dashed sentiment box, never in a gate or the
  verdict.

## 5. Order of work

Each step ends with something on the site. The UI can start right away on the
sample fixtures and swap them out as each real source lands.

| # | Step | Replaces sample | Needs |
|---|---|---|---|
| 1 | Merge duplicate handles in `people.yaml` (done 2026-12-08) | the data-check banner | review of the list |
| 2 | Consensus UI from `docs/consensus-ui/` (built 2026-12-08: BIP page widget and Consensus tab, `/consensus/`, homepage module) | (all on samples, real developers) | none |
| 3 | Chain collector + BIP 54 readiness (built 2026-12-08: `npm run chain`, `chain_blocks`, `chain.yml` every 30 min, exported as `data/generated/chain-period.json`) | `chain-period`, pool rows | mempool.space API |
| 4 | Signed developer statements (format, CI check, schema) | "Ask to sign" placeholder | none |
| 5 | Entity registry + organisation statement collector | `companies` | first entries |
| 6 | Custodian list with proof of reserves + reserve balances | `economic-nodes` | curated list |
| 7 | Nostr sentiment | `sentiment` | relay list |

## 6. Open questions

- Which relays, and which Nostr event kind.
- Who curates the entity registry, and how an entity asks to be added.
- Rate limits of the public block API for a full period and for reserve
  addresses (some custodians publish thousands); when to move to our own node.
- Whether "Every group has spoken" (gate 4) counts companies and custodians
  that are in the registry but silent, and pools by blocks found.
