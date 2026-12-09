/**
 * npm run chain -- [--limit <blocks>]
 *
 * The chain series (docs/CONSENSUS.md step 3): reads blocks from the public
 * mempool.space API into chain_blocks, from the start of the current
 * 2,016-block period (or the block after the newest stored one) up to the
 * tip, at most --limit blocks per run (default 200), about one request a
 * second. Per block: height, hash, time, version, the pool the API
 * attributes it to, and the coinbase transaction's nLockTime and input
 * nSequence, so code can check BIP 54's coinbase rule itself. The last few
 * stored blocks are read again every run, so a reorg replaces them.
 * Each run is recorded in source_runs as source "chain" for the freshness
 * monitor.
 */
import { parseArgs } from 'node:util';
import type pg from 'pg';
import { connect } from './db.ts';

export const API = 'https://mempool.space/api';
export const PERIOD = 2016;
/** Blocks re-read every run in case of a reorg. */
const REORG_DEPTH = 3;
const PACE_MS = 1100;

export interface ChainBlock {
  height: number;
  hash: string;
  time: string;
  version: number;
  pool_slug: string | null;
  pool_name: string | null;
  coinbase_locktime: number;
  coinbase_sequence: number;
  coinbase_tag: string | null;
  api_bip54: boolean | null;
}

/** BIP 54: the coinbase nLockTime is the height minus 1, and its nSequence is not 0xffffffff. */
export const bip54Ready = (b: { height: number; coinbase_locktime: number; coinbase_sequence: number }) =>
  b.coinbase_locktime === b.height - 1 && b.coinbase_sequence !== 0xffffffff;

export const periodStart = (height: number) => height - (height % PERIOD);

/** The pool's tag in a coinbase scriptSig (hex): its first readable text, such as "Mined by AntPool". */
export function coinbaseTag(hex: string | undefined): string | null {
  if (!hex) return null;
  const bytes = Buffer.from(hex, 'hex');
  const runs: string[] = [];
  let cur = '';
  for (const b of bytes) {
    if (b >= 0x20 && b < 0x7f) cur += String.fromCharCode(b);
    else {
      if (cur.trim().length >= 4) runs.push(cur.trim());
      cur = '';
    }
  }
  if (cur.trim().length >= 4) runs.push(cur.trim());
  // Pools put their tag first; the bytes after it are extranonce noise.
  const tag = runs[0]?.match(/^[A-Za-z0-9 /._:@-]+/)?.[0].trim();
  return tag && tag.length >= 4 ? tag.slice(0, 60) : null;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** GET with pacing and backoff on rate limits and server errors. */
export async function getJson<T>(path: string, fetcher: typeof fetch = fetch, tries = 5): Promise<T> {
  for (let i = 0; ; i++) {
    await sleep(i ? PACE_MS * 2 ** i : PACE_MS);
    const res = await fetcher(`${API}${path}`, { headers: { 'user-agent': 'bipwatch-collector' } });
    if (res.ok) {
      const text = await res.text();
      try {
        return JSON.parse(text) as T;
      } catch {
        return text as T;
      }
    }
    if (i + 1 >= tries || (res.status < 500 && res.status !== 429)) throw new Error(`${path}: HTTP ${res.status}`);
  }
}

interface ApiBlock {
  id: string;
  height: number;
  version: number;
  timestamp: number;
  extras?: { pool?: { name: string; slug: string }; coinbaseRaw?: string; coinbaseBip54?: boolean | number };
}
interface ApiTx { locktime: number; vin: { sequence: number; is_coinbase?: boolean }[] }

/** One block with its coinbase transaction. */
export async function readBlock(b: ApiBlock, fetcher: typeof fetch = fetch): Promise<ChainBlock> {
  const txid = await getJson<string>(`/block/${b.id}/txid/0`, fetcher);
  const tx = await getJson<ApiTx>(`/tx/${String(txid).trim()}`, fetcher);
  if (!tx.vin[0]?.is_coinbase) throw new Error(`block ${b.height}: first transaction is not a coinbase`);
  return {
    height: b.height,
    hash: b.id,
    time: new Date(b.timestamp * 1000).toISOString(),
    version: b.version,
    pool_slug: b.extras?.pool?.slug ?? null,
    pool_name: b.extras?.pool?.name ?? null,
    coinbase_locktime: tx.locktime,
    coinbase_sequence: tx.vin[0].sequence,
    coinbase_tag: coinbaseTag(b.extras?.coinbaseRaw),
    // The API sends this flag as true/false or as 1/0.
    api_bip54: b.extras?.coinbaseBip54 == null ? null : Boolean(b.extras.coinbaseBip54),
  };
}

/** The heights to read this run, oldest first. */
export function heightsToRead(tip: number, newestStored: number | null, limit: number): number[] {
  const from = Math.max(periodStart(tip), newestStored === null ? 0 : newestStored + 1 - REORG_DEPTH);
  const out: number[] = [];
  for (let h = from; h <= tip && out.length < limit; h++) out.push(h);
  return out;
}

async function store(db: pg.Pool, b: ChainBlock) {
  await db.query(
    `INSERT INTO chain_blocks (height, hash, time, version, pool_slug, pool_name, coinbase_locktime, coinbase_sequence, coinbase_tag, api_bip54)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
     ON CONFLICT (height) DO UPDATE SET hash = EXCLUDED.hash, time = EXCLUDED.time, version = EXCLUDED.version,
       pool_slug = EXCLUDED.pool_slug, pool_name = EXCLUDED.pool_name, coinbase_locktime = EXCLUDED.coinbase_locktime,
       coinbase_sequence = EXCLUDED.coinbase_sequence, coinbase_tag = EXCLUDED.coinbase_tag, api_bip54 = EXCLUDED.api_bip54,
       fetched_at = now()`,
    [b.height, b.hash, b.time, b.version, b.pool_slug, b.pool_name, b.coinbase_locktime, b.coinbase_sequence, b.coinbase_tag, b.api_bip54],
  );
}

export async function collectChain(db: pg.Pool, limit: number, fetcher: typeof fetch = fetch) {
  const { rows: run } = await db.query<{ id: number }>("INSERT INTO source_runs (source) VALUES ('chain') RETURNING id");
  let seen = 0;
  let added = 0;
  let mismatch = 0;
  try {
    const tip = Number(await getJson<string>('/blocks/tip/height', fetcher));
    const { rows } = await db.query<{ h: number | null }>('SELECT max(height) AS h FROM chain_blocks');
    const want = heightsToRead(tip, rows[0].h, limit);
    // The list endpoint returns up to 15 blocks ending at the height asked for.
    for (let i = 0; i < want.length; i += 15) {
      const chunk = want.slice(i, i + 15);
      const list = await getJson<ApiBlock[]>(`/v1/blocks/${chunk.at(-1)}`, fetcher);
      for (const b of list.filter((x) => chunk.includes(x.height)).sort((a, z) => a.height - z.height)) {
        const block = await readBlock(b, fetcher);
        const { rowCount } = await db.query('SELECT 1 FROM chain_blocks WHERE height = $1 AND hash = $2', [block.height, block.hash]);
        if (!rowCount) added++;
        await store(db, block);
        seen++;
        if (block.api_bip54 !== null && block.api_bip54 !== bip54Ready(block)) mismatch++;
      }
    }
    // Keep the current period and the one before it.
    await db.query('DELETE FROM chain_blocks WHERE height < $1', [periodStart(tip) - PERIOD]);
    await db.query('UPDATE source_runs SET finished_at = now(), ok = true, items_seen = $2, items_new = $3, cursor_after = $4 WHERE id = $1', [run[0].id, seen, added, String(tip)]);
    return { tip, seen, added, mismatch };
  } catch (e) {
    await db.query('UPDATE source_runs SET finished_at = now(), ok = false, items_seen = $2, items_new = $3, error = $4 WHERE id = $1', [run[0].id, seen, added, (e as Error).message]);
    throw e;
  }
}

async function main() {
  const { values } = parseArgs({ options: { limit: { type: 'string', default: '200' } } });
  const db = connect();
  try {
    const r = await collectChain(db, Number(values.limit));
    console.log(`chain: ok · tip ${r.tip} · ${r.added} new of ${r.seen} read${r.mismatch ? ` · ${r.mismatch} disagree with the API's BIP 54 reading` : ''}`);
    if (r.mismatch) console.log('::warning::Some blocks disagree with the API on the BIP 54 coinbase rule');
  } catch (e) {
    console.error(`chain: FAILED · ${(e as Error).message}`);
    process.exitCode = 1;
  } finally {
    await db.end();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) await main();

/** data/generated/chain-period.json: the blocks of the current period, for the site. */
export interface ChainExport {
  generated_at: string;
  source: string;
  period: { index: number; first_height: number; length: number; mined: number; tip_height: number; tip_time: string };
  pools: { id: string; name: string }[];
  blocks: { height: number; time: string; pool: string; version: string; coinbase_locktime: number; coinbase_sequence_final: boolean; tag: string | null }[];
}

export async function chainExport(db: pg.Pool): Promise<ChainExport | null> {
  const { rows } = await db.query<{ height: number; time: Date; version: string; pool_slug: string | null; pool_name: string | null; coinbase_locktime: string; coinbase_sequence: string; coinbase_tag: string | null }>(
    `SELECT height, time, version, pool_slug, pool_name, coinbase_locktime, coinbase_sequence, coinbase_tag
       FROM chain_blocks WHERE height >= (SELECT max(height) - max(height) % ${PERIOD} FROM chain_blocks) ORDER BY height`,
  );
  if (!rows.length) return null;
  const first = periodStart(rows[0].height);
  const tip = rows.at(-1)!;
  const pools = new Map<string, string>();
  const blocks = rows.map((r) => {
    const id = r.pool_slug ?? 'unknown';
    pools.set(id, r.pool_name ?? 'Unknown');
    return {
      height: r.height,
      time: r.time.toISOString(),
      pool: id,
      version: `0x${Number(r.version).toString(16).padStart(8, '0')}`,
      coinbase_locktime: Number(r.coinbase_locktime),
      coinbase_sequence_final: Number(r.coinbase_sequence) === 0xffffffff,
      tag: r.coinbase_tag,
    };
  });
  return {
    generated_at: new Date().toISOString(),
    source: 'mempool.space',
    period: { index: first / PERIOD, first_height: first, length: PERIOD, mined: tip.height - first + 1, tip_height: tip.height, tip_time: tip.time.toISOString() },
    pools: [...pools].map(([id, name]) => ({ id, name })),
    blocks,
  };
}
