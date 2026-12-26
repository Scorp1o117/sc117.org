// Take the 1200×630 share pictures of /support/ from support/og.html, in an installed browser.
//
//   npm install --no-save playwright-core sharp   once
//   node scripts/render-support-og.mjs            needs Edge; BROWSER=chrome for Chrome
//
// Writes public/assets/support/og.jpg (English) and og-zh.jpg (Chinese, for /support/zh/). Run it
// after changing the headline, the card or the font.

import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");
const sharp = require("sharp");
const root = new URL("../", import.meta.url);
const TYPES = { html: "text/html", css: "text/css", js: "text/javascript", svg: "image/svg+xml", woff2: "font/woff2" };

const browser = await chromium.launch({ channel: process.env.BROWSER || "msedge" });
// reduced motion: the card is drawn as it ends up
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, reducedMotion: "reduce" });
page.on("pageerror", (error) => { throw error; });
await page.route("http://repo.test/**", async (route) => {
  const path = new URL(route.request().url()).pathname.slice(1);
  const body = await readFile(new URL(path, root)).catch(() => null);
  if (!body) return route.fulfill({ status: 404 });
  return route.fulfill({ body, contentType: TYPES[path.split(".").pop()] || "application/octet-stream" });
});

for (const [lang, tag, file] of [["en", "en", "og.jpg"], ["zh", "zh-CN", "og-zh.jpg"]]) {
  const copy = JSON.parse(await readFile(new URL(`support/i18n/${lang}.json`, root), "utf8"));
  await page.goto("http://repo.test/support/og.html");
  await page.evaluate(([tag, h1, p]) => {
    document.documentElement.lang = tag;
    document.querySelector("h1").innerHTML = h1;
    document.querySelector("p").textContent = p;
  }, [tag, copy.h1, copy.og_description]);
  await page.waitForFunction(() => window.drawn);
  await page.evaluate(() => document.fonts.ready);
  const { size } = await sharp(await page.screenshot()).jpeg({ quality: 86, mozjpeg: true }).toFile(fileURLToPath(new URL(`public/assets/support/${file}`, root)));
  console.log(`public/assets/support/${file}  ${(size / 1024).toFixed(0)} KB`);
}
await browser.close();
