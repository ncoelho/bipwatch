import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { debateHref, loadDebates } from '@bipwatch/data';

// A debate with a short address keeps its old /ideas/<slug> link working:
// public/_redirects sends it, with and without the slash, to /<path>/.
const lines = readFileSync(new URL('../public/_redirects', import.meta.url), 'utf8')
  .split('\n')
  .filter((l) => l.trim() && !l.startsWith('#'))
  .map((l) => l.trim().split(/\s+/));

describe('redirects', () => {
  for (const d of loadDebates().filter((x) => x.path)) {
    it(`sends /ideas/${d.slug} to ${debateHref(d)}`, () => {
      for (const from of [`/ideas/${d.slug}`, `/ideas/${d.slug}/`]) {
        expect(lines).toContainEqual([from, debateHref(d), '301']);
      }
    });
  }
});
