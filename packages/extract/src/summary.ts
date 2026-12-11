import { noBacklink, noMentions, type Claim } from '@bipwatch/data';

/**
 * Pull request description for claims an extraction run wrote (SPEC 6.2:
 * "the bot opens one PR per BIP per run with each claim's source link in the
 * PR description"). One table row per claim: stance and scope, who, the
 * statement and quote, the source, the change it is about, and its file.
 */

export interface RunInfo {
  bip: number;
  runId: number;
  docs: number;
  inputTokens: number;
  outputTokens: number;
}

const STANCE_ORDER = ['nack', 'conditional', 'needs-research', 'concept-ack', 'approach-ack', 'ack'];
const SCOPE_ORDER = ['proposal', 'change', 'implementation'];

/** GitHub rejects PR bodies over 65,536 characters; keep a margin. */
export const MAX_BODY_CHARS = 60_000;

// Every piece of quoted or model-written text goes through noMentions, and
// every link through noBacklink: a bot PR must never ping people or show up
// on other projects' pull requests (see github-safe.ts).
const cell = (s: string) => noMentions(s.replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim());
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export function prSummary(opts: {
  claims: Claim[];
  runs: RunInfo[];
  task: { id: string; version: number; model: string };
}): string {
  const { claims, runs, task } = opts;
  const sorted = [...claims].sort(
    (a, b) =>
      // Open work before addressed, so a cut table keeps what matters most.
      Number(a.status === 'addressed') - Number(b.status === 'addressed') ||
      SCOPE_ORDER.indexOf(a.scope ?? '') - SCOPE_ORDER.indexOf(b.scope ?? '') ||
      STANCE_ORDER.indexOf(a.stance ?? '') - STANCE_ORDER.indexOf(b.stance ?? '') ||
      (a.source.date ?? '').localeCompare(b.source.date ?? ''),
  );
  const docs = runs.reduce((n, r) => n + r.docs, 0);
  const tokensIn = runs.reduce((n, r) => n + r.inputTokens, 0);
  const tokensOut = runs.reduce((n, r) => n + r.outputTokens, 0);
  const proposal = claims.filter((c) => c.scope === 'proposal').length;
  const evidence = claims.length > 0 && claims.every((c) => c.kind === 'evidence');
  const finding = (f: string) => claims.filter((c) => c.tags?.includes(f)).length;

  const head = [
    `${claims.length} ${claims.length === 1 ? 'claim' : 'claims'} proposed by the \`${task.id}\` extractor (v${task.version}, \`model:${task.model}\`) from ${docs} newly archived ${docs === 1 ? 'document' : 'documents'}. **All have \`reviewed_by: null\`.** Merging adds them to the record as pending; edit or delete any file here first if it is wrong.`,
    '',
    evidence
      ? `Evidence from wallet and library issues: ${finding('demand')} demand, ${finding('friction')} friction, ${finding('confusion')} confusion. Check each issue shows people wanting or struggling with what the BIP offers, not work by its own implementers.`
      : claims.every((c) => c.kind !== 'stance')
      ? `Open work: ${claims.filter((c) => c.status === 'open').length} open, ${claims.filter((c) => c.status === 'addressed').length} already addressed. Check each statement is a real, specific piece of work the quote supports.`
      : proposal
        ? `**${proposal} ${proposal === 1 ? 'is a position' : 'are positions'} on the proposal itself**: check ${proposal === 1 ? 'it' : 'those'} first; the BIP page shows them under "On the proposal".`
        : 'None is a position on the proposal itself: all are reviews of a change or an implementation.',
    '',
    evidence
      ? 'Checked by code before writing: the quote matches the archived issue; the subject is the product the issue was filed against, with its repository.'
      : 'Checked by code before writing: the quote matches the archived document; the subject is the document\'s author (mapped through `people.yaml`); the spec version is the one in force on that date.',
    '',
    `| ${claims.every((c) => c.kind !== 'stance') ? 'Item' : 'Stance'} | Who | Statement and quote | Source | Claim file |`,
    '|---|---|---|---|---|',
  ];
  const tail = [
    '',
    `Extraction ${runs.map((r) => `run ${r.runId} (BIP ${r.bip})`).join(', ')}: ${tokensIn.toLocaleString('en')} input + ${tokensOut.toLocaleString('en')} output tokens. Per-document outcomes and rejected proposals are in \`extract_log\`.`,
    '',
    '🤖 Opened by the extraction workflow',
  ];
  const row = (c: Claim) => {
    const src = `[${c.source.type} ${c.source.date ?? ''}](${noBacklink(c.source.url)})${c.change ? ` · [PR](${noBacklink(c.change.url)})` : ''}`;
    const what = c.kind === 'stance' ? `\`${c.stance}\` (${c.scope})` : c.kind === 'evidence' ? `\`evidence\` · ${(c.tags ?? []).filter((t) => t !== 'wallet-issue').join(', ')}` : `\`${c.kind}\` · ${c.area}${c.part_of ? ` (${c.part_of})` : ''} · ${c.status}`;
    return `| ${what} | ${cell(c.subject?.name ?? '')} | ${cell(cut(c.statement, 200))}<br>“${cell(cut(c.source.quote ?? '', 140))}” | ${src} | \`data/bips/${String(c.bip).padStart(4, '0')}/claims/${c.id}.yaml\` |`;
  };

  // Rows in priority order until the next one would not fit.
  let size = [...head, ...tail].join('\n').length + 200;
  const rows: string[] = [];
  for (const c of sorted) {
    const r = row(c);
    if (size + r.length + 1 > MAX_BODY_CHARS) break;
    rows.push(r);
    size += r.length + 1;
  }
  const left = sorted.slice(rows.length);
  const note = left.length
    ? [
        '',
        `…and ${left.length} more not listed here (a PR description is limited in length)${
          left.every((c) => c.kind !== 'stance' && c.kind !== 'evidence')
            ? `: ${left.filter((c) => c.status === 'open').length} open, ${left.filter((c) => c.status === 'addressed').length} addressed`
            : ''
        }. They are in the changed files.`,
      ]
    : [];
  return [...head, ...rows, ...note, ...tail].join('\n');
}
