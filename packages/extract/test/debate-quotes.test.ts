import { describe, expect, it } from 'vitest';
import { checkQuote, plain } from '../src/debate-quotes.ts';

const q = { text: 'with SHRINCS as a cornerstone, and a P-521 option', by: 'AntoineP', url: 'https://delvingbitcoin.org/t/x/1/1' };

describe('debate quotes', () => {
  it('matches through Markdown links and emphasis', () => {
    expect(plain('with [SHRINCS](https://x/y.md) as a **cornerstone**,  and a P-521 option')).toContain(plain(q.text));
  });
  it('passes a verbatim quote by the poster', () => {
    expect(checkQuote(q, { author: 'AntoineP', body_text: 'We propose a tree, with [SHRINCS](https://x) as a cornerstone, and a P-521 option.' })).toEqual([]);
  });
  it('fails a reworded quote', () => {
    expect(checkQuote(q, { author: 'AntoineP', body_text: 'with SHRINCS at its core, and a P-521 option' })[0]).toMatch(/not found verbatim/);
  });
  it('fails a quote given to the wrong person', () => {
    expect(checkQuote(q, { author: 'sipa', body_text: q.text })[0]).toMatch(/post is by sipa/);
  });
  it('fails a quote whose post is not archived', () => {
    expect(checkQuote(q, null)[0]).toMatch(/no archived post/);
  });
});
