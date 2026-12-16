import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  findBitcoinPayments,
  findEvmPayments,
  findSolanaPayments,
  NETWORKS,
  normalizeTxHash,
  verifyTransfer
} from "../src/supporters/chains.mjs";
import { replayFetch } from "./helpers/fetch.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const fixture = (name) => JSON.parse(readFileSync(join(here, "fixtures", `${name}.json`), "utf8"));

const native = fixture("evm-native");
const usdc = fixture("evm-usdc");
const failed = fixture("evm-failed");
const solana = fixture("solana-usdc");
const bitcoin = fixture("bitcoin");

const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const ethereum = NETWORKS.ethereum;

function throwsCode(fn, code) {
  try {
    fn();
  } catch (error) {
    assert.equal(error.code, code, `expected ${code}, got ${error.code}: ${error.message}`);
    return error;
  }
  assert.fail(`expected ${code}, but nothing was thrown`);
}

// the USDC transfer the recorded transaction made to one address
const usdcLog = usdc.receipt.logs.find(
  (log) =>
    log.address.toLowerCase() === ethereum.tokens[0].address.toLowerCase() &&
    log.topics[0] === TRANSFER &&
    BigInt(log.data) === 100000000000n
);
const usdcRecipient = "0x" + usdcLog.topics[2].slice(26);

test("an ETH transfer to the address is read from the transaction and the receipt", () => {
  const payments = findEvmPayments({ tx: native.tx, receipt: native.receipt, address: native.tx.to, network: ethereum });
  assert.deepEqual(payments, [{ asset: "ETH", amount: "0.10199" }]);
});

test("an ETH transfer to somebody else is not ours", () => {
  throwsCode(
    () =>
      findEvmPayments({
        tx: native.tx,
        receipt: native.receipt,
        address: "0x0000000000000000000000000000000000000001",
        network: ethereum
      }),
    "not_ours"
  );
});

test("a USDC transfer is read from the Transfer log, with the token's decimals", () => {
  const payments = findEvmPayments({ tx: usdc.tx, receipt: usdc.receipt, address: usdcRecipient, network: ethereum });
  assert.deepEqual(payments, [{ asset: "USDC", amount: "100000" }]);
});

test("several transfers of the same coin to the address are added up", () => {
  const recipient = "0x8f10b468b06c6fd214b65f87778827f7d113f996";
  const payments = findEvmPayments({ tx: usdc.tx, receipt: usdc.receipt, address: recipient, network: ethereum });
  assert.deepEqual(payments, [{ asset: "USDC", amount: "100113.519464" }]);
});

test("a transfer of some other coin to the address is not accepted", () => {
  const receipt = {
    ...usdc.receipt,
    logs: [{ ...usdcLog, address: "0x0000000000000000000000000000000000000abc" }]
  };
  throwsCode(() => findEvmPayments({ tx: usdc.tx, receipt, address: usdcRecipient, network: ethereum }), "unsupported_token");
});

test("a transaction that is not there, is not confirmed yet, or failed is refused", () => {
  throwsCode(() => findEvmPayments({ tx: null, receipt: null, address: native.tx.to, network: ethereum }), "tx_not_found");
  throwsCode(
    () => findEvmPayments({ tx: native.tx, receipt: null, address: native.tx.to, network: ethereum }),
    "tx_pending"
  );
  throwsCode(
    () => findEvmPayments({ tx: failed.tx, receipt: failed.receipt, address: failed.tx.to, network: ethereum }),
    "tx_failed"
  );
});

test("a BNB Chain transfer uses the pegged token's 18 decimals", () => {
  const log = {
    address: NETWORKS.bnb.tokens[0].address,
    topics: [TRANSFER, "0x" + "11".repeat(32), "0x" + "00".repeat(12) + "22".repeat(20)],
    data: "0x" + (2500000000000000000n).toString(16).padStart(64, "0")
  };
  const payments = findEvmPayments({
    tx: { to: "0x" + "33".repeat(20), value: "0x0" },
    receipt: { status: "0x1", logs: [log] },
    address: "0x" + "22".repeat(20),
    network: NETWORKS.bnb
  });
  assert.deepEqual(payments, [{ asset: "USDC", amount: "2.5" }]);
});

test("a Solana USDC transfer is read from the token balances", () => {
  const owner = solana.transaction.meta.postTokenBalances.find(
    (entry) => entry.mint === NETWORKS.solana.tokens[0].mint
  ).owner;
  const payments = findSolanaPayments({ transaction: solana.transaction, address: owner, network: NETWORKS.solana });
  // the same transaction also left the owner a little SOL, and both are reported
  assert.deepEqual(payments, [
    { asset: "SOL", amount: "0.003585125" },
    { asset: "USDC", amount: "25" }
  ]);
});

test("a Solana transaction that paid somebody else, or failed, is refused", () => {
  throwsCode(
    () =>
      findSolanaPayments({
        transaction: solana.transaction,
        address: "11111111111111111111111111111111",
        network: NETWORKS.solana
      }),
    "not_ours"
  );
  throwsCode(
    () =>
      findSolanaPayments({
        transaction: { ...solana.transaction, meta: { ...solana.transaction.meta, err: { InstructionError: [0, "X"] } } },
        address: solana.transaction.transaction.message.accountKeys[0].pubkey,
        network: NETWORKS.solana
      }),
    "tx_failed"
  );
  throwsCode(() => findSolanaPayments({ transaction: null, address: "x", network: NETWORKS.solana }), "tx_not_found");
});

test("a Bitcoin transaction is read from the outputs that pay the address", () => {
  const output = bitcoin.tx.vout.find((v) => v.scriptpubkey_address.startsWith("bc1q"));
  const payments = findBitcoinPayments({ tx: bitcoin.tx, address: output.scriptpubkey_address, network: NETWORKS.bitcoin });
  assert.deepEqual(payments, [{ asset: "BTC", amount: "0.00127225" }]);
});

test("a Bitcoin transaction that is unconfirmed or paid somebody else is refused", () => {
  const output = bitcoin.tx.vout.find((v) => v.scriptpubkey_address.startsWith("bc1q"));
  throwsCode(
    () =>
      findBitcoinPayments({
        tx: { ...bitcoin.tx, status: { confirmed: false } },
        address: output.scriptpubkey_address,
        network: NETWORKS.bitcoin
      }),
    "tx_pending"
  );
  throwsCode(
    () =>
      findBitcoinPayments({
        tx: bitcoin.tx,
        address: "bc1qeys6y2pvc4a4xk2vzgedv7wt73lfhcxvpxzg5g",
        network: NETWORKS.bitcoin
      }),
    "not_ours"
  );
});

test("verifyTransfer goes to the chain and comes back with the amount", async () => {
  const eth = await verifyTransfer({
    network: "ethereum",
    txHash: native.txHash,
    addresses: { evm: native.tx.to },
    fetchImpl: replayFetch({ evm: native })
  });
  assert.equal(eth.channel, "Ethereum");
  assert.deepEqual(eth.payments, [{ asset: "ETH", amount: "0.10199" }]);
  assert.equal(eth.occurredAt, Number(BigInt(native.tx.blockTimestamp)) * 1000);

  const sol = await verifyTransfer({
    network: "solana",
    txHash: solana.signature,
    addresses: { solana: solana.transaction.meta.postTokenBalances.find((e) => e.mint === NETWORKS.solana.tokens[0].mint).owner },
    fetchImpl: replayFetch({ solana: solana.transaction })
  });
  assert.deepEqual(sol.payments, [
    { asset: "SOL", amount: "0.003585125" },
    { asset: "USDC", amount: "25" }
  ]);
  assert.equal(sol.channel, "Solana");

  const btc = await verifyTransfer({
    network: "bitcoin",
    txHash: bitcoin.txid,
    addresses: { bitcoin: bitcoin.tx.vout.find((v) => v.scriptpubkey_address.startsWith("bc1q")).scriptpubkey_address },
    fetchImpl: replayFetch({ bitcoin: bitcoin.tx })
  });
  assert.deepEqual(btc.payments, [{ asset: "BTC", amount: "0.00127225" }]);
  assert.equal(btc.occurredAt, bitcoin.tx.status.block_time * 1000);
});

test("a chain that does not answer is an error, never a pass", async () => {
  await assert.rejects(
    () =>
      verifyTransfer({
        network: "ethereum",
        txHash: native.txHash,
        addresses: { evm: native.tx.to },
        fetchImpl: replayFetch({ broken: true })
      }),
    (error) => error.name === "UnavailableError"
  );
  await assert.rejects(
    () =>
      verifyTransfer({
        network: "bitcoin",
        txHash: bitcoin.txid,
        addresses: { bitcoin: "bc1q" + "q".repeat(38) },
        fetchImpl: replayFetch({ broken: true })
      }),
    (error) => error.name === "UnavailableError"
  );
});

test("a transaction the chain does not know is an error, not a payment", async () => {
  await assert.rejects(
    () =>
      verifyTransfer({
        network: "ethereum",
        txHash: "0x" + "ab".repeat(32),
        addresses: { evm: native.tx.to },
        fetchImpl: replayFetch({})
      }),
    (error) => error.code === "tx_not_found"
  );
});

test("the hash has to look like a hash of that chain", () => {
  assert.equal(normalizeTxHash("ethereum", "0x" + "AB".repeat(32)), "0x" + "ab".repeat(32));
  assert.equal(normalizeTxHash("bitcoin", "CD".repeat(32)), "cd".repeat(32));
  assert.equal(normalizeTxHash("solana", solana.signature), solana.signature);
  for (const [network, value] of [
    ["ethereum", "0x123"],
    ["ethereum", "not a hash"],
    ["bitcoin", "0x" + "ab".repeat(32)],
    ["solana", "0x" + "ab".repeat(32)],
    ["dogecoin", "abc"]
  ]) {
    let code = null;
    try {
      normalizeTxHash(network, value);
    } catch (error) {
      code = error.code;
    }
    assert.ok(code === "bad_tx_hash" || code === "bad_network", `${network} ${value} gave ${code}`);
  }
});

test("one transaction has one key, however the hash was pasted", () => {
  const lower = "0x" + "ab".repeat(32);
  // the 0x is optional on an EVM hash and the case never matters
  assert.equal(normalizeTxHash("ethereum", "AB".repeat(32)), lower);
  assert.equal(normalizeTxHash("ethereum", "0X" + "AB".repeat(32)), lower);
  assert.equal(normalizeTxHash("ethereum", "  " + lower.toUpperCase().replace("0X", "") + "  "), lower);
  assert.equal(normalizeTxHash("bitcoin", "CD".repeat(32)), normalizeTxHash("bitcoin", "cd".repeat(32)));
  // base58 is case-sensitive: a Solana signature is not lowercased into another transaction
  const mixed = "A".repeat(40) + "a".repeat(47);
  assert.equal(normalizeTxHash("solana", mixed), mixed);
  assert.notEqual(normalizeTxHash("solana", mixed), normalizeTxHash("solana", mixed.toLowerCase()));
});
