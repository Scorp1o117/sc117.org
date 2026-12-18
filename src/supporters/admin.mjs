// /support/admin — the owner's review page and its API. Cloudflare Access guards the path at
// the edge; verifyAccess() checks the assertion again here, so a misconfigured Access policy
// still cannot hand the list to a stranger.

import { backfillAfdian } from "./afdian.mjs";
import { verifyAccess } from "./access.mjs";
import { normalizeTxHash } from "./chains.mjs";
import { errorResponse, json, methodNotAllowed } from "./http.mjs";
import { listForReview, remove, requireDb, setStatus } from "./store.mjs";

const STATUSES = new Set(["pending", "approved", "rejected"]);
const EXPLORERS = new Map([
  ["ethereum", "https://etherscan.io/tx/"],
  ["base", "https://basescan.org/tx/"],
  ["arbitrum", "https://arbiscan.io/tx/"],
  ["bnb", "https://bscscan.com/tx/"],
  ["solana", "https://solscan.io/tx/"],
  ["bitcoin", "https://mempool.space/tx/"]
]);

export function parseCryptoTransaction(dedupeKey) {
  if (typeof dedupeKey !== "string") return null;
  const parts = /^crypto:([a-z]+):([^:]+):([A-Z0-9]+)$/.exec(dedupeKey);
  if (!parts) return null;
  const [, network, hash] = parts;
  const explorer = EXPLORERS.get(network);
  if (!explorer) return null;
  try {
    const txHash = normalizeTxHash(network, hash);
    return { network, txHash, explorerUrl: explorer + txHash };
  } catch {
    return null;
  }
}

const PAGE = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>赞助名单审核 · SC117</title>
<style>
  :root { color-scheme: light; }
  body { margin: 0; padding: 24px 16px 64px; background: #F4F9FF; color: #3A3C3E;
         font: 16px/1.6 system-ui, "Segoe UI", "Microsoft YaHei", sans-serif; }
  main { max-width: 860px; margin: 0 auto; }
  h1 { font-size: 22px; margin: 0 0 4px; color: #161718; }
  .hint { margin: 0 0 20px; color: #5A5D5F; font-size: 14px; }
  .bar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 12px; }
  button { font: inherit; min-height: 36px; padding: 6px 14px; border-radius: 9999px;
           border: 1.5px solid #D6D8D8; background: #fff; color: #161718; cursor: pointer; }
  button[aria-pressed="true"] { background: #1C1D1E; border-color: #1C1D1E; color: #fff; }
  button.primary { background: #1C1D1E; border-color: #1C1D1E; color: #fff; }
  button:focus-visible { outline: 2px solid #161718; outline-offset: 2px; }
  #status { min-height: 24px; margin: 0 0 12px; font-size: 14px; color: #5A5D5F; }
  ol { list-style: none; margin: 0; padding: 0; display: grid; gap: 12px; }
  li { background: #fff; border: 1px solid #E2E3E3; border-radius: 18px; padding: 14px 16px; }
  .row { display: flex; flex-wrap: wrap; gap: 6px 14px; align-items: baseline; }
  .name { font-weight: 600; color: #161718; }
  .amount { font-variant-numeric: tabular-nums; }
  .meta { color: #5A5D5F; font-size: 13.5px; }
  .transaction { margin-top: 6px; align-items: center; gap: 6px 10px; }
  .tx-hash { font: 13px/1.6 ui-monospace, monospace; }
  .transaction button { min-height: 32px; padding: 3px 10px; font-size: inherit; }
  .transaction a { color: inherit; text-underline-offset: 3px; }
  .transaction a:focus-visible { outline: 2px solid #161718; outline-offset: 2px; }
  .verified { padding: 1px 8px; border-radius: 9999px; background: #F4F9FF; color: #3A3C3E; font-size: 12px; }
  .message { margin: 6px 0 0; white-space: pre-wrap; overflow-wrap: anywhere; }
  .actions { display: flex; gap: 8px; margin-top: 10px; }
  .empty { color: #5A5D5F; }
</style>
</head>
<body>
<main>
  <h1>赞助名单审核</h1>
  <p class="hint">通过 Cloudflare Access 进入，只有你的邮箱能看到这一页</p>
  <div class="bar" role="group" aria-label="状态">
    <button type="button" data-status="pending" aria-pressed="true">待审核</button>
    <button type="button" data-status="approved" aria-pressed="false">已公开</button>
    <button type="button" data-status="rejected" aria-pressed="false">已拒绝</button>
    <button type="button" id="backfill">补拉爱发电订单</button>
  </div>
  <p id="status" role="status"></p>
  <ol id="list"></ol>
</main>
<script>
(function () {
  'use strict';
  var list = document.getElementById('list');
  var status = document.getElementById('status');
  var buttons = Array.prototype.slice.call(document.querySelectorAll('[data-status]'));
  var current = 'pending';

  function say(text) { status.textContent = text; }

  function cell(className, text) {
    var span = document.createElement('span');
    span.className = className;
    span.textContent = text;
    return span;
  }

  function formatAmount(entry) {
    var amount = String(entry.amount).replace(/\\.00$/, '');
    return entry.currency === 'CNY' ? '¥' + amount : entry.currency === 'USD' ? '$' + amount : amount + ' ' + entry.currency;
  }

  function formatDate(at) {
    var date = new Date(at);
    if (isNaN(date.getTime())) return '';
    // the reviewer's own clock, the same time the Afdian and Ko-fi dashboards show
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return date.getFullYear() + '-' + p(date.getMonth() + 1) + '-' + p(date.getDate()) + ' ' + p(date.getHours()) + ':' + p(date.getMinutes());
  }

  function act(id, action, method) {
    return fetch('/support/api/admin/entries/' + id + (action ? '/' + action : ''), { method: method })
      .then(function (response) { return response.json().then(function (body) { return { ok: response.ok && body.ok, body: body }; }); })
      .then(function (result) {
        if (!result.ok) throw new Error((result.body.error && result.body.error.message) || '操作失败');
        load();
      })
      .catch(function (error) { say(error.message); });
  }

  function render(entries) {
    list.textContent = '';
    if (!entries.length) {
      var empty = document.createElement('li');
      empty.className = 'empty';
      empty.textContent = '这里还没有条目';
      list.appendChild(empty);
      return;
    }
    entries.forEach(function (entry) {
      var item = document.createElement('li');
      var row = document.createElement('div');
      row.className = 'row';
      row.appendChild(cell('name', entry.display_name || '（没有名字）'));
      row.appendChild(cell('amount', formatAmount(entry)));
      row.appendChild(cell('meta', entry.channel + ' · ' + formatDate(entry.occurred_at)));
      item.appendChild(row);
      if (entry.source === 'crypto') {
        var transaction = document.createElement('div');
        transaction.className = 'row meta transaction';
        if (entry.txHash) {
          var hash = document.createElement('code');
          hash.className = 'tx-hash';
          hash.textContent = entry.txHash.slice(0, 6) + '…' + entry.txHash.slice(-4);
          hash.setAttribute('title', entry.txHash);
          transaction.appendChild(hash);
          var copy = document.createElement('button');
          copy.type = 'button';
          copy.textContent = '复制';
          copy.setAttribute('aria-label', '复制交易哈希');
          copy.addEventListener('click', async function () {
            try {
              await navigator.clipboard.writeText(entry.txHash);
              say('已复制');
            } catch {
              say('复制失败，请手动复制交易哈希');
            }
          });
          transaction.appendChild(copy);
        }
        if (entry.explorerUrl) {
          var explorer = document.createElement('a');
          explorer.textContent = '在区块浏览器查看';
          explorer.setAttribute('href', entry.explorerUrl);
          explorer.setAttribute('target', '_blank');
          explorer.setAttribute('rel', 'noopener noreferrer');
          transaction.appendChild(explorer);
        }
        transaction.appendChild(cell('verified', '链上已核对'));
        item.appendChild(transaction);
      }
      if (entry.message) {
        var message = document.createElement('p');
        message.className = 'message';
        message.textContent = entry.message;
        item.appendChild(message);
      }
      var actions = document.createElement('div');
      actions.className = 'actions';
      // a pending entry can be approved or rejected; an approved one hidden, a rejected one shown again.
      // Hiding is the way to take a Ko-fi or Afdian entry down: a deleted one comes back with the
      // next push or the nightly backfill, a rejected one stays rejected
      var button = function (label, action, primary) {
        var b = document.createElement('button');
        b.type = 'button';
        if (primary) b.className = 'primary';
        b.textContent = label;
        b.addEventListener('click', function () { act(entry.id, action, 'POST'); });
        actions.appendChild(b);
      };
      if (entry.status === 'pending') {
        button('通过', 'approve', true);
        button('拒绝', 'reject', false);
      } else if (entry.status === 'approved') {
        button('隐藏', 'reject', false);
      } else if (entry.status === 'rejected') {
        button('恢复公开', 'approve', false);
      }
      var remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = '删除';
      remove.addEventListener('click', function () { act(entry.id, '', 'DELETE'); });
      actions.appendChild(remove);
      item.appendChild(actions);
      list.appendChild(item);
    });
  }

  function load() {
    say('读取中…');
    fetch('/support/api/admin/entries?status=' + current + '&limit=100')
      .then(function (response) { return response.json(); })
      .then(function (body) {
        if (!body.ok) throw new Error((body.error && body.error.message) || '读取失败');
        render(body.entries);
        say(body.total + ' 条');
      })
      .catch(function (error) { list.textContent = ''; say(error.message); });
  }

  buttons.forEach(function (button) {
    button.addEventListener('click', function () {
      current = button.getAttribute('data-status');
      buttons.forEach(function (other) { other.setAttribute('aria-pressed', other === button ? 'true' : 'false'); });
      load();
    });
  });

  document.getElementById('backfill').addEventListener('click', function () {
    say('正在向爱发电拉取订单…');
    fetch('/support/api/admin/afdian-backfill', { method: 'POST' })
      .then(function (response) { return response.json(); })
      .then(function (body) {
        if (!body.ok) throw new Error((body.error && body.error.message) || '补拉失败');
        say('看了 ' + body.seen + ' 笔订单，新加入 ' + body.inserted + ' 条');
        load();
      })
      .catch(function (error) { say(error.message); });
  });

  load();
})();
</script>
</body>
</html>
`;

function forbidden(reason) {
  return new Response(`Cloudflare Access did not let this request through (${reason}).`, {
    status: 403,
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" }
  });
}

export async function handleAdminPage(request, env) {
  const access = await verifyAccess(request, env);
  if (!access.ok) return forbidden(access.reason);
  return new Response(PAGE, {
    status: 200,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }
  });
}

export async function handleAdminApi(request, env) {
  const access = await verifyAccess(request, env);
  if (!access.ok) return json({ ok: false, error: { code: "forbidden", message: `Access: ${access.reason}` } }, 403);
  try {
    const db = requireDb(env);
    const url = new URL(request.url);
    const path = url.pathname.replace(/^\/support\/api\/admin/, "");

    if (path === "/entries") {
      if (request.method !== "GET") return methodNotAllowed("GET");
      const status = url.searchParams.get("status");
      const limit = Math.min(200, Math.max(1, Number.parseInt(url.searchParams.get("limit") || "50", 10) || 50));
      const offset = Math.max(0, Number.parseInt(url.searchParams.get("offset") || "0", 10) || 0);
      const { total, entries } = await listForReview(db, {
        status: STATUSES.has(status) ? status : null,
        limit,
        offset
      });
      const reviewed = entries.map((entry) => {
        const transaction = entry.source === "crypto" ? parseCryptoTransaction(entry.dedupe_key) : null;
        return transaction ? { ...entry, txHash: transaction.txHash, explorerUrl: transaction.explorerUrl } : entry;
      });
      return json({ ok: true, total, entries: reviewed }, 200, { "cache-control": "no-store" });
    }

    if (path === "/afdian-backfill") {
      if (request.method !== "POST") return methodNotAllowed("POST");
      const result = await backfillAfdian(env);
      return json({ ok: true, ...result }, 200, { "cache-control": "no-store" });
    }

    const entry = /^\/entries\/(\d+)(?:\/(approve|reject))?$/.exec(path);
    if (entry) {
      const id = Number(entry[1]);
      const action = entry[2];
      if (action) {
        if (request.method !== "POST") return methodNotAllowed("POST");
        const changed = await setStatus(db, id, action === "approve" ? "approved" : "rejected");
        return changed ? json({ ok: true }) : json({ ok: false, error: { code: "not_found", message: "No such entry" } }, 404);
      }
      if (request.method !== "DELETE") return methodNotAllowed("DELETE");
      const removed = await remove(db, id);
      return removed ? json({ ok: true }) : json({ ok: false, error: { code: "not_found", message: "No such entry" } }, 404);
    }

    return json({ ok: false, error: { code: "not_found", message: "No such admin endpoint" } }, 404);
  } catch (error) {
    return errorResponse(error);
  }
}
