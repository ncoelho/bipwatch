import { describe, expect, it } from 'vitest';
import { bip54Ready, coinbaseTag, heightsToRead, periodStart } from '../src/chain.ts';

describe('chain', () => {
  it('checks the BIP 54 coinbase rule', () => {
    expect(bip54Ready({ height: 979275, coinbase_locktime: 979274, coinbase_sequence: 0xfffffffe })).toBe(true);
    expect(bip54Ready({ height: 979275, coinbase_locktime: 0, coinbase_sequence: 0xfffffffe })).toBe(false);
    expect(bip54Ready({ height: 979275, coinbase_locktime: 979274, coinbase_sequence: 0xffffffff })).toBe(false);
  });
  it('finds the period start', () => {
    expect(periodStart(979275)).toBe(977760);
    expect(periodStart(977760)).toBe(977760);
  });
  it('reads from the period start, then after the newest stored block less a reorg margin', () => {
    expect(heightsToRead(977763, null, 200)).toEqual([977760, 977761, 977762, 977763]);
    expect(heightsToRead(977763, 977762, 200)).toEqual([977760, 977761, 977762, 977763]);
    expect(heightsToRead(979275, 979000, 5)).toEqual([978998, 978999, 979000, 979001, 979002]);
  });
  it('keeps the readable text of a coinbase', () => {
    expect(coinbaseTag('034bf10e194d696e656420627920416e74506f6f6c203c01ec')).toBe('Mined by AntPool');
    expect(coinbaseTag('0001')).toBeNull();
  });
});
