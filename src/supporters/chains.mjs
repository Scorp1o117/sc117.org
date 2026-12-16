// On-chain checks for a crypto claim. Nothing here trusts the visitor: the amount, the asset and
// the recipient all come from the chain, and every failure — a node that does not answer, a
// transaction that is not there, one that reverted, one that paid somebody else — is an error.
// Nothing in this file can turn "could not check" into "passed".

import { formatUnits } from "./amounts.mjs";
import { ClaimError, UnavailableError } from "./errors.mjs";

// keccak256("Transfer(address,address,uint256)")
const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

// Token contracts, checked against the issuer's own list and then read back from the chain
// (symbol() and decimals() of every address below were verified on 2026-12-16).
//
//   Circle, "USDC contract addresses" — https://developers.circle.com/stablecoins/usdc-contract-addresses
//   Tether, "Supported Protocols"     — https://tether.to/en/supported-protocols/
//   Base, "Bridge to Base"            — https://docs.base.org/base-chain/network-information
//
// BNB Smart Chain is the one chain where neither issuer has a contract: the USDC and USDT people
// send there are Binance-Peg tokens (18 decimals, not 6), which is what the two BSC addresses
// below are. Tether's page lists only XAU₮ for BSC, and Circle's list has no BNB Chain entry at
// all, so those two are verified by the contract itself answering symbol() = USDC / USDT.
//
// Base has no USDT from Tether either, so a USDT transfer there is not recognised.
export const NETWORKS = {
  ethereum: {
    kind: "evm",
    label: "Ethereum",
    native: "ETH",
    nativeDecimals: 18,
    rpc: ["https://ethereum-rpc.publicnode.com", "https://eth.llamarpc.com", "https://1rpc.io/eth"],
    tokens: [
      { symbol: "USDC", address: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", decimals: 6 },
      { symbol: "USDT", address: "0xdAC17F958D2ee523a2206206994597C13D831ec7", decimals: 6 }
    ]
  },
  base: {
    kind: "evm",
    label: "Base",
    native: "ETH",
    nativeDecimals: 18,
    rpc: ["https://mainnet.base.org", "https://base-rpc.publicnode.com"],
    tokens: [{ symbol: "USDC", address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", decimals: 6 }]
  },
  arbitrum: {
    kind: "evm",
    label: "Arbitrum",
    native: "ETH",
    nativeDecimals: 18,
    rpc: ["https://arb1.arbitrum.io/rpc", "https://arbitrum-one-rpc.publicnode.com"],
    tokens: [
      { symbol: "USDC", address: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831", decimals: 6 },
      // Tether's own page does not list Arbitrum; the contract is the USD₮0 deployment shown on
      // Arbiscan (https://arbiscan.io/token/0xfd086bc7cd5c481dcc9c85ebe478a1c0b69fcbb9) and
      // answers symbol() = USD₮0, decimals() = 6.
      { symbol: "USDT", address: "0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9", decimals: 6 }
    ]
  },
  bnb: {
    kind: "evm",
    label: "BNB Chain",
    native: "BNB",
    nativeDecimals: 18,
    rpc: ["https://bsc-dataseed.binance.org", "https://bsc-rpc.publicnode.com"],
    tokens: [
      { symbol: "USDC", address: "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d", decimals: 18 },
      { symbol: "USDT", address: "0x55d398326f99059fF775485246999027B3197955", decimals: 18 }
    ]
  },
  solana: {
    kind: "solana",
    label: "Solana",
    native: "SOL",
    nativeDecimals: 9,
    rpc: ["https://api.mainnet-beta.solana.com", "https://solana-rpc.publicnode.com"],
    // Circle's list: Solana USDC mint, 6 decimals.
    tokens: [{ symbol: "USDC", mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", decimals: 6 }]
  },
  bitcoin: {
    kind: "bitcoin",
    label: "Bitcoin",
    native: "BTC",
    nativeDecimals: 8,
    // both answer the same mempool.space / Esplora shape
    api: ["https://mempool.space/api", "https://blockstream.info/api"]
  }
};

const TX_HASH = {
  // the 0x is optional on the way in: a hash copied without it is the same transaction
  evm: /^(?:0[xX])?[0-9a-fA-F]{64}$/,
  solana: /^[1-9A-HJ-NP-Za-km-z]{86,88}$/,
  bitcoin: /^[0-9a-fA-F]{64}$/
};

export function networkOf(name) {
  const network = NETWORKS[name];
  if (!network) throw new ClaimError("bad_network", `Unknown network: ${name}`);
  return network;
}

/** The hash in the form the chain uses, or a ClaimError the page can explain. */
export function normalizeTxHash(name, value) {
  const network = networkOf(name);
  const hash = typeof value === "string" ? value.trim() : "";
  if (!TX_HASH[network.kind].test(hash)) {
    throw new ClaimError("bad_tx_hash", `That is not a ${network.label} transaction hash`);
  }
  // one form per chain, so a transaction has one key however it was pasted. Base58 is
  // case-sensitive, so a Solana signature is left exactly as it came.
  if (network.kind === "evm") return "0x" + hash.replace(/^0[xX]/, "").toLowerCase();
  if (network.kind === "bitcoin") return hash.toLowerCase();
  return hash;
}

function paddedTopic(address) {
  return "0x" + address.toLowerCase().slice(2).padStart(64, "0");
}

/** What an EVM transaction paid to `address`, from its transaction and its receipt. */
export function findEvmPayments({ tx, receipt, address, network }) {
  if (!tx) throw new ClaimError("tx_not_found", "No such transaction on this network");
  if (!receipt) throw new ClaimError("tx_pending", "The transaction is not confirmed yet");
  if (receipt.status !== "0x1") throw new ClaimError("tx_failed", "The transaction failed");

  const ours = address.toLowerCase();
  const totals = new Map();
  const add = (symbol, decimals, raw) => {
    const previous = totals.get(symbol);
    totals.set(symbol, { decimals, raw: (previous ? previous.raw : 0n) + BigInt(raw) });
  };

  if (typeof tx.to === "string" && tx.to.toLowerCase() === ours && BigInt(tx.value || "0x0") > 0n) {
    add(network.native, network.nativeDecimals, tx.value);
  }

  const topic = paddedTopic(ours);
  let foreignToken = false;
  for (const log of receipt.logs || []) {
    if (!Array.isArray(log.topics) || log.topics[0] !== TRANSFER_TOPIC || log.topics.length < 3) continue;
    if (String(log.topics[2]).toLowerCase() !== topic) continue;
    const token = (network.tokens || []).find((t) => t.address.toLowerCase() === String(log.address).toLowerCase());
    if (!token) {
      foreignToken = true;
      continue;
    }
    add(token.symbol, token.decimals, log.data);
  }

  const payments = [...totals].map(([asset, { decimals, raw }]) => ({ asset, amount: formatUnits(raw, decimals) }));
  if (!payments.length) {
    throw new ClaimError(
      foreignToken ? "unsupported_token" : "not_ours",
      foreignToken
        ? "The transfer reached the address but it is not a coin this page accepts"
        : "The transaction did not pay this address"
    );
  }
  return payments;
}

/** What a Solana transaction paid to `address`, from a jsonParsed getTransaction result. */
export function findSolanaPayments({ transaction, address, network }) {
  const meta = transaction && transaction.meta;
  if (!meta) throw new ClaimError("tx_not_found", "No such transaction on this network");
  if (meta.err) throw new ClaimError("tx_failed", "The transaction failed");

  const keys = (transaction.transaction?.message?.accountKeys || []).map((key) =>
    typeof key === "string" ? key : key.pubkey
  );
  const totals = new Map();
  const add = (symbol, decimals, raw) => {
    const previous = totals.get(symbol);
    totals.set(symbol, { decimals, raw: (previous ? previous.raw : 0n) + BigInt(raw) });
  };

  const index = keys.indexOf(address);
  if (index >= 0 && meta.postBalances && meta.preBalances) {
    const delta = BigInt(meta.postBalances[index] ?? 0) - BigInt(meta.preBalances[index] ?? 0);
    if (delta > 0n) add(network.native, network.nativeDecimals, delta);
  }

  let foreignToken = false;
  for (const entry of meta.postTokenBalances || []) {
    if (entry.owner !== address) continue;
    const token = (network.tokens || []).find((t) => t.mint === entry.mint);
    if (!token) {
      foreignToken = true;
      continue;
    }
    const before = (meta.preTokenBalances || []).find(
      (b) => b.owner === address && b.mint === entry.mint && b.accountIndex === entry.accountIndex
    );
    const delta = BigInt(entry.uiTokenAmount?.amount ?? "0") - BigInt(before?.uiTokenAmount?.amount ?? "0");
    if (delta > 0n) add(token.symbol, token.decimals, delta);
  }

  const payments = [...totals].map(([asset, { decimals, raw }]) => ({ asset, amount: formatUnits(raw, decimals) }));
  if (!payments.length) {
    throw new ClaimError(
      foreignToken ? "unsupported_token" : "not_ours",
      foreignToken
        ? "The transfer reached the address but it is not a coin this page accepts"
        : "The transaction did not pay this address"
    );
  }
  return payments;
}

/** What a Bitcoin transaction paid to `address`, from a mempool.space / Esplora transaction. */
export function findBitcoinPayments({ tx, address, network }) {
  if (!tx) throw new ClaimError("tx_not_found", "No such transaction on this network");
  if (!tx.status || !tx.status.confirmed) throw new ClaimError("tx_pending", "The transaction is not confirmed yet");
  const total = (tx.vout || [])
    .filter((output) => output.scriptpubkey_address === address)
    .reduce((sum, output) => sum + BigInt(output.value), 0n);
  if (total === 0n) throw new ClaimError("not_ours", "The transaction did not pay this address");
  return [{ asset: network.native, amount: formatUnits(total, network.nativeDecimals) }];
}

async function postJson(url, body, fetchImpl, timeoutMs = 12000) {
  const response = await fetchImpl(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  const parsed = await response.json();
  if (parsed.error) throw new Error(parsed.error.message || "the node returned an error");
  return parsed.result;
}

/** Calls an endpoint list until one answers; if none does, that is an error, never a pass. */
async function withEndpoints(endpoints, call) {
  let last = null;
  for (const endpoint of endpoints) {
    try {
      return await call(endpoint);
    } catch (error) {
      last = error;
    }
  }
  throw new UnavailableError(`Could not check the chain (${last ? last.message : "no endpoint answered"})`);
}

async function fetchEvm(network, hash, fetchImpl) {
  const rpc = (method, params) =>
    withEndpoints(network.rpc, (url) => postJson(url, { jsonrpc: "2.0", id: 1, method, params }, fetchImpl));
  const tx = await rpc("eth_getTransactionByHash", [hash]);
  const receipt = tx ? await rpc("eth_getTransactionReceipt", [hash]) : null;
  return { tx, receipt };
}

async function fetchSolana(network, hash, fetchImpl) {
  const result = await withEndpoints(network.rpc, (url) =>
    postJson(
      url,
      {
        jsonrpc: "2.0",
        id: 1,
        method: "getTransaction",
        params: [hash, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0, commitment: "confirmed" }]
      },
      fetchImpl
    )
  );
  return { transaction: result };
}

async function fetchBitcoin(network, hash, fetchImpl) {
  const tx = await withEndpoints(network.api, async (base) => {
    const response = await fetchImpl(`${base}/tx/${hash}`, { signal: AbortSignal.timeout(12000) });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`${base} answered ${response.status}`);
    return response.json();
  });
  return { tx };
}

/**
 * Looks the transaction up and returns what it paid to the site's address on that network.
 * `addresses` is { evm, solana, bitcoin } from src/supporters/addresses.mjs. `occurredAt` is
 * the chain's own time for the transaction when the node reports one.
 */
export async function verifyTransfer({ network: name, txHash, addresses, fetchImpl = fetch }) {
  const network = networkOf(name);
  const hash = normalizeTxHash(name, txHash);
  const address =
    network.kind === "evm" ? addresses.evm : network.kind === "solana" ? addresses.solana : addresses.bitcoin;
  const seconds = (value) => (Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) * 1000 : Date.now());

  if (network.kind === "evm") {
    const { tx, receipt } = await fetchEvm(network, hash, fetchImpl);
    const payments = findEvmPayments({ tx, receipt, address, network });
    const at = tx.blockTimestamp ? Number(BigInt(tx.blockTimestamp)) : NaN;
    return { channel: network.label, payments, occurredAt: Number.isFinite(at) ? at * 1000 : Date.now() };
  }
  if (network.kind === "solana") {
    const { transaction } = await fetchSolana(network, hash, fetchImpl);
    const payments = findSolanaPayments({ transaction, address, network });
    return { channel: network.label, payments, occurredAt: seconds(transaction.blockTime) };
  }
  const { tx } = await fetchBitcoin(network, hash, fetchImpl);
  const payments = findBitcoinPayments({ tx, address, network });
  return { channel: network.label, payments, occurredAt: seconds(tx.status?.block_time) };
}
