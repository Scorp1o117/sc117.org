// Ko-fi webhook: https://help.ko-fi.com/hc/en-us/articles/360004162298
//
// Ko-fi POSTs application/x-www-form-urlencoded with one field, `data`, holding a JSON string.
// The JSON carries the verification token from the Ko-fi webhooks page, which is the only thing
// that proves the push came from Ko-fi: it is compared with the KOFI_VERIFICATION_TOKEN secret
// and a push that does not match is dropped. A matching donation is listed at once (the owner
// chose not to review platform pushes); when is_public is false its message is left out.

import { ClaimError, UnavailableError } from "./errors.mjs";
import { errorResponse, json, methodNotAllowed } from "./http.mjs";
import { insertApproved, requireDb } from "./store.mjs";
import { cleanText, MESSAGE_MAX, NAME_MAX } from "./text.mjs";

// A tip or a membership payment is sponsorship; a shop order or a commission is not.
const ACCEPTED_TYPES = new Set(["Donation", "Subscription"]);

/** Compares two strings without leaking where they differ. */
export function timingSafeEqual(a, b) {
  const left = new TextEncoder().encode(String(a));
  const right = new TextEncoder().encode(String(b));
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) diff |= left[i] ^ right[i];
  return diff === 0;
}

/** The JSON Ko-fi sends, whether it arrives form-encoded or as JSON. */
export async function readKofiPayload(request) {
  const body = await request.text();
  const type = request.headers.get("content-type") || "";
  const raw = type.includes("application/json") ? body : new URLSearchParams(body).get("data");
  if (!raw) throw new ClaimError("bad_request", "No data field in the request");
  try {
    return JSON.parse(raw);
  } catch {
    throw new ClaimError("bad_request", "The data field is not JSON");
  }
}

/** The row a Ko-fi push becomes. Throws when the push carries no usable amount or id. */
export function kofiEntry(payload) {
  const id = String(payload.kofi_transaction_id || payload.message_id || "").trim();
  if (!id) throw new ClaimError("bad_request", "The push carries no transaction id");
  const amount = String(payload.amount ?? "").trim();
  if (!/^\d+(\.\d+)?$/.test(amount)) throw new ClaimError("bad_request", "The push carries no amount");
  const currency = String(payload.currency || "").trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) throw new ClaimError("bad_request", "The push carries no currency");
  const at = Date.parse(String(payload.timestamp || ""));
  return {
    source: "kofi",
    dedupeKey: `kofi:${id}`,
    name: cleanText(payload.from_name, NAME_MAX),
    message: cleanText(payload.message, MESSAGE_MAX),
    amount,
    currency,
    channel: "Ko-fi",
    occurredAt: Number.isFinite(at) ? at : Date.now()
  };
}

export async function handleKofiWebhook(request, env) {
  if (request.method !== "POST") return methodNotAllowed("POST");
  try {
    const token = env.KOFI_VERIFICATION_TOKEN;
    if (!token) throw new UnavailableError("KOFI_VERIFICATION_TOKEN is not configured");

    const payload = await readKofiPayload(request);
    if (!payload || !timingSafeEqual(payload.verification_token, token)) {
      return json({ ok: false, error: { code: "bad_token", message: "The verification token does not match" } }, 401);
    }
    if (!ACCEPTED_TYPES.has(payload.type)) return json({ ok: true, skipped: "not a donation" });

    // a private support is still listed by name and amount; Ko-fi only asks that its message is hidden
    const entry = kofiEntry(payload);
    if (payload.is_public !== true) entry.message = "";
    const { inserted } = await insertApproved(requireDb(env), entry);
    return json({ ok: true, inserted });
  } catch (error) {
    return errorResponse(error);
  }
}
