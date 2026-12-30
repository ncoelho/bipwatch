# Plan: a quiz for readers who are not sure yet

Status: built on 23 Dec 2026, approved by the owner the same day; the wording is still pending the owner's review. Clickable mock: `docs/plans/debate-quiz-mock.html`.

The share form asks readers to pick one of nine proposals by name. This adds a way in for people who have no opinion yet: 3 or 4 plain questions, then the proposal closest to their answers and why.

## 1. Rules

- **Short.** Never more than 4 questions. A question is asked only if its answer can still change the result.
- **Plain.** No SHRINCS, P-521 or Tripwire in the quiz. Every answer states what you gain and what you give up.
- **Blind.** Proposal names appear only in the result, never beside an answer.
- **Honest.** Ties are shown as ties. The result shows which answers fit and which don't, and never a percentage.
- **Private.** Answers stay in the browser. Only the proposal is sent, and only if the reader goes on to share it.
- **The reader decides.** The result is a suggestion they can change before sharing.

## 2. Flow

1. **Share your opinion, step 1.** Under the list of proposals: "Not sure yet? Answer 3 or 4 short questions and see which fits you."
2. **Questions.** One per screen in the same dialog. Tapping an answer moves on. Back keeps earlier answers. "Not sure, skip" leaves a question out.
3. **Where you stand.** The closest proposal in one plain line, or the tied ones. Its box opens the proposal's card. Below it, only the share button and "Start over" (the owner cut the mock's list of answers, next closest and "Pick another").
4. **Share** goes to the existing step 2 (post on X) with that proposal picked.

If the reader skipped so much that more than three proposals tie, the result says it is too close to call and offers to go again.

## 3. Questions

Changed 2026-12-30: the first question asked whether today's kind of key should still work on its own. Waystone was the only proposal that said no, and it dropped that rule on 30 Dec, so every current proposal gave the same answer. The question is gone, and "who should join them?" now tells Waystone and Hashstone apart.

### If someone proves today's keys can be forged, should a safety switch kick in?

Context shown above it: "Today's bitcoin keys could one day be forged. Developers are planning a new, safer kind of address."

| Answer | Trade-off shown | Fits |
|---|---|---|
| **No switch** | No way to spend is ever turned off. Owners have to protect their coins in time. | Waystone, Hashstone, Hashcover, Golditree, Bigger curve first, Two phases |
| **Yes, for coins that chose it** | Extra protection if you opted in. It only helps if the break becomes public. | Opt-in Tripwire, Hidden PQ delegation, Tripwire Vault |

### What should the switch do? (only after "Yes" to the switch)

| Answer | Trade-off shown | Fits |
|---|---|---|
| **Turn the old keys off** | The coin can then only move with its backup key. | Opt-in Tripwire |
| **Ask for a second key too** | Old keys keep working, but a hidden backup key has to sign as well. | Hidden PQ delegation |
| **Let my wallet rescue the coins** | A service you picked moves them to your safe address. Bitcoin itself has no switch. | Tripwire Vault |

### What should the upgrade add? (only after "No switch" or a skip)

Context shown above it: "Two protections are on the table: a stronger version of today's keys, which is small and cheap to use, and a backup built on different maths, which is safer but costs more in fees."

| Answer | Trade-off shown | Fits |
|---|---|---|
| **Both together** | The most complete. Also the most to review at once. | Waystone, Hashstone, Opt-in Tripwire, Golditree (partly), Tripwire Vault (partly) |
| **Only the backup** | The smallest change. If today's keys break, spending gets expensive. | Hashcover, Hidden PQ delegation |
| **The stronger key first** | Cheap to use. Quantum computers could still break it until the backup arrives. | Bigger curve first, Golditree (partly) |
| **Get ready now, switch on later** | New keys are recorded but not checked until there is a real threat. That needs a second upgrade in time. | Two phases |

### Which stronger key would you trust? (only if they want a stronger key)

| Answer | Trade-off shown | Fits |
|---|---|---|
| **The long-used standard** | Widely supported for decades. Picked by a US government agency, which some people distrust. | Waystone, Hashstone, Bigger curve first, Opt-in Tripwire, Tripwire Vault |
| **A newer, independent design** | Designed outside government. Fewer devices and tools support it. | Golditree |

### If a coin needs two kinds of key at once, who should join them? (only after "Both together", unless they want the independent key)

| Answer | Trade-off shown | Fits |
|---|---|---|
| **Bitcoin, with ready-made pairs** | One reviewed way to join them for every wallet. More rules to build into bitcoin. | Waystone |
| **Wallets, in their own rules** | Less to build into bitcoin. Each wallet has to join them correctly. | Hashstone |

## 4. Scoring

Each answer gives a proposal 1 point if it fits, or half if it fits partly. The most points wins. Skipped questions count for nothing. There are no hidden weights, and popularity plays no part.

At launch all 18 complete paths were run: every one of the nine proposals comes out first on its own on at least one path, 15 paths have a single winner, and 3 end in a two-way tie (Waystone with Hashcover, Bigger curve first or Two phases, when someone wanted today's key left out but also wanted something Waystone didn't do). The validator still checks that every current proposal can come out first.

## 5. Building it

1. **Data.** A `quiz:` block in `data/debates/<slug>.yaml` with the questions, the answers and which proposals each fits, plus a plain line per proposal. Schema, types, validator and data change in one commit. The validator fails if an answer names an unknown or replaced proposal, or if a current proposal can't win on any path, so a new proposal can't be forgotten.
2. **Scoring.** `packages/data/src/quiz.ts`, shared by the validator and the page: which questions to ask, the ranking and ties. Pure functions, tested over every path.
3. **Dialog.** Quiz and result screens in `DebateQuiz.astro` and `site/src/lib/debate-quiz.ts`, opened from `ShareOpinion.astro`, with keyboard and screen-reader support. Nothing changes in the endpoint.
4. **Check** at phone and desktop widths, then a pull request.

## 6. To decide

- **Wording.** The questions and the proposal lines were written by a model from the debate data. The owner should read them before launch, because the wording steers people.
- **New proposals.** Stonehedge (20 Dec) and Freestone (22 Dec) are on Delving Bitcoin but not on the site. Stonehedge adds a switch to Waystone that owners can override when they spend; Freestone adds an opt-in switch to Hashstone. As of 23 Dec they have almost no positions (one clear objection to Stonehedge, none on Freestone), so the quiz can launch without them.
- **Later, not now:** a shareable quiz link, and matching readers with individual developers.
