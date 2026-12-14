# Ideas: review of the idea incubator spec, and a plan

Review of "Idea incubator spec" (2026-12-14), checked against `docs/SPEC.md`, `docs/plans/user-research-evidence.md`, `data/schemas/claim.schema.json`, the archive in Postgres and the lead and week code. Written 2026-12-14.

## Status (2026-12-14)

Step 1 is built: `data/debates/ecc-break.yaml`, `/ideas/` and `/ideas/ecc-break/`, with `npm run debate-quotes` checking every quote (16) against the archive and its author. One change from the plan below: the approaches live inside the debate file rather than as seven `idea.yaml` files, so no idea schema is fixed before detection (step 3) shows what an idea needs. Supporter and critic lists were left out because they had no quotes behind them; only quoted stances are shown.

Step 2 is built: `npm run debate-stances` reads every post in a debate's `threads` and records who takes which position on which approach, as `data/debates/<slug>/stances/<id>.yaml` (schema `debate-stance.schema.json`), one per person, approach and post. Code checks each quote against its post and the approach id before writing; failures get one retry with the errors, then are dropped. The page shows a lane per approach (the BIP pages' lane chart) with a count of people by their latest position. The `debate-stances` workflow runs daily after `extract` and opens a pull request that merges itself after validation. Run cursors go in `extract_runs` as task `debate-stance:<slug>`. Evidence-graded settlement (G below) was taken out of the ECC debate: it is about existing coins, which section 4 already puts out of scope, so the debate now has six approaches.

Step 3 is built (2026-12-14): `npm run ideas` screens candidate threads with the F1 rule and writes `data/ideas/<slug>/idea.yaml` for each proposal, with every verdict in `data/ideas/screened.yaml`; the `ideas` workflow runs it daily. `/ideas/` now has Most discussed, New this month and All ideas, and each idea has a page. Step 4 below adds `numbered`, gates and dormancy.

Step 4 is built (2026-12-14):
- **Graduation, by code.** `npm run ideas` first looks for each idea's bitcoin/bips pull request: one whose first post links an idea thread, or one an idea thread links that opened on or after the idea and shares a distinctive word with its name. The number comes from a BIP editor's comment ("I'm assigning BIP332", "Assigned 395."), a bips commit citing the pull request, or its title; a number whose BIP was assigned before the pull request opened is an edit to an older BIP and is ignored. The idea gets `bips_pr`, and `numbered` with stage `numbered` once it has a number. It then leaves the lists for Exits, and its page links to the BIP. First run: BIP 332 (Stale Tip Relay), 362 (exposure classification) and 395 (unspendable keys), and SHRINCS's draft, PR 2407.
- **Gates per layer** (`packages/data/src/idea-gates.ts`, after F4). Consensus: problem, discussed by 5 people, security analysed, BIP draft, code, measured. Peer services: problem, discussed, draft, code, measured. Applications and API/RPC: problem, users have it, draft, code, a project will use it. Layer 2: problem, discussed, analysed, draft, code. Other: problem, discussed, draft, code. Problem, discussed and draft are checked by code; the rest need evidence.
- **Evidence.** `npm run idea-evidence` reads each idea's threads in batches of posts and records the posts that show a gate passed (`data/ideas/<slug>/evidence/<id>.yaml`, schema `idea-evidence.schema.json`): kind, a note, the author and a verbatim quote, checked against the post before writing and by `npm run debate-quotes`. Cursors per idea in `extract_runs` (task `idea-evidence:<slug>`); `--reread` starts named ideas again. The `ideas` workflow runs it after screening, capped by `IDEAS_EVIDENCE_BUDGET_TOKENS`.
- **Pages.** An idea page shows the checklist with each tick's quotes and "Next", plus a banner when it got a number or is dormant. `/ideas/` shows the steps as dots in the table, and a collapsed Exits section: got a number, and dormant (no post in 90 days, worked out when the site is built from the activity export).
- Not done: a "Not a BIP" exit (nothing finds it yet), sentiment for single ideas, and a person's review of the evidence.

Objections to a part (2026-12-14): most people "against" the joint design object to its mandatory switch-off of elliptic-curve spending (the Tripwire, and no plain secp256k1 path), not to the design. An approach may now list `parts` (the joint design: mandatory switch-off, P-521 curve, SHRINCS), and an objection or conditional stance names the parts it is about (`parts`, empty for the whole approach). The debate-stance prompt v3 tags new stances; `npm run debate-parts` tagged the 92 on file (about 20k tokens) and re-tags after parts change (`--retag`). The page draws objections to a part as striped bars and ringed dots, and says what they are about: of 42 against the joint design, 41 object to a part (34 the mandatory switch-off, 9 P-521, 4 SHRINCS) and 1 to the whole.

Page redesign (2026-12-14): a debate may give `path_stages` (today, Tripwire trips, curve broken) and each approach a `path` with a text, a level (EC spending works, depends on the owner, switched off) and a quote per stage; when present, each approach card shows its coin path in a column beside it (with an optional `short` text per stage), in place of the side-by-side table. An approach's `date` is the date of the post that proposed it (UTC); a position from a post written before that date cannot be about it, so the extractor drops it and the validator rejects it. The debate prompt is v2 (adds the rule against guessing gender) and continues from v1's cursor. Its colours follow the spectrum, not good and bad, since whether switching off is good is the debate.

## Summary

The spec names a real gap. BipWatch starts at the BIP number, and by then the design has mostly hardened. Its principles fit the project:
- data in `data/` reviewed by pull request;
- the model only reads prose, with code checking every quote;
- "not a BIP" counts as a good outcome;
- month one is the baseline instead of invented targets.

Five things need to change before it is built:

1. **The detection rule misses the ideas that matter most.** "No message in the thread has a BIP mention" keeps 18 of the 96 active threads. It drops every proposal in the biggest debate of the year, the ECC upgrade, because those threads cite BIP 360 or 340.
2. **Ideas compete, and a board of cards hides that.** The ECC debate is about 15 threads and 6 or 7 rival approaches to one problem. A reader needs those approaches side by side, with who supports which, not scattered across stage columns.
3. **The stage gates use user-research evidence for everything.** For protocol ideas the evidence is attack demonstrations, benchmarks and implementations. The same point was made in F4 of the user research plan.
4. **There is no sentiment.** BipWatch already extracts stances (`concept-ack`, `nack`, ...) and draws them as lanes. Ideas should reuse that.
5. **Half of it depends on parts that do not exist:**
   - the prior-art checker;
   - the funding bridge;
   - the Add evidence flow;
   - Atom feeds;
   - claims keyed by something other than a BIP number (F12 in the user research plan).

The proposal below keeps the spec's goal and data rules. It changes the shape: **debates first, then ideas, then stages**, and it ships the ECC debate as the first page, by hand-curated data, while the debate is live.

---

## 1. What works

- **The problem.** Prior art and problem evidence are cheapest to check before a design hardens, and the archive already holds the first threads.
- **Data rules.**
  - One folder per idea, plain YAML.
  - Claims with verbatim quotes, checked by code.
  - `reviewed_by: null` until a person reviews.
  - Activity computed, never stored by hand. This matches `data/generated/`.
- **Outcomes other than a BIP:** guideline, outreach, BOLT. Saving someone an unneeded BIP is a real service.
- **Graduation by code** when a bitcoin/bips pull request links an idea's thread. We already detect draft pull requests and "BIP draft" threads in `week.ts` (`draftsOf`).
- **Dormant after 60 days, woken by activity.** It is cheap, and it keeps the board honest.
- **Measures.** "Share of new drafts that were on the board first" is the right headline number.
- **The traction threshold** (4 posts, 2 people, 90 days). It gives a manageable set: 96 threads in the last 90 days, before classification.

## 2. What does not work

### F1. "No BIP mentioned" excludes the important ideas

Threads on Delving and bitcoin-dev with at least 4 posts and 2 people, active in the last 90 days:

| | Threads |
|---|---|
| No BIP mentioned anywhere | 18 |
| Some message mentions a BIP | 78 |

The 18 include SHRINCS, CTV mining payouts and the bc1p question. They miss all of these, because each cites BIP 360, 340 or 341 somewhere:
- Design for a Bitcoin cryptography upgrade (218 posts, 94 people)
- The need for an expectation of ECC disabling (97, 30)
- Why Bitcoin needs to move off secp256k1 quickly (49, 22)
- Hashcover (33, 17)
- Separate leaf types for ECC and PQC scripts (23, 18)
- Simply Modernized Bitcoin Cryptography; A two phases approach; Some thoughts on Tripwire; Evidence-graded settlement

New ideas build on numbered BIPs, so they cite them. A mention means "related", not "about". The leading-BIP rule from the lead story fix does not help here either: BIP 360 leads all of these threads, yet most of them propose something BIP 360 does not contain.

**Fix:**
- A candidate is a thread whose title names no BIP number and that is not a bitcoin/bips pull request.
- The model decides whether it proposes something not already in a numbered BIP.
- The BIPs it mentions become its **related BIPs**, which is the first piece of prior art for free.

### F2. A flat board hides that ideas are rivals

The spec's unit is the idea, one card per idea, placed by stage. But the most valuable thing the incubator could show right now is a **debate**: one problem with several competing answers.

The ECC debate has seven approaches across about 15 threads (section 4). On a stage board they would sit as seven unrelated cards, mostly in the same column. The reader's questions would go unanswered: how do they differ, who backs which, where is it converging.

**Fix:** add a level above the idea. A **debate** names a problem and groups the ideas that answer it. Most ideas belong to no debate and show as plain cards. A debate gets a page with a comparison and sentiment.

### F3. "Never order by post count" contradicts the goal

The spec orders cards by reviewed evidence, then latest activity. On launch no idea has reviewed evidence: the user research scan found 26 strong user-pain posts across all 17 tracked BIPs. So the order would really be latest activity, and the board would not say which ideas are being discussed most. That is the first thing we want to show.

**Fix:** keep evidence-first ordering inside the stage columns. Lead the page with "Most discussed": people first, then posts, over 7 and 30 days, as `/proposals/` does. Volume belongs on the page as long as it is labelled as volume and not as merit.

### F4. One kind of evidence does not fit protocol ideas

The stages (`problem` → `evidence` → `converging`) and the "Needs evidence" chips come from the user research doc. That fits wallet conventions like the bc1p question.

For consensus ideas, the evidence that moves them is:
- a demonstrated attack or a cryptanalysis result;
- a benchmark (verification cost, witness size);
- an implementation, such as Hashcover's Core branch and Rust node.

The gate checklist has to depend on the idea's layer, as BIP pages already do with `bipwatch.page`.

### F5. Sentiment is missing, and BipWatch already has it

The spec has no way to say who supports an idea. BipWatch extracts `stance` claims with a `scope` (`proposal`, `change`, `implementation`) and draws them in `LaneMap`. Running the stance task over an idea's threads gives sentiment with verbatim quotes, at the cost the stance task already has. A "lane" per idea, or per point of contention, is the visual the debate page needs.

### F6. Dependencies that do not exist

These are each a project of their own. None is needed for a first useful page.
- **Prior-art checker** (`prior_art(text)`). Related BIPs from F1 cover the first step.
- **Funding bridge.**
- **"Add evidence" flow.** Use a plain "Suggest a correction" link to a GitHub issue first.
- **Atom feed per idea.** It is cheap later.
- **Claims with `idea: <slug>` instead of `bip`.** `claim.bip` is a required integer, so this changes the loader, the validator, the API version, routing and the needs job. Do it once, in one commit, as AGENTS.md requires, when step 2 needs it. Not before.

### F7. Smaller points

- **Opt-out.** Posts are public. A thread's starter asking to be left off is unlikely, and a "remove" issue is enough.
- **Lightning-only ideas.** Keep them, with outcome BOLT, as the spec says.
- **Wording.** Show "Needs evidence" as the next step ("Next: a benchmark of …"), not as a verdict.
- **Drafts are still ideas.** Several ECC ideas are already draft pull requests with no number: SHRINCS (bips PR 2407), the P2MR ML-DSA-65 draft, the Tripwire draft. Graduation should happen when a **number is assigned**, not when a pull request opens.

## 3. Proposal

### Shape

**`/ideas/`**, top to bottom:
1. **Debates.** One wide card per live debate: the question, how many ideas, people this week, and where it is converging. Today there is one: "Preparing for an ECC break".
2. **Most discussed ideas.** The top 3 by people, as on `/proposals/`.
3. **New this month.** Ideas whose first post is in the last 30 days.
4. **All ideas.** A table filtered by stage, topic and source, sorted by evidence then activity, as the spec asks. The board view with columns can come later. A table is cheaper and works on a phone.
5. **Exits**, collapsed: "Not a BIP" and "Dormant".

**`/ideas/<debate>/`**, a debate page:
1. **The problem**, in one reviewed sentence with its source.
2. **The approaches compared.** A matrix: one row per approach, columns on the points they differ on, as in section 4.
3. **Where people stand.** One lane per approach, built from stance claims: supporters, critics, questions, each mark opening the quote.
4. **What is settled and what is open.**
5. **Threads and people.**

**`/ideas/<slug>/`**, an idea page, from the spec, trimmed:
- header, problem, related BIPs, likely outcome;
- "next to move on", from the layer's gate;
- sentiment lane;
- threads.

Evidence cards arrive with step 3.

### Data

```
data/ideas/<slug>/idea.yaml        # the spec's fields, plus debate, related_bips
data/debates/<slug>.yaml           # question, ideas, axes, settled and open items
```

- **`idea.yaml`** keeps the spec's fields. It adds `debate:` (optional) and `related_bips:`, which code writes from mentions.
- **A debate file** holds:
  - the question;
  - the comparison `axes` with each idea's value. Every value is a claim-like entry with a source URL and a verbatim quote.
  - `settled` and `open`, each a list of quoted claims.

  It is written by a model from the threads and reviewed by a person, like the lead story. `reviewed_by: null` shows "pending review".
- **Sentiment** reuses `stance` claims. They need a home that is not a BIP: the `idea` claim key from F6, built in step 2.

### Steps

Each step is usable on its own.

1. **The ECC debate page, curated.**
   - `data/debates/ecc-break.yaml` and seven `idea.yaml` files, written from the research in section 4.
   - Every comparison value and quote checked against the archive by the validator.
   - `/ideas/ecc-break/` with the comparison matrix and a quote-backed "where people stand" list.
   - A small `/ideas/` page linking to it.
   - No new pipeline. It ships while the debate is live. The joint group expects draft BIPs by the end of January 2027.
2. **Idea claims and stance extraction.**
   - The `idea` claim key (schema, types, validator, loader in one commit).
   - The stance task run over the debate's threads.
   - Lanes on the debate page instead of the hand-picked quotes.
3. **Detection and classification** (the spec's milestone 1, with the F1 rule):
   - nightly SQL candidates;
   - a model call per new candidate: is it a proposal, which existing idea or debate does it continue;
   - pull requests with pending `idea.yaml` files;
   - the `/ideas/` table and "Most discussed".
4. **Stages, gates and graduation.**
   - Layer-specific gates and the checklist on idea pages.
   - Graduation when a number is assigned; dormant handling.
5. **Later:**
   - evidence cards and the Add evidence flow;
   - the prior-art checker;
   - feeds;
   - the funding bridge;
   - the board view.

### Cost

| Step | Model cost |
|---|---|
| Step 1 | One-off: the research behind section 4 used about 190k tokens. Writing and checking the YAML adds a little. |
| Step 2 | Stance extraction over about 600 posts in the ECC threads: comparable to one tracked BIP's backfill, a few dollars. |
| Step 3 | About 100 candidates to classify once, then a handful a night. Under a dollar a night at current prices. |

## 4. The ECC debate today (research for step 1)

**Background.** On 3 Dec a joint statement by Murch and eight others promised draft BIPs by the end of January 2027: a post-quantum signature scheme, its Script integration, and at least one new output type. The trigger was a claimed attack on elliptic curves. real-or-random argues it is likely classical rather than quantum, so the timeline is months, not years.

**What every approach shares.** Every approach is a soft fork, and builds on P2MR (BIP 360) plus SHRINCS hash-based signatures (bips PR 2407). They differ on three questions:
- Is there a second, bigger elliptic curve?
- May secp256k1 be used alone in the new output type?
- Is disabling ECC (the "Tripwire") mandatory, opt-in or absent?

### The approaches

| Approach | Proposed by | ECC disabled in the new output | secp256k1 alone allowed | Second curve | Soft forks |
|---|---|---|---|---|---|
| **A. Joint design** | AntoineP for Poinsot, Fields, Sanders, Nick, Corallo, Ford, Murch, Wuille, Ruffing (7 Dec) | Mandatory: Tripwire (a spend from a P-521 NUMS point) or a later fork | No, only in hybrids | P-521 | 1, large |
| **B. Hashcover** | jamesob with reardencode, jonatack, rijndael, portlandhodl (11 Dec) | Never. A later tier adds opt-in per-key tripwires | Yes | None. A later tier adds bk383/bk511 | 1, small (+2 optional) |
| **C. Simply modernized** | dr-orlovsky (9 Dec) | Never | Yes | Decaf448 | 1 |
| **D. Two phases** | pyth (10 Dec) | Never | Yes | To be chosen; verification is turned on later | 2 |
| **E. Curve first** | sjors, pinheadmz (11–12 Dec) | Never | Yes | P-521. Post-quantum signatures follow in a second fork | 2 |
| **F. Opt-in Tripwire** | 0300dbdd1b, nothingmuch, harding and others (10–12 Dec) | Only for those who opt in | Yes | Follows A | 1 |
| **G. Evidence-graded settlement** | jonathanbulkeley (12 Dec) | For old coins: after a trigger, ECC spends wait in escrow | n/a | n/a | 1 |

None of A–F touches existing coins. G is an alternative to BIP 361's freeze, for old coins only.

**Signature sizes quoted in the threads:**

| Signature | Size |
|---|---|
| secp256k1 Schnorr | 64 B |
| P-521 | 132 B |
| Hybrid P-521 + secp256k1 | 186 B, about 130 B with adiabat's combined signature |
| SHRINCS stateful | from 548 B |
| SHRINCS stateless | 5,777 B |

### Where people stand

This is a reading of the replies, not a formal count. Step 2 replaces it with extracted stances.

**A. Joint design.** About a fifth of the ~215 replies are clearly supportive, close to half criticise at least one part, and the rest are questions and benchmarks.
- **Supporters:** sipa, AntoineP, MattCorallo, jonasnick, conduition, Specter1, cora, roasbeef (on P-521).
- **Critics:** calle, jamesob, reardencode, shinobi, benthecarman, kloaec, fjahr, niftynei; gmaxwell on the Tripwire only.
- **Main objections:**
  - the mandatory Tripwire ("NACK. this is too close to confiscation.", calle, [/3338/20](https://delvingbitcoin.org/t/design-for-a-bitcoin-cryptography-upgrade/3338/20));
  - no standalone secp256k1;
  - P-521 being a NIST curve.

**B. Hashcover.** Mostly supportive: darioAnongba, pyth, reardencode and others.
- "This is a no-brainer because it is a strict, minimal subset of the initial proposal" (darioAnongba, [/3559/10](https://delvingbitcoin.org/t/hashcover-safeguard-ecc-break-with-mimimal-change/3559/10)).
- gmaxwell wants a bigger curve included: "Completing migration 20 times slower is not a reasonable choice, and it can be easily avoided." ([/3559/12](https://delvingbitcoin.org/t/hashcover-safeguard-ecc-break-with-mimimal-change/3559/12)).

**C. Simply modernized.** Small, 13 posts, mostly opcode design. real-or-random and cora call Decaf448's software ecosystem immature.

**D. Two phases.** Small: Sosthene and kloaec are for it. shinobi: "I disagree with decoupling the commitment to new signature schemes with actually implementing the verification logic for the new schemes." ([/3495/4](https://delvingbitcoin.org/t/a-two-phases-approach-to-the-potential-cryptography-upgrade/3495/4)).

**E. Curve first.** Few backers.
- "If we have two months, I want to do the absolute minimum." (sjors, [/3588/24](https://delvingbitcoin.org/t/why-bitcoin-needs-to-move-off-secp256k1-quickly/3588/24))
- Against: "One migration is challenging enough, so let's avoid two." (real-or-random, [/3588/48](https://delvingbitcoin.org/t/why-bitcoin-needs-to-move-off-secp256k1-quickly/3588/48))

**F. Opt-in Tripwire.** The likeliest compromise. Specter1 calls it "could be okay", and sipa says opt-in might suffice if widely used, though he prefers mandatory. "I'm opposed to mandatory Tripwire, but not fundamentally opposed to an opt-in mechanism." (0300dbdd1b, [/3527/1](https://delvingbitcoin.org/t/some-thoughts-on-tripwire/3527/1))

**G. Evidence-graded settlement.** Little engagement so far, and one "Concept NACK".

### Settled and open

**Settled:**
- P2MR (BIP 360) is the output type, with SHRINCS as the hash-based fallback.
- No lattice schemes for now.
- Existing coins and freezes stay out of scope.
- joostjager: "The largest set of changes that nobody seems to object to is P2MR with stateless SHRINCS, optionally hybrid with secp256k1." ([/3338/140](https://delvingbitcoin.org/t/design-for-a-bitcoin-cryptography-upgrade/3338/140))

**Open:**
1. Mandatory, opt-in or no Tripwire. This is the deepest split.
2. Standalone secp256k1 in the new type. sipa: "The goal is getting to move off secp256k1. That won't happen by giving an option to keep using it." ([/3338/186](https://delvingbitcoin.org/t/design-for-a-bitcoin-cryptography-upgrade/3338/186))
3. Which bigger curve, if any: P-521, bk383/511 or Decaf448.
4. One soft fork or several, and the timeline.
5. How mature SHRINCS is: its security proof is weeks old, and the stateful mode is risky.

All quotes above were checked against the archive on 2026-12-14.
