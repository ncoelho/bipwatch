import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Claim } from '@bipwatch/data';
import { z } from 'zod';
import { slug, SOURCE_LABEL, SOURCE_TYPE, type Task } from '../../task.ts';

/**
 * Evidence from wallet issues (research evidence MVP, step 3): does a wallet,
 * library or service issue show that people want what a BIP offers, or hit a
 * problem it addresses? The product the issue is filed against becomes the
 * claim's subject; its repository is the subject URL, set by code. Only the
 * wallet-issues source is read.
 */

export const FINDINGS = ['demand', 'friction', 'confusion'] as const;
export const SUBJECT_TYPES = ['wallet', 'hardware-wallet', 'library', 'node', 'service'] as const;

export const EvidenceOutput = z.object({
  items: z.array(
    z.object({
      bip: z.number().int(),
      finding: z.enum(FINDINGS),
      subject_name: z.string(),
      subject_type: z.enum(SUBJECT_TYPES),
      statement: z.string(),
      quote: z.string(),
    }),
  ),
});
export type EvidenceOutput = z.infer<typeof EvidenceOutput>;

const VERSION = 1;
const system = readFileSync(new URL(`./prompt.v${VERSION}.md`, import.meta.url), 'utf8');

/** "owner/repo" of an issue, from its thread key ("owner/repo#123"). */
export function issueRepo(threadKey: string | null): string | undefined {
  return threadKey?.match(/^([\w.-]+\/[\w.-]+)#\d+$/)?.[1];
}

export const evidenceTask: Task<EvidenceOutput> = {
  id: 'evidence',
  version: VERSION,
  kind: 'evidence',
  model: 'claude-opus-5-5',
  effort: 'medium',
  system,
  schema: EvidenceOutput,
  sources: ['wallet-issues'],
  maxDocChars: 30_000,

  userMessage(doc, bips) {
    const repo = issueRepo(doc.thread_key);
    return [
      'BIPs this issue may be evidence about:',
      ...bips.map(({ bip }) => `- BIP ${bip.number}: ${bip.title}${bip.authors?.length ? ` (authors: ${bip.authors.join(', ')})` : ''}`),
      '',
      `Source: ${SOURCE_LABEL[doc.source]}`,
      ...(repo ? [`Repository: ${repo}`] : []),
      `Date: ${doc.posted_at ? doc.posted_at.toISOString().slice(0, 10) : 'unknown'}`,
      '',
      '<issue>',
      doc.body_text,
      '</issue>',
    ].join('\n');
  },

  toClaims(output, doc, ctx) {
    const repo = issueRepo(doc.thread_key);
    const seen = new Set<number>();
    return output.items.flatMap((e): Claim[] => {
      if (seen.has(e.bip)) return [];
      seen.add(e.bip);
      const name = e.subject_name.trim();
      const hash = createHash('sha256').update(`${doc.external_id}\0${e.quote}`).digest('hex').slice(0, 8);
      return [
        {
          id: `evidence-${slug(name, 32)}-${hash}`,
          bip: e.bip,
          kind: 'evidence',
          statement: e.statement.trim(),
          subject: { name, type: e.subject_type, ...(repo ? { url: `https://github.com/${repo}` } : {}) },
          source: {
            url: doc.url,
            type: SOURCE_TYPE[doc.source],
            ...(doc.title ? { title: doc.title } : {}),
            ...(doc.posted_at ? { date: doc.posted_at.toISOString().slice(0, 10) } : {}),
            retrieved: ctx.today,
            quote: e.quote.trim(),
            // The validator matches the quote against the archived issue.
            verified: true,
          },
          provenance: {
            extracted_by: `model:${ctx.modelId}`,
            extracted: ctx.today,
            reviewed_by: null,
          },
          tags: ['wallet-issue', e.finding],
        },
      ];
    });
  },
};
