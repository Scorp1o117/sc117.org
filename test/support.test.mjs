import assert from "node:assert/strict";
import { access, readFile, readdir } from "node:fs/promises";
import { createRequire } from "node:module";
import test from "node:test";
import { runInNewContext } from "node:vm";

import { renderSupport } from "../scripts/render-support.mjs";
import { allowed, chipsFor, day, orderUrl, ORDER_URL, paid, SLOTS, yuan } from "../support/js/format.js";

const at = (path) => new URL(`../${path}`, import.meta.url);
const read = (path) => readFile(at(path), "utf8");
const json = async (path) => JSON.parse(await read(path));
const html = await read("public/support/index.html"), share = await read("public/support/zh/index.html");
const [css, js] = await Promise.all([read("public/assets/support/support.css"), read("public/assets/support/support.js")]);
const [zh, en] = await Promise.all([json("support/i18n/zh.json"), json("support/i18n/en.json")]);
const keys = (o, prefix = "") => Object.entries(o).flatMap(([k, v]) => (typeof v === "object" ? keys(v, `${prefix}${k}.`) : [prefix + k])).sort();

test("the committed page is what the sources render to", async () => {
  assert.equal(html, await renderSupport(), "public/support/index.html is stale: run node scripts/build-support.mjs");
});

test("both languages have the same strings, and Chinese lines end without a full stop", () => {
  assert.deepEqual(keys(zh), keys(en));
  const lines = (o) => Object.values(o).flatMap((v) => (typeof v === "object" ? lines(v) : [v]));
  for (const line of lines(zh)) assert.doesNotMatch(line, /。$/, line);
});

test("the pay button names the amount in yuan, never undefined", () => {
  assert.equal(yuan(5), "¥5");
  assert.equal(yuan(20), "¥20");
  assert.equal(yuan(8.8), "¥8.80");
  assert.equal(yuan(30000), "¥30000");
  assert.ok(zh.afdian_go.startsWith("去爱发电支付"));
  assert.match(html, /去爱发电支付 <span class="amt" data-amt>¥5<\/span>/);
  assert.match(html, /Pay <span class="amt" data-amt>¥5<\/span> on Afdian/);
  // the old page had two functions of one name, and the second one asked for a currency
  for (const text of [html, share]) assert.doesNotMatch(text, /undefined|NaN/);
});

test("amounts of the list keep their own currency", () => {
  assert.equal(paid("20.00", "CNY"), "¥20");
  assert.equal(paid("5.5", "USD"), "$5.5");
  assert.equal(paid("0.017494751", "SOL"), "0.017494751 SOL");
  assert.equal(paid("100", "USDC"), "100 USDC");
  assert.equal(paid("0.00010000", "BTC"), "0.0001 BTC");
  const noon = new Date(2026, 11, 7, 12).getTime();
  assert.equal(day(noon, "zh"), "2026-12-07");
  assert.equal(day(noon, "en"), "7 Dec 2026");
  assert.equal(day("nonsense", "en"), "");
});

test("the checkout link takes 1 to 30000 yuan", () => {
  assert.equal(orderUrl(5), "https://ifdian.net/order/create?user_id=20d18af0f2c511f1be5a525400c8052f&custom_price=5.00");
  assert.equal(orderUrl(8.8), `${ORDER_URL}8.80`);
  for (const value of [1, 1.5, 88, 30000]) assert.ok(allowed(value), value);
  for (const value of [0, 0.99, 30000.01, -5, NaN, Infinity]) assert.ok(!allowed(value), value);
});

test("a higher amount never puts fewer chips on the card", () => {
  let last = 0;
  for (const value of [1, 2, 5, 10, 20, 50, 88, 200, 1000, 30000]) {
    const count = chipsFor(value);
    assert.ok(Number.isInteger(count) && count >= 1 && count <= SLOTS && count >= last, `${value}: ${count}`);
    last = count;
  }
  assert.ok(chipsFor(5) < chipsFor(20) && chipsFor(20) < chipsFor(50));
});

test("everything that has to work without JavaScript is in the page", () => {
  for (const price of ["5.00", "20.00", "50.00"]) assert.ok(html.includes(`custom_price=${price}`), price);
  assert.match(html, /href="https:\/\/ko-fi\.com\/sc117"/);
  assert.match(html, /href="https:\/\/ifdian\.net\/a\/SC117"/);
  assert.match(html, /href="\.\.\/assets\/support-crypto\.js"/);
  // the frame has no address of its own: it is only asked for once Ko-fi is chosen
  assert.doesNotMatch(html.match(/<iframe[^>]*>/)[0], / src=/);
  assert.match(html, /data-src="https:\/\/ko-fi\.com\/sc117\/\?hidefeed=true&amp;widget=true&amp;embed=true&amp;preview=true"/);
});

test("the crypto addresses are written in one file only", async () => {
  const addresses = Object.values(createRequire(import.meta.url)("../public/assets/support-crypto.js"));
  assert.equal(addresses.length, 3);
  const sources = await Promise.all((await readdir(at("support/js"))).map((file) => read(`support/js/${file}`)));
  for (const text of [html, share, js, css, JSON.stringify([zh, en]), ...sources]) for (const address of addresses) assert.ok(!text.includes(address), address);
});

test("names and messages are never written as HTML", async () => {
  for (const file of await readdir(at("support/js"))) assert.doesNotMatch(await read(`support/js/${file}`), /innerHTML|outerHTML|insertAdjacentHTML|document\.write/, file);
});

test("nothing but Ko-fi comes from another site", () => {
  assert.doesNotMatch(css, /url\(["']?(https?:)?\/\//);
  const urls = [...js.matchAll(/https?:\/\/[\w.-]+/g)].map(([url]) => url);
  assert.deepEqual([...new Set(urls)].sort(), ["http://www.w3.org", "https://ifdian.net", "https://ko-fi.com"]);
  for (const [tag] of html.matchAll(/<(?:script|img|source|iframe|link)\b[^>]*>/g)) {
    if (/rel="(canonical|alternate)"/.test(tag)) continue;
    assert.doesNotMatch(tag, / (?:src|href|srcset)="(?:https?:)?\/\//, tag);
  }
});

test("nothing internal or left over is on the page", () => {
  for (const bad of ["127.0.0.1", "17870", "localhost", "{{", "mascot", "sticker", "sky-"]) for (const text of [html, css, js]) assert.ok(!text.includes(bad), bad);
  assert.equal(html.match(/<h1[ >]/g).length, 1);
  const ids = [...html.matchAll(/ id="([^"]+)"/g)].map(([, id]) => id);
  assert.equal(new Set(ids).size, ids.length, "an id is used twice");
  for (const [, id] of html.matchAll(/ (?:aria-controls|aria-labelledby|aria-describedby)="([^"]+)"/g)) assert.ok(ids.includes(id), id);
  for (const [, id] of html.matchAll(/ href="#([^"]+)"/g)) assert.ok(ids.includes(id), `#${id}`);
});

test("every file the page mentions exists", async () => {
  const paths = new Set(["assets/support-qr.js"]);
  for (const [, path] of html.matchAll(/["']\.\.\/(assets\/[^"'?]+)/g)) paths.add(path);
  for (const text of [html, share]) for (const [, path] of text.matchAll(/https:\/\/sc117\.org\/(assets\/[^"?]+)/g)) paths.add(path);
  for (const [, path] of css.matchAll(/url\(([^)?]+)/g)) paths.add(path.startsWith("../") ? `assets/${path.slice(3)}` : `assets/support/${path}`);
  for (const [, name] of js.matchAll(/home\/icons\/([\w-]+\.svg)/g)) paths.add(`assets/home/icons/${name}`);
  assert.ok(paths.size > 15, [...paths].join());
  await Promise.all([...paths].map((path) => access(at(`public/${path}`))));
});

test("the fonts have every character of the page", async () => {
  const parse = (s) => s.split(",").map((r) => r.slice(2).split("-").map((h) => parseInt(h, 16)));
  const home = await json("home/fonts.json"), own = await json("support/fonts.json");
  const has = (list, c) => list.some(([a, b = a]) => c >= a && c <= b);
  const latin = [...parse(home.en), ...parse(own.sign)], all = [...latin, ...parse(home.zh), ...parse(own.more), ...parse(own.said)];
  const missing = (text, list) => [...new Set(text)].filter((c) => c > " " && !has(list, c.codePointAt(0)));
  const body = html.replace(/<head>[\s\S]*?<\/head>|<!--[\s\S]*?-->/g, "");
  assert.deepEqual(missing(body, all), [], "run scripts/subset-support-font.py, then scripts/build-support.mjs");
  // no Chinese font file for English visitors
  assert.deepEqual(missing(JSON.stringify(en), latin), []);
});

test("the share page opens the page in Chinese with Afdian first", () => {
  assert.match(share, /content="0;url=\.\.\/\?lang=zh&region=cn"/);
  assert.match(share, /og-zh\.jpg/);
  assert.ok(share.includes(`<title>${zh.title}</title>`));
});

// ---------- what the page decides before its first paint ----------

const head = html.match(/<script>([\s\S]*?)<\/script>/)[1];
function visit({ language = "en-US", timeZone = "Europe/Berlin", saved = null, search = "" }) {
  const attrs = {}, links = [];
  const document = {
    documentElement: { setAttribute: (k, v) => (attrs[k] = v) },
    createElement: () => ({}),
    head: { appendChild: (link) => links.push(link) },
    title: "",
  };
  runInNewContext(head, {
    document, navigator: { language },
    Intl: { DateTimeFormat: () => ({ resolvedOptions: () => ({ timeZone }) }) },
    window: { location: { search }, localStorage: { getItem: () => saved && JSON.stringify(saved) } },
  });
  return { lang: attrs["data-lang"], way: attrs["data-way"], kofi: links.some((l) => l.href === "https://ko-fi.com") };
}

test("language and way to pay: address, then an earlier choice, then the visitor's place", () => {
  assert.deepEqual(visit({}), { lang: "en", way: "kofi", kofi: true });
  assert.deepEqual(visit({ language: "zh-CN" }), { lang: "zh", way: "afdian", kofi: false });
  assert.deepEqual(visit({ timeZone: "Asia/Shanghai" }), { lang: "zh", way: "afdian", kofi: false });
  assert.deepEqual(visit({ language: "zh-CN", saved: { lang: "en", region: "intl" } }), { lang: "en", way: "kofi", kofi: true });
  assert.deepEqual(visit({ search: "?lang=zh&region=cn&from=hf", saved: { lang: "en", region: "intl" } }), { lang: "zh", way: "afdian", kofi: false });
  assert.deepEqual(visit({ search: "?from=hf&region=intl", language: "zh-CN" }), { lang: "zh", way: "kofi", kofi: true });
  assert.deepEqual(visit({ search: "?lang=fr", saved: { lang: 3 } }), { lang: "en", way: "kofi", kofi: true });
});
