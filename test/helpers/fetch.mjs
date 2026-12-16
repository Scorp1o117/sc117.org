// A fetch that answers like the chain endpoints, from recorded responses. No test touches the
// network.

function rpcResult(result) {
  return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result }), {
    headers: { "content-type": "application/json" }
  });
}

/**
 * evm: { tx, receipt } for eth_getTransactionByHash / eth_getTransactionReceipt
 * solana: the getTransaction result
 * bitcoin: the mempool.space transaction
 * broken: every call fails, the way an unreachable node does
 */
export function replayFetch({ evm, solana, bitcoin, broken = false } = {}) {
  return async (url, init = {}) => {
    if (broken) throw new Error("connect ECONNREFUSED");
    const href = String(url);
    if (init.method === "POST" && init.body) {
      const body = JSON.parse(init.body);
      if (body.method === "eth_getTransactionByHash") return rpcResult(evm?.tx ?? null);
      if (body.method === "eth_getTransactionReceipt") return rpcResult(evm?.receipt ?? null);
      if (body.method === "getTransaction") return rpcResult(solana ?? null);
      throw new Error(`unexpected RPC method ${body.method}`);
    }
    if (href.includes("/tx/")) {
      if (!bitcoin) return new Response("not found", { status: 404 });
      return new Response(JSON.stringify(bitcoin), { headers: { "content-type": "application/json" } });
    }
    throw new Error(`unexpected request ${href}`);
  };
}

/** A fetch that answers Afdian's open API from canned responses, keyed by path. */
export function afdianFetch(pages) {
  return async (url) => {
    const href = String(url);
    const params = new URLSearchParams(href.split("?")[1] || "");
    const path = new URL(href).pathname;
    const query = JSON.parse(params.get("params") || "{}");
    const key = `${path}:${query.page ?? query.out_trade_no ?? ""}`;
    const data = pages[key];
    if (!data) return new Response(JSON.stringify({ ec: 400001, em: "params incomplete" }), { status: 200 });
    return new Response(JSON.stringify({ ec: 200, em: "", data }), { headers: { "content-type": "application/json" } });
  };
}
