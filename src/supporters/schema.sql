-- sc117.org supporters: every entry starts as pending and only the owner publishes it.
--
--   npx wrangler d1 execute sc117-supporters --remote --file=src/supporters/schema.sql
--
-- dedupe_key is what makes a second Ko-fi push, a second Afdian push and a second claim of the
-- same transaction a no-op:
--   kofi:<kofi_transaction_id>   afdian:<out_trade_no>   crypto:<network>:<tx hash>:<asset>
-- claim_key is the transaction itself for a crypto claim (one row per coin the transaction
-- paid, one claim per transaction); it equals dedupe_key for the other two sources.

CREATE TABLE IF NOT EXISTS supporters (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  source       TEXT    NOT NULL CHECK (source IN ('kofi', 'afdian', 'crypto')),
  dedupe_key   TEXT    NOT NULL UNIQUE,
  claim_key    TEXT    NOT NULL DEFAULT '',
  display_name TEXT    NOT NULL DEFAULT '',
  message      TEXT    NOT NULL DEFAULT '',
  amount       TEXT    NOT NULL,
  currency     TEXT    NOT NULL,
  channel      TEXT    NOT NULL,
  occurred_at  INTEGER NOT NULL,
  status       TEXT    NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at   INTEGER NOT NULL,
  reviewed_at  INTEGER
);

CREATE INDEX IF NOT EXISTS supporters_status_time ON supporters (status, occurred_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS supporters_claim_key ON supporters (claim_key);

-- one row per address that tried to claim, for the rate limit; the address is stored hashed
CREATE TABLE IF NOT EXISTS claim_rate (
  ip_hash      TEXT    PRIMARY KEY,
  window_start INTEGER NOT NULL,
  hits         INTEGER NOT NULL
);
