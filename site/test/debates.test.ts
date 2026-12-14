import { describe, expect, it } from 'vitest';
import { debateOfThread, threadKey } from '../src/lib/debates.ts';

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
