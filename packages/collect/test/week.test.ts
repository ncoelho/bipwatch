// New BIPs by their files (week.ts): a pull request that adds a spec file the
// repo has no BIP for counts as a new BIP before anyone labels it.
import { describe, expect, it } from 'vitest';
import { addsNewBip } from '../src/week.ts';

const existing = new Set([3, 352, 360]);

describe('addsNewBip', () => {
  it('counts a placeholder spec file, as in bitcoin/bips#2407 (SHRINCS)', () => {
    expect(addsNewBip(['bip-XXXX.md', 'bip-XXXX/docs/state.md', 'bip-XXXX/impl/shrincs.py'], existing)).toBe(true);
    expect(addsNewBip(['bip-tbd.mediawiki'], existing)).toBe(true);
  });

  it('counts a number the repo has no spec for yet', () => {
    expect(addsNewBip(['bip-0461.md'], existing)).toBe(true);
  });

  it('does not count edits to an existing BIP, or its move to Markdown', () => {
    expect(addsNewBip(['bip-0352.mediawiki'], existing)).toBe(false);
    expect(addsNewBip(['bip-0360.md', 'bip-0360/test-vectors.json'], existing)).toBe(false);
  });

  it('ignores files below the top level and other files', () => {
    expect(addsNewBip(['bip-XXXX/impl/shrincs.py', 'README.mediawiki', 'scripts/buildtable.pl'], existing)).toBe(false);
    expect(addsNewBip([], existing)).toBe(false);
  });
});
