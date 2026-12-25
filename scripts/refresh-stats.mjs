// Refresh home/stats.json from the public Hugging Face and GitHub endpoints, then re-render the
// home pages with it.
//
//   node scripts/refresh-stats.mjs            fetch, write home/stats.json, render the pages
//   node scripts/refresh-stats.mjs --dry-run  fetch and print what would change, write nothing
//
// No dependencies and no account: every endpoint is public. Visitors never call them; the
// numbers are written into the HTML. If anything looks wrong (a request fails, a repo in CHART
// has no matching file, a total shrinks to nothing) the script stops before writing.

import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { renderAll } from "./render-home.mjs";

const OWNER = "SC117";
const HF = "https://huggingface.co/api/models";
const PLINTH = "Scorp1o117/Plinth";
const OUT = fileURLToPath(new URL("../home/stats.json", import.meta.url));

// How many models get their own block in the "where the downloads went" bar.
const SHARE_COUNT = 5;

// The rows of the "what fits on this card" chart, in page order. `icon` is a file in
// public/assets/home/icons/, or a single letter for a model family without a logo we can use.
// `skip` leaves out files that would only crowd a row.
const CHART = [
  { name: "Spark-X2.6-4B", icon: "spark-color", repo: "Spark-X2.6-4B-abliterated-FIT-GGUF" },
  { name: "Ling-3.0-tiny", icon: "ling-color", repo: "Ling-3.0-tiny-abliterated-APEX-GGUF" },
  { name: "gemma-4-12B-it", icon: "gemma-blue", repo: "Gemma-4-12B-it-heretic-GGUF" },
  { name: "Ornith-1.0-9B", icon: "O", repo: "Ornith-1.0-9B-heretic-MTP-GGUF" },
  { name: "Qwen3.8-27B", icon: "qwen-color", repo: "Qwen3.8-27B-Uncensored-FIT-GGUF" },
  { name: "Inkling-2-Mini", icon: "I", repo: "Inkling-2-Mini-abliterated-FIT-GGUF" },
  { name: "gemma-4-26B-A4B", icon: "gemma-blue", repo: "gemma-4-26B-A4B-it-qat-heretic-GGUF" },
  { name: "occamy-1.0", icon: "O", repo: "occamy-1.0-abliterated-FIT-GGUF", skip: /APEX-I-(MINI|COMPACT|BALANCED)/ },
  { name: "Ornith-1.5-35B-A3B", icon: "O", repo: "Ornith-1.5-35B-A3B-Heretic-MTP-APEX-GGUF" },
  { name: "Qwen3.6-35B-A3B", icon: "qwen-color", repo: "Qwen3.6-35B-A3B-uncensored-heretic-Native-MTP-Preserved-APEX-GGUF" },
];

// The four files behind the ruler in the first screen, largest first. The picture has one look
// per step (home/js/hero.js), so the number of steps is fixed.
const LADDER = { name: "Ornith-1.0-9B", repo: "Ornith-1.0-9B-heretic-MTP-GGUF", steps: ["BF16", "Q8_0", "Q6_K", "Q4_K_M"] };

// The FIT-GGUF demo: every "FIT-<target>G-<quant>" file in this repo.
const FIT_REPO = "Qwen3.8-27B-Uncensored-FIT-GGUF";

const gib = (bytes) => Math.round((bytes / 2 ** 30) * 100) / 100;

async function get(url, options) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000), ...options });
  if (!response.ok && !(options?.redirect === "manual" && response.status < 400)) {
    throw new Error(`${url} answered ${response.status}`);
  }
  return response;
}

async function listModels() {
  const fields = ["downloads", "downloadsAllTime", "likes"].map((f) => `expand[]=${f}`).join("&");
  let url = `${HF}?author=${OWNER}&limit=100&${fields}`;
  const models = [];
  while (url) {
    const response = await get(url);
    models.push(...(await response.json()));
    url = response.headers.get("link")?.match(/<([^>]+)>;\s*rel="next"/)?.[1];
  }
  if (!models.length || models.some((m) => !Number.isFinite(m.downloadsAllTime) || !Number.isFinite(m.likes))) {
    throw new Error("the model list is empty or has no download counts");
  }
  return models.sort((a, b) => b.downloadsAllTime - a.downloadsAllTime);
}

const trees = new Map();
function ggufFiles(repo) {
  if (!trees.has(repo)) {
    trees.set(repo, get(`${HF}/${OWNER}/${repo}/tree/main?recursive=true`).then(async (response) => {
      const files = (await response.json()).filter((f) => /\.gguf$/i.test(f.path) && !/mmproj|imatrix/i.test(f.path));
      return files.map((f) => ({ name: f.path.split("/").pop().replace(/\.gguf$/i, ""), size: gib(f.size) }));
    }));
  }
  return trees.get(repo);
}

// "…-FIT-BALANCED-3G-Q4_K_M" -> "Q4_K_M", "…-APEX-I-Compact" -> "Compact"
export function quantOf(name) {
  const quant = name.match(/((?:UD-)?I?Q\d_[A-Z0-9_]+|BF16|F16)$/i)?.[1];
  if (quant) return quant;
  const tier = name.split("-").pop();
  return tier[0].toUpperCase() + tier.slice(1).toLowerCase();
}

export function shortName(id) {
  return id
    .replace(/^[^/]+\//, "")
    .replace(/-(abliterated|uncensored|heretic)/gi, "")
    .replace(/-(UD-GGUF|GSQ-RCO|Basalt|Strata|(?:MTP-)?APEX|FIT)(?:-GGUF)?$/i, " $1");
}

export function familyOf(id) {
  const name = id.toLowerCase();
  return ["qwen", "gemma", "spark", "ling"].find((f) => new RegExp(`(^|[^a-z])${f}`).test(name)) ?? "huggingface";
}

async function plinthRelease() {
  // releases/latest redirects to the tag, which needs no API quota
  const response = await get(`https://github.com/${PLINTH}/releases/latest`, { redirect: "manual" });
  const version = response.headers.get("location")?.match(/\/releases\/tag\/v?(\d+\.\d+\.\d+)$/)?.[1];
  if (!version) throw new Error("could not read the latest Plinth release");
  return version;
}

async function collect() {
  const [models, plinth, ladderFiles, fitFiles, ...chartFiles] = await Promise.all([
    listModels(),
    plinthRelease(),
    ggufFiles(LADDER.repo),
    ggufFiles(FIT_REPO),
    ...CHART.map((row) => ggufFiles(row.repo)),
  ]);

  const chart = CHART.map(({ name, icon, skip }, i) => {
    const files = chartFiles[i]
      .map((f) => [f.size, quantOf(f.name), f.name])
      .filter(([size, quant, file]) => !/^b?f16$/i.test(quant) && size <= 32 && !skip?.test(file))
      .map(([size, quant]) => [size, quant])
      .sort((a, b) => a[0] - b[0]);
    if (!files.length) throw new Error(`no chart files for ${name}`);
    return { name, icon, files };
  });

  const ladder = LADDER.steps.map((quant) => {
    const file = ladderFiles.find((f) => quantOf(f.name) === quant);
    if (!file) throw new Error(`no ${quant} file in ${LADDER.repo}`);
    return [quant, file.size];
  });

  const fit = fitFiles
    .map((f) => f.name.match(/-FIT-([\d.]+)G-(.+)$/))
    .filter(Boolean)
    .map(([, target, quant]) => [Number(target), quant])
    .sort((a, b) => a[0] - b[0]);
  if (fit.length < 5) throw new Error(`only ${fit.length} FIT sizes in ${FIT_REPO}`);

  const sum = (key) => models.reduce((total, m) => total + m[key], 0);
  return {
    date: new Date().toISOString().slice(0, 10),
    models: models.length,
    downloads: sum("downloadsAllTime"),
    likes: sum("likes"),
    plinth,
    share: models.slice(0, SHARE_COUNT).map((m) => ({ name: shortName(m.id), icon: familyOf(m.id), downloads: m.downloadsAllTime })),
    ladder: { name: LADDER.name, files: ladder },
    fit: { name: "Qwen3.8-27B", files: fit },
    chart,
  };
}

// One entry per line for the short arrays, so a refresh gives a readable diff.
const serialise = (stats) =>
  JSON.stringify(stats, null, 2).replace(/\[\s+([^\[\]{}]+?)\s+\]/g, (_, body) => `[${body.replace(/\s*\n\s*/g, " ")}]`) + "\n";

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const before = JSON.parse(await readFile(OUT, "utf8").catch(() => "{}"));
  const stats = await collect();
  for (const key of ["date", "models", "downloads", "likes", "plinth"]) {
    console.log(`${key.padEnd(10)} ${before[key] ?? "none"} -> ${stats[key]}`);
  }
  if (dryRun) return console.log("dry run: nothing written");
  await writeFile(OUT, serialise(stats));
  for (const file of await renderAll()) console.log(`rendered ${file}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
