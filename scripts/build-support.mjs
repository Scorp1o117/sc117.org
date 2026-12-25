// Build what /support/ loads, from support/ into public/assets/support/, then render the page.
//
//   npm install --no-save esbuild     once
//   node scripts/build-support.mjs
//
// The page also loads public/assets/home/home.css and its fonts: run this again after
// scripts/build-home.mjs has changed them.

import { createRequire } from "node:module";
import { readFile, stat, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { version } from "./render-home.mjs";
import { renderSupport } from "./render-support.mjs";

const require = createRequire(import.meta.url);
const esbuild = require("esbuild");
const at = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const OUT = at("public/assets/support");
const target = ["chrome105", "edge105", "firefox121", "safari16"];

const ranges = JSON.parse(await readFile(at("support/fonts.json"), "utf8"));
let css = (await readFile(at("support/support.css"), "utf8")).replaceAll("SIGN_RANGE", ranges.sign).replaceAll("MORE_RANGE", ranges.more).replaceAll("SAID_RANGE", ranges.said);
// same addresses as home.css uses, so a visitor from the home page has these files already
for (const [whole, path] of css.matchAll(/url\(((?:\.\.\/home\/)?fonts\/[\w-]+\.woff2)\)/g)) {
  const file = path.startsWith("..") ? `public/assets/${path.slice(3)}` : `public/assets/support/${path}`;
  css = css.replace(whole, `url(${path}?v=${await version(file)})`);
}
const bundle = (file) => esbuild.build({ entryPoints: [at(`support/js/${file}`)], bundle: true, minify: true, format: "esm", charset: "utf8", target, write: false });
const [style, script, buddy] = await Promise.all([
  esbuild.transform(css, { loader: "css", minify: true, target }),
  bundle("main.js"),
  bundle("buddy.js"),
]);
await writeFile(`${OUT}/support.css`, style.code);
await writeFile(`${OUT}/support.js`, script.outputFiles[0].text);
await writeFile(`${OUT}/buddy.js`, buddy.outputFiles[0].text);
await writeFile(at("public/support/index.html"), await renderSupport());

for (const file of [`${OUT}/support.css`, `${OUT}/support.js`, `${OUT}/buddy.js`, at("public/support/index.html")]) {
  console.log(`${file.split(/[\\/]/).slice(-2).join("/")}  ${((await stat(file)).size / 1024).toFixed(1)} KB, ${(gzipSync(await readFile(file)).length / 1024).toFixed(1)} KB gzipped`);
}
