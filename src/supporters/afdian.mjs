// 爱发电 (Afdian) orders: the webhook and the API backfill.
// https://guide.afdian.com/creator/developer
//
// A push is only stored after it is proven to come from Afdian: either the RSA signature it has
// carried since 2025-07-01 verifies against the platform public key, or — for an older push with
// no signature — Afdian's own API confirms the order exists. An unproven push is never stored.

import { afdianApiSign, AFDIAN_PLATFORM_PUBLIC_KEY, verifyAfdianWebhookSign } from "./afdian-sign.mjs";
import { UnavailableError } from "./errors.mjs";
import { json, methodNotAllowed, readJson } from "./http.mjs";
import { fillMissingName, insertApproved, requireDb } from "./store.mjs";
import { cleanText, MESSAGE_MAX, NAME_MAX } from "./text.mjs";

const API_BASE = "https://afdian.com";
/** The order number Afdian sends when the owner tests the webhook address. */
export const TEST_ORDER = "202106232138371083454010626";

function reply(ec, em = "") {
  return json({ ec, em }, ec === 200 ? 200 : ec);
}

/** One signed call to Afdian's open API. Returns the `data` object. */
export async function afdianQuery(env, path, params, fetchImpl = fetch) {
  const userId = env.AFDIAN_USER_ID;
  const token = env.AFDIAN_TOKEN;
  if (!userId || !token) throw new UnavailableError("AFDIAN_USER_ID and AFDIAN_TOKEN are not configured");
  const paramsJson = JSON.stringify(params);
  const ts = Math.floor(Date.now() / 1000);
  const query = new URLSearchParams({
    user_id: userId,
    params: paramsJson,
    ts: String(ts),
    sign: afdianApiSign(token, paramsJson, ts, userId)
  });
  const response = await fetchImpl(`${API_BASE}${path}?${query}`, {
    method: "POST",
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new UnavailableError(`Afdian answered ${response.status}`);
  const body = await response.json();
  if (Number(body.ec) !== 200) throw new UnavailableError(`Afdian refused the request: ${body.em || body.ec}`);
  return body.data || {};
}

export async function afdianOrder(env, outTradeNo, fetchImpl = fetch) {
  const data = await afdianQuery(env, "/api/open/query-order", { out_trade_no: outTradeNo }, fetchImpl);
  return (data.list || []).find((order) => order.out_trade_no === outTradeNo) || null;
}

/** Sponsor id -> display name, from the sponsor list. An order names its sponsor by
 *  user_private_id, so the map answers to that id as well as to the sponsor's own user_id. */
export async function afdianSponsorNames(env, { maxPages = 10, fetchImpl = fetch } = {}) {
  const names = new Map();
  for (let page = 1; page <= maxPages; page += 1) {
    const data = await afdianQuery(env, "/api/open/query-sponsor", { page }, fetchImpl);
    for (const item of data.list || []) {
      const user = item?.user;
      if (!user || typeof user.name !== "string" || !user.name) continue;
      for (const id of [user.user_id, user.user_private_id]) {
        if (typeof id === "string" && id && !names.has(id)) names.set(id, user.name);
      }
    }
    if (page >= Number(data.total_page || page)) break;
  }
  return names;
}

/** The name to show for an order: the sponsor list by the sponsor's user id, then by their private
 *  id, and only then the name the order carries. The order's user_name is not reliable: on the
 *  live API (2026-12-16) order 20261208202121499952543638415 from sponsor 99ce5a1e… carried
 *  another sponsor's name, while the sponsor list and the Afdian dashboard had the right one. */
export function afdianName(order, sponsorNames = new Map()) {
  const fromList = (id) => (typeof id === "string" && id ? sponsorNames.get(id) : "") || "";
  const listed = fromList(order.user_id) || fromList(order.user_private_id);
  if (listed) return listed;
  return typeof order.user_name === "string" ? order.user_name.trim() : "";
}

/** The row an Afdian order becomes, or null when nothing was actually paid (a redeem code). */
export function afdianEntry(order, sponsorName) {
  const id = String(order.out_trade_no || "").trim();
  const amount = String(order.total_amount ?? "").trim();
  if (!id || !/^\d+(\.\d+)?$/.test(amount) || Number(amount) <= 0) return null;
  const created = Number(order.create_time);
  return {
    source: "afdian",
    dedupeKey: `afdian:${id}`,
    name: cleanText(sponsorName || "", NAME_MAX),
    message: cleanText(order.remark, MESSAGE_MAX),
    amount,
    currency: "CNY",
    channel: "爱发电",
    occurredAt: Number.isFinite(created) && created > 0 ? created * 1000 : Date.now()
  };
}

export async function handleAfdianWebhook(request, env) {
  if (request.method !== "POST") return methodNotAllowed("POST");
  try {
    const body = await readJson(request);
    const order = body?.data?.order;
    if (!order || typeof order.out_trade_no !== "string" || !order.out_trade_no) {
      return reply(400, "no order in the push");
    }
    if (order.out_trade_no === TEST_ORDER) return reply(200);
    // order.user_id is the sponsor's id, not the creator's, so it is never compared with
    // AFDIAN_USER_ID: the push is proven by its signature or by the order being ours on the API

    const signed = typeof order.sign === "string" && order.sign !== "";
    if (signed && !(await verifyAfdianWebhookSign(order, env.AFDIAN_WEBHOOK_PUBLIC_KEY || AFDIAN_PLATFORM_PUBLIC_KEY))) {
      return reply(400, "sign verify failed");
    }

    const hasApi = Boolean(env.AFDIAN_USER_ID && env.AFDIAN_TOKEN);
    let full = order;
    let names = new Map();
    if (hasApi) {
      let found = null;
      let looked = false;
      try {
        found = await afdianOrder(env, order.out_trade_no);
        looked = true;
      } catch (error) {
        // an unsigned push is only proven by that lookup, so a failed lookup has to fail the push
        if (!signed) throw error;
      }
      // when the API answered, the order has to be one of ours, signed or not: a signed order
      // from another creator's page replayed here is refused (a missed push comes back in the
      // nightly backfill)
      if (!found && (looked || !signed)) return reply(400, "order not found");
      if (found) full = { ...order, ...found };
      try {
        names = await afdianSponsorNames(env, { maxPages: 5 });
      } catch {
        // the push is already proven; the order's own name is used and the owner reviews the entry
      }
    } else if (!signed) {
      return reply(400, "unsigned push and no API credentials to check it");
    }

    if (Number(order.status) !== 2) return reply(200);
    const entry = afdianEntry(full, afdianName(full, names));
    if (!entry) return reply(200);
    await insertApproved(requireDb(env), entry);
    return reply(200);
  } catch (error) {
    return reply(error?.status || 500, error?.message || "server error");
  }
}

/** Pulls orders Afdian already has (a missed push, or everything from before the webhook) and
 *  files the ones that were paid as pending entries. Orders already in the list are skipped, but
 *  an entry that went in without a name gets its name from here, whatever its status. */
export async function backfillAfdian(env, { maxPages = 20, fetchImpl = fetch } = {}) {
  const db = requireDb(env);
  const names = await afdianSponsorNames(env, { maxPages: 10, fetchImpl });
  const result = { pages: 0, seen: 0, inserted: 0, named: 0 };
  for (let page = 1; page <= maxPages; page += 1) {
    const data = await afdianQuery(env, "/api/open/query-order", { page }, fetchImpl);
    const list = data.list || [];
    result.pages += 1;
    if (!list.length) break;
    for (const order of list) {
      result.seen += 1;
      const entry = afdianEntry(order, afdianName(order, names));
      if (!entry) continue;
      if (entry.name && (await fillMissingName(db, entry.dedupeKey, entry.name))) result.named += 1;
      if (Number(order.status) !== 2) continue;
      const { inserted } = await insertApproved(db, entry);
      if (inserted) result.inserted += 1;
    }
    if (page >= Number(data.total_page || page)) break;
  }
  return result;
}
