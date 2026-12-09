import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import type { Freshness, SourceFreshness } from '@bipwatch/data';
import type pg from 'pg';
import { connect } from './db.ts';
import type { SourceId } from './types.ts';

/**
 * SPEC 6.1 freshness monitor. A source is stale when it has not succeeded
 * within twice its cadence (the schedules in .github/workflows/*.yml).
 * `npm run freshness` exits 1 when any source is stale; `--export <file>`
 * writes data/freshness.json for the site (no error text, nothing private).
 */

/** `unit` says what a source's document count counts; they differ per source. */
export const SOURCES: { source: SourceId | 'chain'; label: string; unit: string; cadence_minutes: number }[] = [
  // Only commits that touch a BIP with a record under data/bips, not the whole repository.
  { source: 'bips-repo', label: 'BIP repository', unit: 'commits to BIPs we follow', cadence_minutes: 30 },
  { source: 'github', label: 'GitHub', unit: 'pull requests, reviews and comments', cadence_minutes: 60 },
  { source: 'delving', label: 'Delving Bitcoin', unit: 'posts', cadence_minutes: 30 },
  { source: 'mailing-list', label: 'bitcoin-dev mailing list', unit: 'messages', cadence_minutes: 60 },
  { source: 'chain', label: 'Bitcoin blocks', unit: 'blocks this period and the last', cadence_minutes: 30 },
];

export interface SourceRow {
  source: string;
  last_success: Date | null;
  last_failure: Date | null;
  documents: number;
}

export interface FreshnessReport extends Freshness {
  /** Extra detail for the CLI only; not exported. */
  detail: Record<string, { age_minutes: number | null; last_failure: string | null }>;
}

/** Pure: rows from the database plus the clock to a report. */
export function computeFreshness(rows: SourceRow[], now: Date): FreshnessReport {
  const byId = new Map(rows.map((r) => [r.source, r]));
  const detail: FreshnessReport['detail'] = {};
  const sources: SourceFreshness[] = SOURCES.map(({ source, label, unit, cadence_minutes }) => {
    const r = byId.get(source);
    const last = r?.last_success ?? null;
    const age = last ? (now.getTime() - last.getTime()) / 60000 : null;
    detail[source] = {
      age_minutes: age === null ? null : Math.round(age),
      last_failure: r?.last_failure?.toISOString() ?? null,
    };
    return {
      source,
      label,
      cadence_minutes,
      last_success: last?.toISOString() ?? null,
      stale: age === null || age > 2 * cadence_minutes,
      documents: r?.documents ?? 0,
      unit,
    };
  });
  return { generated_at: now.toISOString(), sources, detail };
}

export async function readSourceRows(db: pg.Pool): Promise<SourceRow[]> {
  const { rows } = await db.query<{
    source: string;
    last_success: Date | null;
    last_failure: Date | null;
    documents: string;
  }>(`
    SELECT s.source,
           (SELECT max(finished_at) FROM source_runs r WHERE r.source = s.source AND r.ok) AS last_success,
           (SELECT max(finished_at) FROM source_runs r WHERE r.source = s.source AND NOT r.ok) AS last_failure,
           (SELECT count(*) FROM documents d WHERE d.source = s.source) AS documents
      FROM unnest($1::text[]) AS s(source)`,
    [SOURCES.map((s) => s.source)],
  );
  // Blocks are not documents: count them from their own table, which exists
  // once the chain workflow has run its migration.
  let blocks = 0;
  try {
    blocks = Number((await db.query<{ n: string }>('SELECT count(*) AS n FROM chain_blocks')).rows[0].n);
  } catch {
    // Not created yet: the chain workflow runs its migration.
  }
  return rows.map((r) => ({ ...r, documents: r.source === 'chain' ? blocks : Number(r.documents) }));
}

/** The exported shape: the report without CLI-only detail. */
export function toExport(report: FreshnessReport): Freshness {
  return { generated_at: report.generated_at, sources: report.sources };
}

export function formatReport(report: FreshnessReport): string {
  const lines = report.sources.map((s) => {
    const d = report.detail[s.source];
    const age = d.age_minutes === null ? 'never' : `${d.age_minutes} min ago`;
    const fail =
      d.last_failure && (!s.last_success || d.last_failure > s.last_success) ? ` · last run failed ${d.last_failure}` : '';
    return `${s.stale ? 'STALE' : 'ok   '}  ${s.source.padEnd(13)} ${age.padEnd(12)} (limit ${2 * s.cadence_minutes} min) · ${s.documents} ${s.unit}${fail}`;
  });
  return lines.join('\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({
    options: {
      export: { type: 'string' },
      'no-fail': { type: 'boolean' },
      // For `npm run dev` / `npm run build`: refresh the snapshot when a
      // database is reachable, otherwise keep whatever snapshot exists and
      // exit 0, so a fork or an offline machine still builds.
      optional: { type: 'boolean' },
    },
  });
  const optional = values.optional ?? false;
  const skip = (why: string) => {
    console.log(`Sources snapshot not refreshed: ${why}. The site uses the existing data/freshness.json, if any.`);
    process.exit(0);
  };
  if (optional && !process.env.DATABASE_URL) skip('no DATABASE_URL configured');

  let pool: pg.Pool;
  try {
    pool = connect();
  } catch (err) {
    console.error((err as Error).message);
    process.exit(1);
  }
  try {
    const rows = optional
      ? await Promise.race([
          readSourceRows(pool),
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error('database did not answer within 20 s')), 20_000)),
        ])
      : await readSourceRows(pool);
    const report = computeFreshness(rows, new Date());
    console.log(formatReport(report));
    if (values.export) {
      const file = resolve(process.env.INIT_CWD ?? process.cwd(), values.export);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, `${JSON.stringify(toExport(report), null, 2)}\n`);
      console.log(`Wrote ${file}`);
    }
    const stale = report.sources.filter((s) => s.stale).map((s) => s.source);
    if (stale.length && !values['no-fail'] && !optional) {
      console.error(`Stale: ${stale.join(', ')}`);
      process.exitCode = 1;
    }
  } catch (err) {
    if (optional) {
      await pool.end().catch(() => {});
      skip((err as Error).message);
    }
    console.error((err as Error).message);
    process.exitCode = 1;
  } finally {
    await pool.end().catch(() => {});
  }
}
