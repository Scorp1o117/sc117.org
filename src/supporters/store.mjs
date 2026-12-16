// Every read and write of the supporters list. D1 rather than KV because the list needs three
// things KV cannot give: a unique key that makes a repeated Ko-fi / Afdian push or a second
// claim of the same transaction a no-op even when two requests land at once, an ordered page of
// approved entries, and a count for the "show more" control. KV list is eventually consistent
// and a read after a write can still miss, which is exactly what a duplicate claim needs.

import { UnavailableError } from "./errors.mjs";

export function requireDb(env) {
  const db = env && env.DB;
  if (!db || typeof db.prepare !== "function") {
    throw new UnavailableError("The supporters database is not configured (D1 binding DB)");
  }
  return db;
}

/** Inserts a pending entry. Returns inserted: false when the dedupe key is already there. */
export async function insertPending(db, entry) {
  return insertEntry(db, entry, "pending");
}

/** Inserts an entry that is public at once: a payment the platform itself pushed or listed
 *  (Ko-fi, Afdian), which the owner chose not to review. Crypto claims stay pending, since the
 *  claimant types the name. Returns inserted: false when the dedupe key is already there. */
export async function insertApproved(db, entry) {
  return insertEntry(db, entry, "approved");
}

async function insertEntry(db, entry, status) {
  const now = Date.now();
  const result = await db
    .prepare(
      `INSERT INTO supporters
         (source, dedupe_key, claim_key, display_name, message, amount, currency, channel, occurred_at, status, created_at, reviewed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (dedupe_key) DO NOTHING`
    )
    .bind(
      entry.source,
      entry.dedupeKey,
      entry.claimKey || entry.dedupeKey,
      entry.name,
      entry.message,
      entry.amount,
      entry.currency,
      entry.channel,
      entry.occurredAt,
      status,
      now,
      status === "approved" ? now : null
    )
    .run();
  return { inserted: (result.meta?.changes ?? 0) > 0 };
}

/** Fills in the name of an entry that was filed without one, whatever its status, and keeps a
 *  pending entry's name in step with the source. True when a row was changed; an approved or
 *  rejected entry that already has a name is left alone. */
export async function fillMissingName(db, dedupeKey, name) {
  const result = await db
    .prepare(
      "UPDATE supporters SET display_name = ? WHERE dedupe_key = ? AND (display_name = '' OR (status = 'pending' AND display_name <> ?))",
    )
    .bind(name, dedupeKey, name)
    .run();
  return (result.meta?.changes ?? 0) > 0;
}

/** True when this transaction was claimed before: a row for it in the list (however it got
 *  there) or its key in the claim ledger. */
export async function isTransactionTaken(db, claimKey) {
  const inList = await db.prepare("SELECT id FROM supporters WHERE claim_key = ? LIMIT 1").bind(claimKey).first();
  if (inList) return true;
  const inLedger = await db.prepare("SELECT claim_key FROM crypto_claims WHERE claim_key = ?").bind(claimKey).first();
  return Boolean(inLedger);
}

/** Takes the transaction for this claim. True when this call is the one that got it, so two
 *  claims that passed the check at the same moment cannot both file rows. */
export async function claimTransaction(db, claimKey) {
  const result = await db
    .prepare("INSERT INTO crypto_claims (claim_key, created_at) VALUES (?, ?) ON CONFLICT (claim_key) DO NOTHING")
    .bind(claimKey, Date.now())
    .run();
  return (result.meta?.changes ?? 0) > 0;
}

/** Gives the transaction back when its rows could not be filed, so the claim can be retried. */
export async function releaseTransaction(db, claimKey) {
  await db.prepare("DELETE FROM crypto_claims WHERE claim_key = ?").bind(claimKey).run();
}

const PUBLIC_COLUMNS = "display_name, message, amount, currency, channel, occurred_at";

export async function listApproved(db, { limit, offset }) {
  const [rows, count] = await Promise.all([
    db
      .prepare(`SELECT ${PUBLIC_COLUMNS} FROM supporters WHERE status = 'approved'
                ORDER BY occurred_at DESC, id DESC LIMIT ? OFFSET ?`)
      .bind(limit, offset)
      .all(),
    db.prepare("SELECT COUNT(*) AS total FROM supporters WHERE status = 'approved'").first()
  ]);
  return { total: Number(count?.total ?? 0), entries: rows.results || [] };
}

export async function listForReview(db, { status, limit, offset }) {
  const where = status ? "WHERE status = ?" : "";
  const binds = status ? [status, limit, offset] : [limit, offset];
  const countBinds = status ? [status] : [];
  const [rows, count] = await Promise.all([
    db
      .prepare(`SELECT id, source, dedupe_key, display_name, message, amount, currency, channel,
                       occurred_at, status, created_at
                FROM supporters ${where} ORDER BY occurred_at DESC, id DESC LIMIT ? OFFSET ?`)
      .bind(...binds)
      .all(),
    db.prepare(`SELECT COUNT(*) AS total FROM supporters ${where}`).bind(...countBinds).first()
  ]);
  return { total: Number(count?.total ?? 0), entries: rows.results || [] };
}

export async function setStatus(db, id, status) {
  const result = await db
    .prepare("UPDATE supporters SET status = ?, reviewed_at = ? WHERE id = ?")
    .bind(status, Date.now(), id)
    .run();
  return (result.meta?.changes ?? 0) > 0;
}

export async function remove(db, id) {
  const result = await db.prepare("DELETE FROM supporters WHERE id = ?").bind(id).run();
  return (result.meta?.changes ?? 0) > 0;
}

/** Counts one attempt against an address. The window is per address, not global, and a window
 *  that has run out starts again. */
export async function hitRateLimit(db, ipHash, now, { limit, windowMs }) {
  const row = await db
    .prepare("SELECT window_start, hits FROM claim_rate WHERE ip_hash = ?")
    .bind(ipHash)
    .first();
  if (!row || now - row.window_start >= windowMs) {
    await db
      .prepare(
        `INSERT INTO claim_rate (ip_hash, window_start, hits) VALUES (?, ?, 1)
         ON CONFLICT (ip_hash) DO UPDATE SET window_start = excluded.window_start, hits = 1`
      )
      .bind(ipHash, now)
      .run();
    return { allowed: true, retryAfterSeconds: 0 };
  }
  if (row.hits >= limit) {
    return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((row.window_start + windowMs - now) / 1000)) };
  }
  await db.prepare("UPDATE claim_rate SET hits = hits + 1 WHERE ip_hash = ?").bind(ipHash).run();
  return { allowed: true, retryAfterSeconds: 0 };
}
