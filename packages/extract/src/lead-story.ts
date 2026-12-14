/**
 * npm run lead-story -- [--dry-run] [--force] [--summary <file>]
 *
 * The homepage's lead story, checked daily. Code picks the busiest thread of
 * the last 7 days about one tracked BIP (data/generated/week.json) and
 * decides whether the current story (the newest data/lead/<date>.yaml from
 * the last 7 days) is out of date: another thread leads, it is a week old,
 * its BIP changed status or its pull request was merged. Only then does the
 * model write a new one, into data/lead/<today>.yaml: the headline, the
 * two-sentence lead and which data tiles to show, from a short digest of
 * facts. It never sees or invents numbers it can't cite.
 *
 * The daily lead workflow opens a pull request that merges itself once
 * validation passes. The story stays pending review (reviewed_by: null) and
 * the homepage says so, until a person sets a reviewer.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { findDataDir, folderFor, listBipFolders, loadBip, loadLead, loadWeek, noBacklink, type LeadStory } from '@bipwatch/data';
import { stringify } from 'yaml';
import { z } from 'zod';
import { claudeClient } from './model.ts';
import { billedTokens } from './types.ts';
import { HEADLINE_MAX, LEAD_MAX, clip, fits } from './lead-limits.ts';
import { leadBip, mergedOn, outOfDate, pickThread } from './lead.ts';

const { values } = parseArgs({
  options: { 'dry-run': { type: 'boolean', default: false }, force: { type: 'boolean', default: false }, summary: { type: 'string' } },
});
const dataDir = findDataDir();
const today = new Date().toISOString().slice(0, 10);
const data = loadWeek(dataDir);
if (!data) throw new Error('No data/generated/week.json; run npm run site-exports first.');

const folders = new Set(listBipFolders(dataDir));
const tracked = (n: number) => folders.has(folderFor(n)) && loadBip(folderFor(n), dataDir).bip.bipwatch.tracked;
const pick = pickThread(data.hot, tracked);
const current = loadLead(new Date(`${today}T12:00:00Z`), 7, dataDir);
const pickBip = pick ? loadBip(folderFor(leadBip(pick, tracked)!), dataDir) : undefined;
const merged = pick ? mergedOn(data, pick.url) : null;
const now = { status: pickBip?.bip.status ?? '', merged: merged !== null, mergedOn: merged };
const reason = values.force && pick ? 'asked to (--force)' : outOfDate(current, pick, now, today);
if (!pick) console.log('lead-story: no thread in the last 7 days is about one tracked BIP.');
if (!reason) {
  console.log(`lead-story: keeping ${current ? `the story of ${current.date} (BIP ${current.bip})` : 'no story'}; nothing new.`);
  process.exit(0);
}
console.log(`lead-story: new story, because ${reason}.`);

const b = pickBip!;
const thread = pick!;
const impls = b.claims.filter((c) => c.kind === 'implementation');
const prUrl = thread.url.match(/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+/)?.[0];
const gap = b.road?.steps.find((s) => s.state === 'gap');
const tileKeys = [
  ...(b.bip.status_since ? ['status_age'] : []),
  ...(prUrl ? [`pr_age:${prUrl}`] : []),
  ...impls.map((c) => `implementation:${c.id}`),
  ...(gap ? ['road_gap'] : []),
  'open_work',
];
const digest = [
  `Window: ${data.from} to ${data.to}.`,
  `Busiest thread about a tracked BIP: "${thread.title}" on ${thread.source}, ${thread.posts} posts in the last 7 days. ${thread.url}`,
  merged ? `That pull request was merged on ${merged}.` : '',
  `BIP ${b.bip.number}: ${b.bip.title}. Layer: ${b.bip.layer}. Status: ${b.bip.status}${b.bip.status_since ? ` since ${b.bip.status_since}` : ''}.`,
  b.bip.bipwatch.summary ? `Summary: ${b.bip.bipwatch.summary}` : '',
  impls.length ? `Implementations: ${impls.map((c) => `[${c.id}] ${c.subject?.name}: ${c.implementation!.state}`).join('; ')}.` : '',
  gap ? `Road to activation: the next missing step is "${gap.title}": ${gap.text}` : '',
  `Tiles available: ${tileKeys.join(', ')}.`,
].filter(Boolean).join('\n');

const SYSTEM = `You write the lead story for BipWatch's front page about Bitcoin Improvement Proposals, which covers the last 7 days. You get a short digest of facts. Write:
- kind: what the story is about (implementation, status, discussion, draft, spec or activation).
- headline: one plain sentence, under 120 characters, saying what happened in the last 7 days. No hype, no question.
- lead: two plain sentences giving the context a reader needs, ${LEAD_MAX} characters at most in all. Use only the facts in the digest. Do not write numbers or counts: the tiles show them. Dates are fine.
- tiles: up to four keys from "Tiles available", the most telling first.
- sources: the claim ids in brackets that the story rests on (may be empty).
- link_label: a short label for a button to the thread, such as "Read the pull request" or "Read the thread".`;
const Out = z.object({
  kind: z.enum(['implementation', 'status', 'discussion', 'draft', 'spec', 'activation']),
  headline: z.string(),
  lead: z.string(),
  tiles: z.array(z.string()),
  sources: z.array(z.string()),
  link_label: z.string(),
});
// One more try when the draft is too long for the schema; then clip it.
const ask = (note = '') =>
  claudeClient().run({ model: 'claude-opus-5-5', effort: 'medium', system: SYSTEM, messages: [{ role: 'user', content: digest + note }], schema: Out });
let res = await ask();
let billed = billedTokens(res.usage);
if (!res.output) throw new Error(`model returned ${res.stop}`);
if (!fits(res.output)) {
  const long = `\n\nYour last draft was too long (headline ${res.output.headline.trim().length} characters, lead ${res.output.lead.trim().length}). Keep the headline under ${HEADLINE_MAX} characters and the lead at most ${LEAD_MAX}.`;
  console.log(`lead-story: draft too long, asking again.`);
  res = await ask(long);
  if (!res.output) throw new Error(`model returned ${res.stop}`);
  billed += billedTokens(res.usage);
}
const o = res.output!;
const ids = new Set(b.claims.map((c) => c.id));
const story: LeadStory = {
  date: today,
  from: data.from,
  to: data.to,
  bip: b.bip.number,
  kind: o.kind,
  headline: clip(o.headline, HEADLINE_MAX),
  lead: clip(o.lead, LEAD_MAX),
  link: { label: o.link_label.trim(), url: thread.url },
  tiles: o.tiles.filter((t) => tileKeys.includes(t)).slice(0, 4),
  // The claims the tiles show are sources too, whatever the model listed.
  sources: [...new Set([...o.sources, ...o.tiles.filter((t) => t.startsWith('implementation:')).map((t) => t.slice(15))])].filter((s) => ids.has(s)),
  basis: { status: b.bip.status, merged: merged !== null },
  provenance: { extracted_by: `model:${res.model}`, extracted: today, reviewed_by: null },
};
const yaml = [
  `# Lead story written ${today}, for ${data.from} to ${data.to}, by npm run lead-story: new because ${reason}.`,
  `# Model-written; pending review until provenance.reviewed_by is set.`,
  stringify(story, { lineWidth: 80 }),
].join('\n');
console.log(yaml);
console.log(`lead-story: ${billed} billed-equivalent tokens${values['dry-run'] ? ' · dry run' : ''}`);
if (!values['dry-run']) {
  mkdirSync(join(dataDir, 'lead'), { recursive: true });
  writeFileSync(join(dataDir, 'lead', `${today}.yaml`), yaml);
  if (values.summary)
    writeFileSync(
      values.summary,
      [
        `New lead story for the homepage, because ${reason}.`,
        '',
        `**${story.headline}**`,
        '',
        story.lead,
        '',
        `BIP ${story.bip} · [${story.link.label}](${noBacklink(story.link.url)}) · tiles: ${story.tiles.join(', ') || 'none'}`,
        '',
        'Written by the model from code-picked facts (`npm run lead-story`). It merges itself once validation passes and shows as pending review until a person sets `provenance.reviewed_by`.',
        '',
        '🤖 Opened by the daily lead workflow',
      ].join('\n'),
    );
}
