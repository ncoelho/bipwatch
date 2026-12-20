/**
 * Validates the open data layer.
 *
 *   npm run validate                      schema + consistency checks
 *   npm run validate -- --bips ../bips    also match spec quotes against a
 *                                         local clone of bitcoin/bips at the
 *                                         revision each claim cites
 *
 * Exits 1 on any error. Warnings never fail the run.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { parse } from 'yaml';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { READER_PROBLEM_TEXT, WALKTHROUGH_TOKENS, canonicalName, evidenceKinds, findDataDir, folderFor, loadPeople, readerProblems, walkthroughTokenRe } from './index.ts';
import type { BipRecord, Claim, Fixes, NeedsAssessment, Road, Topics, LeadStory, Debate, DebateReader, DebateStance, Idea, IdeaEvidence, IdeaScreen } from './types.ts';

type Level = 'error' | 'warn';
const findings: { level: Level; file: string; msg: string }[] = [];
const report = (level: Level, file: string, msg: string) => findings.push({ level, file, msg });

const args = process.argv.slice(2);
const bipsFlag = args.indexOf('--bips');
// npm runs workspace scripts from packages/data, so resolve relative paths
// against the directory the user ran npm from (INIT_CWD).
const invokedFrom = process.env.INIT_CWD ?? process.cwd();
const bipsArg = bipsFlag >= 0 ? args[bipsFlag + 1] : process.env.BIPS_REPO;
const bipsRepo = bipsArg ? resolve(invokedFrom, bipsArg) : undefined;
if (bipsRepo && !existsSync(join(bipsRepo, '.git'))) {
  console.error(`ERROR  --bips ${bipsArg}: no git repository at ${bipsRepo}`);
  process.exit(1);
}

const dataDir = findDataDir();
const rel = (p: string) => p.replace(dataDir + '/', 'data/');

// ---- schemas ---------------------------------------------------------------
const ajv = new (Ajv2020 as unknown as typeof Ajv2020.default)({
  allErrors: true,
  strict: true,
  // if/then blocks require properties that are declared on the parent schema.
  strictRequired: false,
  // Fields like reviewed_by are ["string", "null"].
  allowUnionTypes: true,
});
(addFormats as unknown as typeof addFormats.default)(ajv);
const schemaDir = join(dataDir, 'schemas');
for (const f of readdirSync(schemaDir).filter((f) => f.endsWith('.json'))) {
  ajv.addSchema(JSON.parse(readFileSync(join(schemaDir, f), 'utf8')), f);
}
const validators = {
  bip: ajv.getSchema('bip.schema.json')!,
  claim: ajv.getSchema('claim.schema.json')!,
  needs: ajv.getSchema('needs.schema.json')!,
  people: ajv.getSchema('people.schema.json')!,
  fixes: ajv.getSchema('fixes.schema.json')!,
  road: ajv.getSchema('road.schema.json')!,
  lead: ajv.getSchema('lead.schema.json')!,
  topics: ajv.getSchema('topics.schema.json')!,
  debate: ajv.getSchema('debate.schema.json')!,
  debateStance: ajv.getSchema('debate-stance.schema.json')!,
  debateReader: ajv.getSchema('debate-reader.schema.json')!,
  idea: ajv.getSchema('idea.schema.json')!,
  ideaScreen: ajv.getSchema('idea-screen.schema.json')!,
  ideaEvidence: ajv.getSchema('idea-evidence.schema.json')!,
};

function check<T>(kind: keyof typeof validators, file: string): T | null {
  let doc: unknown;
  try {
    doc = parse(readFileSync(file, 'utf8'));
  } catch (e) {
    report('error', rel(file), `YAML does not parse: ${(e as Error).message.split('\n')[0]}`);
    return null;
  }
  const validate = validators[kind];
  if (!validate(doc)) {
    for (const err of validate.errors ?? []) {
      // Skip the generic "must match then schema" wrapper; the specific error is also listed.
      if (err.keyword === 'if') continue;
      const extra = err.keyword === 'additionalProperties' ? `: "${err.params.additionalProperty}"` : '';
      const allowed = err.keyword === 'enum' ? ` (${(err.params.allowedValues as unknown[]).join(', ')})` : '';
      report('error', rel(file), `${err.instancePath || '(root)'} ${err.message}${extra}${allowed}`);
    }
    return null;
  }
  return doc as T;
}

// ---- spec quote matching -----------------------------------------------------
const normalize = (s: string) =>
  s
    .replace(/'''|''/g, '') // mediawiki bold/italic
    .replace(/\s+/g, ' ')
    .trim();

const specCache = new Map<string, string | null>();
function specText(revision: string, path: string): string | null {
  const key = `${revision}:${path}`;
  if (!specCache.has(key)) {
    try {
      const out = execFileSync('git', ['-C', bipsRepo!, 'show', key], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
        maxBuffer: 16 * 1024 * 1024,
      });
      specCache.set(key, normalize(out));
    } catch {
      specCache.set(key, null);
    }
  }
  return specCache.get(key)!;
}

// ---- people --------------------------------------------------------------------
const peopleFile = join(dataDir, 'people.yaml');
if (existsSync(peopleFile)) {
  const people = check<{ people: { name: string; aliases: string[] }[] }>('people', peopleFile);
  const seen = new Map<string, string>();
  for (const p of people?.people ?? []) {
    for (const n of [p.name, ...p.aliases]) {
      const key = n.toLowerCase();
      if (seen.has(key) && seen.get(key) !== p.name)
        report('error', rel(peopleFile), `"${n}" belongs to both ${seen.get(key)} and ${p.name}`);
      seen.set(key, p.name);
    }
  }
}
const canonical = canonicalName(loadPeople(dataDir));

// ---- walk the data -------------------------------------------------------------
const bipsDir = join(dataDir, 'bips');
const folders = existsSync(bipsDir)
  ? readdirSync(bipsDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort()
  : [];
const known = new Set(folders);
let claimCount = 0;
let quotesMatched = 0;

for (const folder of folders) {
  const base = join(bipsDir, folder);
  if (!/^\d{4}$/.test(folder)) {
    report('error', rel(base), 'BIP folders must be four digits, e.g. 0352');
    continue;
  }
  const n = Number(folder);
  const bipFile = join(base, 'bip.yaml');
  if (!existsSync(bipFile)) {
    report('error', rel(base), 'missing bip.yaml');
    continue;
  }
  const bip = check<BipRecord>('bip', bipFile);
  if (bip) {
    if (bip.number !== n) report('error', rel(bipFile), `number ${bip.number} does not match folder ${folder}`);
    if (bip.spec.path !== `bip-${folder}.mediawiki` && bip.spec.path !== `bip-${folder}.md`)
      report('error', rel(bipFile), `spec.path ${bip.spec.path} does not match folder ${folder}`);
    for (const r of [...(bip.requires ?? []), ...(bip.related ?? [])]) {
      if (!known.has(folderFor(r)) && (bip.related ?? []).includes(r))
        report('warn', rel(bipFile), `related BIP ${r} has no folder yet`);
    }
    if (bip.bipwatch.tracked && !bip.bipwatch.category)
      report('error', rel(bipFile), 'tracked BIPs need bipwatch.category');
    if (!bip.bipwatch.tracked && bip.bipwatch.aliases?.length)
      report('warn', rel(bipFile), 'bipwatch.aliases is only used for tracked BIPs');
  }

  // claims
  const claimsDir = join(base, 'claims');
  const ids = new Set<string>();
  const loadedClaims: Claim[] = [];
  if (existsSync(claimsDir)) {
    for (const f of readdirSync(claimsDir).filter((f) => f.endsWith('.yaml')).sort()) {
      const file = join(claimsDir, f);
      claimCount++;
      const claim = check<Claim>('claim', file);
      if (!claim) continue;
      const stem = basename(f, '.yaml');
      if (claim.id !== stem) report('error', rel(file), `id "${claim.id}" does not match filename "${stem}"`);
      if (claim.bip !== n) report('error', rel(file), `bip ${claim.bip} does not match folder ${folder}`);
      if (ids.has(claim.id)) report('error', rel(file), `duplicate id ${claim.id}`);
      ids.add(claim.id);
      loadedClaims.push(claim);

      if (claim.provenance.reviewed_by === null && claim.provenance.reviewed)
        report('error', rel(file), 'reviewed date set without a reviewer');
      if (claim.area && !['task', 'open-question', 'objection'].includes(claim.kind))
        report('error', rel(file), 'area is for tasks, open questions and objections only');
      if (claim.part_of && !['task', 'open-question', 'objection'].includes(claim.kind))
        report('error', rel(file), 'part_of is for tasks, open questions and objections only');
      if (claim.priority && !['task', 'open-question', 'objection'].includes(claim.kind))
        report('error', rel(file), 'priority is for tasks, open questions and objections only');
      if (claim.resolution && claim.status !== 'addressed')
        report('error', rel(file), 'resolution is only for addressed items');
      if (claim.priority && claim.status === 'addressed')
        report('warn', rel(file), 'priority set on an addressed item has no effect');
      if (claim.part_of && new RegExp(`^BIP[ -]?0*${claim.bip}$`, 'i').test(claim.part_of.trim()))
        report('error', rel(file), 'part_of names the BIP itself; leave it out');
      if (claim.kind !== 'stance' && (claim.scope || claim.change))
        report('error', rel(file), 'scope and change are for stance claims only');
      if (claim.change && claim.scope === 'proposal')
        report('error', rel(file), 'a proposal-scoped stance has no change; use scope change or implementation');
      if (claim.subject && canonical(claim.subject.name) !== claim.subject.name)
        report('error', rel(file), `subject "${claim.subject.name}" is an alias in people.yaml; use "${canonical(claim.subject.name)}"`);

      const s = claim.source;
      if (s.type === 'spec') {
        if (!s.revision) report('error', rel(file), 'spec sources must cite a revision');
        else if (bipsRepo && s.quote && bip) {
          const text = specText(s.revision, bip.spec.path);
          if (text === null) report('error', rel(file), `revision ${s.revision.slice(0, 7)} not found in ${bipsRepo}`);
          else if (!text.includes(normalize(s.quote)))
            report('error', rel(file), `quote not found in ${bip.spec.path}@${s.revision.slice(0, 7)}`);
          else {
            quotesMatched++;
            if (!s.verified) report('warn', rel(file), 'quote matches the spec; set source.verified: true');
          }
        }
      } else if (s.verified && !/^(model|bot):/.test(claim.provenance.extracted_by)) {
        // Extractors match quotes against the archived document before writing
        // a claim; this checkout cannot re-check that, but a hand-set flag has
        // nothing behind it.
        report('warn', rel(file), `verified: true on a ${s.type} source set by hand; only an extractor that matched the archived document should set it`);
      }
    }
  }

  // needs
  const needsFile = join(base, 'needs.yaml');
  if (existsSync(needsFile)) {
    const needs = check<NeedsAssessment>('needs', needsFile);
    if (needs) {
      if (needs.bip !== n) report('error', rel(needsFile), `bip ${needs.bip} does not match folder ${folder}`);
      for (const [dim, d] of Object.entries(needs.dimensions)) {
        for (const id of d.evidence)
          if (!ids.has(id)) report('error', rel(needsFile), `${dim} cites unknown claim "${id}"`);
        if (d.score !== null && d.evidence.length === 0)
          report('error', rel(needsFile), `${dim} has a score but no evidence`);
      }
    }
  } else if (bip?.bipwatch.tracked) {
    report('warn', rel(base), 'tracked BIP has no needs.yaml yet');
  }

  // topics: groups of work items in this folder, on one piece, each item once
  const topicsFile = join(base, 'topics.yaml');
  if (existsSync(topicsFile)) {
    const tp = check<Topics>('topics', topicsFile);
    if (tp) {
      if (tp.bip !== n) report('error', rel(topicsFile), `bip ${tp.bip} does not match folder ${folder}`);
      const byId = new Map(loadedClaims.map((c) => [c.id, c]));
      const seen = new Map<string, string>();
      const topicIds = new Set<string>();
      for (const t of tp.topics) {
        if (topicIds.has(t.id)) report('error', rel(topicsFile), `topic id "${t.id}" is used twice`);
        topicIds.add(t.id);
        const pieces = new Set<string>();
        for (const id of t.items) {
          const c = byId.get(id);
          if (!c) report('error', rel(topicsFile), `${t.id} lists unknown claim "${id}"`);
          else if (!['task', 'open-question', 'objection'].includes(c.kind)) report('error', rel(topicsFile), `${t.id} lists "${id}", a ${c.kind}; only open work groups into topics`);
          else pieces.add(c.part_of ?? '');
          if (seen.has(id)) report('error', rel(topicsFile), `"${id}" is in both ${seen.get(id)} and ${t.id}`);
          seen.set(id, t.id);
        }
        if (pieces.size > 1) report('error', rel(topicsFile), `${t.id} mixes pieces (${[...pieces].map((p) => p || 'the BIP itself').join(', ')})`);
      }
    }
  }

  // fixes: spec quotes at the record's revision, and the fix:<key> tags
  const fixesFile = join(base, 'fixes.yaml');
  const fixKeys = new Set<string>();
  if (existsSync(fixesFile)) {
    const fx = check<Fixes>('fixes', fixesFile);
    if (fx && bip) {
      if (fx.bip !== n) report('error', rel(fixesFile), `bip ${fx.bip} does not match folder ${folder}`);
      for (const f of fx.fixes) {
        if (fixKeys.has(f.key)) report('error', rel(fixesFile), `duplicate fix key ${f.key}`);
        fixKeys.add(f.key);
        if (!bipsRepo) continue;
        const text = specText(bip.spec.revision, bip.spec.path);
        for (const [what, q] of [['quote', f.quote], ['safe_in.quote', f.safe_in.quote]] as const) {
          if (text === null) report('error', rel(fixesFile), `revision ${bip.spec.revision.slice(0, 7)} not found`);
          else if (!text.includes(normalize(q))) report('error', rel(fixesFile), `${f.key} ${what} not found in ${bip.spec.path}@${bip.spec.revision.slice(0, 7)}`);
          else quotesMatched++;
        }
      }
    }
  }
  for (const c of loadedClaims) {
    for (const t of c.tags ?? []) {
      if (!t.startsWith('fix:')) continue;
      if (!fixKeys.has(t.slice(4))) report('error', rel(join(base, 'claims', `${c.id}.yaml`)), `tag ${t} names no fix in fixes.yaml`);
    }
  }

  // road: claim references and the readiness fix
  const roadFile = join(base, 'road.yaml');
  if (existsSync(roadFile)) {
    const road = check<Road>('road', roadFile);
    if (road) {
      if (road.bip !== n) report('error', rel(roadFile), `bip ${road.bip} does not match folder ${folder}`);
      const lanes = new Set(road.lanes.map((l) => l.key));
      for (const s of road.steps) {
        if (!lanes.has(s.lane)) report('error', rel(roadFile), `step "${s.title}" is in unknown lane ${s.lane}`);
        if ((s.state === 'done' || s.state === 'now') && !s.date) report('error', rel(roadFile), `step "${s.title}" is ${s.state} but has no date`);
        if (s.source.claim && !ids.has(s.source.claim)) report('error', rel(roadFile), `step "${s.title}" cites unknown claim "${s.source.claim}"`);
      }
      if (road.readiness) {
        if (!fixKeys.has(road.readiness.fix)) report('error', rel(roadFile), `readiness names no fix "${road.readiness.fix}"`);
        for (const r of road.readiness.rows)
          if (r.source.claim && !ids.has(r.source.claim)) report('error', rel(roadFile), `readiness row "${r.title}" cites unknown claim "${r.source.claim}"`);
      }
    }
  }
}

// ---- lead stories ----------------------------------------------------------------
const leadDir = join(dataDir, 'lead');
if (existsSync(leadDir)) {
  for (const f of readdirSync(leadDir).filter((f) => f.endsWith('.yaml'))) {
    const file = join(leadDir, f);
    const story = check<LeadStory>('lead', file);
    if (!story) continue;
    if (`${story.date}.yaml` !== f) report('error', rel(file), `date ${story.date} does not match the file name`);
    if (story.from > story.to) report('error', rel(file), `window ${story.from} to ${story.to} runs backwards`);
    const folder = String(story.bip).padStart(4, '0');
    const claimsDir = join(dataDir, 'bips', folder, 'claims');
    if (!existsSync(join(dataDir, 'bips', folder))) report('error', rel(file), `BIP ${story.bip} has no folder`);
    const known = existsSync(claimsDir) ? new Set(readdirSync(claimsDir).map((n) => n.replace(/\.yaml$/, ''))) : new Set<string>();
    for (const id of [...story.sources, ...story.tiles.filter((t) => t.startsWith('implementation:')).map((t) => t.slice(15))])
      if (!known.has(id)) report('error', rel(file), `cites unknown claim "${id}" in BIP ${story.bip}`);
  }
}

/**
 * A debate's walkthrough: step keys unique, every reference resolves, every
 * {token} is known and names something that exists, and every step quote is
 * one already in the debate (so npm run debate-quotes covers it).
 */
function checkWalkthrough(d: Debate, file: string) {
  const w = d.walkthrough!;
  const stages = new Set((d.path_stages ?? []).map((x) => x.key));
  if (!d.playground) report('error', file, 'a walkthrough needs a playground');
  for (const k of ['today', 'tripwire', 'broken']) if (!stages.has(k)) report('error', file, `a walkthrough needs path stage "${k}"`);
  const steps = w.steps.map((s) => s.key);
  if (new Set(steps).size !== steps.length) report('error', file, 'walkthrough step keys repeat');
  for (const l of w.learn) if (!steps.includes(l.after)) report('error', file, `walkthrough learn "${l.text}" is after unknown step "${l.after}"`);
  const pathKeys = new Set((d.playground?.paths ?? []).map((x) => x.key));
  const withPlayground = new Set(d.approaches.filter((a) => a.playground).map((a) => a.id));
  const ids = new Set(d.approaches.map((a) => a.id));
  const positions = new Set(d.spectrum.positions.map((p) => p.key));
  const sameQuote = (q: { text: string; url: string }) => (x?: { text: string; url: string }) => !!x && x.text === q.text && x.url === q.url;
  const known = [
    ...d.approaches.flatMap((a) => [...a.quotes, ...Object.values(a.path ?? {}).map((st) => st.quote)]),
    ...d.settled.map((p) => p.quote),
    ...d.open.map((p) => p.quote),
  ];
  const tokens = (where: string, text: string) => {
    for (const m of text.matchAll(walkthroughTokenRe())) {
      const [all, name, arg] = m;
      if (!(name! in WALKTHROUGH_TOKENS)) { report('error', file, `walkthrough ${where}: unknown token ${all}`); continue; }
      const takes = WALKTHROUGH_TOKENS[name as keyof typeof WALKTHROUGH_TOKENS];
      const ok = takes === null ? arg === undefined
        : takes === 'all' ? arg === 'all'
        : takes === 'approach' ? !!arg && ids.has(arg)
        : takes === 'approach-or-all' ? !!arg && (arg === 'all' || ids.has(arg))
        : !!arg && positions.has(arg);
      if (!ok) report('error', file, `walkthrough ${where}: token ${all} does not resolve`);
    }
    if (/[{}]/.test(text.replace(walkthroughTokenRe(), ''))) report('error', file, `walkthrough ${where}: a brace outside a token`);
  };
  tokens('title', w.title);
  tokens('subtitle', w.subtitle);
  for (const s of w.steps) {
    const at = `step "${s.key}"`;
    s.body.forEach((p, i) => tokens(`${at} body ${i + 1}`, p));
    if (s.callout) {
      tokens(`${at} callout title`, s.callout.title);
      s.callout.lines.forEach((l, i) => tokens(`${at} callout line ${i + 1}`, l.text));
    }
    if (s.quote && !known.some(sameQuote(s.quote))) report('error', file, `walkthrough ${at}: its quote is not one found elsewhere in the debate (same text and url)`);
    if (s.approach && !withPlayground.has(s.approach)) report('error', file, `walkthrough ${at}: approach "${s.approach}" is unknown or has no playground`);
    if (s.scene.kind === 'coin') {
      if ('approach' in s.scene) {
        if (!withPlayground.has(s.scene.approach)) report('error', file, `walkthrough ${at}: scene approach "${s.scene.approach}" is unknown or has no playground`);
        if (s.approach && s.approach !== s.scene.approach) report('error', file, `walkthrough ${at}: scene approach "${s.scene.approach}" is not the step's approach "${s.approach}"`);
        const own = d.approaches.find((a) => a.id === (s.scene as { approach: string }).approach)?.playground?.paths ?? [];
        if (s.scene.paths) {
          for (const k of s.scene.paths) if (!own.includes(k)) report('error', file, `walkthrough ${at}: path "${k}" is not one of approach "${s.scene.approach}"'s playground paths`);
        } else if (own.length > 4) report('error', file, `walkthrough ${at}: approach "${s.scene.approach}" has ${own.length} playground paths and the scene fits four; pick up to four with paths`);
      } else {
        for (const k of s.scene.paths) if (!pathKeys.has(k)) report('error', file, `walkthrough ${at}: path "${k}" is not in the playground paths`);
      }
    }
  }
}

// ---- debates (quotes are checked against the archive by npm run debate-quotes) ---
const debateDir = join(dataDir, 'debates');
let debateCount = 0;
let debateStanceCount = 0;
let debateReaderCount = 0;
// A debate's short address (path) sits at the top of the site, so it must not
// take a name the site already uses: its pages and the folders it serves.
const sitePages = join(dataDir, '..', 'site', 'src', 'pages');
const takenPaths = new Set(['api', 'bip', 'consensus', 'ideas', 'og', 'proposals', 'work', 'fonts', 'pagefind', '_astro', 'cdn-cgi']);
if (existsSync(sitePages)) for (const n of readdirSync(sitePages)) if (!n.startsWith('[')) takenPaths.add(n.replace(/\.(astro|ts)$/, '').replace(/\.(xml|txt|png)$/, ''));
const debatePaths = new Map<string, string>();
if (existsSync(debateDir)) {
  for (const f of readdirSync(debateDir).filter((f) => f.endsWith('.yaml'))) {
    const file = join(debateDir, f);
    const d = check<Debate>('debate', file);
    if (!d) continue;
    debateCount++;
    if (`${d.slug}.yaml` !== f) report('error', rel(file), `slug ${d.slug} does not match the file name`);
    if (d.path) {
      if (takenPaths.has(d.path)) report('error', rel(file), `path "${d.path}" is already a page or folder of the site`);
      const other = debatePaths.get(d.path);
      if (other) report('error', rel(file), `path "${d.path}" is also the debate ${other}'s`);
      debatePaths.set(d.path, d.slug);
    }
    if (d.started > d.updated) report('error', rel(file), `started ${d.started} is after updated ${d.updated}`);
    const keys = d.axes.map((a) => a.key);
    if (new Set(keys).size !== keys.length) report('error', rel(file), 'axis keys repeat');
    const ids = new Set<string>();
    for (const a of d.approaches) {
      if (ids.has(a.id)) report('error', rel(file), `approach id "${a.id}" repeats`);
      ids.add(a.id);
      if (!d.spectrum.positions.some((p) => p.key === a.position)) report('error', rel(file), `approach "${a.id}" has unknown position "${a.position}"`);
      for (const k of keys) if (!a.values[k]) report('error', rel(file), `approach "${a.id}" has no value for axis "${k}"`);
      for (const k of Object.keys(a.values)) if (!keys.includes(k)) report('error', rel(file), `approach "${a.id}" has a value for unknown axis "${k}"`);
      const stages = (d.path_stages ?? []).map((x) => x.key);
      if (a.path) {
        for (const k of stages) if (!a.path[k]) report('error', rel(file), `approach "${a.id}" has no path stage "${k}"`);
        for (const k of Object.keys(a.path)) if (!stages.includes(k)) report('error', rel(file), `approach "${a.id}" has a path stage "${k}" not in path_stages`);
        for (const [k, st] of Object.entries(a.path)) if (!st.quote && !st.note) report('warn', rel(file), `approach "${a.id}" path stage "${k}" has neither a quote nor a note saying why`);
      }
      for (const k of Object.keys(a.levels ?? {})) if (!d.axes.find((x) => x.key === k)?.scale) report('error', rel(file), `approach "${a.id}" has a level for axis "${k}", which has no scale`);
      if (a.playground) {
        const pg = new Set((d.playground?.paths ?? []).map((x) => x.key));
        if (!d.playground) report('error', rel(file), `approach "${a.id}" has a playground but the debate has none`);
        for (const k of [...a.playground.paths, ...Object.keys(a.playground.blocked ?? {})]) if (!pg.has(k)) report('error', rel(file), `approach "${a.id}" playground path "${k}" is not in the debate's playground paths`);
        for (const k of Object.keys(a.playground.blocked ?? {})) if (a.playground.paths.includes(k)) report('error', rel(file), `approach "${a.id}" playground path "${k}" is both allowed and blocked`);
      } else if (d.playground) report('warn', rel(file), `approach "${a.id}" is left out of the playground`);
      const partIds = (a.parts ?? []).map((p) => p.id);
      if (new Set(partIds).size !== partIds.length) report('error', rel(file), `approach "${a.id}" repeats a part id`);
    }
    for (const a of d.approaches) {
      const sup = a.superseded_by;
      if (!sup) continue;
      const next = d.approaches.find((x) => x.id === sup.approach);
      if (!next || next.id === a.id) report('error', rel(file), `approach "${a.id}" is superseded by unknown approach "${sup.approach}"`);
      else {
        if (next.superseded_by?.approach === a.id) report('error', rel(file), `approaches "${a.id}" and "${next.id}" supersede each other`);
        if (sup.date < a.date) report('error', rel(file), `approach "${a.id}" is superseded on ${sup.date}, before it was proposed (${a.date})`);
        if (next.date > sup.date) report('error', rel(file), `approach "${a.id}" is superseded on ${sup.date}, before "${next.id}" was proposed (${next.date})`);
      }
    }
    if (d.playground) {
      const stages = (d.path_stages ?? []).map((x) => x.key);
      for (const k of stages) if (!d.playground.moments[k]) report('error', rel(file), `playground has no moment for path stage "${k}"`);
      for (const k of Object.keys(d.playground.moments)) if (!stages.includes(k)) report('error', rel(file), `playground moment "${k}" is not a path stage`);
      const pk = d.playground.paths.map((x) => x.key);
      if (new Set(pk).size !== pk.length) report('error', rel(file), 'playground path keys repeat');
    }
    if (d.walkthrough) checkWalkthrough(d, rel(file));
    for (const b of d.related_bips ?? []) if (!existsSync(join(dataDir, 'bips', String(b).padStart(4, '0')))) report('error', rel(file), `related BIP ${b} has no folder`);
    const stanceDir = join(debateDir, d.slug, 'stances');
    if (existsSync(stanceDir)) {
      for (const sf of readdirSync(stanceDir).filter((n) => n.endsWith('.yaml'))) {
        const sfile = join(stanceDir, sf);
        const st = check<DebateStance>('debateStance', sfile);
        if (!st) continue;
        debateStanceCount++;
        if (`${st.id}.yaml` !== sf) report('error', rel(sfile), `id ${st.id} does not match the file name`);
        if (st.debate !== d.slug) report('error', rel(sfile), `debate ${st.debate} is not ${d.slug}, the folder it is in`);
        if (!ids.has(st.approach)) report('error', rel(sfile), `unknown approach "${st.approach}"`);
        const born = d.approaches.find((a) => a.id === st.approach)?.date;
        if (born && st.source.date && st.source.date < born) report('error', rel(sfile), `dated ${st.source.date}, before "${st.approach}" was proposed (${born})`);
        if (st.stance === 'conditional' && !st.condition) report('error', rel(sfile), 'a conditional stance needs a condition');
        if (!st.source.quote) report('error', rel(sfile), 'no quote');
        if (st.parts) {
          const parts = new Set((d.approaches.find((a) => a.id === st.approach)?.parts ?? []).map((p) => p.id));
          if (!parts.size) report('error', rel(sfile), `names parts, but approach "${st.approach}" lists none`);
          else for (const p of st.parts) if (!parts.has(p)) report('error', rel(sfile), `unknown part "${p}" of approach "${st.approach}"`);
          if (st.stance !== 'nack' && st.stance !== 'conditional') report('error', rel(sfile), 'only an objection or a conditional stance names parts');
        }
      }
    }
    // Public sentiment (readers): written by the share form's endpoint with the
    // same rules (readers.ts), so a hand edit that breaks one fails here too.
    const readerDir = join(debateDir, d.slug, 'readers');
    if (existsSync(readerDir)) {
      for (const rf of readdirSync(readerDir).filter((n) => n.endsWith('.yaml'))) {
        const rfile = join(readerDir, rf);
        const r = check<DebateReader>('debateReader', rfile);
        if (!r) continue;
        debateReaderCount++;
        if (`${r.handle.toLowerCase()}.yaml` !== rf) report('error', rel(rfile), `handle ${r.handle} does not match the file name`);
        for (const p of readerProblems(r, d)) report('error', rel(rfile), READER_PROBLEM_TEXT[p]);
      }
    }
  }
}

// ---- ideas (problem quotes are checked against the archive by npm run debate-quotes) ---
const ideaDir = join(dataDir, 'ideas');
let ideaCount = 0;
let evidenceCount = 0;
if (existsSync(ideaDir)) {
  const debates = new Map<string, Debate>();
  if (existsSync(debateDir)) for (const f of readdirSync(debateDir).filter((n) => n.endsWith('.yaml'))) { const d = parse(readFileSync(join(debateDir, f), "utf8")) as Debate; debates.set(d.slug, d); }
  const ideaSlugs = new Set<string>();
  for (const e of readdirSync(ideaDir, { withFileTypes: true }).filter((x) => x.isDirectory())) {
    const file = join(ideaDir, e.name, 'idea.yaml');
    if (!existsSync(file)) { report('error', rel(join(ideaDir, e.name)), 'folder has no idea.yaml'); continue; }
    const i = check<Idea>('idea', file);
    if (!i) continue;
    ideaCount++;
    ideaSlugs.add(i.slug);
    if (i.slug !== e.name) report('error', rel(file), `slug ${i.slug} does not match the folder name`);
    if (debates.has(i.slug)) report('error', rel(file), `slug ${i.slug} is also a debate's; both live under /ideas/`);
    if (i.debate && !debates.has(i.debate)) report('error', rel(file), `unknown debate "${i.debate}"`);
    if (i.approach && !i.debate) report('error', rel(file), 'an approach needs its debate');
    if (i.approach && i.debate && !debates.get(i.debate)?.approaches.some((a) => a.id === i.approach)) report('error', rel(file), `debate ${i.debate} has no approach "${i.approach}"`);
    if (!i.threads.includes(i.problem.quote.url)) report('error', rel(file), 'the problem quote is not from one of its threads');
    for (const b of i.related_bips) if (!existsSync(join(dataDir, 'bips', String(b).padStart(4, '0')))) report('warn', rel(file), `related BIP ${b} has no folder`);
    if ((i.stage === 'numbered') !== Boolean(i.numbered)) report('error', rel(file), 'stage numbered and the numbered field go together');
    if (i.numbered && !i.bips_pr) report('error', rel(file), 'a numbered idea needs the pull request that got the number');
    if (i.stage === 'proposed' && i.bips_pr) report('error', rel(file), 'an idea with a bitcoin/bips pull request is drafting, not proposed');
    const evDir = join(ideaDir, e.name, 'evidence');
    if (existsSync(evDir)) {
      const seen = new Set<string>();
      for (const f of readdirSync(evDir).filter((n) => n.endsWith('.yaml'))) {
        const ev = check<IdeaEvidence>('ideaEvidence', join(evDir, f));
        if (!ev) continue;
        evidenceCount++;
        const where = rel(join(evDir, f));
        if (`${ev.id}.yaml` !== f) report('error', where, `id ${ev.id} does not match the file name`);
        if (ev.idea !== i.slug) report('error', where, `names idea ${ev.idea}, but sits under ${i.slug}`);
        if (!evidenceKinds(i.layer).includes(ev.kind)) report('error', where, `${ev.kind} is not a gate for a ${i.layer} idea`);
        if (ev.source.date && ev.source.date < i.date) report('error', where, 'evidence from before the idea was proposed');
        const key = `${ev.kind}\0${ev.source.url}\0${ev.source.quote}`;
        if (seen.has(key)) report('error', where, 'the same quote is on file twice for this kind');
        seen.add(key);
      }
    }
  }
  const screenFile = join(ideaDir, 'screened.yaml');
  if (existsSync(screenFile)) {
    const sc = check<IdeaScreen>('ideaScreen', screenFile);
    const urls = new Set<string>();
    for (const t of sc?.threads ?? []) {
      if (urls.has(t.url)) report('error', rel(screenFile), `${t.url} is listed twice`);
      urls.add(t.url);
      if (t.verdict === 'idea' && (!t.idea || !ideaSlugs.has(t.idea))) report('error', rel(screenFile), `${t.url} names idea "${t.idea}", which has no folder`);
      if (t.verdict === 'numbered' && t.bip == null) report('error', rel(screenFile), `${t.url} is numbered but names no BIP`);
    }
  }
}

// ---- report ----------------------------------------------------------------------
const errors = findings.filter((f) => f.level === 'error');
const warns = findings.filter((f) => f.level === 'warn');
for (const f of [...errors, ...warns]) console.log(`${f.level === 'error' ? 'ERROR' : 'warn '}  ${f.file}  ${f.msg}`);
console.log(
  `\n${folders.length} BIPs, ${claimCount} claims, ${debateCount} debates (${debateStanceCount} stances, ${debateReaderCount} readers), ${ideaCount} ideas (${evidenceCount} evidence)` +
    (bipsRepo ? `, ${quotesMatched} spec quotes matched` : ' (spec quotes not checked; pass --bips <path>)') +
    ` · ${errors.length} errors, ${warns.length} warnings`,
);
process.exit(errors.length ? 1 : 0);
