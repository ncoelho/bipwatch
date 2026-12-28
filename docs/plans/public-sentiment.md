# Plan: public sentiment on a debate

Status: built on branch `debates/public-sentiment` (17 Dec 2026); it goes live once the owner does the setup in the README ("Public sentiment"). Approved by the owner the same day (decisions in section 6). Mock: `docs/plans/public-sentiment-mock.html`.

Readers say which proposal they lean to by posting on X, then paste that post's link into a form on the debate page. BipWatch checks the post and adds the reader to a **Public sentiment** column in "Where people stand". The reader never sees GitHub: a small endpoint opens the pull request for them.

## 1. Rules

- **Kept apart from the debate.** Readers sit in their own column, to the right of a dashed line. They never count in the debate's tallies, the bars on the proposal map, the walkthrough's tokens or `mainApproaches()`.
- **Every entry is an X post.** Its link and its text are the source and the verbatim quote, as for every other claim. No post, no entry.
- **One entry per X account per debate.** A new post from the same account replaces the old one. Deleting the post removes the entry at the next recheck.
- **Machine-checked, not reviewed.** `provenance.reviewed_by` stays null. The page labels the column "self-reported on X, not checked by BipWatch".

## 2. What the reader sees

### The board ("Where people stand")

- Each approach row splits in two: on the left, about 70%, the debate participants' dots as today; then a dashed vertical line; on the right, about 30%, **Public sentiment**: one 22 px round avatar per reader who leans to that approach.
- The column headers read "In the debate · 85 people" and "Public sentiment · 14 readers".
- A row with more avatars than fit shows the first ones and a "+N" chip.
- A row with no readers shows a faint "No one yet".
- Under the rows, the legend stays on the left. On the right is the button **+ Share your opinion**.
- Below 700 px the public column moves under the dots, with a dashed line above it instead of beside it.

### Reader modal (click an avatar)

It holds:

- the avatar at 48 px, the display name and the @handle;
- "Leans to **Hashcover**";
- the post text as a quote, with its date and a "View on X ↗" link;
- the note "Self-reported on X. Not counted in the debate's positions."

### Share modal (the "+ Share your opinion" button)

The form has three steps in one dialog:

1. **Pick a proposal.** One radio button per approach, with its spectrum colour dot.
2. **Post it on X.** The form shows a suggested post whose link names the approach the reader chose (since 28 Dec 2026, section 6), for example "I just shared where I stand in the debate "If the curve breaks". Where do you stand? bipwatch.com/the-break?v=hashcover&c=6af05". The post shows both the account and the choice. The **Open X to post** button opens `x.com/intent/post` with that text filled in, so no X API is involved. The reader can edit the post, but it must keep the debate link.
3. **Paste your post's link.** This step has:
   - the link field and a Turnstile check;
   - a **Check post** button, after which the form shows a preview card (avatar, name, handle, text);
   - a **Submit** button, then the message "Thanks, @handle. You'll appear under Public sentiment after the next update, usually within the hour."

The form says what went wrong when:

- the link isn't a post on x.com;
- the post isn't public or doesn't exist;
- the post doesn't contain the debate link;
- the account already has an entry ("This replaces your earlier one").

## 3. How it works

```
browser ──POST /api/sentiment {debate, approach, url, turnstile}──▶ Cloudflare Pages Function
   function: Turnstile check → rate limit → fetch the post → rules → GitHub App opens a PR
   CI (validate) passes → auto-merge → build.yml deploys → the avatar shows on the page
daily job: recheck every reader post; deleted or edited-away posts → a PR that removes them
```

- **Endpoint:** a Cloudflare Pages Function, `functions/api/sentiment.ts`, deployed by the same `wrangler pages deploy` in `build.yml`. Pages is already the host, and Functions are free up to 100,000 requests a day. **This needs the owner's OK** (AGENTS.md: hosting).
- **Fetching the post:** X's public oEmbed (`publish.twitter.com/oembed?url=…`) gives the author's name, handle and post text, with no API key. It doesn't give the avatar or the exact time. The unofficial syndication endpoint that embedded tweets use does give both. We read it at submission time and fall back to an initials avatar if it fails. Both endpoints can change without notice; the paid X API is the fallback. In December 2026 the syndication endpoint started answering 403 to every request, so pictures now come from the paid X API (`GET /2/users/by/username/:handle`, about $0.01 a lookup), asked only for a reader with no picture on file: once per reader, on submit and in the daily recheck, when `X_BEARER_TOKEN` is set.
- **Avatars:** the endpoint saves the avatar URL. The build (`npm run reader-avatars`) downloads each avatar to `site/public/avatars/x/<handle>.jpg` at 200 px, so readers' browsers never load anything from X.
- **Opening the PR:** a GitHub App installed only on this repository, with `contents` and `pull_requests` write access. Its private key and the Turnstile secret are Cloudflare secrets. The function creates the branch `sentiment/<debate>/<handle>`, writes one file and opens the PR. PR text goes through `noMentions` and `noBacklink`, with X handles in code spans, so a handle that matches a GitHub login pings nobody.
- **Merging (decided):** the PR merges automatically once `validate` passes. A merge by an App token triggers `build.yml` (merges by `GITHUB_TOKEN` don't), so the entry is live within minutes. The owner can still revert any entry.
- **Abuse:** these limits keep spam out:
  - Turnstile on the form;
  - a per-IP rate limit (Cloudflare's built-in rule, or a KV counter);
  - one entry per handle per debate;
  - the post's link must name the proposal picked in the form;
  - only a newer post replaces an entry, checked against `main` and the open pull request;
  - the post must contain the debate link and be newer than the debate's `started` date;
  - the post must be at most 300 characters after trimming;
  - the debate's YAML can block a handle.

## 4. Data

`data/debates/<slug>/readers/<handle>.yaml`, one file per X account. The filename is the lower-case handle.

```yaml
id: x-hodlnode
debate: ecc-break
approach: hashcover
handle: hodlnode            # without @
name: Hodl Node
avatar: https://pbs.twimg.com/profile_images/…_normal.jpg   # copied at build time
post:
  url: https://x.com/hodlnode/status/1869999999999999999
  text: I just shared where I stand in the debate "If the curve breaks". Where do you stand? bipwatch.com/ideas/ecc-break
  date: 2026-12-17
provenance:
  method: x-post
  submitted_at: 2026-12-17T13:02:00Z
  checked_at: 2026-12-17T13:02:00Z
  reviewed_by: null
```

In one commit, as AGENTS.md asks for schema changes: `debate-reader.schema.json`, `DebateReader` in `types.ts`, `loadDebateReaders(slug)`, and validator rules (approach exists; URL is an x.com or twitter.com status; handle matches the URL and the filename; text contains the debate link; at most 300 characters).

## 5. Work, in order

1. Schema, types, loader, validator, and two sample entries marked as test data that are left out of the build. About half a day.
2. The board split, the reader modal and the "+ Share your opinion" button, behind a `public_sentiment: true` flag on the debate. About 1 day.
3. The share modal with the three steps, against a mocked endpoint. About half a day.
4. The Pages Function, the GitHub App, Turnstile and the secrets. About 1 day, plus setup the owner does in GitHub and Cloudflare.
5. The daily recheck job and the avatar download at build time. About half a day.
6. A privacy note on the page and in the README: what is stored, and how to be removed (delete the post, or email).

That's about 4 days of work, plus the owner's setup.

## 6. Decisions (owner, 17 Dec 2026)

1. **Hosting:** yes to a Cloudflare Pages Function and a GitHub App on the current host.
2. **Merging:** reader PRs merge automatically once `validate` passes; no person reviews them first.
3. **Lean only:** readers say which proposal they lean to. There is no "against".
4. **The post:** the debate link is enough. The post doesn't have to name the proposal; the proposal comes from the form. *Replaced on 28 Dec 2026:* a reader pointed out that anyone could send in someone else's public post with another proposal. The link now names the proposal (`?v=<approach id>&c=<deploy code>`), the endpoint refuses a post whose link names none or another one, and only a newer post replaces an entry. Older entries stay until their author posts again.
