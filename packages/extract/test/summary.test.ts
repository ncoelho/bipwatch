import { describe, expect, it } from 'vitest';
import type { Claim } from '@bipwatch/data';
import { MAX_BODY_CHARS, prSummary } from '../src/summary.ts';
import { workTask } from '../src/tasks/work/index.ts';
import { stanceTask } from '../src/tasks/stance/index.ts';
import { bips, doc } from './helpers.ts';

const ctx = { bips, today: '2026-11-13', modelId: 'claude-opus-5-5' };
const pr = doc(2, 'ACK abc123 | tested', {
  source: 'github',
  thread_key: 'bitcoin/bips#2348',
  thread_title: 'bip-0352: fix input encodings',
  author: 'Eunovo',
  url: 'https://github.com/bitcoin/bips/pull/2348#review-1',
  posted_at: new Date('2026-11-06T10:00:00Z'),
});
const [change] = stanceTask.toClaims(
  { stances: [{ bip: 352, stance: 'ack', scope: 'change', condition: null, statement: 'Eunovo approved | the fix.', quote: 'ACK abc123 | tested' }] },
  pr,
  ctx,
);
const [proposal] = stanceTask.toClaims(
  { stances: [{ bip: 352, stance: 'nack', scope: 'proposal', condition: null, statement: 'Alice opposes it.', quote: 'NACK' }] },
  doc(1, 'NACK'),
  ctx,
);

describe('prSummary', () => {
  const body = prSummary({
    claims: [change, proposal],
    runs: [{ bip: 352, runId: 27, docs: 19, inputTokens: 38291, outputTokens: 696 }],
    task: { id: stanceTask.id, version: stanceTask.version, model: stanceTask.model },
  });

  it('says what it is, how many, and that nothing is reviewed', () => {
    expect(body).toContain('2 claims proposed by the `stance` extractor (v3, `model:claude-opus-5-5`) from 19 newly archived documents');
    expect(body).toContain('All have `reviewed_by: null`');
    expect(body).toContain('1 is a position on the proposal itself');
  });

  it('lists positions on the proposal first, each with its source link and file', () => {
    const rows = body.split('\n').filter((l) => l.startsWith('| `'));
    expect(rows).toHaveLength(2);
    expect(rows[0]).toContain('`nack` (proposal) | Alice Example');
    expect(rows[1]).toContain('`ack` (change) | Eunovo');
    expect(rows[1]).toContain('(https://redirect.github.com/bitcoin/bips/pull/2348#review-1) · [PR](https://redirect.github.com/bitcoin/bips/pull/2348)');
    expect(rows[1]).toContain(`\`data/bips/0352/claims/${change.id}.yaml\``);
  });

  it('escapes table pipes in statements and quotes', () => {
    expect(body).toContain('Eunovo approved \\| the fix.');
    expect(body).toContain('“ACK abc123 \\| tested”');
  });

  it('reports the run and its tokens', () => {
    expect(body).toContain('Extraction run 27 (BIP 352): 38,291 input + 696 output tokens');
  });

  it('fits the GitHub length limit, listing open work first and counting what it left out', () => {
    const long = 'x'.repeat(300);
    const items = Array.from({ length: 600 }, (_, i) => ({
      bip: 352,
      kind: 'task' as const,
      area: 'design' as const,
      status: i % 3 === 0 ? ('open' as const) : ('addressed' as const),
      part_of: null,
      statement: `Item ${i} ${long}`,
      quote: `quote ${i} ${long}`,
    }));
    const claims = workTask.toClaims({ items }, doc(3, 'body'), ctx);
    const big = prSummary({
      claims,
      runs: [{ bip: 352, runId: 35, docs: 200, inputTokens: 1, outputTokens: 1 }],
      task: { id: workTask.id, version: workTask.version, model: workTask.model },
    });
    expect(big.length).toBeLessThanOrEqual(MAX_BODY_CHARS);
    const rows = big.split('\n').filter((l) => l.startsWith('| `'));
    // 200 open items do not all fit: every listed row is open work.
    expect(rows.length).toBeGreaterThan(50);
    expect(rows.every((r) => r.includes('· open |'))).toBe(true);
    const left = 600 - rows.length;
    expect(big).toContain(`…and ${left} more not listed here`);
    expect(big).toContain(`: ${200 - rows.length} open, 400 addressed. They are in the changed files.`);
    expect(big).toContain('🤖 Opened by the extraction workflow');
  });

  it('never pings people or links back into other repositories', () => {
    const [quoted] = stanceTask.toClaims(
      { stances: [{ bip: 352, stance: 'ack', scope: 'change', condition: null, statement: 'Approved, with @sipa.', quote: 'the working group (@sipa, @real-or-random and I) agrees' }] },
      doc(5, 'the working group (@sipa, @real-or-random and I) agrees', { source: 'github', url: 'https://github.com/bitcoin/bips/pull/1405#issuecomment-9', thread_key: 'bitcoin/bips#1405' }),
      ctx,
    );
    const out = prSummary({ claims: [quoted], runs: [{ bip: 352, runId: 1, docs: 1, inputTokens: 1, outputTokens: 1 }], task: { id: 'stance', version: 3, model: 'm' } });
    // No live mention: every @login sits in a code span.
    expect(out.match(/(^|[^`\w])@[A-Za-z0-9-]+(?!`)/gm)).toBeNull();
    expect(out).toContain('`@real-or-random`');
    // No github.com link to another repository's pull request.
    expect(out).not.toMatch(/\]\(https:\/\/github\.com\/bitcoin\//);
    expect(out).toContain('https://redirect.github.com/bitcoin/bips/pull/1405');
  });
});

describe('prSummary for evidence claims', () => {
  it('counts findings and describes the subject as the product, not an author', () => {
    const c = {
      id: 'evidence-electrum-12345678', bip: 352, kind: 'evidence', statement: 'An Electrum issue asks for silent payments.',
      subject: { name: 'Electrum', type: 'wallet', url: 'https://github.com/spesmilo/electrum' },
      source: { url: 'https://github.com/spesmilo/electrum/issues/8847', type: 'github', date: '2024-01-01', retrieved: '2026-12-11', quote: 'Implement BIP352 sending', verified: true },
      provenance: { extracted_by: 'model:claude-opus-5-5', extracted: '2026-12-11', reviewed_by: null },
      tags: ['wallet-issue', 'demand'],
    } as Claim;
    const s = prSummary({ claims: [c], runs: [{ bip: 352, runId: 1, docs: 30, inputTokens: 1, outputTokens: 1 }], task: { id: 'evidence', version: 1, model: 'm' } });
    expect(s).toContain('1 demand, 0 friction, 0 confusion');
    expect(s).toContain('the product the issue was filed against');
    expect(s).not.toContain('Open work');
    expect(s).toContain('| `evidence` · demand | Electrum |');
    expect(s).toContain('https://redirect.github.com/spesmilo/electrum/issues/8847');
  });
});
