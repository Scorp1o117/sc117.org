import assert from "node:assert/strict";
import test from "node:test";

import {
  afdianApiSign,
  AFDIAN_PLATFORM_PUBLIC_KEY,
  afdianWebhookSignedString,
  md5Hex,
  verifyAfdianWebhookSign
} from "../src/supporters/afdian-sign.mjs";
import { afdianEntry, backfillAfdian, handleAfdianWebhook, TEST_ORDER } from "../src/supporters/afdian.mjs";
import { memoryD1 } from "./helpers/d1.mjs";
import { afdianFetch } from "./helpers/fetch.mjs";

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

test("a signed push is stored as a pending entry", async () => {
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
  assert.equal(stored[0].status, "pending");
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

test("an order for somebody else's page is refused", async () => {
  const key = await keyPair();
  const db = memoryD1();
  const env = { AFDIAN_USER_ID: "creator-1", AFDIAN_WEBHOOK_PUBLIC_KEY: key.pem, DB: db };
  const response = await handleAfdianWebhook(
    pushRequest(await signedOrder({ user_id: "someone-else" }, key)),
    env
  );
  assert.equal(response.status, 400);
  assert.equal((await db.prepare("SELECT * FROM supporters").all()).results.length, 0);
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
    assert.deepEqual(first, { pages: 1, seen: 3, inserted: 1 });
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
