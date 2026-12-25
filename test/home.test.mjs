import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";

import { renderPage } from "../scripts/render-home.mjs";
import { withNotFoundPage } from "../src/not-found.mjs";

const at = (path) => new URL(`../${path}`, import.meta.url);
const read = (path) => readFile(at(path), "utf8");
const LANGS = ["zh", "en"];
const pages = Object.fromEntries(await Promise.all(LANGS.map(async (lang) => [lang, await read(`public/${lang}/index.html`)])));
const other = { "index.html": await read("public/index.html"), "404.html": await read("public/404.html") };

test("the committed pages are what the sources render to", async () => {
  for (const lang of LANGS) assert.equal(pages[lang], await renderPage(lang), `public/${lang}/index.html is stale: run node scripts/render-home.mjs`);
});

test("both languages have the same strings", async () => {
  const keys = (o, prefix = "") => Object.entries(o).flatMap(([k, v]) => (typeof v === "object" ? keys(v, `${k}.`) : [prefix + k])).sort();
  const [zh, en] = await Promise.all(LANGS.map(async (lang) => keys(JSON.parse(await read(`home/i18n/${lang}.json`)))));
  assert.deepEqual(zh, en);
});

test("nothing outdated or internal is on the pages", () => {
  for (const [name, html] of Object.entries({ ...pages, ...other })) {
    for (const bad of ["127.0.0.1", "17870", "localhost", "51 models", "51 个", "6.10M", "610 万", "6.1 million", "v0.1", "{{"]) {
      assert.ok(!html.includes(bad), `${name} contains ${bad}`);
    }
    assert.equal(html.match(/<h1[ >]/g)?.length, 1, `${name} needs exactly one h1`);
  }
});

test("the pages load nothing from another site", async () => {
  const css = await read("public/assets/home/home.css");
  assert.doesNotMatch(css, /url\(["']?(https?:)?\/\//);
  assert.doesNotMatch(await read("public/assets/home/home.js"), /\bfetch\(|XMLHttpRequest|https?:\/\/(?!www\.w3\.org)/);
  for (const [name, html] of Object.entries({ ...pages, ...other })) {
    for (const [tag] of html.matchAll(/<(?:script|img|source|iframe|link)\b[^>]*>/g)) {
      if (/rel="(canonical|alternate)"/.test(tag)) continue;
      assert.doesNotMatch(tag, /(?:src|href|srcset)="(?:https?:)?\/\//, `${name}: ${tag}`);
    }
  }
});

test("every file the pages mention exists", async () => {
  const paths = new Set();
  for (const html of Object.values(pages)) {
    for (const [, path] of html.matchAll(/"\.\.\/(assets\/[^"?]+)/g)) paths.add(path);
    for (const [, path] of html.matchAll(/https:\/\/sc117\.org\/(assets\/[^"?]+)/g)) paths.add(path);
  }
  for (const html of Object.values(other)) for (const [, path] of html.matchAll(/["(]\/?(assets\/[^")?]+)/g)) paths.add(path);
  for (const [, path] of (await read("public/assets/home/home.css")).matchAll(/url\(([^)?]+)/g)) paths.add(`assets/home/${path}`);
  assert.ok(paths.size > 25);
  await Promise.all([...paths].map((path) => access(at(`public/${path}`))));
});

test("the font has every character of the pages", async () => {
  const ranges = JSON.parse(await read("home/fonts.json"));
  const parse = (s) => s.split(",").map((r) => r.slice(2).split("-").map((h) => parseInt(h, 16)));
  const has = (list, code) => list.some(([a, b = a]) => code >= a && code <= b);
  const en = parse(ranges.en), all = [...en, ...parse(ranges.zh)];
  for (const [name, html] of Object.entries({ ...pages, ...other })) {
    const words = html.replace(/<style[\s\S]*?<\/style>/g, "").replace(/<script(?! type="application\/json")[\s\S]*?<\/script>/g, "").replace(/<!--[\s\S]*?-->/g, "").replace(/<head>[\s\S]*?<\/head>/, "");
    const missing = [...new Set(words)].filter((c) => c > " " && !has(name === "en" ? en : all, c.codePointAt(0)));
    assert.deepEqual(missing, [], `${name}: run scripts/subset-home-font.py, then scripts/build-home.mjs`);
  }
});

test("the model names of the stats are in the font too, and the numbers add up", async () => {
  const stats = JSON.parse(await read("home/stats.json"));
  assert.match(stats.date, /^\d{4}-\d\d-\d\d$/);
  assert.match(stats.plinth, /^\d+\.\d+\.\d+/);
  assert.ok(stats.share.reduce((sum, s) => sum + s.downloads, 0) <= stats.downloads);
  assert.match(JSON.stringify(stats), /^[\x20-\x7e]+$/);
  for (const { files } of stats.chart) assert.deepEqual(files, [...files].sort((a, b) => a[0] - b[0]));
});

// ---------- the language router at / ----------

test("/ sends Chinese browsers to /zh/ and everyone else to /en/", () => {
  const [, script] = other["index.html"].match(/<script>([\s\S]*?)<\/script>/);
  const go = (navigator, hash = "") => {
    let target;
    runInNewContext(script, { navigator, location: { hash, replace: (url) => (target = url) } });
    return target;
  };
  for (const language of ["zh", "zh-CN", "zh-TW", "ZH-hant"]) assert.equal(go({ language }), "zh/", language);
  for (const language of ["en-US", "en", "ja", "fr-FR", "xx", "", undefined, null]) assert.equal(go({ language }), "en/", String(language));
  assert.equal(go({}), "en/");
  assert.equal(go({ language: "zh-CN" }, "#rule"), "zh/#rule");
  assert.equal(go({ language: "ja" }, "#rule"), "en/#rule");
  assert.match(other["index.html"], /<noscript><meta http-equiv="refresh" content="0;url=en\/"><\/noscript>/);
});

// ---------- the 404 page ----------

const env = {
  ASSETS: {
    fetch: async (request) => {
      const { pathname } = new URL(request.url);
      if (pathname === "/404") return new Response("page", { status: 200 });
      if (pathname === "/real/") return new Response("real", { status: 200 });
      return new Response(null, { status: 404 });
    },
  },
};
const ask = (path, init) => withNotFoundPage(new Request(`https://sc117.org${path}`, init), env);
const html = { accept: "text/html,*/*" };

test("a browser asking for a missing page gets the 404 page, with status 404", async () => {
  const response = await ask("/nope/deep", { headers: html });
  assert.equal(response.status, 404);
  assert.equal(await response.text(), "page");
  assert.match(response.headers.get("content-type"), /text\/html/);
});

test("other requests are answered as before", async () => {
  assert.equal(await (await ask("/real/", { headers: html })).text(), "real");
  assert.equal(await (await ask("/nope.png", { headers: { accept: "image/*" } })).text(), "");
  const post = await ask("/nope", { method: "POST", headers: html });
  assert.equal(post.status, 404);
  assert.equal(await post.text(), "");
});
