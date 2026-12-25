// Build what the home pages load, from home/ into public/assets/home/, then render the pages.
//
//   npm install --no-save esbuild sharp     once
//   node scripts/build-home.mjs             CSS, JS, icons, pages
//   node scripts/build-home.mjs --pictures  also the mountain (AVIF and WebP), when the art changed
//
// The site itself has no build step: public/ is what gets deployed, and the output of this script
// is committed. Changing only numbers or copy does not need it; see scripts/render-home.mjs.

import { createRequire } from "node:module";
import { cp, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { renderAll, version } from "./render-home.mjs";

const require = createRequire(import.meta.url);
const esbuild = require("esbuild");
const at = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const OUT = at("public/assets/home");

// ---------- icons: some as they are, some in one flat colour for the canvases ----------
const PLAIN = ["qwen-color", "gemma-color", "spark-color", "ling-color", "huggingface-color", "plinth-wordmark", "plinth-app", "fit-gguf-mark-light", "fit-gguf-logo-light"];
const TINTED = [
  ["gemma", "gemma-blue", "#1f4fc4"],
  ["plinth-wordmark", "plinth-wordmark-white", "#fff"],
  ...["qwen", "gemma", "spark", "ling", "huggingface"].flatMap((n) => [[n, `${n}-white`, "#fff"], [n, `${n}-ink`, "#0a0f1a"]]),
];
await rm(`${OUT}/icons`, { recursive: true, force: true });
await mkdir(`${OUT}/icons`, { recursive: true });
await Promise.all([
  ...PLAIN.map((name) => cp(at(`home/icons/${name}.svg`), `${OUT}/icons/${name}.svg`)),
  cp(at("home/icons/bench.png"), `${OUT}/icons/bench.png`),
  ...TINTED.map(async ([from, to, colour]) =>
    writeFile(`${OUT}/icons/${to}.svg`, (await readFile(at(`home/icons/${from}.svg`), "utf8")).replace(/currentColor|#161718/g, colour))),
]);

// ---------- CSS and JS ----------
const ranges = JSON.parse(await readFile(at("home/fonts.json"), "utf8"));
let css = (await readFile(at("home/home.css"), "utf8")).replaceAll("EN_RANGE", ranges.en).replaceAll("ZH_RANGE", ranges.zh);
// the files are cached for good, so their addresses change with their content
for (const [, file] of css.matchAll(/url\((fonts\/[\w-]+\.woff2)\)/g)) css = css.replace(`(${file})`, `(${file}?v=${await version(`public/assets/home/${file}`)})`);
const target = ["chrome105", "edge105", "firefox121", "safari16"];
const [style, script] = await Promise.all([
  esbuild.transform(css, { loader: "css", minify: true, target }),
  esbuild.build({ entryPoints: [at("home/js/main.js")], bundle: true, minify: true, format: "esm", charset: "utf8", target, write: false }),
]);
await writeFile(`${OUT}/home.css`, style.code);
await writeFile(`${OUT}/home.js`, script.outputFiles[0].text);

// ---------- the mountain ----------
if (process.argv.includes("--pictures")) {
  const sharp = require("sharp");
  await Promise.all([
    sharp(at("home/art/ridge.png")).avif({ quality: 60, effort: 6 }).toFile(`${OUT}/ridge.avif`),
    sharp(at("home/art/ridge.png")).webp({ quality: 82, effort: 6 }).toFile(`${OUT}/ridge.webp`),
  ]);
}

for (const file of ["home.css", "home.js", "ridge.avif", "ridge.webp"]) {
  const zipped = /css|js$/.test(file) ? `, ${(gzipSync(await readFile(`${OUT}/${file}`)).length / 1024).toFixed(1)} KB gzipped` : "";
  console.log(`${file}  ${((await stat(`${OUT}/${file}`)).size / 1024).toFixed(1)} KB${zipped}`);
}
for (const file of await renderAll()) console.log(`rendered ${file}`);
