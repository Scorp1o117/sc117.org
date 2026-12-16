/* node scripts/record-chain-fixtures.mjs

   Records real mainnet responses for the supporter claim tests into test/fixtures/.
   The tests replay these files, so they never touch the network.

   What it records:
     evm-native.json   an ETH transfer on Ethereum mainnet (tx + receipt)
     evm-usdc.json     a USDC transfer on Ethereum mainnet (tx + receipt)
     evm-failed.json   a reverted transaction on Ethereum mainnet (tx + receipt)
     solana-usdc.json  a USDC transfer on Solana mainnet (getTransaction, jsonParsed)
     bitcoin.json      a confirmed Bitcoin mainnet transaction paying a bech32 address

   The claim tests pass the recipient the recorded transaction actually paid as "our address",
   so no address in the fixtures has to be the site's own wallet. */

import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repo = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(repo, "test/fixtures");

const ETH_RPC = "https://ethereum-rpc.publicnode.com";
const SOL_RPC = "https://api.mainnet-beta.solana.com";
const BTC_API = "https://mempool.space/api";
const USDC_ETH = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48";
const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const USDC_SOL = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

async function json(url, init) {
  const response = await fetch(url, init);
  if (!response.ok) throw new Error(`${url} -> ${response.status}`);
  return response.json();
}

function rpc(url, method, params) {
  return json(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params })
  });
}

async function evmFixture(name, pick) {
  const head = await rpc(ETH_RPC, "eth_blockNumber", []);
  const latest = BigInt(head.result);
  for (let back = 0n; back < 40n; back += 1n) {
    const number = latest - back;
    const block = await rpc(ETH_RPC, "eth_getBlockByNumber", ["0x" + number.toString(16), true]);
    const txs = block.result?.transactions || [];
    for (const tx of txs) {
      const found = await pick(tx);
      if (!found) continue;
      const receipt = await rpc(ETH_RPC, "eth_getTransactionReceipt", [tx.hash]);
      if (!receipt.result) continue;
      await writeFile(
        join(out, `${name}.json`),
        JSON.stringify({ network: "ethereum", txHash: tx.hash, tx, receipt: receipt.result }, null, 2) + "\n"
      );
      console.log(`${name}: ${tx.hash} (block ${number})`);
      return;
    }
  }
  throw new Error(`no transaction found for ${name}`);
}

async function main() {
  await mkdir(out, { recursive: true });

  await evmFixture("evm-native", async (tx) => {
    if (!tx.to || tx.input !== "0x" || BigInt(tx.value) === 0n) return false;
    const receipt = await rpc(ETH_RPC, "eth_getTransactionReceipt", [tx.hash]);
    return receipt.result?.status === "0x1";
  });

  await evmFixture("evm-failed", async (tx) => {
    const receipt = await rpc(ETH_RPC, "eth_getTransactionReceipt", [tx.hash]);
    return receipt.result?.status === "0x0";
  });

  // a USDC transfer: look at the logs of the newest blocks until one carries a Transfer event
  const head = await rpc(ETH_RPC, "eth_blockNumber", []);
  const latest = BigInt(head.result);
  let usdcHash = null;
  for (let back = 0n; back < 60n && !usdcHash; back += 1n) {
    const logs = await rpc(ETH_RPC, "eth_getLogs", [{
      address: USDC_ETH,
      fromBlock: "0x" + (latest - back - 4n).toString(16),
      toBlock: "0x" + (latest - back).toString(16),
      topics: [TRANSFER]
    }]);
    const log = (logs.result || []).find((entry) => entry.topics.length === 3 && entry.data !== "0x");
    if (log) usdcHash = log.transactionHash;
  }
  if (!usdcHash) throw new Error("no USDC transfer found");
  const usdcTx = await rpc(ETH_RPC, "eth_getTransactionByHash", [usdcHash]);
  const usdcReceipt = await rpc(ETH_RPC, "eth_getTransactionReceipt", [usdcHash]);
  await writeFile(
    join(out, "evm-usdc.json"),
    JSON.stringify({ network: "ethereum", txHash: usdcHash, tx: usdcTx.result, receipt: usdcReceipt.result }, null, 2) + "\n"
  );
  console.log(`evm-usdc: ${usdcHash}`);

  // Solana: any recent transaction that changes a USDC token balance
  const signatures = await rpc(SOL_RPC, "getSignaturesForAddress", [USDC_SOL, { limit: 25 }]);
  let solana = null;
  for (const entry of signatures.result || []) {
    const tx = await rpc(SOL_RPC, "getTransaction", [
      entry.signature,
      { encoding: "jsonParsed", maxSupportedTransactionVersion: 0, commitment: "confirmed" }
    ]);
    const result = tx.result;
    if (!result || result.meta?.err) continue;
    const post = (result.meta.postTokenBalances || []).find((b) => b.mint === USDC_SOL);
    if (!post) continue;
    const pre = (result.meta.preTokenBalances || []).find(
      (b) => b.mint === USDC_SOL && b.owner === post.owner
    );
    const delta = BigInt(post.uiTokenAmount.amount) - BigInt(pre?.uiTokenAmount.amount || "0");
    if (delta <= 0n) continue;
    solana = { network: "solana", signature: entry.signature, transaction: result };
    break;
  }
  if (!solana) throw new Error("no Solana USDC transfer found");
  await writeFile(join(out, "solana-usdc.json"), JSON.stringify(solana, null, 2) + "\n");
  console.log(`solana-usdc: ${solana.signature}`);

  // Bitcoin: a confirmed transaction paying a bech32 address
  const blocks = await json(`${BTC_API}/blocks`);
  let bitcoin = null;
  for (const block of blocks.slice(0, 8)) {
    if (!block.tx_count || block.tx_count < 2) continue;
    const txs = await json(`${BTC_API}/block/${block.id}/txs`);
    for (const tx of txs) {
      const out = (tx.vout || []).find((v) => /^bc1q[qpzry9x8gf2tvdw0s3jn54khce6mua7l]{38,58}$/.test(v.scriptpubkey_address || ""));
      if (!out || !tx.status?.confirmed) continue;
      bitcoin = { network: "bitcoin", txid: tx.txid, tx };
      break;
    }
    if (bitcoin) break;
  }
  if (!bitcoin) throw new Error("no Bitcoin transaction found");
  await writeFile(join(out, "bitcoin.json"), JSON.stringify(bitcoin, null, 2) + "\n");
  console.log(`bitcoin: ${bitcoin.txid}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
