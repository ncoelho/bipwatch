import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parse } from 'yaml';
import type { BipBundle, BipRecord, Claim, Fixes, Freshness, NeedsAssessment, People, PrStates, Road, SpecHistory, Topics, WeekData, LeadStory, Debate, DebateReader, DebateStance, Idea, IdeaEvidence, IdeaScreen, IdeasActivity } from './types.ts';

export * from './types.ts';
export { dataChecks, type DataCheck } from './checks.ts';
export { noBacklink, noMentions } from './github-safe.ts';
export * from './readers.ts';
export * from './quiz.ts';
export { DISCUSSED_PEOPLE, EVIDENCE_KINDS, GATES, GATE_TEXT, evidenceKinds, ideaGates, type EvidenceKind, type Gate, type GateId } from './idea-gates.ts';

/**
 * Finds the data directory by walking up from `start` until it sees
 * data/schemas. Works from the repo root, from site/, and from CI.
 * BIPWATCH_DATA overrides the search (useful once data/ is its own repo).
 */
export function findDataDir(start: string = process.cwd()): string {
  if (process.env.BIPWATCH_DATA) return resolve(process.env.BIPWATCH_DATA);
  let dir = resolve(start);
  for (;;) {
    const candidate = join(dir, 'data');
    if (existsSync(join(candidate, 'schemas'))) return candidate;
    const parent = dirname(dir);
    if (parent === dir) throw new Error(`No data/schemas directory found above ${start}`);
    dir = parent;
  }
}

export const folderFor = (n: number) => String(n).padStart(4, '0');

function readYaml<T>(file: string): T {
  return parse(readFileSync(file, 'utf8')) as T;
}

/** BIP folder names under data/bips, e.g. ["0352", "0375"]. */
export function listBipFolders(dataDir = findDataDir()): string[] {
  const bipsDir = join(dataDir, 'bips');
  if (!existsSync(bipsDir)) return [];
  return readdirSync(bipsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
}

export function loadBip(folder: string, dataDir = findDataDir()): BipBundle {
  const base = join(dataDir, 'bips', folder);
  const bip = readYaml<BipRecord>(join(base, 'bip.yaml'));
  const claimsDir = join(base, 'claims');
  const claims = existsSync(claimsDir)
    ? readdirSync(claimsDir)
        .filter((f) => f.endsWith('.yaml'))
        .sort()
        .map((f) => readYaml<Claim>(join(claimsDir, f)))
    : [];
  const needsFile = join(base, 'needs.yaml');
  const needs = existsSync(needsFile) ? readYaml<NeedsAssessment>(needsFile) : null;
  const opt = <T>(name: string) => (existsSync(join(base, name)) ? readYaml<T>(join(base, name)) : null);
  return { bip, claims, needs, fixes: opt<Fixes>('fixes.yaml'), road: opt<Road>('road.yaml'), topics: opt<Topics>('topics.yaml') };
}

export function loadAll(dataDir = findDataDir()): BipBundle[] {
  return listBipFolders(dataDir).map((f) => loadBip(f, dataDir));
}

/** data/freshness.json if a build exported it, else null. */
export function loadFreshness(dataDir = findDataDir()): Freshness | null {
  const file = join(dataDir, 'freshness.json');
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Freshness) : null;
}

/** A BIP's spec history from data/generated, or null when not exported. */
export function loadSpecHistory(n: number, dataDir = findDataDir()): SpecHistory | null {
  const file = join(dataDir, 'generated', 'spec-history', `${n}.json`);
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as SpecHistory) : null;
}

/** States of the GitHub PRs claims link to, or null when not exported. */
export function loadPrStates(dataDir = findDataDir()): PrStates | null {
  const file = join(dataDir, 'generated', 'github-prs.json');
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as PrStates) : null;
}

/** The homepage's week from data/generated, or null when not exported. */
export function loadWeek(dataDir = findDataDir()): WeekData | null {
  const file = join(dataDir, 'generated', 'week.json');
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as WeekData) : null;
}

/** ISO week of a date, as YYYY-Www. */
export function isoWeek(d = new Date()): string {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dow = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - dow);
  const y = t.getUTCFullYear();
  const w = Math.ceil(((t.getTime() - Date.UTC(y, 0, 1)) / 86_400_000 + 1) / 7);
  return `${y}-W${String(w).padStart(2, '0')}`;
}

/**
 * The newest lead story in data/lead written on or before `on` and at most
 * `maxAgeDays` before it, or null. Files are named by date, so the newest
 * sorts last.
 */
export function loadLead(on = new Date(), maxAgeDays = 7, dataDir = findDataDir()): LeadStory | null {
  const dir = join(dataDir, 'lead');
  if (!existsSync(dir)) return null;
  const day = on.toISOString().slice(0, 10);
  const oldest = new Date(on.getTime() - maxAgeDays * 86_400_000).toISOString().slice(0, 10);
  const name = readdirSync(dir)
    .filter((f) => /^\d{4}-\d{2}-\d{2}\.yaml$/.test(f) && f.slice(0, 10) <= day && f.slice(0, 10) >= oldest)
    .sort()
    .at(-1);
  return name ? readYaml<LeadStory>(join(dir, name)) : null;
}

/** Every debate in data/debates, most recently updated first. */
export function loadDebates(dataDir = findDataDir()): Debate[] {
  const dir = join(dataDir, 'debates');
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.yaml'))
    .map((f) => readYaml<Debate>(join(dir, f)))
    .sort((a, b) => b.updated.localeCompare(a.updated) || a.slug.localeCompare(b.slug));
}

/** A debate's stances (data/debates/<slug>/stances), newest first. */
export function loadDebateStances(slug: string, dataDir = findDataDir()): DebateStance[] {
  const dir = join(dataDir, 'debates', slug, 'stances');
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.yaml'))
    .map((f) => readYaml<DebateStance>(join(dir, f)))
    .sort((a, b) => (b.source.date ?? '').localeCompare(a.source.date ?? '') || a.id.localeCompare(b.id));
}

/** A debate's readers (data/debates/<slug>/readers), newest post first. */
export function loadDebateReaders(slug: string, dataDir = findDataDir()): DebateReader[] {
  const dir = join(dataDir, 'debates', slug, 'readers');
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.yaml'))
    .map((f) => readYaml<DebateReader>(join(dir, f)))
    .sort((a, b) => b.post.date.localeCompare(a.post.date) || a.id.localeCompare(b.id));
}

/** Every idea in data/ideas/<slug>/idea.yaml, newest first. */
export function loadIdeas(dataDir = findDataDir()): Idea[] {
  const dir = join(dataDir, 'ideas');
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && existsSync(join(dir, e.name, 'idea.yaml')))
    .map((e) => readYaml<Idea>(join(dir, e.name, 'idea.yaml')))
    .sort((a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug));
}

/** An idea's evidence (data/ideas/<slug>/evidence/), or every idea's when no slug is given; newest first. */
export function loadIdeaEvidence(slug?: string, dataDir = findDataDir()): IdeaEvidence[] {
  const root = join(dataDir, 'ideas');
  if (!existsSync(root)) return [];
  const slugs = slug ? [slug] : readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
  return slugs
    .flatMap((s) => {
      const dir = join(root, s, 'evidence');
      return existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.yaml')).map((f) => readYaml<IdeaEvidence>(join(dir, f))) : [];
    })
    .sort((a, b) => (b.source.date ?? '').localeCompare(a.source.date ?? '') || a.id.localeCompare(b.id));
}

/** data/ideas/screened.yaml, or an empty log. */
export function loadIdeaScreen(dataDir = findDataDir()): IdeaScreen {
  const f = join(dataDir, 'ideas', 'screened.yaml');
  return existsSync(f) ? readYaml<IdeaScreen>(f) : { threads: [] };
}

/** data/generated/ideas-activity.json (ideas and debates), or null before site-exports has run. */
export function loadIdeasActivity(dataDir = findDataDir()): IdeasActivity | null {
  const f = join(dataDir, 'generated', 'ideas-activity.json');
  return existsSync(f) ? (JSON.parse(readFileSync(f, 'utf8')) as IdeasActivity) : null;
}

/** data/people.yaml, or an empty list. */
export function loadPeople(dataDir = findDataDir()): People {
  const file = join(dataDir, 'people.yaml');
  return existsSync(file) ? readYaml<People>(file) : { people: [] };
}

/**
 * Maps any known name or login to the person's canonical name; unknown names
 * come back unchanged.
 */
export function canonicalName(people: People): (name: string) => string {
  const byAlias = new Map<string, string>();
  for (const p of people.people) {
    byAlias.set(p.name.toLowerCase(), p.name);
    for (const a of p.aliases) byAlias.set(a.toLowerCase(), p.name);
  }
  return (name) => byAlias.get(name.trim().toLowerCase()) ?? name;
}

/**
 * Tells whether a person had posted anywhere in the archive before a debate
 * started (data/generated/known-before.json, from site-exports), under any
 * name people.yaml lists for them. Null when the build has no export: then
 * nobody can be told apart, and everyone counts.
 */
export function loadKnownBefore(slug: string, dataDir = findDataDir()): ((name: string) => boolean) | null {
  const file = join(dataDir, 'generated', 'known-before.json');
  if (!existsSync(file)) return null;
  const authors = (JSON.parse(readFileSync(file, 'utf8')) as { debates: Record<string, string[]> }).debates[slug];
  if (!authors) return null;
  const canonical = canonicalName(loadPeople(dataDir));
  const key = (name: string) => canonical(name).trim().toLowerCase();
  const known = new Set(authors.map(key));
  return (name) => known.has(key(name));
}
