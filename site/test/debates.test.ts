import { describe, expect, it } from 'vitest';
import { debateOfThread, lastUpdated, threadKey } from '../src/lib/debates.ts';

describe('threadKey', () => {
  it('keys a Delving Bitcoin topic by its number, whichever post the URL names', () => {
    const k = threadKey('https://delvingbitcoin.org/t/design-for-a-bitcoin-cryptography-upgrade/3338/1');
    expect(threadKey('https://delvingbitcoin.org/t/design-for-a-bitcoin-cryptography-upgrade/3338/17')).toBe(k);
    expect(threadKey('https://delvingbitcoin.org/t/design-for-a-bitcoin-cryptography-upgrade/3338')).toBe(k);
    expect(threadKey('https://delvingbitcoin.org/t/3338')).toBe(k);
    expect(threadKey('https://delvingbitcoin.org/t/other/3339/1')).not.toBe(k);
  });
  it('drops a trailing slash elsewhere', () => {
    expect(threadKey('https://gnusha.org/pi/bitcoindev/abc@x/')).toBe(threadKey('https://gnusha.org/pi/bitcoindev/abc@x'));
  });
});

describe('debateOfThread', () => {
  const debates = [
    { slug: 'a', threads: ['https://delvingbitcoin.org/t/one/100/1'] },
    { slug: 'b', threads: ['https://gnusha.org/pi/bitcoindev/m@x/'] },
    { slug: 'c' },
  ];
  it('finds the debate that follows a thread', () => {
    expect(debateOfThread('https://delvingbitcoin.org/t/one/100/5', debates)?.slug).toBe('a');
    expect(debateOfThread('https://gnusha.org/pi/bitcoindev/m@x', debates)?.slug).toBe('b');
  });
  it('finds none for a thread no debate lists', () => {
    expect(debateOfThread('https://delvingbitcoin.org/t/two/200/1', debates)).toBeUndefined();
  });
});

describe('lastUpdated', () => {
  const s = (extracted: string) => ({ provenance: { extracted_by: 'model:x', extracted, reviewed_by: null } });
  it('takes the day positions were last added when it is later than the debate edit', () => {
    expect(lastUpdated({ updated: '2026-12-18' }, [s('2026-12-17'), s('2026-12-19')])).toBe('2026-12-19');
  });
  it('keeps the debate edit date when it is the latest, or there are no positions', () => {
    expect(lastUpdated({ updated: '2026-12-18' }, [s('2026-12-10')])).toBe('2026-12-18');
    expect(lastUpdated({ updated: '2026-12-18' }, [])).toBe('2026-12-18');
  });
});
