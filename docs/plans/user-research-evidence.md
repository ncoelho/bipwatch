# User research as problem evidence: review and plan

Review of the draft `user-research-evidence.md` (2026-12-11), checked against `docs/SPEC.md`, `data/schemas/claim.schema.json`, `packages/data/src/types.ts` and `validate.ts`, the collectors in `packages/collect/src/collectors/`, the extractor tasks in `packages/extract`, and `packages/extract/src/needs.ts`. Written 2026-12-11.

## Status (2026-12-11)

The owner chose a smaller MVP instead of the full plan below: measure, seed, extract, then label and rescore, with no schema change. Built so far:

- **Measure** (#255, #256). `npm run evidence-scan` found only 26 archived posts with strong user-pain phrases across all 17 tracked BIPs, so the archive alone cannot fill problem evidence (this changes step 3 below). `npm run wallet-issue-scan` found about 1,900 wallet and library issues naming 9 application BIPs in their titles.
- **Wallet issues as a source** (#257). The `wallet-issues` collector archives those issues; the `evidence` task reads only that source and writes `evidence` claims tagged `wallet-issue` and `demand`, `friction` or `confusion`, with the product as subject. That is step 8 and 9 below in a smaller form, with no `evidence_terms` in `bip.yaml` (the terms live in `wallet-issue-scan.ts`).
- **First claims** (#258, #261). 62 claims on BIPs 352, 341, 77, 93, 321, 322 and 353, all pending review. 360 and 375 yield none: their issues come from their own implementers.
- **"The case" tab** (#260) shows problem, evidence and trade-off claims on each BIP page.

Next: step 2 below in a smaller form (label spec and outside evidence in the needs digest, then rescore). Hand-written seeds (step 4) are left to the owner.

## Summary

The draft diagnoses the gap correctly: the dataset holds 3 `problem` claims and 1 `evidence` claim, all on BIP 352 and all quoting the spec, `NEED_AREAS.problem_evidence` is empty, and 15 of 17 needs assessments leave `problem_evidence` at `null`. The principles section matches the project's own.

Where it fails:

- It skips the cheapest source: the archive BipWatch already holds. No extractor emits `problem` or `evidence` claims today.
- Several parts contradict decisions already made: the alias rules, "code writes facts outside claim files", and what problem evidence means for consensus BIPs.
- Some sources cannot be quote-checked, so the claims they yield could never be verified: paywalled or login-only PDFs, app store reviews, and model-filled study metadata.
- The scoring rubric would lower scores that are already justified, and the tier table has a hole in it.
- It refers to parts of the product that do not exist: the ideas incubator, the funding bridge and a "bc1p idea".
- It has a rollout but no "done when" criteria, and no cost or volume estimate for the new collectors and model tasks.

The proposed order below starts with what needs no new source and no owner decision: model evidence from the existing archive, plus a minimal schema. New sources come after a measurement step shows they are worth it.

---

## 1. Where the spec fails

### 1.1 It misses the source BipWatch already has

**F1. No extractor reads the archive for problem evidence.** About 3,800 stance claims and the open-work items show that Delving, the mailing list and bitcoin/bips PRs are full of prose. But `packages/extract/src/tasks/` only has `stance` and `work` (`WORK_KINDS = task, open-question, objection`). Wallet developers already write things like "our users keep asking for…" or "we had support tickets about…" in those threads. That is problem evidence with a quote that code can check against `documents.body_text` today, with no new collector, no new schema and no new terms of service. The draft goes straight to new collectors and never mentions this.

### 1.2 Contradictions with decisions already made

**F2. Matching features by alias breaks the mention index.** The draft would tag wallet issues by "silent payment", "bc1p", "taproot", "PSBT" and "seed". But:
- `mentions.ts` maps each alias to exactly one BIP (`Map<string, number>`), and only for tracked BIPs. "PSBT" belongs to BIP 174, 370, 375 and 376. "taproot" belongs to 340, 341 and 342.
- SPEC 1 records that 141 and 341 were given activation-debate aliases instead of the bare words "segwit" and "taproot", because those words appear in about 1,850 and 2,270 documents about other proposals.
- "seed" matches almost any wallet issue.

Putting these words into `bipwatch.aliases` would retag the whole archive through `reindex-mentions` and flood every extractor's input. Wallet-issue matching needs its own term list, kept apart from aliases.

**F3. Code-written `signals` inside claim files.** A nightly job that rewrites `count`, `last` and `examples` in `data/bips/*/claims/*.yaml` makes a bot PR every night that holds no new claims. The project already keeps facts that code computes in `data/generated/` (`week.json`, `github-prs.json`, `spec-history`), built by `site-exports` and not committed. Signals belong there.

**F4. The rubric caps scores that already have good evidence.** "At most 2 with no Strong or Moderate evidence" treats user research as the only kind of problem evidence. BIP 54 scores 3 today on a signet slow-block demonstration. For consensus and protocol BIPs (54, 448, 360, 460, 324, 22), the evidence that counts is attack demonstrations, benchmarks and chain data, not user studies. The cap would lower BIP 54 to 2 without anything new being learned. `NeedsOutput` also has no idea of tiers, so the cap could not be checked as written.

**F5. `adoption-data` duplicates the `adoption` kind.** The schema already has `kind: adoption` and `source.type: chain`, and the needs digest already reads `adoption` claims. The draft's own Glassnode example uses `finding: adoption` but `bears_on: problem_evidence`, while its section 5 says adoption data feeds `ecosystem_awareness`. The example contradicts the draft's own wiring.

**F6. The draft disagrees with itself about where `evidence` goes.** Section 2 says the `evidence` object is "required when `kind: evidence`". Section 3 puts it on a `problem` claim (`evidence.type: support-report`). The schema has to say which kinds may carry it.

### 1.3 Sources it cannot reach or verify

**F7. "PDFs are archived as text so code can match quotes byte for byte" does not hold.** PDF text extraction breaks words at line ends, turns "fi" into a ligature, interleaves two-column layouts and mangles diacritics (Böhme). An exact match will fail on correct quotes. Quotes need a defined normalization (NFKC, joining hyphenated line breaks, collapsing whitespace), with tests, and some quotes will still be unmatchable. On top of that:
- `access: login | paywall` sources cannot be fetched by CI at all, so their quotes can never be verified.
- Storing the full text of copyrighted papers is acceptable only as private working memory in Postgres, like the rest of the archive. It must never go into `data/` or the site.

**F8. App store reviews.** They have no stable per-review URL, their terms restrict scraping, and the text changes or disappears. That fails "every claim needs a source URL" before the terms question even comes up. The draft rightly defers them; it should drop them from this plan.

**F9. The study registry's quality fields come from the model with no quote.** Tiers are said to come from code, but the code reads `n`, `peer_reviewed`, `commissioned`, `scope` and `funding.by`. Those are filled "model-assisted" from the paper. That is the model labelling quality with an extra step in between, and none of those fields carries a quote. Each one needs either a quote or a person's review before a tier is shown.

**F10. Importing all 39 bitcoin.design items up front.** Most bear on no tracked BIP (Lightning UX, transaction lists, general sentiment). A registry entry nobody cites costs review time and shows nothing on a BIP page. The entries are also secondary listings: the registry needs the study's own URL, not the index page.

**F11. Unchecked facts in the draft itself.** Before any of these are used as data, someone has to check them against the source: the Glassnode quote and figures, "39 items", "all confirmed to exist" for the wallet repos, sample sizes, and the author lists. Two repos look off-target as well. ACINQ/phoenix is Lightning-only, with no tracked BIP. Whether bitcoin-core/gui-qml is still active needs checking.

### 1.4 Data model gaps

**F12. Ideas and the funding bridge do not exist.** There is no `data/ideas/`, no incubator and no funding bridge anywhere in the repo, the site or SPEC. `claim.bip` is a required integer. A claim tree keyed by slug changes the loader, the validator, the API (`API_VERSION`), routing and the needs job. That is a project of its own, not a line in a schema PR. bc1p acceptance is evidence about BIP 341 (Taproot, tracked) and BIP 350 (bech32m, untracked). It can go on those today.

**F13. "Not studied yet" has no source.** Every public item needs a source and a quote. An absence ("no public study was found") is the result of a search, and nobody can reproduce it. Gaps need their own record: hand-written, carrying the search queries and the date, and shown as BipWatch's editorial note. The alternative is a `task` claim (area `research` or `ux`) when someone in the archive has actually asked for the study, which already fits the schema and the work page.

**F14. Who wrote the source is not recorded.** The rubric's "while all evidence comes from the proposal's authors" needs to know whether a source is the authors' own. Spec sources are. Forum and list sources would need the document author, which claims of kinds other than stance do not record. Without it the digest cannot mark "the author's own case", and the needs model cannot tell outside evidence apart, which is exactly what `LABEL.problem_evidence` asks for.

**F15. The tier table has holes.**
- A peer-reviewed, Bitcoin-specific study 3 to 5 years old is in no tier: Strong needs ≤ 3 years, and Moderate's rule does not cover age.
- "Bitcoin-specific" as a Strong requirement leaves most of the academic literature Moderate at best.
- Krombholz et al. 2017, the draft's lead source for BIP 352, would show as Dated.

Age should be a separate flag, not part of the tier.

**F16. Schema follow-through is missing.** `source.type` is a closed enum, duplicated in `types.ts` and in the site's rendering of primary and secondary sources. The draft adds five values without saying which render as secondary. A `report` commissioned by a vendor is closer to `press` than to `spec`. New fields also need validator checks: `study` points to a registry id that exists, and `supports` names problem claims of the same BIP.

### 1.5 Cost and scale

**F17. Hourly mirroring of 11 wallet repos.** The `github` collector deliberately does not mirror whole repos outside bitcoin/bips (SPEC 6.1: "bitcoin/bitcoin would be most of the archive"). Mirroring BlueWallet, Electrum, Wasabi, BDK and the rest means tens of thousands of issues and comments in Neon, kept small on purpose. It also puts load on the Actions `GITHUB_TOKEN` rate limit, for a corpus that is nearly all off-topic. GitHub issue search per repo and per term fetches only what matches. Daily is enough: support reports are not time-critical.

**F18. No volume or spend estimate.** Every other model task in SPEC states its cost per document and the total for a backfill. The draft has the model classify issues and read papers without a count of how many there are. Count first, in code. Then estimate, and ask the owner before spending.

### 1.6 Missing acceptance criteria

**F19.** The rollout has five steps and no "done when". There is no measurable target either. "Problem evidence gets more data" should become something like "N tracked BIPs move from `null` to a score that cites at least one non-spec claim". There are no tests named, no freshness cadence for the new sources (`freshness.ts` lists sources by name), and nothing about how the new claim shapes flow through bot PRs (`--summary`, `noMentions`, `noBacklink`).

---

## 2. Changes to the spec

Each change, with the reason behind it.

1. **Add step 0: mine the existing archive.** Add an `evidence` extractor task (prompt v1) that reads documents already linked to tracked BIPs and emits `problem` and `evidence` claims. Each claim records a `finding` (problem, demand, friction, misconception) and a `direction` (supports, weakens, mixed). *Why:* it needs no new source, quotes are checked by code against `body_text` the same way stance quotes are, and it fills problem evidence for consensus BIPs too (F1, F4).

2. **Shrink the schema change to what claims need now.** Add an optional `evidence` object, allowed on `problem` and `evidence` claims only, holding `finding`, `direction`, `method` (an enum including `report-in-thread`, `support-report`, `survey`, `interviews`, `usability-test`, `chain-analysis`, `demonstration`, `benchmark`), an optional `study`, and an optional `supports`. Drop `bears_on`: the needs model decides which dimension a claim bears on, and it already cites claim ids. Use `kind: adoption` for adoption data rather than a new evidence type. *Why:* this settles F5 and F6, and keeps the needs wiring in one place.

3. **Add `source.author_role`, or compute "the author's own case" in code.** Spec sources, and sources whose document author is a BIP author (matched through `people.yaml`), are marked "author's case" in the needs digest. *Why:* without it the needs model cannot tell outside evidence apart (F14). Computing it in code is better than storing it. The digest can resolve it from `source.type` and, for archive sources, the document author the extractor already has.

4. **Replace the rubric cap with digest labels and prompt guidance.**
   - Each problem and evidence line in `needsDigest` gets `[spec]`, `[author]` or `[outside]`, the method, the direction, and for studies a computed tier.
   - The prompt says outside evidence from the BIP's own layer counts: user research for applications, demonstrations and chain data for consensus.
   - Bump `NEEDS_VERSION` so every BIP is reassessed once (about 6k tokens each, about 100k in all).

   *Why:* this keeps BIP 54's justified 3 (F4) and still pushes BIPs that only have the author's own case downward.

5. **Store signals as generated data.** A code-only `npm run site-exports` step writes `data/generated/user-signals.json`: per BIP and term, the count, projects, first and last dates, and up to 5 example URLs. Claim files never change because of it. *Why:* it fits the existing generated-facts pattern and avoids a bot PR every night (F3).

6. **Keep wallet-issue terms apart from aliases.** Add an `evidence_terms` list to `bip.yaml` for tracked BIPs: specific phrases only ("silent payment", "sp1q", "bech32m", "bc1p address"). Generic words are refused by a validator check against a stop list. *Why:* aliases drive the mention index and every extractor's input (F2).

7. **Collect wallet issues by search, not by mirroring.** Add a new source `wallet-issues`. It queries the GitHub search API daily for `repo:<r> is:issue "<term>"` and stores only the issues that match, with their comments, through the existing runner (cursor, `content_hash`, `source_runs`). Mentions are tagged from the term that matched. *Why:* a small corpus that is nearly all on-topic, within rate limits, and the same collector contract (F17).

8. **Make the study registry cite-driven, with quoted or reviewed metadata.**
   - Add a registry entry only when a claim cites the study.
   - `sample.n`, `peer_reviewed`, `funding.by` and `commissioned` each carry a short `quote` from the paper, or the entry stays "unrated" until a person sets `reviewed_by`.
   - `listed_in` is kept as a discovery pointer; `url` is the study's own.

   *Why:* code computes tiers only from inputs that are verified or reviewed (F9, F10).

9. **Fix the tiers.**
   - Strong: peer-reviewed, or an open method with n ≥ 100, and not commissioned.
   - Moderate: commissioned, or n < 100, or the method is not public.
   - Signal: support reports, reports in a thread, single case studies.
   - Unrated: the registry fields are unreviewed.
   - Separate flags, never folded into the tier: "crypto-wide, not Bitcoin-specific" and "published N years ago" (over 5 years).
   - Put the computation in `@bipwatch/data` with tests.

   *Why:* there are no holes, and age and scope show as context rather than as a hidden downgrade (F15).

10. **Archive papers only when they are open access, with defined normalization.**
    - The `research` source fetches PDF or HTML for registry entries with `access: open`, extracts the text, and stores it in `raw_items` only.
    - Quote matching applies NFKC, joins hyphenated line breaks and collapses whitespace, with fixture tests. A quote that does not match stays `verified: false` and is flagged.
    - Paywalled or login-only studies may be cited by a person, but they show as "quote not checked".

    *Why:* F7, and copyright.

11. **Drop app store reviews, ideas, the funding bridge and the `/research/` library from this plan.** List them as later projects. *Why:* they are unverifiable (F8) or depend on parts that do not exist (F12), and they are not needed to fill `problem_evidence`.

12. **Record gaps as `task` claims, or in a reviewed `gaps` file.** When the archive has someone asking for a study, the `work` extractor already yields a `research` or `ux` task. Editorial gaps go in a hand-written `data/bips/<n>/gaps.yaml`, with `queries` (what was searched, where, on what date) and human provenance only. *Why:* absence claims stay honest and reproducible (F13).

13. **Add measurable acceptance criteria and a measure-first step.** These are in the plan below. *Why:* F18 and F19.

---

## 3. Implementation plan

Small steps in order, each one PR. Run `npm run validate -- --bips ../bips` before every commit that touches `data/` or `packages/data/`. **[Owner]** marks a step that needs the owner's decision before it starts.

### Step 0. Measure the reachable evidence (read-only, no PR to `data/`)

- **Files:** `packages/collect/src/evidence-scan.ts` (new CLI, `npm run evidence-scan`), with a test for the term matcher.
- **What:** Two counts, both code only.
  1. Archive documents per tracked BIP whose `body_text` contains user-pain phrases: "users", "support ticket", "complain", "confus", "can't send to", "rejected address", "survey".
  2. Open and closed issues per candidate wallet repo and term, from the GitHub search API's `total_count`. No bodies are fetched.
- **Done when:** a table, per BIP, of archive hits and per-repo issue counts is written to the shared notes or a PR comment, with a cost estimate for steps 4 and 8 at the current tokens per document.
- **Check:** unit tests for the phrase matcher; no network in tests.
- **[Owner]** Read the numbers and decide whether steps 7–9 are worth it, and which repos to include.

### Step 1. `evidence` object on problem and evidence claims

- **Files:** `data/schemas/claim.schema.json`, `packages/data/src/types.ts`, `packages/data/src/validate.ts`, validator tests, and the 4 existing problem and evidence claims, which stay valid with no `evidence` object needed.
- **What:**
  - An optional `evidence` object (`finding`, `direction`, `method`, `study?`, `supports?`), allowed only on `problem` and `evidence` claims.
  - New `source.type` values `paper` and `report`. `issue-tracker` waits for step 7. A commissioned `report` renders as secondary.
  - Validator: `supports` ids exist in the same BIP and are `kind: problem`; `evidence` on any other kind is an error.
- **Done when:** schema, types and validator change in one commit, and existing data still validates.
- **Check:** `npm run validate -- --bips ../bips` is green; new validator tests cover each error.

### Step 2. Needs digest marks the author's case and outside evidence

- **Files:** `packages/extract/src/needs.ts` (`needsDigest`, `NEEDS_SYSTEM`, `NEEDS_VERSION` 1 → 2), and a new `packages/extract/src/needs.test.ts` or an extension of the existing one.
- **What:**
  - Each problem, evidence and adoption line gets `[spec]`, `[author]` or `[outside]`. `[author]` means the source document's author maps to a BIP author via `people.yaml`; the URL is looked up in `documents` when the DB is available, else the line falls back to `[outside]` with no label.
  - Lines carry the method and direction, and the tier once step 5 exists.
  - The prompt explains which outside evidence counts per layer.
- **Done when:** digest tests show the labels, and a `--dry-run` of `npm run needs` on 352 and 54 shows rationales that tell author's case and outside evidence apart, with BIP 54 still scored on its demonstration.
- **Check:** vitest; a dry run (about 12k tokens).

### Step 3. Archive evidence extractor task

- **Files:** `packages/extract/src/tasks/evidence/{index.ts,prompt.v1.md}`, a registration in `tasks/index.ts`, tests with a scripted model like the stance tests, and `summary.ts` for the PR text, through `noMentions` and `noBacklink`.
- **What:** For documents linked to a tracked BIP, the model returns zero or more items (`kind` problem or evidence, statement, quote, `finding`, `direction`, `method`). Code sets `bip`, `source`, `provenance` (`reviewed_by: null`) and `subject` (the author, for attribution). The existing validator checks the quote against `body_text`. Its own cursor per task version and BIP.
- **Done when:**
  - A dry run on 30 BIP 352 documents and 30 BIP 54 documents gives claims whose quotes all match.
  - Tokens per document are recorded in SPEC.
  - No claim duplicates a spec motivation quote.
- **Check:** vitest with a scripted model; `npm run extract -- --task evidence --bip 352 --dry-run --limit 30`.
- **[Owner]** Approve the spend for a backfill over all tracked BIPs, from the step 0 estimate, and whether the task joins the daily `extract.yml` matrix.

### Step 4. Hand-written seed evidence for the focus BIPs

- **Files:** new claim files under `data/bips/0352/`, `0361/`, `0360/` and `0341/claims/`. `0341` takes the bc1p acceptance evidence, since there is no ideas tree.
- **What:** A person reads each source and writes claims with verbatim quotes: for example Krombholz et al. on address reuse for 352, Glassnode or Chaincode on exposed supply for 360 and 361, and the Delving thread on services rejecting bc1p for 341. `extracted_by: human:<handle>`.
- **Done when:** at least 2 outside-evidence claims each on 352 and 361; the validator is green; `npm run needs` reassesses them.
- **Check:** `npm run validate -- --bips ../bips`. Quotes are checked by hand against the source, because papers are not archived until step 6.
- **[Owner]** Who writes and reviews these, since they set `reviewed_by`.

### Step 5. Study registry and tiers

- **Files:**
  - `data/schemas/research.schema.json` (new)
  - `data/research/<id>.yaml`, only for studies that step 4 claims cite
  - `packages/data/src/types.ts`
  - `packages/data/src/index.ts`, for the loader and `studyTier()`
  - `validate.ts`, which checks that `evidence.study` exists, that quoted metadata fields carry quotes, and that the id equals the filename
  - tests for `studyTier`, covering every row of the tier table and the age and scope flags
- **Done when:** step 4 claims point to registry entries; tiers compute as "unrated" until a reviewer is set; the needs digest shows the tier.
- **Check:** the validator and vitest.

### Step 6. Open-access paper archive (`research` source)

- **Files:**
  - `packages/collect/src/collectors/research.ts`
  - `SourceId` in `types.ts`
  - `collectors/index.ts`
  - `freshness.ts` (weekly cadence)
  - `.github/workflows/research.yml`
  - a PDF-to-text dependency
  - fixture tests: a real open-access PDF's extracted text, and the normalization cases (ligature, hyphenated break, two columns)
- **What:** Fetches each registry `url` with `access: open`, stores the text in `raw_items`/`documents`, and links it to the BIPs whose claims cite it. A small `verify-quotes` step matches `paper` and `report` quotes with the defined normalization and reports which can be set `verified: true`.
- **Done when:** a second run adds no rows; step 4 quotes match or are listed as unmatched with the reason.
- **Check:** vitest; `npm run collect -- --source research` twice against a Neon branch.
- **[Owner]** This is a new source and adds storage on Neon. Confirm it, and the PDF library.

### Step 7. `wallet-issues` collector by search

- **Files:**
  - `bip.schema.json`, `types.ts` and `validate.ts` for `evidence_terms`, including the stop list
  - `evidence_terms` in the `bip.yaml` of tracked application BIPs (352, 375, 322, 93, 77, 353)
  - `packages/collect/src/collectors/wallet-issues.ts`
  - `SourceId`, `freshness.ts` (daily) and `.github/workflows/wallet-issues.yml`
  - fixture tests on a recorded search response and issue JSON
- **What:** The daily search API query per repo and term; matching issues and their comments are stored; a mention with method `term` is recorded for the term's BIP. Logins are stored, not names. The repo list lives in a single config file.
- **Done when:** both runs are idempotent; `bip_mentions` for 352 includes wallet issues that mention "silent payment"; freshness reports the source.
- **Check:** vitest, plus a run against a Neon branch.
- **[Owner]** The repo list and terms, informed by step 0.

### Step 8. User-signal counts as generated data

- **Files:** `packages/collect/src/site-exports.ts`, which writes `data/generated/user-signals.json`; a `site/src/pages/api/` endpoint; `API_VERSION` if the per-BIP JSON gains a field.
- **What:** Per BIP and term: the issue count, distinct repos, first and last dates, and up to 5 URLs, newest first. All code.
- **Done when:** the build produces the file, and the numbers match a hand SQL count for 352.
- **Check:** a unit test on the aggregation; `npm run build`.

### Step 9. Classify issues into problem claims (model)

- **Files:** `packages/extract/src/tasks/user-problem/{index.ts,prompt.v1.md}` and tests.
- **What:** For each wallet issue, the model either assigns it to an existing `problem` claim of the BIP, writing nothing to that claim (the count comes from step 8 grouped by the assignment, stored in `extract_log`), or proposes a new `problem` claim with `evidence.method: support-report` and a quote from the issue. New claims go through the usual bot PR.
- **Done when:** a dry run over the 352 wallet issues gives clusters a person agrees with on a sample of 20.
- **Check:** vitest with a scripted model; a dry run with recorded tokens per issue.
- **[Owner]** Approve the spend.

### Step 10. "What we know about users" on BIP pages

- **Files:** a new component under `site/src/components/`, wired into the TRACKED module set, on the design tokens in SPEC 7.
- **What:**
  - Evidence cards: statement, quote, source, method, direction, tier chip with the reason, funder, the age and scope flags, and pending review.
  - The signal counts from step 8.
  - Gaps from `gaps.yaml`, if step 11 lands.
  - Claims that weaken a problem show beside the ones that support it.
- **Done when:** the 352 and 361 pages show their evidence; untracked pages are unchanged; nothing is coloured as a score.
- **Check:** `npm run build`, and a preview screenshot.

### Step 11 (optional). Editorial gaps file

- **Files:** `data/schemas/gaps.schema.json`, `data/bips/<n>/gaps.yaml` (human provenance only, plus `queries` and `searched`), the validator and types.
- **[Owner]** Whether BipWatch should publish editorial gaps at all, or only tasks that someone in the archive asked for.

### Later, not in this plan

- Discovering papers through Semantic Scholar and arXiv. Both are free APIs but new sources. **[Owner]**
- A public `/research/` library page.
- The `data/ideas/` tree. It needs its own spec: `claim.bip` is required, and the loader, routes and API all change.
- A funding bridge. It does not exist yet.
- App store reviews. There is no stable URL per review, and the store terms apply. **[Owner]**
- A partnership with the Bitcoin Design Community on gap studies. **[Owner]**

## 4. Decisions for the owner

| # | Decision | Needed before |
|---|---|---|
| 1 | Whether the step 0 numbers justify the new sources, and which wallet repos | Steps 7–9 |
| 2 | Model spend for the archive evidence backfill, and whether it joins the daily bot | Step 3 backfill |
| 3 | Who writes and reviews the seed evidence (sets `reviewed_by`) | Step 4 |
| 4 | The open-access paper archive as a new source on Neon, and the PDF library | Step 6 |
| 5 | Model spend for issue clustering | Step 9 |
| 6 | Publishing editorial "not studied yet" gaps | Step 11 |
| 7 | Whether crypto-wide studies count toward a score or only show as context (the draft's open question; this plan flags them and leaves weighting to the needs prompt) | Step 2 |
