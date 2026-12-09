import { describe, expect, it, vi } from 'vitest';
import { bip54Ready, coinbaseTag, heightsToRead, periodStart, readBlock } from '../src/chain.ts';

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
  it('reads the API BIP 54 flag whether it comes as a boolean or as 1/0', async () => {
    const fake = (async (url: string) => {
      const body = String(url).includes('/txid/0') ? 'abc' : { locktime: 977764, vin: [{ sequence: 0xfffffffe, is_coinbase: true }] };
      return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status: 200 });
    }) as typeof fetch;
    const base = { id: 'h', height: 977765, version: 0x20000000, timestamp: 1765000000 };
    // getJson paces its requests; skip the waits.
    vi.useFakeTimers();
    const flag = async (extras: object) => {
      const p = readBlock({ ...base, extras }, fake);
      await vi.runAllTimersAsync();
      return (await p).api_bip54;
    };
    try {
      expect(await flag({ coinbaseBip54: 1 })).toBe(true);
      expect(await flag({ coinbaseBip54: 0 })).toBe(false);
      expect(await flag({ coinbaseBip54: true })).toBe(true);
      expect(await flag({})).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
