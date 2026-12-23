// Hand-written to mirror data/schemas/*.schema.json. Keep the two in step;
// the validator is the source of truth for what is allowed.

export type OfficialStatus = 'Draft' | 'Complete' | 'Deployed' | 'Closed';

export type Category =
  | 'idea'
  | 'in-development'
  | 'needs-consensus'
  | 'ready-to-build'
  | 'live-patchy-adoption'
  | 'standard-everywhere'
  | 'fading'
  | 'closed-replaced';

/** Which page a BIP gets; the layer modules need their data to exist. */
export type Page = 'default' | 'applications' | 'consensus';

export interface BipRecord {
  number: number;
  title: string;
  /** Absent when the spec header has no Layer. */
  layer?: string | null;
  type: 'Specification' | 'Informational' | 'Process';
  status: OfficialStatus;
  /** When it took its current status (header sync, from git history). */
  status_since?: string;
  version?: string;
  assigned?: string;
  license?: string;
  authors: string[];
  requires?: number[];
  related?: number[];
  discussion?: { date?: string; url: string; title?: string }[];
  spec: { repo: 'bitcoin/bips'; path: string; revision: string; synced: string };
  bipwatch: {
    tracked: boolean;
    category?: Category;
    page?: Page;
    adoption_measure?: string;
    summary?: string;
    /** Reviewed override for the hero's short answer. */
    short_answer?: string;
    aliases?: string[];
    /** GitHub PRs or issues outside bitcoin/bips to archive for this BIP. */
    watch?: string[];
  };
}

/**
 * Types of work, by the kind of contributor who would pick it up (owner,
 * 2026-11-13). In page order.
 */
export const WORK_AREAS = ['design', 'writing', 'engineering', 'testing', 'review', 'research', 'ux', 'coordination', 'activation'] as const;
export type WorkArea = (typeof WORK_AREAS)[number];

export type ClaimKind =
  | 'problem'
  | 'evidence'
  | 'tradeoff'
  | 'open-question'
  | 'objection'
  | 'task'
  | 'stance'
  | 'implementation'
  | 'adoption';

export interface Provenance {
  extracted_by: string;
  extracted: string;
  reviewed_by: string | null;
  reviewed?: string | null;
}

export interface Claim {
  id: string;
  bip: number;
  kind: ClaimKind;
  statement: string;
  status?: 'open' | 'addressed' | 'disputed' | 'unknown';
  /** Why an item raised open is now addressed: a later message or the spec, quoted. */
  resolution?: { url: string; quote: string; date?: string; found_by: string; found: string };
  /** A person's choice of priority group, overriding the computed one. Never set by an extractor. */
  priority?: { tier: PriorityTier; by: string; on: string; note?: string };
  /** Tasks, open questions and objections: the kind of work it calls for. */
  area?: WorkArea;
  /**
   * Tasks, open questions and objections: the companion BIP or project the
   * work belongs to (e.g. "BIP 375"), when it is not the BIP's own text.
   */
  part_of?: string;
  stance?: 'concept-ack' | 'approach-ack' | 'ack' | 'nack' | 'conditional' | 'needs-research';
  condition?: string;
  /** Stances only: the proposal, one change to its text, or an implementation. */
  scope?: 'proposal' | 'change' | 'implementation';
  change?: { url: string; title?: string };
  subject?: { name: string; type: string; url?: string };
  implementation?: {
    state: 'shipped' | 'merged' | 'partial' | 'in-review' | 'planned' | 'not-supported' | 'proof-of-concept';
    send?: boolean;
    receive?: boolean;
    scanning?: string;
    platforms?: ('mobile' | 'desktop' | 'hardware' | 'web' | 'node')[];
    networks?: ('mainnet' | 'testnet' | 'signet' | 'regtest')[];
  };
  applies_to_version?: string;
  source: {
    url: string;
    type: 'spec' | 'mailing-list' | 'forum' | 'github' | 'release-notes' | 'chain' | 'aggregator' | 'press' | 'social';
    title?: string;
    date?: string;
    retrieved: string;
    revision?: string;
    quote?: string;
    verified?: boolean;
  };
  provenance: Provenance;
  tags?: string[];
}

/** Priority groups for open work; the site computes one unless a person set it (Claim.priority). */
export const PRIORITY_TIERS = ['attention', 'important', 'later', 'outdated'] as const;
export type PriorityTier = (typeof PRIORITY_TIERS)[number];

export const NEED_DIMENSIONS = [
  'problem_evidence',
  'technical_maturity',
  'ux_exploration',
  'implementations',
  'ecosystem_awareness',
  'coordination',
] as const;

export type NeedDimension = (typeof NEED_DIMENSIONS)[number];

/**
 * Which types of open work bear on each needs dimension. The page links each
 * dimension to its open items through this, and the needs extractor is told
 * the same mapping. Problem evidence and ecosystem awareness rest on other
 * claim kinds (problem, evidence, adoption), not on tasks.
 */
export const NEED_AREAS: Record<NeedDimension, readonly WorkArea[]> = {
  problem_evidence: [],
  technical_maturity: ['design', 'writing', 'testing', 'review', 'research'],
  ux_exploration: ['ux'],
  implementations: ['engineering'],
  ecosystem_awareness: [],
  coordination: ['coordination', 'activation'],
};

export interface NeedsAssessment {
  bip: number;
  assessed: string;
  provenance: Provenance;
  dimensions: Record<
    NeedDimension,
    { score: number | null; rationale: string; evidence: string[]; help_wanted?: string[] }
  >;
}

/**
 * bips/<NNNN>/topics.yaml: open work items that ask for the same thing. Only
 * groups of two or more are listed; any other item stands alone.
 */
export interface Topics {
  bip: number;
  grouped: string;
  provenance: Provenance;
  topics: { id: string; title: string; items: string[] }[];
}

export interface BipBundle {
  bip: BipRecord;
  claims: Claim[];
  needs: NeedsAssessment | null;
  topics?: Topics | null;
  fixes?: Fixes | null;
  road?: Road | null;
}

/** data/freshness.json: when each collector last succeeded. Written by
 * `npm run freshness -- --export` at build time; not committed. */
export interface SourceFreshness {
  source: string;
  label: string;
  cadence_minutes: number;
  /** ISO time of the last successful run, null if it never succeeded. */
  last_success: string | null;
  /** True when the last success is older than twice the cadence. */
  stale: boolean;
  documents: number;
  /** What `documents` counts, plural ("posts", "commits to BIPs we follow"). */
  unit?: string;
}

export interface Freshness {
  generated_at: string;
  sources: SourceFreshness[];
}

/** data/people.yaml: one identity per person with several names or logins. */
export interface People {
  people: {
    name: string;
    aliases: string[];
    /** Stakeholder group, only where a public source shows the role. */
    group?: 'developers' | 'miners' | 'economic-nodes' | 'wallets';
    group_source?: string;
  }[];
}

/** data/generated/spec-history/<n>.json, written by `npm run site-exports`. */
export interface SpecHistory {
  bip: number;
  path: string;
  /** Changelog versions with their dates, oldest first. */
  versions: { version: string; date: string; notes: string[] }[];
  /** Changes to the spec file on bitcoin/bips master, oldest first. */
  changes: {
    sha: string;
    date: string;
    pr?: number;
    title: string;
    header: boolean;
    body: boolean;
    changelog: boolean;
    bodyLines: number;
    status?: string;
    version?: string;
    /** says: what the BIP says; edit: wording, links, fixups; process: metadata. */
    type: 'says' | 'edit' | 'process';
    /** How the type was decided: the PR's labels, or the diff. */
    by: 'labels' | 'diff';
    /** A "says" change with no changelog entry, once the spec keeps one. */
    flag: boolean;
    labels?: string[];
  }[];
}

/** data/generated/github-prs.json: state of each GitHub PR a claim links to. */
export interface PrStates {
  generated_at: string;
  prs: Record<string, {
    state: 'open' | 'closed' | 'merged';
    opened: string;
    merged: string | null;
    /** Reviews on the PR: who, approved / changes_requested / commented, when. */
    reviews?: { by: string | null; state: string; date: string }[];
  }>;
}

/** bips/<NNNN>/fixes.yaml: the separate changes a BIP bundles. */
export interface Fix {
  key: string;
  name: string;
  summary: string;
  rule: string;
  threat: string;
  quote: string;
  section: string;
  safe_in: { text: string; quote: string };
  who_acts: string;
  must_act: boolean;
  story: string;
}
export interface Fixes { bip: number; provenance: Provenance; fixes: Fix[] }

/** bips/<NNNN>/road.yaml: road to activation and readiness. */
export interface RoadSource { label: string; url?: string; claim?: string }
export interface RoadStep { lane: string; title: string; state: 'done' | 'now' | 'gap' | 'todo'; date?: string; text: string; source: RoadSource }
export interface Road {
  bip: number;
  provenance: Provenance;
  lanes: { key: string; label: string }[];
  steps: RoadStep[];
  readiness?: {
    fix: string;
    /** measure: filled at build time from collected data when it exists (chain: blocks of the current period checked against the BIP's rule). */
    rows: { state: 'done' | 'open' | 'unknown' | 'addressed' | 'not-measured'; title: string; text: string; quote?: string; source: RoadSource; measure?: 'chain' }[];
  };
}

/** data/generated/week.json: the homepage's week, written by `npm run site-exports`. */
export interface WeekData {
  generated_at: string;
  /** Inclusive YYYY-MM-DD bounds: the 7 days up to the build. */
  from: string;
  to: string;
  /** `from` is the status before the change (absent when the diff did not show it). */
  status_changes: { bip: number; from?: string; status: string; date: string; sha: string }[];
  /** The latest status change before the window, when none fell in it. */
  last_status_change: { bip: number; status: string; date: string } | null;
  commits: number;
  merged: { number: number; title: string; url: string; date: string; labels: string[]; bips: number[] }[];
  /** New BIP drafts; pull requests closed without merging are left out. */
  drafts: { title: string; url: string; date: string; where: string }[];
  /** The 6 newest drafts whenever proposed (older exports lack it). */
  latest_drafts?: { title: string; url: string; date: string; where: string }[];
  /** The 12 latest merged pull requests and status changes whenever they happened (older exports lack them). */
  latest_merged?: WeekData['merged'];
  latest_status_changes?: WeekData['status_changes'];
  open_drafts: number;
  discussion: { posts: number; threads: number };
  waiting: { open: number; median_days: number };
  /** Threads by posts in the window. */
  hot: { title: string; url: string; source: string; posts: number; bips: number[]; /** Posts on each of the 7 days, oldest first (older exports lack it). */ days?: number[]; /** Posts in the 7 days that mention each BIP, by number (older exports lack it). */ mentions?: Record<string, number> }[];
  /**
   * Discussion of each tracked BIP: posts and distinct authors in the last 7
   * and 30 days, posts per day over the 7 (oldest first), the newest post's
   * day and the busiest thread of the 7. Older exports lack it.
   */
  activity?: {
    bip: number;
    posts7: number;
    people7: number;
    posts30: number;
    people30: number;
    days: number[];
    last: string | null;
    top: { title: string; url: string; source: string; posts: number } | null;
  }[];
  /** Activity, newest first. */
  feed: { date: string; type: 'merged' | 'draft' | 'opened' | 'discussion'; title: string; url: string; bips: number[] }[];
}

/** data/lead/<YYYY-MM-DD>.yaml: the homepage's lead story, for the 7 days up to `to`. */
export interface LeadStory {
  /** When it was written; also the file name. */
  date: string;
  from: string;
  to: string;
  bip: number;
  kind: 'implementation' | 'status' | 'discussion' | 'draft' | 'spec' | 'activation';
  headline: string;
  lead: string;
  link: { label: string; url: string };
  tiles: string[];
  sources: string[];
  /** What it was written from, so the daily job can tell when it is out of date. */
  basis?: { status: string; merged: boolean };
  provenance: Provenance;
}

/** A quote in a debate: verbatim from the post at `url`. */
export interface DebateQuote {
  text: string;
  by: string;
  url: string;
  stance?: 'describes' | 'for' | 'against' | 'question';
}

/** How a walkthrough step draws the secp256k1 HUD item, and other tones the scene uses. */
export type WalkthroughTone = 'good' | 'danger' | 'warn' | 'neutral' | 'quiet';

/** One walkthrough step's scene. A coin with `approach` takes its paths and Tripwire from that approach's playground. */
export type WalkthroughScene =
  | { kind: 'coin'; approach: string }
  | {
      kind: 'coin';
      paths: string[];
      tripwire: 'none' | 'all' | 'opt-in' | 'delegated' | 'vault';
      moment: 'today' | 'tripwire' | 'broken';
      wire: 'none' | 'tripped' | 'quiet';
      attacker: 'none' | 'claim' | 'real';
      crack?: boolean;
      secp: { label: string; tone: WalkthroughTone };
    }
  | { kind: 'dots' }
  | { kind: 'scorecard' };

export interface DebateWalkthrough {
  title: string;
  subtitle: string;
  /** `after`: a step key; the item is ticked once that step is reached. */
  learn: { text: string; after: string }[];
  steps: {
    key: string;
    tag: 'setup' | 'problem' | 'settled' | 'concept' | 'option' | 'evidence' | 'recap';
    title: string;
    /** Option steps: an approach id with a playground. */
    approach?: string;
    body: string[];
    /** Must equal, text and url, a quote found elsewhere in the same debate. */
    quote?: DebateQuote;
    callout: { title: string; lines: { text: string; mark?: 'key' | 'danger' }[] } | null;
    scene: WalkthroughScene;
  }[];
}

/**
 * The {tokens} walkthrough text may hold, and what each takes: an approach
 * id, a spectrum position, "all", or a field of a computed approach.
 */
export const WALKTHROUGH_TOKENS = {
  name: 'approach', people: 'approach-or-all', for: 'approach', against: 'approach', against_part: 'approach',
  posts: 'all', count: 'position', names: 'position', reception: 'approach',
  'most_people.name': null, 'most_people.for': null, 'most_people.against': null,
  'least_opposed.name': null, 'least_opposed.against': null, 'least_opposed.people': null,
} as const;
/** A fresh matcher for {name} or {name:arg}; group 1 is the name, group 2 the argument. */
export const walkthroughTokenRe = () => /\{([a-z_.]+)(?::([a-z0-9-]+))?\}/g;

/** data/debates/<slug>.yaml: one problem and the competing ideas that answer it, for /ideas/<slug>/ or /<path>/. */
export interface Debate {
  slug: string;
  /** A short address, bipwatch.com/<path>/, in place of /ideas/<slug>/ (which then redirects). */
  path?: string;
  title: string;
  question: string;
  summary: string;
  started: string;
  updated: string;
  related_bips?: number[];
  context?: { label: string; url: string }[];
  /** First-post URLs of the archived threads the debate happens in; npm run debate-stances reads every post in them. */
  threads?: string[];
  /** The question that best separates the approaches, drawn as columns; an aside position shows below them. */
  spectrum: { label: string; from?: string; to?: string; positions: { key: string; label: string; aside?: boolean }[] };
  /** The points the approaches differ on; every approach has a value for each key. */
  /** scale: what an empty, half and full mark mean, low to high. */
  axes: { key: string; label: string; scale?: [string, string, string] }[];
  /** Stages a coin goes through, drawn as columns; approaches describe each in `path`. */
  path_stages?: { key: string; label: string }[];
  /** The playground: kinds of spend path a coin can have, and what each moment (a path stage) means. */
  playground?: {
    paths: { key: string; name: string; kind: 'curve' | 'hash' | 'hybrid' | 'rescue' | 'vault'; secp_only?: boolean }[];
    moments: Record<string, { label: string; text: string }>;
  };
  /** Readers may say which approach they lean to on X (debates/<slug>/readers). open: the share form shows; blocked: lower-case handles refused. */
  public_sentiment?: { open: boolean; blocked?: string[] };
  /** Questions that match a reader with an approach, on the share form. */
  quiz?: DebateQuiz;
  /** A guided walkthrough, shown on the debate page in place of a playground. Text may hold {tokens}, filled in at build time. */
  walkthrough?: DebateWalkthrough;
  approaches: {
    id: string;
    name: string;
    by: string[];
    by_note?: string;
    /** The authors replaced it with a revised approach; its positions stay as history. */
    superseded_by?: { approach: string; date: string };
    date: string;
    url: string;
    summary: string;
    /** The proposal in one or two plain sentences, for the top of its card. */
    short?: string;
    /** Parts people object to on their own; a stance names the ones it is about. */
    parts?: { id: string; label: string; text: string }[];
    /** A key from spectrum.positions. */
    position: string;
    values: Record<string, string>;
    /** Per axis with a scale: 0, 1 or 2 (empty, half, full mark). */
    levels?: Record<string, 0 | 1 | 2>;
    /** Per path stage: what happens to a coin, how it colours, and the words behind it. */
    path?: Record<string, { text: string; short?: string; level: 'ok' | 'owner' | 'off'; quote?: DebateQuote; note?: string }>;
    /** A reading of the replies, not a count. */
    reception: 'supportive' | 'mixed' | 'polarised' | 'little';
    reception_note: string;
    quotes: DebateQuote[];
    /** In the playground: the paths a coin may have, why others are not allowed, and what the Tripwire does. */
    playground?: { paths: string[]; blocked?: Record<string, string>; tripwire: 'none' | 'all' | 'opt-in' | 'delegated' | 'vault' };
  }[];
  settled: { text: string; quote?: DebateQuote }[];
  open: { text: string; quote?: DebateQuote }[];
  provenance: Provenance;
}

/** A debate's quiz (scoring in quiz.ts). */
export interface DebateQuiz {
  questions: {
    key: string;
    /** Ask only after one of these answers ("skip" for a skipped one) to each earlier question named. */
    if?: Record<string, string[]>;
    /** Context above the question. */
    about?: string;
    ask: string;
    /** Names the question in the result. */
    short: string;
    /** fits: approach id to 1, or 0.5 for partly. */
    answers: { key: string; text: string; tradeoff: string; fits: Record<string, number> }[];
  }[];
  /** Each current approach in one line, without technical terms. */
  plain: Record<string, string>;
}

/** data/debates/<slug>/stances/<id>.yaml: one person's position on one approach, from one post. */
export interface DebateStance {
  id: string;
  debate: string;
  approach: string;
  stance: NonNullable<Claim['stance']>;
  condition?: string;
  /** For a nack or conditional on an approach with parts: the parts it is about; empty means the whole approach. */
  parts?: string[];
  statement: string;
  subject: NonNullable<Claim['subject']>;
  source: Claim['source'];
  provenance: Provenance;
}

/**
 * A reader who leans to one approach, self-reported in a public post on X that
 * links the debate (debates/<slug>/readers/<lower-case handle>.yaml). Shown
 * under Public sentiment and never counted in the debate's positions.
 */
export interface DebateReader {
  /** x-<lower-case handle>. */
  id: string;
  debate: string;
  approach: string;
  /** Without @, as X writes it. */
  handle: string;
  name: string;
  /** https://pbs.twimg.com/…; the build copies it to site/public/avatars/x/. */
  avatar?: string;
  post: { url: string; text: string; date: string };
  provenance: { method: 'x-post'; submitted_at: string; checked_at: string; reviewed_by: string | null };
}

/** A proposal with no BIP number yet (data/ideas/<slug>/idea.yaml). */
export interface Idea {
  slug: string;
  name: string;
  summary: string;
  problem: { text: string; quote: { text: string; by: string; url: string } };
  layer: 'consensus' | 'peer-services' | 'api-rpc' | 'applications' | 'layer-2' | 'other';
  stage: 'proposed' | 'drafting' | 'numbered';
  threads: string[];
  by: string[];
  date: string;
  debate?: string;
  approach?: string;
  related_bips: number[];
  /** Code-set: its bitcoin/bips pull request. */
  bips_pr?: { number: number; url: string };
  /** Code-set: the number it was given, and where that is written. */
  numbered?: { bip: number; url: string; date: string };
  provenance: { extracted_by: string; extracted: string; reviewed_by: string | null };
}

/** What the ideas task decided about each candidate thread (data/ideas/screened.yaml). */
export interface IdeaScreen {
  threads: { url: string; title: string; verdict: 'idea' | 'numbered' | 'not-idea'; idea?: string; bip?: number; reason: string; checked: string }[];
}

/** Per idea, its threads' activity (data/generated/ideas-activity.json, from site-exports). */
export interface IdeasActivity {
  generated_at: string;
  ideas: Record<string, IdeaActivity>;
  debates: Record<string, IdeaActivity>;
}
/**
 * One post that shows an idea has passed a gate (idea-gates.ts): code that
 * runs it, a measurement, a security analysis, users with the problem, or a
 * project that will use it. data/ideas/<slug>/evidence/<id>.yaml, written by
 * npm run idea-evidence with a verbatim quote checked against the post.
 */
export interface IdeaEvidence {
  id: string;
  idea: string;
  kind: 'implementation' | 'measurement' | 'analysis' | 'user-need' | 'adoption';
  /** What it shows, in plain words. */
  note: string;
  /** The post's author, as on the forum. */
  by: string;
  source: { url: string; date?: string; quote: string };
  provenance: { extracted_by: string; extracted: string; reviewed_by: string | null };
}

export interface IdeaActivity { posts: number; people: number; people_7d: number; people_30d: number; posts_30d: number; last: string }
