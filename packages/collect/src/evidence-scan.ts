/**
 * npm run evidence-scan -- [--bip <n>]... [--samples <n>]
 *
 * Step 1 of the research evidence MVP: measure before spending. Counts, per
 * tracked BIP, the archived documents that mention it and also talk about
 * what users run into (support tickets, confusion, complaints, surveys...),
 * then estimates what a model pass over those documents would cost, using
 * the input tokens per document the stance task already logs. Read-only: it
 * writes nothing to the database or to data/.
 *
 * --samples prints that many matched snippets per BIP, to judge how many
 * hits are real user evidence rather than passing remarks.
 */
import { parseArgs } from 'node:util';
import { findDataDir, loadAll } from '@bipwatch/data';
import { connect } from './db.ts';

/**
 * Phrases that suggest a post reports something about users, not about the
 * protocol. Specific on purpose: "users" alone is in most posts. Weak
 * phrases ("confusing", "complain") are mostly developers talking about the
 * spec itself; they are counted apart and left out of the cost estimate.
 */
export const PAIN_PHRASES: { id: string; strong: boolean; re: RegExp }[] = [
  { id: 'users-report', strong: true, re: /\b(?:users?|customers?|people) (?:keep |have |had |often |kept |actually |regularly |still )?(?:ask(?:ed|ing)? (?:for|about|why|how)|complain(?:ed|ing|s)?|report(?:ed|ing|s)?|struggl(?:e|ed|es|ing)|confus(?:e|ed|es|ing)|get(?:ting)? confused|lost|lose|losing|got stuck|get stuck|mistakenly)\b/i },
  { id: 'support', strong: true, re: /\bsupport (?:tickets?|requests?|queue|cases?|emails?)\b/i },
  { id: 'cant-send', strong: true, re: /\b(?:can(?:no|')t|unable to|could(?:n't| not)|fail(?:s|ed)? to) (?:send|pay|withdraw) to\b/i },
  { id: 'address-rejected', strong: true, re: /\b(?:address(?:es)? (?:is |are |was |were |got |get )?(?:rejected|not supported|unsupported)|(?:reject(?:s|ed)?|doesn't support|don't support|does not support|do not support) (?:the |this |these |such )?(?:addresses|address(?:es)? (?:type|format)))\b/i },
  { id: 'user-research', strong: true, re: /\b(?:(?:user|wallet|merchant|exchange|we (?:ran|did|conducted) an?|online) surveys?|surveys? (?:of|among|with) (?:\d+ )?(?:users|wallets|merchants|exchanges|developers|people)|user (?:research|stud(?:y|ies)|feedback|testing|interviews?)|usability (?:test(?:s|ing)?|stud(?:y|ies)|issues?|problems?)|interviewed)\b/i },
  { id: 'funds-lost', strong: true, re: /\b(?:(?:lost|losing|lose) (?:their|his|her|user|customer|customers') (?:funds|coins|money|bitcoin)|(?:users?|customers?|people) (?:have |had )?lost (?:funds|money)|(?:funds|money) (?:were|got) (?:lost|stuck))\b/i },
  { id: 'requests', strong: true, re: /\b(?:feature requests?|(?:most |frequently |often )?requested by (?:users|customers)|people asked for)\b/i },
  { id: 'complaint', strong: false, re: /\bcomplain(?:ed|ing|ts?|s)?\b/i },
  { id: 'confusion', strong: false, re: /\b(?:confus(?:ed|ing|ion)|footgun|foot-gun)\b/i },
];

/** Ids of the phrases a text matches, in PAIN_PHRASES order. */
export function painHits(text: string): string[] {
  return PAIN_PHRASES.filter((p) => p.re.test(text)).map((p) => p.id);
}

/** True when any matched phrase is a strong one. */
export function isStrong(ids: string[]): boolean {
  return ids.some((id) => PAIN_PHRASES.find((p) => p.id === id)?.strong);
}

/** About 120 characters around the first strong (else weak) match, on one line. */
export function snippet(text: string, width = 120): string | null {
  for (const p of [...PAIN_PHRASES].sort((a, b) => Number(b.strong) - Number(a.strong))) {
    const m = p.re.exec(text);
    if (!m) continue;
    const start = Math.max(0, m.index - Math.floor((width - m[0].length) / 2));
    return text.slice(start, start + width).replace(/\s+/g, ' ').trim();
  }
  return null;
}

export interface BipCount {
  bip: number;
  docs: number;
  /** Documents with at least one strong phrase. */
  hits: number;
  /** Documents with only weak phrases. */
  weak: number;
  bySource: Record<string, number>;
  byPhrase: Record<string, number>;
  samples: { url: string; text: string }[];
}

/** Adds one document to the per-BIP counts. Pure, for tests. */
export function tally(
  counts: Map<number, BipCount>,
  doc: { bips: number[]; source: string; url: string | null; text: string },
  maxSamples = 0,
): void {
  const ids = painHits(doc.text);
  for (const bip of doc.bips) {
    const c = counts.get(bip);
    if (!c) continue;
    c.docs++;
    if (!ids.length) continue;
    if (!isStrong(ids)) {
      c.weak++;
      continue;
    }
    c.hits++;
    c.bySource[doc.source] = (c.bySource[doc.source] ?? 0) + 1;
    for (const id of ids) c.byPhrase[id] = (c.byPhrase[id] ?? 0) + 1;
    if (c.samples.length < maxSamples && doc.url) c.samples.push({ url: doc.url, text: snippet(doc.text) ?? '' });
  }
}

async function main() {
  const { values } = parseArgs({
    options: {
      bip: { type: 'string', multiple: true },
      samples: { type: 'string', default: '0' },
    },
  });
  const tracked = loadAll(findDataDir(process.env.INIT_CWD))
    .filter((b) => b.bip.bipwatch.tracked)
    .map((b) => b.bip.number)
    .sort((a, b) => a - b);
  const bips = values.bip?.length ? values.bip.map(Number) : tracked;
  const maxSamples = Number(values.samples);
  const counts = new Map<number, BipCount>(
    bips.map((bip) => [bip, { bip, docs: 0, hits: 0, weak: 0, bySource: {}, byPhrase: {}, samples: [] }]),
  );

  const db = connect();
  try {
    let after = 0;
    for (;;) {
      const { rows } = await db.query<{ id: string; source: string; url: string | null; body_text: string; bips: number[] }>(
        `SELECT d.id, d.source, d.url, d.body_text, array_agg(DISTINCT m.bip) AS bips
           FROM documents d JOIN bip_mentions m ON m.document_id = d.id AND m.bip = ANY($1::int[])
          WHERE d.id > $2
          GROUP BY d.id ORDER BY d.id LIMIT 2000`,
        [bips, after],
      );
      if (!rows.length) break;
      for (const r of rows) tally(counts, { bips: r.bips, source: r.source, url: r.url, text: r.body_text }, maxSamples);
      after = Number(rows[rows.length - 1].id);
    }
    // Input and output tokens per document of the stance task, the closest
    // to what an evidence pass over one post would send.
    const { rows: [cost] } = await db.query<{ docs: string; inp: string | null; outp: string | null }>(
      `SELECT count(*) AS docs, avg(l.input_tokens) AS inp, avg(l.output_tokens) AS outp
         FROM extract_log l JOIN extract_runs r ON r.id = l.run_id
        WHERE r.task = 'stance' AND NOT r.dry_run`,
    );
    report([...counts.values()], cost?.inp ? { inp: Number(cost.inp), outp: Number(cost.outp), docs: Number(cost.docs) } : null);
  } finally {
    await db.end();
  }
}

function report(rows: BipCount[], cost: { inp: number; outp: number; docs: number } | null) {
  const pct = (a: number, b: number) => (b ? `${Math.round((100 * a) / b)}%` : '–');
  console.log('| BIP | Documents | Strong matches | Share | Weak only | By source | Top phrases |');
  console.log('|---|---:|---:|---:|---:|---|---|');
  for (const r of rows) {
    const src = Object.entries(r.bySource).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', ');
    const top = Object.entries(r.byPhrase).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k} ${v}`).join(', ');
    console.log(`| ${r.bip} | ${r.docs} | ${r.hits} | ${pct(r.hits, r.docs)} | ${r.weak} | ${src} | ${top} |`);
  }
  const docs = rows.reduce((s, r) => s + r.docs, 0);
  const hits = rows.reduce((s, r) => s + r.hits, 0);
  const scored = rows.filter((r) => r.hits > 0).length;
  console.log(`\n${hits} of ${docs} document mentions (${pct(hits, docs)}) have a strong match; ${scored} of ${rows.length} BIPs have at least one.`);
  console.log('A document that mentions two BIPs counts once for each.');
  if (cost) {
    const inp = Math.round(hits * cost.inp);
    const out = Math.round(hits * cost.outp);
    console.log(
      `Estimated model pass over the strong matches: ~${inp.toLocaleString('en')} input + ~${out.toLocaleString('en')} output tokens ` +
        `(stance task average over ${cost.docs.toLocaleString('en')} documents: ${Math.round(cost.inp)} in, ${Math.round(cost.outp)} out per document).`,
    );
    // Phrases miss evidence written in other words; a model reading every
    // document would not. This is the ceiling.
    console.log(
      `A pass over every document mention instead: ~${Math.round(docs * cost.inp).toLocaleString('en')} input + ~${Math.round(docs * cost.outp).toLocaleString('en')} output tokens.`,
    );
  }
  for (const r of rows.filter((r) => r.samples.length)) {
    console.log(`\nBIP ${r.bip} samples:`);
    for (const s of r.samples) console.log(`- ${s.text}\n  ${s.url}`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
