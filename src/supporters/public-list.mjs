// GET /support/api/supporters — the public list: approved entries only, newest first, cached.
//
// Nothing about a pending or rejected entry leaves this endpoint, and the only fields it returns
// are the ones the page paints: the name the supporter gave, their message, the amount in its
// own currency, the channel and the date.

import { errorResponse, json, methodNotAllowed } from "./http.mjs";
import { listApproved, requireDb } from "./store.mjs";

const DEFAULT_LIMIT = 12;
const MAX_LIMIT = 50;
const TTL_SECONDS = 30;

function clamp(value, low, high, fallback) {
  const number = Number.parseInt(value, 10);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(high, Math.max(low, number));
}

function toPublic(row) {
  return {
    name: row.display_name,
    message: row.message,
    amount: row.amount,
    currency: row.currency,
    channel: row.channel,
    at: row.occurred_at
  };
}

export async function handlePublicList(request, env, ctx) {
  if (request.method !== "GET" && request.method !== "HEAD") return methodNotAllowed("GET");
  try {
    const url = new URL(request.url);
    const limit = clamp(url.searchParams.get("limit"), 1, MAX_LIMIT, DEFAULT_LIMIT);
    const offset = clamp(url.searchParams.get("offset"), 0, 100000, 0);

    // the Workers cache: a burst of visitors reads the list once
    const cache = typeof caches !== "undefined" && caches.default ? caches.default : null;
    const key = new Request(url.toString(), { method: "GET" });
    if (cache) {
      const hit = await cache.match(key);
      if (hit) return hit;
    }

    const { total, entries } = await listApproved(requireDb(env), { limit, offset });
    const response = json(
      { ok: true, total, limit, offset, entries: entries.map(toPublic) },
      200,
      { "cache-control": `public, max-age=${TTL_SECONDS}, s-maxage=${TTL_SECONDS}` }
    );
    if (cache) ctx?.waitUntil(cache.put(key, response.clone()));
    return response;
  } catch (error) {
    return errorResponse(error);
  }
}
