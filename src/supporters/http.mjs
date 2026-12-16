// Small helpers shared by the supporter endpoints.

import { ClaimError } from "./errors.mjs";

export function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...headers }
  });
}

export function methodNotAllowed(allow) {
  return json({ ok: false, error: { code: "method_not_allowed", message: `Use ${allow}` } }, 405, { allow });
}

/** Parses a JSON body of at most maxBytes. Anything else is the visitor's mistake, not ours. */
export async function readJson(request, maxBytes = 8192) {
  const body = await request.text();
  if (body.length > maxBytes) throw new ClaimError("too_large", "Request body is too large", 413);
  if (!body) throw new ClaimError("bad_request", "Request body is empty");
  try {
    const parsed = JSON.parse(body);
    if (!parsed || typeof parsed !== "object") throw new Error("not an object");
    return parsed;
  } catch {
    throw new ClaimError("bad_request", "Request body is not JSON");
  }
}

/** A short, stable hash of the visitor's address for the claim rate limit. The address itself
 *  is never stored. */
export async function ipHash(request) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ip));
  return Array.from(new Uint8Array(digest).slice(0, 16), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Turns an error into the JSON the page expects. */
export function errorResponse(error) {
  if (error instanceof ClaimError) {
    return json({ ok: false, error: { code: error.code, message: error.message } }, error.status);
  }
  if (error && error.name === "UnavailableError") {
    return json({ ok: false, error: { code: "unavailable", message: error.message } }, error.status || 503);
  }
  return json({ ok: false, error: { code: "server_error", message: "The server could not handle this" } }, 500);
}
