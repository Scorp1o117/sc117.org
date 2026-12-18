import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { ADDRESSES } from "../src/supporters/addresses.mjs";
import { handleClaim } from "../src/supporters/claim.mjs";
import { handlePublicList } from "../src/supporters/public-list.mjs";
import { setStatus } from "../src/supporters/store.mjs";
import { memoryD1 } from "./helpers/d1.mjs";
import { replayFetch } from "./helpers/fetch.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const native = JSON.parse(readFileSync(join(here, "fixtures", "evm-native.json"), "utf8"));
const usdc = JSON.parse(readFileSync(join(here, "fixtures", "evm-usdc.json"), "utf8"));

const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const USDC = "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48";

// the recorded transactions, rewritten so that they pay the site's own address
const ethToUs = { tx: { ...native.tx, to: ADDRESSES.evm }, receipt: native.receipt };
const usdcLog = usdc.receipt.logs.find(
  (log) => log.address.toLowerCase() === USDC && log.topics[0] === TRANSFER && BigInt(log.data) === 100000000000n
);
const usdcToUs = {
  tx: usdc.tx,
  receipt: {
    ...usdc.receipt,
    logs: [{ ...usdcLog, topics: [usdcLog.topics[0], usdcLog.topics[1], "0x" + ADDRESSES.evm.slice(2).padStart(64, "0")] }]
  }
};

function claim(body, ip = "203.0.113.7") {
  return new Request("https://sc117.org/support/api/claim", {
    method: "POST",
    headers: { "content-type": "application/json", "CF-Connecting-IP": ip },
    body: JSON.stringify(body)
  });
}

async function withFetch(fetchImpl, run) {
  const real = globalThis.fetch;
  globalThis.fetch = fetchImpl;
  try {
    return await run();
  } finally {
    globalThis.fetch = real;
  }
}

test("a verified claim is public at once with the amount the chain reports", async () => {
  const db = memoryD1();
  const env = { DB: db };
  const response = await withFetch(replayFetch({ evm: ethToUs }), () =>
    handleClaim(claim({ network: "ethereum", txHash: native.txHash, name: "Ada", message: "thanks!" }), env)
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    ok: true,
    channel: "Ethereum",
    payments: [{ amount: "0.10199", currency: "ETH" }]
  });

  const stored = (await db.prepare("SELECT * FROM supporters").all()).results;
  assert.equal(stored.length, 1);
  assert.equal(stored[0].source, "crypto");
  assert.equal(stored[0].dedupe_key, `crypto:ethereum:${native.txHash.toLowerCase()}:ETH`);
  assert.equal(stored[0].display_name, "Ada");
  assert.equal(stored[0].amount, "0.10199");
  assert.equal(stored[0].currency, "ETH");
  assert.equal(stored[0].channel, "Ethereum");
  assert.equal(stored[0].status, "approved");
  assert.ok(stored[0].reviewed_at > 0);
});

test("the same transaction cannot be claimed twice", async () => {
  const db = memoryD1();
  const env = { DB: db };
  const body = { network: "ethereum", txHash: native.txHash, name: "Ada" };
  await withFetch(replayFetch({ evm: ethToUs }), () => handleClaim(claim(body), env));
  const second = await withFetch(replayFetch({ evm: ethToUs }), () =>
    handleClaim(claim({ ...body, name: "Someone else" }), env)
  );
  assert.equal(second.status, 409);
  assert.equal((await second.json()).error.code, "already_claimed");
  assert.equal((await db.prepare("SELECT * FROM supporters").all()).results.length, 1);
});

test("the same transaction in another letter case, or without the 0x, is the same claim", async () => {
  const db = memoryD1();
  const env = { DB: db };
  await withFetch(replayFetch({ evm: ethToUs }), () =>
    handleClaim(claim({ network: "ethereum", txHash: native.txHash, name: "Ada" }), env)
  );

  const pasted = [
    native.txHash.toUpperCase().replace("0X", "0x"),
    native.txHash.slice(2),
    native.txHash.slice(2).toUpperCase(),
    `  ${native.txHash}  `
  ];
  for (const txHash of pasted) {
    const again = await withFetch(replayFetch({ evm: ethToUs }), () =>
      handleClaim(claim({ network: "ethereum", txHash, name: "Someone else" }), env)
    );
    assert.equal(again.status, 409, `pasted as ${txHash}`);
    assert.equal((await again.json()).error.code, "already_claimed");
  }
  assert.equal((await db.prepare("SELECT * FROM supporters").all()).results.length, 1);
});

test("a hash pasted without the 0x is filed under the one key", async () => {
  const db = memoryD1();
  const response = await withFetch(replayFetch({ evm: ethToUs }), () =>
    handleClaim(claim({ network: "ethereum", txHash: native.txHash.slice(2).toUpperCase(), name: "Ada" }), { DB: db })
  );
  assert.equal(response.status, 200);
  const stored = (await db.prepare("SELECT dedupe_key, claim_key FROM supporters").all()).results[0];
  assert.equal(stored.dedupe_key, `crypto:ethereum:${native.txHash.toLowerCase()}:ETH`);
  assert.equal(stored.claim_key, `crypto:ethereum:${native.txHash.toLowerCase()}`);
});

test("two claims of one transaction at the same moment file one entry", async () => {
  const db = memoryD1();
  const env = { DB: db };
  const responses = await withFetch(replayFetch({ evm: ethToUs }), () =>
    Promise.all([
      handleClaim(claim({ network: "ethereum", txHash: native.txHash, name: "Ada" }, "203.0.113.1"), env),
      handleClaim(claim({ network: "ethereum", txHash: native.txHash, name: "Bob" }, "203.0.113.2"), env)
    ])
  );
  assert.deepEqual(
    responses.map((response) => response.status).sort(),
    [200, 409]
  );
  assert.equal((await db.prepare("SELECT * FROM supporters").all()).results.length, 1);
  assert.equal((await db.prepare("SELECT * FROM crypto_claims").all()).results.length, 1);
});

test("a transaction that is already in the list cannot be claimed", async () => {
  const db = memoryD1();
  const claimKey = `crypto:ethereum:${native.txHash.toLowerCase()}`;
  // a row filed for this transaction by some other path (an import, a webhook)
  await db
    .prepare(
      `INSERT INTO supporters (source, dedupe_key, claim_key, display_name, message, amount, currency, channel, occurred_at, status, created_at)
       VALUES ('crypto', ?, ?, 'Ada', '', '0.10199', 'ETH', 'Ethereum', 1, 'approved', 1)`
    )
    .bind(`${claimKey}:ETH`, claimKey)
    .run();

  // the chain is never asked: the row is enough to refuse
  const response = await handleClaim(claim({ network: "ethereum", txHash: native.txHash, name: "Bob" }), { DB: db });
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error.code, "already_claimed");
  assert.equal((await db.prepare("SELECT * FROM supporters").all()).results.length, 1);
});

test("a claim the chain refuses does not use up the transaction", async () => {
  const db = memoryD1();
  const env = { DB: db };
  const tooEarly = await withFetch(replayFetch({ evm: { tx: native.tx, receipt: null } }), () =>
    handleClaim(claim({ network: "ethereum", txHash: native.txHash, name: "Ada" }), env)
  );
  assert.equal((await tooEarly.json()).error.code, "tx_pending");
  assert.equal((await db.prepare("SELECT * FROM crypto_claims").all()).results.length, 0);

  const later = await withFetch(replayFetch({ evm: ethToUs }), () =>
    handleClaim(claim({ network: "ethereum", txHash: native.txHash, name: "Ada" }), env)
  );
  assert.equal(later.status, 200);
});

test("when the rows cannot be filed the transaction goes back, so the claim can be retried", async () => {
  const db = memoryD1();
  const flaky = {
    prepare(sql) {
      const inner = db.prepare(sql);
      if (!sql.includes("INSERT INTO supporters")) return inner;
      return {
        bind: (...values) => ({
          all: () => inner.bind(...values).all(),
          first: () => inner.bind(...values).first(),
          run: async () => {
            throw new Error("D1 write failed");
          }
        })
      };
    }
  };

  const body = { network: "ethereum", txHash: native.txHash, name: "Ada" };
  const failed = await withFetch(replayFetch({ evm: ethToUs }), () => handleClaim(claim(body), { DB: flaky }));
  assert.equal(failed.status, 500);
  assert.equal((await db.prepare("SELECT * FROM crypto_claims").all()).results.length, 0);

  const retry = await withFetch(replayFetch({ evm: ethToUs }), () => handleClaim(claim(body), { DB: db }));
  assert.equal(retry.status, 200);
});

test("a Solana signature is case-sensitive, so another case is another transaction", async () => {
  const db = memoryD1();
  const env = { DB: db };
  const signature = "A".repeat(40) + "a".repeat(47);
  await db
    .prepare(
      `INSERT INTO supporters (source, dedupe_key, claim_key, display_name, message, amount, currency, channel, occurred_at, status, created_at)
       VALUES ('crypto', ?, ?, 'Ada', '', '25', 'USDC', 'Solana', 1, 'pending', 1)`
    )
    .bind(`crypto:solana:${signature}:USDC`, `crypto:solana:${signature}`)
    .run();

  const same = await handleClaim(claim({ network: "solana", txHash: signature, name: "Bob" }), env);
  assert.equal((await same.json()).error.code, "already_claimed");

  // the lowercased signature is a different key, so it is looked up on chain instead
  const other = await withFetch(replayFetch({}), () =>
    handleClaim(claim({ network: "solana", txHash: signature.toLowerCase(), name: "Bob" }), env)
  );
  assert.equal((await other.json()).error.code, "tx_not_found");
});

test("a USDC claim records the token amount, not the transaction's own value", async () => {
  const db = memoryD1();
  const response = await withFetch(replayFetch({ evm: usdcToUs }), () =>
    handleClaim(claim({ network: "ethereum", txHash: usdc.txHash, name: "Ada" }), { DB: db })
  );
  assert.deepEqual((await response.json()).payments, [{ amount: "100000", currency: "USDC" }]);
  const stored = (await db.prepare("SELECT * FROM supporters").all()).results[0];
  assert.equal(stored.currency, "USDC");
  assert.equal(stored.amount, "100000");
});

test("a transaction that paid somebody else is refused", async () => {
  const db = memoryD1();
  const response = await withFetch(replayFetch({ evm: native }), () =>
    handleClaim(claim({ network: "ethereum", txHash: native.txHash, name: "Ada" }), { DB: db })
  );
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error.code, "not_ours");
  assert.equal((await db.prepare("SELECT * FROM supporters").all()).results.length, 0);
});

test("a chain that cannot be reached is an error, never a filed claim", async () => {
  const db = memoryD1();
  const response = await withFetch(replayFetch({ broken: true }), () =>
    handleClaim(claim({ network: "ethereum", txHash: native.txHash, name: "Ada" }), { DB: db })
  );
  assert.equal(response.status, 503);
  assert.equal((await db.prepare("SELECT * FROM supporters").all()).results.length, 0);
});

test("a claim needs a name, a known network and a hash of the right shape", async () => {
  const db = memoryD1();
  const env = { DB: db };
  const cases = [
    [{ network: "ethereum", txHash: native.txHash, name: "  " }, "bad_name"],
    [{ network: "dogecoin", txHash: native.txHash, name: "Ada" }, "bad_network"],
    [{ network: "ethereum", txHash: "0x123", name: "Ada" }, "bad_tx_hash"],
    [{ network: "solana", txHash: native.txHash, name: "Ada" }, "bad_tx_hash"]
  ];
  for (const [body, code] of cases) {
    const response = await handleClaim(claim(body), env);
    assert.equal((await response.json()).error.code, code, JSON.stringify(body));
  }
  assert.equal((await db.prepare("SELECT * FROM supporters").all()).results.length, 0);
});

test("what the claimant typed is cleaned before it is stored", async () => {
  const db = memoryD1();
  await withFetch(replayFetch({ evm: ethToUs }), () =>
    handleClaim(
      claim({
        network: "ethereum",
        txHash: native.txHash,
        name: '<img src=x onerror="alert(1)">Ada',
        message: "<script>alert(1)</script>谢谢"
      }),
      { DB: db }
    )
  );
  const stored = (await db.prepare("SELECT * FROM supporters").all()).results[0];
  assert.equal(stored.display_name, "Ada");
  assert.equal(stored.message, "alert(1)谢谢");
});

test("claims from one address are rate limited", async () => {
  const db = memoryD1();
  const env = { DB: db };
  // a hash that is refused before any chain call, so the count is about attempts
  const body = { network: "ethereum", txHash: "0x123", name: "Ada" };
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const response = await handleClaim(claim(body, "198.51.100.9"), env);
    assert.equal(response.status, 400, `attempt ${attempt} should reach the handler`);
  }
  const limited = await handleClaim(claim(body, "198.51.100.9"), env);
  assert.equal(limited.status, 429);
  assert.equal((await limited.json()).error.code, "rate_limited");
  assert.ok(Number(limited.headers.get("retry-after")) > 0);

  // a different address still gets through
  const other = await handleClaim(claim(body, "198.51.100.10"), env);
  assert.equal(other.status, 400);
});

test("a verified claim appears in the public list without manual approval", async () => {
  const db = memoryD1();
  const env = { DB: db };
  await withFetch(replayFetch({ evm: ethToUs }), () =>
    handleClaim(claim({ network: "ethereum", txHash: native.txHash, name: "Ada", message: "thanks!" }), env)
  );

  const after = await handlePublicList(new Request("https://sc117.org/support/api/supporters"), env);
  const afterBody = await after.json();
  assert.equal(afterBody.total, 1);
  assert.deepEqual(afterBody.entries, [
    {
      name: "Ada",
      message: "thanks!",
      amount: "0.10199",
      currency: "ETH",
      channel: "Ethereum",
      at: Number(BigInt(native.tx.blockTimestamp)) * 1000
    }
  ]);
  assert.ok(after.headers.get("cache-control").includes("max-age"));
});

test("an automatically public claim can be hidden and restored by the owner", async () => {
  const db = memoryD1();
  const env = { DB: db };
  const body = { network: "ethereum", txHash: native.txHash, name: "Ada" };
  await withFetch(replayFetch({ evm: ethToUs }), () => handleClaim(claim(body), env));
  const id = (await db.prepare("SELECT id FROM supporters").all()).results[0].id;

  assert.equal(await setStatus(db, id, "rejected"), true);
  const hidden = await handlePublicList(new Request("https://sc117.org/support/api/supporters"), env);
  assert.deepEqual((await hidden.json()).entries, []);
  const again = await handleClaim(claim(body), env);
  assert.equal(again.status, 409);

  assert.equal(await setStatus(db, id, "approved"), true);
  const restored = await handlePublicList(new Request("https://sc117.org/support/api/supporters"), env);
  assert.equal((await restored.json()).total, 1);
});

test("older pending claims remain hidden until approved", async () => {
  const db = memoryD1();
  await db.prepare(
    `INSERT INTO supporters (source, dedupe_key, display_name, message, amount, currency, channel, occurred_at, status, created_at)
     VALUES ('crypto', ?, 'Ada', '', '1', 'ETH', 'Ethereum', 1, 'pending', 1)`
  ).bind(`crypto:ethereum:${native.txHash}:ETH`).run();
  const pending = await handlePublicList(new Request("https://sc117.org/support/api/supporters"), { DB: db });
  assert.equal((await pending.json()).total, 0);
  assert.equal((await db.prepare("SELECT status FROM supporters").first()).status, "pending");
});

test("the public list is paged", async () => {
  const db = memoryD1();
  const env = { DB: db };
  for (let i = 0; i < 3; i += 1) {
    await db
      .prepare(
        `INSERT INTO supporters (source, dedupe_key, display_name, message, amount, currency, channel, occurred_at, status, created_at)
         VALUES ('kofi', ?, ?, '', '5.00', 'USD', 'Ko-fi', ?, 'approved', ?)`
      )
      .bind(`kofi:t-${i}`, `Supporter ${i}`, 1700000000000 + i, Date.now())
      .run();
  }
  const page = await handlePublicList(
    new Request("https://sc117.org/support/api/supporters?limit=2&offset=0"),
    env
  );
  const body = await page.json();
  assert.equal(body.total, 3);
  assert.equal(body.entries.length, 2);
  assert.deepEqual(
    body.entries.map((entry) => entry.name),
    ["Supporter 2", "Supporter 1"]
  );
});
