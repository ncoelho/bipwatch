import { describe, expect, it } from 'vitest';
import { evidenceTask, issueRepo } from '../src/tasks/evidence/index.ts';
import { stanceTask } from '../src/tasks/stance/index.ts';
import { workTask } from '../src/tasks/work/index.ts';
import { makeValidator } from '../src/validate.ts';
import { bips, doc } from './helpers.ts';

const ctx = { bips, today: '2026-12-11', modelId: 'claude-opus-5-5' };
const BODY = 'Send to silent payment address\n\nMany of our users keep asking for this. It would be great to support sp1q addresses.';
const d = doc(1, BODY, {
  source: 'wallet-issues',
  external_id: 'spesmilo/electrum#8847',
  thread_key: 'spesmilo/electrum#8847',
  title: 'Send to silent payment address',
  url: 'https://github.com/spesmilo/electrum/issues/8847',
});
const item = (over = {}) => ({
  bip: 352,
  finding: 'demand' as const,
  subject_name: 'Electrum',
  subject_type: 'wallet' as const,
  statement: 'An Electrum issue asks for sending to silent payment addresses.',
  quote: 'Many of our users keep asking for this.',
  ...over,
});

describe('evidence task', () => {
  it('reads only wallet issues, and the other tasks skip them', () => {
    expect(evidenceTask.sources).toEqual(['wallet-issues']);
    expect(stanceTask.skipSources).toContain('wallet-issues');
    expect(workTask.skipSources).toContain('wallet-issues');
  });

  it('gives the model the repository and the issue text', () => {
    const msg = evidenceTask.userMessage(d, [...bips.values()]);
    expect(msg).toContain('- BIP 352: Silent Payments (authors: josibake)');
    expect(msg).toContain('Repository: spesmilo/electrum');
    expect(msg).toContain(`<issue>\n${BODY}\n</issue>`);
  });

  it('turns items into schema-valid evidence claims about the product, one per BIP', () => {
    const claims = evidenceTask.toClaims({ items: [item(), item({ quote: 'Send to silent payment address' })] }, d, ctx);
    expect(claims).toHaveLength(1);
    expect(claims[0]).toMatchObject({
      kind: 'evidence',
      bip: 352,
      subject: { name: 'Electrum', type: 'wallet', url: 'https://github.com/spesmilo/electrum' },
      source: { type: 'github', url: d.url, title: 'Send to silent payment address', quote: 'Many of our users keep asking for this.' },
      provenance: { extracted_by: 'model:claude-opus-5-5', reviewed_by: null },
      tags: ['wallet-issue', 'demand'],
    });
    expect(claims[0].id).toMatch(/^evidence-electrum-[0-9a-f]{8}$/);
    expect(makeValidator([]).validate(claims[0], d)).toEqual([]);
  });

  it('rejects a quote that is not in the issue', () => {
    const [c] = evidenceTask.toClaims({ items: [item({ quote: 'Everyone wants this.' })] }, d, ctx);
    expect(makeValidator([]).validate(c, d).join()).toContain('quote');
  });

  it('reads the repository from the thread key', () => {
    expect(issueRepo('BlueWallet/BlueWallet#3394')).toBe('BlueWallet/BlueWallet');
    expect(issueRepo(null)).toBeUndefined();
  });
});
