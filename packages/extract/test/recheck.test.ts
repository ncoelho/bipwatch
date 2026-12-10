import { describe, expect, it } from 'vitest';
import type { Claim } from '@bipwatch/data';
import { checkRecheck, closeClaim, dayNumber, dayOf, olderSpec, raisedBeforeChange, recheckable, recheckMessage, recheckSystem, resolved, specBatches, type Batch } from '../src/recheck.ts';
import { BIP352 } from './helpers.ts';

const claim = (id: string, over: Partial<Claim> = {}): Claim => ({
  id,
  bip: 352,
  kind: 'task',
  status: 'open',
  area: 'testing',
  statement: 'Fix the test vectors.',
  applies_to_version: '1.0.0',
  source: { url: `https://x.test/${id}`, type: 'forum', date: '2026-05-01', retrieved: '2026-05-02', quote: 'the vectors are wrong' },
  provenance: { extracted_by: 'model:m', extracted: '2026-05-02', reviewed_by: null },
  ...over,
} as Claim);

const batch: Batch = {
  bip: 352,
  thread: 'forum\u0000t1',
  items: [claim('a'), claim('b', { kind: 'open-question', statement: 'Is K_max per scan key?' })],
  messages: [
    { url: 'https://x.test/m1', author: 'Ann', date: '2026-04-01', text: 'An older message that says the vectors were fixed already.' },
    { url: 'https://x.test/m2', author: 'Bob', date: '2026-06-01', text: 'I have pushed the fix: the test vectors now use valid signatures.\nMerged.' },
  ],
};
const spec = 'Senders must count K_max per scan key, not per address.';
const specBatch: Batch = { bip: 352, thread: 'spec', items: [batch.items[1]], messages: [] };

describe('recheck', () => {
  it('only rechecks open work without a resolution', () => {
    expect(recheckable(claim('x'))).toBe(true);
    expect(recheckable(claim('x', { status: 'addressed' }))).toBe(false);
    expect(recheckable(claim('x', { kind: 'stance' }))).toBe(false);
  });

  it('numbers the later messages and shows how each item was raised', () => {
    const m = recheckMessage(batch);
    expect(m).toContain('[a] task, raised 2026-05-01 against spec v1.0.0:');
    expect(m).toContain('Raised as: "the vectors are wrong"');
    expect(m).toContain('<message n="2" author="Bob" date="2026-06-01">');
  });

  it('accepts a verbatim quote, ignoring case, spacing and curly quotes', () => {
    const out = {
      items: [
        { id: 'a', status: 'addressed' as const, evidence: 2, quote: 'I have pushed the fix:  the TEST vectors now use valid signatures.' },
        { id: 'b', status: 'open' as const, evidence: null, quote: null },
      ],
    };
    expect(checkRecheck(out, batch, spec)).toEqual([]);
    expect(checkRecheck({ items: [{ id: 'b', status: 'addressed', evidence: 'spec', quote: 'Senders must count K_max per scan key' }] }, specBatch, spec)).toEqual([]);
  });

  it('rejects made-up quotes, missing evidence, earlier messages, unknown and missing ids', () => {
    const errors = checkRecheck(
      {
        items: [
          { id: 'a', status: 'addressed', evidence: 1, quote: 'says the vectors were fixed already' },
          { id: 'b', status: 'addressed', evidence: 2, quote: 'K_max is now counted per scan key, done.' },
          { id: 'zzz', status: 'open', evidence: null, quote: null },
        ],
      },
      batch,
      spec,
    ).join('\n');
    expect(errors).toMatch(/a: message 1 was posted before the item was raised/);
    expect(errors).toMatch(/b: the quote is not in message 2/);
    expect(errors).toMatch(/unknown id "zzz"/);
    expect(checkRecheck({ items: [{ id: 'a', status: 'addressed', evidence: null, quote: null }] }, batch, spec).join('\n')).toMatch(/needs evidence/);
    expect(checkRecheck({ items: [{ id: 'a', status: 'open', evidence: null, quote: null }] }, batch, spec).join('\n')).toMatch(/no answer for "b"/);
  });

  it('keeps each kind of batch to its own evidence, and the spec out of thread prompts', () => {
    expect(checkRecheck({ items: [{ id: 'a', status: 'addressed', evidence: 'spec', quote: 'Senders must count K_max per scan key' }, { id: 'b', status: 'open', evidence: null, quote: null }] }, batch, spec).join('\n')).toMatch(/a: quote one of the numbered messages/);
    expect(checkRecheck({ items: [{ id: 'b', status: 'addressed', evidence: 1, quote: 'Senders must count K_max per scan key' }] }, specBatch, spec).join('\n')).toMatch(/b: quote the spec/);
    expect(recheckSystem(BIP352, spec, false)).not.toContain(spec);
    expect(recheckSystem(BIP352, spec, true)).toContain(spec);
  });

  it('closes only the items whose own evidence passes, with the message or spec as the source', () => {
    const out = {
      items: [
        { id: 'a', status: 'addressed' as const, evidence: 2, quote: 'the test vectors now use valid signatures.' },
        { id: 'b', status: 'addressed' as const, evidence: 1, quote: 'not in the message at all, invented' },
      ],
    };
    const r = resolved(out, batch, BIP352, spec, 'claude-opus-5-5', '2026-11-24');
    expect(r.map((x) => x.claim.id)).toEqual(['a']);
    expect(r[0].resolution).toEqual({ url: 'https://x.test/m2', quote: 'the test vectors now use valid signatures.', date: '2026-06-01', found_by: 'model:claude-opus-5-5', found: '2026-11-24' });
    const closed = closeClaim(r[0]);
    expect(closed.status).toBe('addressed');
    expect(closed.provenance.reviewed_by).toBeNull();
    const s = resolved({ items: [{ id: 'b', status: 'addressed', evidence: 'spec', quote: 'Senders must count K_max per scan key' }] }, specBatch, BIP352, spec, 'm', '2026-11-24');
    expect(s[0].resolution.url).toBe(`https://github.com/bitcoin/bips/blob/${BIP352.spec.revision}/${BIP352.spec.path}`);
  });

  it('batches items raised on an older spec version, BIP text only', () => {
    expect(olderSpec('1.0.0', '1.1.0')).toBe(true);
    expect(olderSpec('1.1.0', '1.1.3')).toBe(false);
    const items = [...Array(14)].map((_, i) => claim(`s${i}`)).concat(claim('piece', { part_of: 'light-client index' }), claim('new', { applies_to_version: '1.1.0' }));
    const b = specBatches(BIP352, items, (v) => olderSpec(v, '1.1.0'));
    expect(b.map((x) => x.items.length)).toEqual([12, 2]);
    expect(b[0]).toMatchObject({ thread: 'spec', messages: [] });
  });
});

describe('raisedBeforeChange', () => {
  const at = (id: string, date: string) => claim(id, { source: { ...claim(id).source, date } });
  const items = [at('old', '2026-12-01'), at('same-day', '2026-12-09'), at('new', '2026-12-10'), at('part', '2026-11-01')];
  items[3] = { ...items[3], part_of: 'x' } as Claim;
  it('takes the items raised before the spec changed, when it changed after the last check', () => {
    expect(raisedBeforeChange(items, '2026-12-09', '2026-12-02').map((c) => c.id)).toEqual(['old']);
  });
  it('takes nothing when the spec has not moved since the last check', () => {
    expect(raisedBeforeChange(items, '2026-12-09', '2026-12-09')).toEqual([]);
    expect(raisedBeforeChange(items, undefined, '2026-12-01')).toEqual([]);
  });
  it('round-trips a day through the run cursor', () => {
    expect(dayOf(dayNumber('2026-12-09'))).toBe('2026-12-09');
    expect(dayOf(dayNumber('2026-12-09') - 8)).toBe('2026-12-01');
  });
});
