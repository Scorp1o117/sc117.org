import assert from "node:assert/strict";
import test from "node:test";

import { handleKofiWebhook, kofiEntry, timingSafeEqual } from "../src/supporters/kofi.mjs";
import { memoryD1 } from "./helpers/d1.mjs";

const TOKEN = "3f1c0f2a-0b0e-4c2a-9f6a-1f2b3c4d5e6f";

function push(overrides = {}, { form = true, token = TOKEN } = {}) {
  const payload = {
    verification_token: token,
    message_id: "3a1fac0c-f960-4506-a60e-824979a74e74",
    timestamp: "2026-07-05T14:22:31Z",
    type: "Donation",
    is_public: true,
    from_name: "Jo Example",
    message: "Great work!",
    amount: "5.00",
    currency: "USD",
    kofi_transaction_id: "00000000-1111-2222-3333-444444444444",
    ...overrides
  };
  const body = form ? new URLSearchParams({ data: JSON.stringify(payload) }) : JSON.stringify(payload);
  return new Request("https://sc117.org/support/api/webhook/kofi", {
    method: "POST",
    headers: { "content-type": form ? "application/x-www-form-urlencoded" : "application/json" },
    body
  });
}

async function rows(db) {
  return (await db.prepare("SELECT * FROM supporters").all()).results;
}

test("a push with the right verification token is listed at once, without review", async () => {
  const db = memoryD1();
  const response = await handleKofiWebhook(push(), { KOFI_VERIFICATION_TOKEN: TOKEN, DB: db });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, inserted: true });

  const stored = await rows(db);
  assert.equal(stored.length, 1);
  assert.equal(stored[0].source, "kofi");
  assert.equal(stored[0].dedupe_key, "kofi:00000000-1111-2222-3333-444444444444");
  assert.equal(stored[0].display_name, "Jo Example");
  assert.equal(stored[0].message, "Great work!");
  assert.equal(stored[0].amount, "5.00");
  assert.equal(stored[0].currency, "USD");
  assert.equal(stored[0].channel, "Ko-fi");
  assert.equal(stored[0].status, "approved");
  assert.equal(stored[0].occurred_at, Date.parse("2026-07-05T14:22:31Z"));
});

test("the same transaction pushed twice is stored once", async () => {
  const db = memoryD1();
  const env = { KOFI_VERIFICATION_TOKEN: TOKEN, DB: db };
  await handleKofiWebhook(push(), env);
  const second = await handleKofiWebhook(push({ message: "again" }), env);
  assert.deepEqual(await second.json(), { ok: true, inserted: false });
  assert.equal((await rows(db)).length, 1);
});

test("a wrong or missing token is refused", async () => {
  const db = memoryD1();
  const env = { KOFI_VERIFICATION_TOKEN: TOKEN, DB: db };
  const wrong = await handleKofiWebhook(push({}, { token: "not-the-token" }), env);
  assert.equal(wrong.status, 401);
  const none = await handleKofiWebhook(push({ verification_token: undefined }), env);
  assert.equal(none.status, 401);
  assert.equal((await rows(db)).length, 0);
});

test("without a configured token the endpoint answers 503 and stores nothing", async () => {
  const response = await handleKofiWebhook(push(), { DB: memoryD1() });
  assert.equal(response.status, 503);
});

test("a private donation is listed without its message, and a shop order is not listed", async () => {
  const db = memoryD1();
  const env = { KOFI_VERIFICATION_TOKEN: TOKEN, DB: db };
  const priv = await handleKofiWebhook(push({ is_public: false }), env);
  assert.deepEqual(await priv.json(), { ok: true, inserted: true });
  const shop = await handleKofiWebhook(push({ type: "Shop Order", kofi_transaction_id: "shop-1" }), env);
  assert.deepEqual(await shop.json(), { ok: true, skipped: "not a donation" });
  const stored = await rows(db);
  assert.equal(stored.length, 1);
  assert.equal(stored[0].display_name, "Jo Example");
  assert.equal(stored[0].message, "");
  assert.equal(stored[0].status, "approved");
});

test("the JSON body is read as well as the documented form field", async () => {
  const db = memoryD1();
  const response = await handleKofiWebhook(push({}, { form: false }), { KOFI_VERIFICATION_TOKEN: TOKEN, DB: db });
  assert.deepEqual(await response.json(), { ok: true, inserted: true });
});

test("a push with no amount is refused", async () => {
  const response = await handleKofiWebhook(push({ amount: "" }), { KOFI_VERIFICATION_TOKEN: TOKEN, DB: memoryD1() });
  assert.equal(response.status, 400);
});

test("what a supporter typed is cleaned before it is stored", async () => {
  const db = memoryD1();
  await handleKofiWebhook(
    push({ from_name: '<img src=x onerror="alert(1)">Ada', message: "<b>hi</b> <script>alert(1)</script>" }),
    { KOFI_VERIFICATION_TOKEN: TOKEN, DB: db }
  );
  const stored = (await rows(db))[0];
  assert.equal(stored.display_name, "Ada");
  assert.equal(stored.message, "hi alert(1)");
});

test("kofiEntry falls back to the message id and to now when the push is thin", () => {
  const entry = kofiEntry({
    message_id: "m-1",
    amount: "3",
    currency: "eur",
    from_name: "  Sam  ",
    timestamp: "not a date"
  });
  assert.equal(entry.dedupeKey, "kofi:m-1");
  assert.equal(entry.currency, "EUR");
  assert.equal(entry.name, "Sam");
  assert.ok(Math.abs(entry.occurredAt - Date.now()) < 5000);
});

test("the token comparison does not stop at the first difference", () => {
  assert.equal(timingSafeEqual("abcdef", "abcdef"), true);
  assert.equal(timingSafeEqual("abcdef", "abcdeg"), false);
  assert.equal(timingSafeEqual("abc", "abcdef"), false);
  assert.equal(timingSafeEqual(undefined, "abcdef"), false);
});

test("GET is not a webhook", async () => {
  const response = await handleKofiWebhook(new Request("https://sc117.org/support/api/webhook/kofi"), {
    KOFI_VERIFICATION_TOKEN: TOKEN,
    DB: memoryD1()
  });
  assert.equal(response.status, 405);
});
