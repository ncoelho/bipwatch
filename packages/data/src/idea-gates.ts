/**
 * What moves an idea forward depends on where it would live (docs/plans/ideas.md,
 * F4 and step 4): a soft fork needs security analysis and numbers, a wallet
 * convention needs users who have the problem and wallets that will ship it.
 * Each layer lists its gates in the order an idea usually passes them; the
 * idea page shows them as a checklist and names the first one not met as next.
 *
 * Three gates are checked by code (problem, discussed, spec); the rest by
 * evidence: a post in the idea's threads that shows it, with a verbatim quote
 * (npm run idea-evidence).
 */
import type { Idea, IdeaActivity, IdeaEvidence } from './types.ts';

export const EVIDENCE_KINDS = ['implementation', 'measurement', 'analysis', 'user-need', 'adoption'] as const;
export type EvidenceKind = (typeof EVIDENCE_KINDS)[number];
export type GateId = 'problem' | 'discussed' | 'spec' | EvidenceKind;

/** People in its threads for the discussed gate. */
export const DISCUSSED_PEOPLE = 5;

export const GATES: Record<Idea['layer'], GateId[]> = {
  consensus: ['problem', 'discussed', 'analysis', 'spec', 'implementation', 'measurement'],
  'peer-services': ['problem', 'discussed', 'spec', 'implementation', 'measurement'],
  'api-rpc': ['problem', 'user-need', 'spec', 'implementation', 'adoption'],
  applications: ['problem', 'user-need', 'spec', 'implementation', 'adoption'],
  'layer-2': ['problem', 'discussed', 'analysis', 'spec', 'implementation'],
  other: ['problem', 'discussed', 'spec', 'implementation'],
};

export const GATE_TEXT: Record<GateId, { label: string; next: string; what: string }> = {
  problem: { label: 'Problem stated', next: 'a clear statement of the problem', what: 'The first post says what is wrong today.' },
  discussed: { label: `Discussed by ${DISCUSSED_PEOPLE} or more people`, next: 'review from more people on Delving or the list', what: `At least ${DISCUSSED_PEOPLE} people posted in its threads.` },
  analysis: { label: 'Security analysed', next: 'an analysis of attacks and what could go wrong', what: 'Someone analysed its security: an attack, a proof, a cost to an attacker, or a flaw found.' },
  spec: { label: 'Written up as a BIP draft', next: 'a written specification, as a BIP draft', what: 'A BIP draft or a bitcoin/bips pull request exists.' },
  implementation: { label: 'Code that runs it', next: 'an implementation others can try', what: 'Someone wrote code that does it: a branch, a library, a prototype.' },
  measurement: { label: 'Measured', next: 'numbers: a benchmark of size, cost or speed', what: 'Someone measured it: sizes, verification time, bandwidth, a simulation.' },
  'user-need': { label: 'Users have the problem', next: 'someone who has the problem in practice saying so', what: 'A user, wallet or service reports the problem from practice.' },
  adoption: { label: 'A project will use it', next: 'a wallet or project committing to implement it', what: 'A wallet, library or service says it supports it or will.' },
};

export interface Gate {
  id: GateId;
  met: boolean;
  /** The evidence that meets it, newest first. */
  evidence: IdeaEvidence[];
}

/** The idea's checklist, in its layer's order. Activity is optional: without it, discussed is unknown and shown unmet. */
export function ideaGates(i: Idea, evidence: IdeaEvidence[], activity?: IdeaActivity | null): Gate[] {
  return GATES[i.layer].map((id) => {
    const ev = evidence.filter((e) => e.kind === id).sort((a, b) => (b.source.date ?? '').localeCompare(a.source.date ?? ''));
    const met =
      id === 'problem' ? true
      : id === 'discussed' ? (activity?.people ?? 0) >= DISCUSSED_PEOPLE
      : id === 'spec' ? i.stage !== 'proposed'
      : ev.length > 0;
    return { id, met, evidence: ev };
  });
}

/** The evidence kinds worth looking for in an idea's threads: the gates of its layer that need evidence. */
export const evidenceKinds = (layer: Idea['layer']): EvidenceKind[] => GATES[layer].filter((g): g is EvidenceKind => (EVIDENCE_KINDS as readonly string[]).includes(g));
