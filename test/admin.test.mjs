import assert from "node:assert/strict";
import test from "node:test";

import { handleAdminApi, handleAdminPage, parseCryptoTransaction } from "../src/supporters/admin.mjs";
import { insertApproved, insertPending } from "../src/supporters/store.mjs";
import { localAdminAccess } from "./helpers/access.mjs";
import { memoryD1 } from "./helpers/d1.mjs";

const evmHash = "0x" + "a1".repeat(32);
const solanaHash = "5jQ9SArcNBSrtWvPHtJxGHQK8FYq4ruA3Zn35CYogNPCLTAxuYd5MX8Hq6oDd9vuXik7xbhbrb6ez1JJf9iaEQYD";
const bitcoinHash = "834109281c7ffd97d98de2e965f6622a330768b86da9b1d81e9d280f1204df57";
const networks = [
  ["ethereum", evmHash, "ETH", "https://etherscan.io/tx/"],
  ["base", evmHash, "USDC", "https://basescan.org/tx/"],
  ["arbitrum", evmHash, "USDT", "https://arbiscan.io/tx/"],
  ["bnb", evmHash, "BNB", "https://bscscan.com/tx/"],
  ["solana", solanaHash, "SOL", "https://solscan.io/tx/"],
  ["bitcoin", bitcoinHash, "BTC", "https://mempool.space/tx/"]
];

for (const [network, txHash, asset, explorer] of networks) {
  test(`a ${network} dedupe key yields its full hash and explorer URL`, () => {
    assert.deepEqual(parseCryptoTransaction(`crypto:${network}:${txHash}:${asset}`), {
      network, txHash, explorerUrl: explorer + txHash
    });
  });
}

test("transaction metadata normalizes hex hashes and preserves Solana case", () => {
  assert.equal(parseCryptoTransaction(`crypto:ethereum:${evmHash.slice(2).toUpperCase()}:USDC`).txHash, evmHash);
  assert.equal(parseCryptoTransaction(`crypto:bitcoin:${bitcoinHash.toUpperCase()}:BTC`).txHash, bitcoinHash);
  assert.equal(parseCryptoTransaction(`crypto:solana:${solanaHash}:USDC`).txHash, solanaHash);
});

test("unknown networks never produce transaction links", () => {
  for (const network of ["dogecoin", "constructor", "__proto__", "Ethereum", ""]) {
    assert.equal(parseCryptoTransaction(`crypto:${network}:${evmHash}:ETH`), null, network);
  }
});

test("malformed keys and unsafe hashes produce no transaction metadata", () => {
  const keys = [
    undefined, null, 123, {}, "", "kofi:123", `afdian:ethereum:${evmHash}:ETH`,
    `crypto:ethereum:${evmHash}`, `crypto:ethereum:${evmHash}:`,
    `crypto:ethereum::ETH`, `crypto:ethereum:${evmHash}:ETH:extra`,
    `crypto:ethereum:${evmHash}:ETH\n`, `crypto:ethereum:${evmHash}:<img>`,
    "crypto:ethereum:0x123:ETH", "crypto:ethereum:javascript=alert(1):ETH",
    'crypto:ethereum:\"><img src=x onerror=alert(1)>:ETH',
    `crypto:ethereum:${"g".repeat(64)}:ETH`,
    `crypto:solana:${evmHash}:SOL`, `crypto:solana:${"0".repeat(88)}:SOL`,
    `crypto:solana:${"A".repeat(85)}:SOL`, `crypto:solana:${"A".repeat(89)}:SOL`,
    `crypto:bitcoin:${evmHash}:BTC`, `crypto:bitcoin:${bitcoinHash}/evil:BTC`
  ];
  for (const key of keys) assert.equal(parseCryptoTransaction(key), null, String(key));
});

test("the review page and API still deny requests without Access", async () => {
  const env = { DB: memoryD1() };
  assert.equal((await handleAdminPage(new Request("https://sc117.org/support/admin"), env)).status, 403);
  assert.equal((await handleAdminApi(new Request("https://sc117.org/support/api/admin/entries"), env)).status, 403);
});

test("the authenticated review API enriches only valid crypto entries and retains status actions", async () => {
  const access = await localAdminAccess();
  const db = memoryD1();
  const env = { ...access.env, DB: db };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    assert.equal(String(url), `https://${env.CF_ACCESS_TEAM_DOMAIN}/cdn-cgi/access/certs`);
    return Response.json(access.certificates);
  };
  const request = (path, method = "GET") => new Request(`https://sc117.org/support${path}`, {
    method, headers: { "Cf-Access-Jwt-Assertion": access.assertion }
  });
  const entry = (source, dedupeKey, name) => ({
    source, dedupeKey, name, message: "thanks", amount: "1", currency: "ETH", channel: source, occurredAt: 1
  });
  try {
    for (const [network, hash, asset] of networks) {
      await insertApproved(db, entry("crypto", `crypto:${network}:${hash}:${asset}`, network));
    }
    await insertApproved(db, entry("crypto", `crypto:unknown:${evmHash}:ETH`, "unknown"));
    await insertApproved(db, entry("crypto", "crypto:ethereum:bad:ETH", "malformed"));
    await insertApproved(db, entry("kofi", "kofi:123", "Ko-fi"));
    await insertApproved(db, entry("afdian", "afdian:123", "爱发电"));
    await insertPending(db, entry("crypto", `crypto:ethereum:${"0x" + "b".repeat(64)}:ETH`, "older pending"));

    const page = await handleAdminPage(request("/admin"), env);
    assert.equal(page.status, 200);
    const html = await page.text();
    assert.ok(html.includes("链上已核对"));
    assert.ok(html.includes("navigator.clipboard.writeText(entry.txHash)"));
    assert.equal(html.includes("innerHTML"), false);

    const response = await handleAdminApi(request("/api/admin/entries?status=approved"), env);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    const body = await response.json();
    assert.equal(body.total, 10);
    for (const [network, txHash, , explorer] of networks) {
      const reviewed = body.entries.find((item) => item.display_name === network);
      assert.equal(reviewed.txHash, txHash);
      assert.equal(reviewed.explorerUrl, explorer + txHash);
    }
    for (const name of ["unknown", "malformed", "Ko-fi", "爱发电"]) {
      const reviewed = body.entries.find((item) => item.display_name === name);
      assert.equal(reviewed.txHash, undefined);
      assert.equal(reviewed.explorerUrl, undefined);
    }

    const id = body.entries.find((item) => item.display_name === "ethereum").id;
    assert.equal((await handleAdminApi(request(`/api/admin/entries/${id}/reject`, "POST"), env)).status, 200);
    const rejected = await handleAdminApi(request("/api/admin/entries?status=rejected"), env);
    assert.equal((await rejected.json()).entries[0].txHash, evmHash);
    assert.equal((await handleAdminApi(request(`/api/admin/entries/${id}/approve`, "POST"), env)).status, 200);

    const pending = await handleAdminApi(request("/api/admin/entries?status=pending"), env);
    const pendingBody = await pending.json();
    assert.equal(pendingBody.total, 1);
    assert.equal(pendingBody.entries[0].display_name, "older pending");
    assert.equal((await handleAdminApi(request(`/api/admin/entries/${id}`, "DELETE"), env)).status, 200);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
