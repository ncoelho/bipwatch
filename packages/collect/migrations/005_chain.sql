-- The chain series (docs/CONSENSUS.md step 3): one row per block from the
-- start of the current difficulty period, read from a public block API.
-- Enough to check rules that show in blocks before activation (BIP 54's
-- coinbase nLockTime and nSequence) and, once a deployment exists, version
-- bits. api_bip54 is the API's own reading, kept to cross-check ours.

CREATE TABLE chain_blocks (
  height             integer     PRIMARY KEY,
  hash               text        NOT NULL,
  time               timestamptz NOT NULL,
  version            bigint      NOT NULL,
  pool_slug          text,
  pool_name          text,
  coinbase_locktime  bigint      NOT NULL,
  coinbase_sequence  bigint      NOT NULL,
  coinbase_tag       text,
  api_bip54          boolean,
  fetched_at         timestamptz NOT NULL DEFAULT now()
);
