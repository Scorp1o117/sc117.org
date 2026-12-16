import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  afdianApiSign,
  AFDIAN_PLATFORM_PUBLIC_KEY,
  afdianWebhookSignedString,
  md5Hex,
  verifyAfdianWebhookSign
} from "../src/supporters/afdian-sign.mjs";
import {
  afdianEntry,
  afdianName,
  afdianSponsorNames,
  backfillAfdian,
  handleAfdianWebhook,
  TEST_ORDER
} from "../src/supporters/afdian.mjs";
import { memoryD1 } from "./helpers/d1.mjs";
import { afdianFetch } from "./helpers/fetch.mjs";

const here = dirname(fileURLToPath(import.meta.url));
// an order and a sponsor list as Afdian's open API answers them
const live = JSON.parse(readFileSync(join(here, "fixtures", "afdian-live.json"), "utf8"));

// https://guide.afdian.com/creator/developer — the guide's own worked example
test("the API signature matches the example in Afdian's documentation", () => {
  const params = '{"a":333}';
  assert.equal(md5Hex(`123params${params}ts1624339905user_idabc`), "a4acc28b81598b7e5d84ebdc3e91710c");
  assert.equal(afdianApiSign("123", params, 1624339905, "abc"), "a4acc28b81598b7e5d84ebdc3e91710c");
});

test("md5 follows RFC 1321", () => {
  assert.equal(md5Hex(""), "d41d8cd98f00b204e9800998ecf8427e");
  assert.equal(md5Hex("abc"), "900150983cd24fb0d6963f7d28e17f72");
  assert.equal(md5Hex("The quick brown fox jumps over the lazy dog"), "9e107d9d372bb6826bd81d3542a419d6");
  assert.equal(md5Hex("a".repeat(1000)), "cabe45dcc9ae5b66ba86600cca6b8ba8");
});

async function keyPair() {
  const { publicKey, privateKey } = await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"]
  );
  const spki = Buffer.from(await crypto.subtle.exportKey("spki", publicKey)).toString("base64");
  const pem = `-----BEGIN PUBLIC KEY-----\n${spki.replace(/(.{64})/g, "$1\n")}\n-----END PUBLIC KEY-----`;
  return { privateKey, pem };
}

function order(overrides = {}) {
  return {
    out_trade_no: "202607051422310000000000001",
    user_id: "creator-1",
    user_private_id: "sponsor-1",
    plan_id: "plan-1",
    month: 1,
    total_amount: "20.00",
    show_amount: "20.00",
    status: 2,
    remark: "加油",
    product_type: 0,
    ...overrides
  };
}

async function signedOrder(overrides = {}, key) {
  const base = order(overrides);
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key.privateKey,
    new TextEncoder().encode(afdianWebhookSignedString(base))
  );
  return { ...base, sign: Buffer.from(signature).toString("base64") };
}

function pushRequest(orderPayload) {
  return new Request("https://sc117.org/support/api/webhook/afdian", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ec: 200, em: "ok", data: { type: "order", order: orderPayload } })
  });
}

test("a webhook signature over out_trade_no + user_id + plan_id + total_amount verifies", async () => {
  const key = await keyPair();
  const signed = await signedOrder({}, key);
  assert.equal(await verifyAfdianWebhookSign(signed, key.pem), true);
  assert.equal(await verifyAfdianWebhookSign({ ...signed, total_amount: "999.00" }, key.pem), false);
  assert.equal(await verifyAfdianWebhookSign({ ...signed, out_trade_no: "other" }, key.pem), false);
  assert.equal(await verifyAfdianWebhookSign({ ...signed, sign: "not base64 !!" }, key.pem), false);
  assert.equal(await verifyAfdianWebhookSign({ ...signed, sign: "" }, key.pem), false);
  assert.equal(await verifyAfdianWebhookSign(order(), key.pem), false);
});

test("the platform public key in the source is a usable RSA key", async () => {
  const key = await crypto.subtle.importKey(
    "spki",
    Buffer.from(AFDIAN_PLATFORM_PUBLIC_KEY.replace(/-----[A-Z ]+-----/g, "").replace(/\s+/g, ""), "base64"),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"]
  );
  assert.equal(key.type, "public");
  assert.equal(key.algorithm.name, "RSASSA-PKCS1-v1_5");
});

test("a signed push is listed at once, without review", async () => {
  const key = await keyPair();
  const db = memoryD1();
  const env = { AFDIAN_USER_ID: "creator-1", AFDIAN_WEBHOOK_PUBLIC_KEY: key.pem, DB: db };
  const response = await handleAfdianWebhook(pushRequest(await signedOrder({}, key)), env);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ec: 200, em: "" });

  const stored = (await db.prepare("SELECT * FROM supporters").all()).results;
  assert.equal(stored.length, 1);
  assert.equal(stored[0].source, "afdian");
  assert.equal(stored[0].dedupe_key, "afdian:202607051422310000000000001");
  assert.equal(stored[0].amount, "20.00");
  assert.equal(stored[0].currency, "CNY");
  assert.equal(stored[0].channel, "爱发电");
  assert.equal(stored[0].message, "加油");
  assert.equal(stored[0].status, "approved");
});

test("a push whose signature does not verify is refused and nothing is stored", async () => {
  const key = await keyPair();
  const other = await keyPair();
  const db = memoryD1();
  const env = { AFDIAN_USER_ID: "creator-1", AFDIAN_WEBHOOK_PUBLIC_KEY: key.pem, DB: db };
  const forged = await signedOrder({}, other);
  const response = await handleAfdianWebhook(pushRequest(forged), env);
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { ec: 400, em: "sign verify failed" });
  assert.equal((await db.prepare("SELECT * FROM supporters").all()).results.length, 0);
});

test("a push whose user_id is the sponsor's, not the creator's, is filed when the API finds the order", async () => {
  const key = await keyPair();
  const db = memoryD1();
  const env = { AFDIAN_USER_ID: "creator-1", AFDIAN_TOKEN: "secret", AFDIAN_WEBHOOK_PUBLIC_KEY: key.pem, DB: db };
  assert.notEqual(live.order.user_id, env.AFDIAN_USER_ID);
  const pages = {
    [`/api/open/query-order:${live.order.out_trade_no}`]: { list: [live.order] },
    "/api/open/query-sponsor:1": { list: live.sponsors, total_page: 1 }
  };
  const realFetch = globalThis.fetch;
  globalThis.fetch = afdianFetch(pages);
  try {
    const response = await handleAfdianWebhook(pushRequest(await signedOrder({ ...live.order }, key)), env);
    assert.equal(response.status, 200);
  } finally {
    globalThis.fetch = realFetch;
  }
  const stored = (await db.prepare("SELECT * FROM supporters").all()).results;
  assert.equal(stored.length, 1);
  assert.equal(stored[0].display_name, "Ada");
  assert.equal(stored[0].status, "approved");
});

test("an unsigned push for an order the API does not have is refused and nothing is stored", async () => {
  const db = memoryD1();
  const env = { AFDIAN_USER_ID: "creator-1", AFDIAN_TOKEN: "secret", DB: db };
  const realFetch = globalThis.fetch;
  globalThis.fetch = afdianFetch({ [`/api/open/query-order:${live.order.out_trade_no}`]: { list: [] } });
  try {
    const response = await handleAfdianWebhook(pushRequest({ ...live.order }), env);
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { ec: 400, em: "order not found" });
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.equal((await db.prepare("SELECT * FROM supporters").all()).results.length, 0);
});

test("a signed push for an order the API does not have is refused (another creator's order replayed)", async () => {
  const key = await keyPair();
  const db = memoryD1();
  const env = { AFDIAN_USER_ID: "creator-1", AFDIAN_TOKEN: "secret", AFDIAN_WEBHOOK_PUBLIC_KEY: key.pem, DB: db };
  const signed = await signedOrder({}, key);
  const realFetch = globalThis.fetch;
  globalThis.fetch = afdianFetch({ [`/api/open/query-order:${signed.out_trade_no}`]: { list: [] } });
  try {
    const response = await handleAfdianWebhook(pushRequest(signed), env);
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { ec: 400, em: "order not found" });
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.equal((await db.prepare("SELECT * FROM supporters").all()).results.length, 0);
});

test("a signed push is still stored when the API cannot be reached", async () => {
  const key = await keyPair();
  const db = memoryD1();
  const env = { AFDIAN_USER_ID: "creator-1", AFDIAN_TOKEN: "secret", AFDIAN_WEBHOOK_PUBLIC_KEY: key.pem, DB: db };
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("network down"); };
  try {
    const response = await handleAfdianWebhook(pushRequest(await signedOrder({}, key)), env);
    assert.equal(response.status, 200);
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.equal((await db.prepare("SELECT * FROM supporters").all()).results.length, 1);
});

test("Afdian's own test order is acknowledged and never stored", async () => {
  const db = memoryD1();
  const response = await handleAfdianWebhook(pushRequest(order({ out_trade_no: TEST_ORDER })), { DB: db });
  assert.equal(response.status, 200);
  assert.equal((await db.prepare("SELECT * FROM supporters").all()).results.length, 0);
});

test("an unsigned push is refused when there is nothing to check it against", async () => {
  const db = memoryD1();
  const response = await handleAfdianWebhook(pushRequest(order()), { DB: db });
  assert.equal(response.status, 400);
  assert.equal((await db.prepare("SELECT * FROM supporters").all()).results.length, 0);
});

test("afdianEntry skips an order nothing was paid for", () => {
  assert.equal(afdianEntry(order({ total_amount: "0.00" }), "Ada"), null);
  assert.equal(afdianEntry(order({ total_amount: "" }), "Ada"), null);
  const entry = afdianEntry(order({ create_time: 1700000000, remark: "<b>hi</b>" }), "Ada");
  assert.equal(entry.name, "Ada");
  assert.equal(entry.message, "hi");
  assert.equal(entry.occurredAt, 1700000000 * 1000);
});

test("the backfill files paid orders once and leaves the rest alone", async () => {
  const db = memoryD1();
  const env = { AFDIAN_USER_ID: "creator-1", AFDIAN_TOKEN: "secret", DB: db };
  const pages = {
    "/api/open/query-sponsor:1": {
      list: [{ user: { user_id: "sponsor-1", name: "Ada" } }],
      total_page: 1
    },
    "/api/open/query-order:1": {
      list: [
        order({ out_trade_no: "o-1", create_time: 1700000000 }),
        order({ out_trade_no: "o-2", total_amount: "0.00" }),
        order({ out_trade_no: "o-3", status: 1 })
      ],
      total_page: 1
    }
  };
  const realFetch = globalThis.fetch;
  globalThis.fetch = afdianFetch(pages);
  try {
    const first = await backfillAfdian(env);
    assert.deepEqual(first, { pages: 1, seen: 3, inserted: 1, named: 0 });
    const stored = (await db.prepare("SELECT * FROM supporters").all()).results;
    assert.equal(stored.length, 1);
    assert.equal(stored[0].display_name, "Ada");
    assert.equal(stored[0].amount, "20.00");

    const second = await backfillAfdian(env);
    assert.equal(second.inserted, 0);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("the sponsor map answers to the private id an order names and to the sponsor's own id", async () => {
  const env = { AFDIAN_USER_ID: "creator-1", AFDIAN_TOKEN: "secret" };
  const names = await afdianSponsorNames(env, {
    fetchImpl: afdianFetch({ "/api/open/query-sponsor:1": { list: live.sponsors, total_page: 1 } })
  });
  assert.equal(names.get("sponsor-private-1"), "Ada");
  assert.equal(names.get("sponsor-user-1"), "Ada");
  assert.equal(names.get("sponsor-user-2"), "Grace");
});

test("the sponsor list wins over the name an order carries, which is only a fallback", () => {
  // live 2026-12-16: an order carried another sponsor's user_name; the sponsor list had the right one
  const names = new Map([["sponsor-private-1", "Grace"]]);
  assert.equal(afdianName(live.order, names), "Grace");
  assert.equal(afdianName(live.order, new Map()), "Ada");
  assert.equal(afdianName({ ...live.order, user_name: "   " }, new Map()), "");
});

test("an order without a name is looked up by private id, then by user id", () => {
  const names = new Map([
    ["sponsor-private-1", "Ada"],
    ["sponsor-user-2", "Grace"]
  ]);
  const unnamed = { ...live.order, user_name: "" };
  assert.equal(afdianName(unnamed, names), "Ada");
  assert.equal(afdianName({ ...unnamed, user_private_id: "somebody-else" }, names), "");
  assert.equal(afdianName({ ...unnamed, user_private_id: "somebody-else", user_id: "sponsor-user-2" }, names), "Grace");
  assert.equal(afdianName(unnamed), "");
});

test("the remark is the message of the entry", () => {
  const entry = afdianEntry(live.order, afdianName(live.order));
  assert.equal(entry.name, "Ada");
  assert.equal(entry.message, "加油");
  assert.equal(entry.dedupeKey, `afdian:${live.order.out_trade_no}`);
  assert.equal(entry.occurredAt, live.order.create_time * 1000);
});

test("the backfill files an order under the sponsor list's name, not the one the order carries", async () => {
  const db = memoryD1();
  const env = { AFDIAN_USER_ID: "creator-1", AFDIAN_TOKEN: "secret", DB: db };
  const pages = {
    "/api/open/query-sponsor:1": {
      list: [{ user: { user_id: "sponsor-user-1", name: "Somebody else", user_private_id: "sponsor-private-1" } }],
      total_page: 1
    },
    "/api/open/query-order:1": { list: [live.order], total_page: 1 }
  };
  const result = await backfillAfdian(env, { fetchImpl: afdianFetch(pages) });
  assert.deepEqual(result, { pages: 1, seen: 1, inserted: 1, named: 0 });
  const stored = (await db.prepare("SELECT * FROM supporters").all()).results;
  assert.equal(stored.length, 1);
  assert.equal(stored[0].display_name, "Somebody else");
  assert.equal(stored[0].message, "加油");
});

test("the backfill names entries that were filed without a name, whatever their status", async () => {
  const db = memoryD1();
  const env = { AFDIAN_USER_ID: "creator-1", AFDIAN_TOKEN: "secret", DB: db };
  const filed = (outTradeNo, name, status) =>
    db
      .prepare(
        `INSERT INTO supporters (source, dedupe_key, display_name, message, amount, currency, channel, occurred_at, status, created_at)
         VALUES ('afdian', ?, ?, '加油', '20.00', 'CNY', '爱发电', 1, ?, 1)`
      )
      .bind(`afdian:${outTradeNo}`, name, status)
      .run();
  await filed("202607051422310000000000001", "", "pending");
  await filed("202607051422310000000000002", "", "approved");
  await filed("202607051422310000000000003", "", "rejected");
  await filed("202607051422310000000000004", "Grace", "approved");
  await filed("202607051422310000000000005", "Wrong name", "pending");

  const orders = [
    { ...live.order, out_trade_no: "202607051422310000000000001" },
    { ...live.order, out_trade_no: "202607051422310000000000002" },
    { ...live.order, out_trade_no: "202607051422310000000000003" },
    // this one would be Ada as well, but it is approved under a name and is left alone
    { ...live.order, out_trade_no: "202607051422310000000000004", user_name: "" },
    // a pending entry follows the source
    { ...live.order, out_trade_no: "202607051422310000000000005" }
  ];
  const pages = {
    "/api/open/query-sponsor:1": { list: live.sponsors, total_page: 1 },
    "/api/open/query-order:1": { list: orders, total_page: 1 }
  };
  const result = await backfillAfdian(env, { fetchImpl: afdianFetch(pages) });
  assert.deepEqual(result, { pages: 1, seen: 5, inserted: 0, named: 4 });

  const stored = (await db.prepare("SELECT dedupe_key, display_name, status FROM supporters ORDER BY id").all())
    .results.map((row) => ({ ...row }));
  assert.deepEqual(stored, [
    { dedupe_key: "afdian:202607051422310000000000001", display_name: "Ada", status: "pending" },
    { dedupe_key: "afdian:202607051422310000000000002", display_name: "Ada", status: "approved" },
    { dedupe_key: "afdian:202607051422310000000000003", display_name: "Ada", status: "rejected" },
    { dedupe_key: "afdian:202607051422310000000000004", display_name: "Grace", status: "approved" },
    { dedupe_key: "afdian:202607051422310000000000005", display_name: "Ada", status: "pending" }
  ]);
});

test("a signed push is stored under the name the order carries", async () => {
  const key = await keyPair();
  const db = memoryD1();
  const env = { AFDIAN_USER_ID: "creator-1", AFDIAN_WEBHOOK_PUBLIC_KEY: key.pem, DB: db };
  const response = await handleAfdianWebhook(pushRequest(await signedOrder({ ...live.order }, key)), env);
  assert.equal(response.status, 200);
  const stored = (await db.prepare("SELECT * FROM supporters").all()).results;
  assert.equal(stored.length, 1);
  assert.equal(stored[0].display_name, "Ada");
  assert.equal(stored[0].message, "加油");
});

test("a push whose order carries no name is named from the sponsor list", async () => {
  const key = await keyPair();
  const db = memoryD1();
  const env = { AFDIAN_USER_ID: "creator-1", AFDIAN_TOKEN: "secret", AFDIAN_WEBHOOK_PUBLIC_KEY: key.pem, DB: db };
  const unnamed = { ...live.order, user_name: "" };
  const pages = {
    [`/api/open/query-order:${live.order.out_trade_no}`]: { list: [unnamed] },
    "/api/open/query-sponsor:1": { list: live.sponsors, total_page: 1 }
  };
  const realFetch = globalThis.fetch;
  globalThis.fetch = afdianFetch(pages);
  try {
    const response = await handleAfdianWebhook(pushRequest(await signedOrder(unnamed, key)), env);
    assert.equal(response.status, 200);
  } finally {
    globalThis.fetch = realFetch;
  }
  const stored = (await db.prepare("SELECT * FROM supporters").all()).results;
  assert.equal(stored.length, 1);
  assert.equal(stored[0].display_name, "Ada");
});
