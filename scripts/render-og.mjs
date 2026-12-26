// Take the 1200×630 share pictures of the home pages from home/og.html, in an installed browser.
//
//   npm install --no-save playwright-core sharp   once
//   node scripts/render-og.mjs                    needs Edge; BROWSER=chrome for Chrome
//
// Writes public/assets/home/og-zh.jpg and og-en.jpg, and public/assets/og.png for the address
// without a language. Run it after changing the headline, the mountain or the font.

import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");
const sharp = require("sharp");
const root = new URL("../", import.meta.url);
const TYPES = { html: "text/html", css: "text/css", js: "text/javascript", svg: "image/svg+xml", png: "image/png", woff2: "font/woff2" };

const copy = async (lang) => JSON.parse(await readFile(new URL(`home/i18n/${lang}.json`, root), "utf8"));
const [zh, en] = await Promise.all([copy("zh"), copy("en")]);
const PICTURES = [
  { file: "public/assets/home/og-zh.jpg", lang: "zh-CN", h1: zh.h1, p: zh.og_description },
  { file: "public/assets/home/og-en.jpg", lang: "en", h1: en.h1, p: en.og_description },
  { file: "public/assets/og.png", lang: "en", h1: "SC117", p: `${zh.og_description}<br>${en.og_description}` },
];

const browser = await chromium.launch({ channel: process.env.BROWSER || "msedge" });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
page.on("pageerror", (error) => { throw error; });
// the repo itself, under a name of its own: modules and WebGL textures do not work from file://
await page.route("http://repo.test/**", async (route) => {
  const path = new URL(route.request().url()).pathname.slice(1);
  const body = await readFile(new URL(path, root)).catch(() => null);
  if (!body) return route.fulfill({ status: 404 });
  return route.fulfill({ body, contentType: TYPES[path.split(".").pop()] || "application/octet-stream" });
});

for (const { file, lang, h1, p } of PICTURES) {
  await page.goto("http://repo.test/home/og.html");
  await page.evaluate(([lang, h1, p]) => {
    document.documentElement.lang = lang;
    document.querySelector("h1").innerHTML = h1;
    document.body.classList.toggle("both", p.includes("<br>"));
    document.querySelector("p").innerHTML = p;
  }, [lang, h1, p]);
  await page.waitForFunction(() => window.drawn);
  await page.evaluate(() => document.fonts.ready);
  const shot = sharp(await page.screenshot());
  const out = fileURLToPath(new URL(file, root));
  const { size } = await (file.endsWith("png") ? shot.png({ palette: true, colours: 256, dither: 0.8 }) : shot.jpeg({ quality: 82, mozjpeg: true })).toFile(out);
  console.log(`${file}  ${(size / 1024).toFixed(0)} KB`);
}
await browser.close();
