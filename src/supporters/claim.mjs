// POST /support/api/claim — a crypto supporter asks for their name to be shown.
//
// The page never shows the sender's wallet address, only what they typed here. What the chain
// says decides the amount, the coin and the network; what the visitor types is only a name and
// a message; a verified claim is public at once.

import { ADDRESSES } from "./addresses.mjs";
import { normalizeTxHash, verifyTransfer } from "./chains.mjs";
import { ClaimError } from "./errors.mjs";
import { errorResponse, ipHash, json, methodNotAllowed, readJson } from "./http.mjs";
import { claimTransaction, hitRateLimit, insertApproved, isTransactionTaken, releaseTransaction, requireDb } from "./store.mjs";
import { CLAIM_MESSAGE_MAX, cleanText, NAME_MAX } from "./text.mjs";

const CLAIM_LIMIT = 5;
const CLAIM_WINDOW_MS = 60 * 60 * 1000;

export async function handleClaim(request, env) {
  if (request.method !== "POST") return methodNotAllowed("POST");
  try {
    const db = requireDb(env);

    const rate = await hitRateLimit(db, await ipHash(request), Date.now(), {
      limit: CLAIM_LIMIT,
      windowMs: CLAIM_WINDOW_MS
    });
    if (!rate.allowed) {
      return json(
        { ok: false, error: { code: "rate_limited", message: "Too many claims from this address" } },
        429,
        { "retry-after": String(rate.retryAfterSeconds) }
      );
    }

    const body = await readJson(request);
    const network = String(body.network || "").trim().toLowerCase();
    const txHash = normalizeTxHash(network, body.txHash);
    const name = cleanText(body.name, NAME_MAX);
    const message = cleanText(body.message, CLAIM_MESSAGE_MAX);
    if (!name) throw new ClaimError("bad_name", "A display name is required");

    const claimKey = `crypto:${network}:${txHash}`;
    if (await isTransactionTaken(db, claimKey)) {
      throw new ClaimError("already_claimed", "This transaction was already claimed", 409);
    }

    const { channel, payments, occurredAt } = await verifyTransfer({ network, txHash, addresses: ADDRESSES });

    // the database decides who gets the transaction: two claims that were checked at the same
    // moment cannot both file rows for it
    if (!(await claimTransaction(db, claimKey))) {
      throw new ClaimError("already_claimed", "This transaction was already claimed", 409);
    }

    const filed = [];
    try {
      for (const payment of payments) {
        const { inserted } = await insertApproved(db, {
          source: "crypto",
          dedupeKey: `${claimKey}:${payment.asset}`,
          claimKey,
          name,
          message,
          amount: payment.amount,
          currency: payment.asset,
          channel,
          occurredAt
        });
        if (inserted) filed.push({ amount: payment.amount, currency: payment.asset });
      }
    } catch (error) {
      // nothing was filed, so the transaction goes back and the claim can be tried again
      await releaseTransaction(db, claimKey);
      throw error;
    }
    if (!filed.length) throw new ClaimError("already_claimed", "This transaction was already claimed", 409);

    return json({ ok: true, channel, payments: filed });
  } catch (error) {
    return errorResponse(error);
  }
}
