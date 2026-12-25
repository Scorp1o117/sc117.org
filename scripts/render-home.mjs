// Render public/zh/index.html and public/en/index.html from home/page.html, the copy in
// home/i18n/*.json and the numbers in home/stats.json. No dependencies.
//
//   node scripts/render-home.mjs
//
// Run it after changing the copy, the template or the numbers. scripts/build-home.mjs (CSS, JS,
// pictures) and scripts/refresh-stats.mjs (numbers) both run it for you.
//
// Placeholders: {{name}} is a string from the copy file, a number derived from the stats, or one
// of the HTML fragments built below. The copy may use placeholders too. An unknown name throws.

import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
const text = (path) => readFile(new URL(path, root), "utf8");
const LANGS = ["zh", "en"];

export const CHART_MAX = 32; // GB, the right end of the chart
export const FILL = 0.85; // a file may take this much of the VRAM; the rest is for context
export const START_GB = 24;

export const escape = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const thousands = (n) => n.toLocaleString("en-US");
const percent = (g) => `${+((g / CHART_MAX) * 100).toFixed(3)}%`;
const icon = (name, attrs = "") => `<img src="../assets/home/icons/${name}" alt=""${attrs}>`;
const glyph = (name, cls = "") => `<svg class="i${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;

// a model name that must not break at its hyphens
const whole = (name) => `<span class="nb">${escape(name)}</span>`;

function dateText(iso, lang) {
  const [y, m, d] = iso.split("-").map(Number);
  if (lang === "zh") return `${y} 年 ${m} 月 ${d} 日`;
  const month = new Date(Date.UTC(y, m - 1, d)).toLocaleString("en-GB", { month: "long", timeZone: "UTC" });
  return `${d} ${month} ${y}`;
}

// 28215734 -> "2821 万" / "28.2 million", always rounded down
function roughly(n, lang) {
  return lang === "zh" ? `${Math.floor(n / 1e4)} 万` : `${(Math.floor(n / 1e5) / 10).toFixed(1)} million`;
}

// ---------- fragments ----------

const ACCOUNTS = {
  bilibili: { glyph: "bilibili", href: "https://space.bilibili.com/14075017" },
  x: { glyph: "x", href: "https://x.com/Scorp1o_117" },
  huggingface: { glyph: "huggingface", href: "https://huggingface.co/SC117" },
  github: { glyph: "github", href: "https://github.com/Scorp1o117" },
  // no public profile link: the button copies the account number
  douyin: { glyph: "tiktok", id: "Scorpio_117" },
  xiaohongshu: { glyph: "xiaohongshu", id: "8087563504", wide: true },
};
const ORDER = {
  zh: ["bilibili", "x", "huggingface", "github", "douyin", "xiaohongshu"],
  en: ["x", "huggingface", "github", "bilibili", "douyin", "xiaohongshu"],
};

export function social(copy, lang) {
  return ORDER[lang].map((key) => {
    const account = ACCOUNTS[key];
    const label = copy[`soc_${key}`];
    const mark = glyph(account.glyph, account.wide ? " wide" : "");
    if (account.href) return `<li><a href="${account.href}">${mark}${label}</a></li>`;
    const aria = escape(copy.copy_id.replace("{name}", copy[`soc_${key}_name`]).replace("{id}", account.id));
    return `<li><button type="button" data-id="${account.id}" aria-label="${aria}">${mark}<span>${label}</span><span class="nojs">${account.id}</span></button></li>`;
  }).join("");
}

function tick(x, y1, label) {
  const line = `<line x1="${x}" x2="${x}" y1="${y1}" y2="80"/>`;
  return label ? `${line}<text x="${x}" y="14" class="${label.cls}">${label.text}</text>` : line;
}

function ticks(from, to, major, unit) {
  let out = "";
  for (let g = from; g <= to; g++) {
    const x = `${+(((g - from) / (to - from)) * 100).toFixed(3)}%`;
    const isMajor = g % major === 0;
    const cls = [g === from ? "first" : g === to ? "last" : "", g % 8 ? "odd" : ""].join(" ").trim();
    out += tick(x, isMajor ? 56 : 66, isMajor && { text: g + unit, cls });
  }
  return out;
}

function chart(stats, copy) {
  return stats.chart.map(({ name, icon: mark, files }) => {
    const best = files.findLastIndex(([size]) => size <= START_GB * FILL);
    const logo = mark.length > 1 ? icon(`${mark}.svg`, ' width="26" height="26" loading="lazy"') : `<u aria-hidden="true">${mark}</u>`;
    const dots = files.map(([size, quant], i) => {
      const cls = [i <= best ? "ok" : "", i === best ? "best" : ""].join(" ").trim();
      return `<i${cls ? ` class="${cls}"` : ""} style="left:${percent(size)}" data-f="${size} ${escape(quant)}"></i>`;
    }).join("");
    const label = best < 0 ? "<em></em>" : `<em style="left:${percent(files[best][0])}">${files[best][0]} GiB</em>`;
    const all = files.map(([size, quant]) => `${quant} ${size} GiB`).join(copy.list_sep);
    return `<div class="m"><span>${logo}${escape(name)}</span><div aria-hidden="true">${dots}${label}</div><p class="sr">${escape(all)}</p></div>`;
  }).join("\n");
}

function shareList(stats, copy) {
  const top = stats.share.map((s) => [s.name, s.downloads]);
  const rest = stats.downloads - top.reduce((total, [, n]) => total + n, 0);
  return [...top, [copy.js.others.replace("{n}", stats.models - top.length), rest]]
    .map(([name, n]) => `<li><b>${escape(name)}</b> ${copy.js.share.replace("{n}", thousands(n)).replace("{p}", ((n / stats.downloads) * 100).toFixed(1))}</li>`)
    .join("");
}

// The big number is set in digits of a fixed width, so its size follows from how many there are.
function bigEm(n) {
  const digits = String(n).length;
  return +(digits * 0.505 + Math.floor((digits - 1) / 3) * 0.21).toFixed(3);
}

// ---------- rendering ----------

function fill(template, values) {
  let out = template;
  for (let depth = 0; out.includes("{{"); depth++) {
    if (depth > 4) throw new Error("placeholders nest too deep");
    out = out.replace(/\{\{([\w.]+)\}\}/g, (_, key) => {
      if (values[key] === undefined) throw new Error(`unknown placeholder {{${key}}}`);
      return values[key];
    });
  }
  return out;
}

export const symbols = async (names) =>
  (await Promise.all(names.map(async (name) => {
    const svg = await text(`home/icons/${name}.svg`);
    const box = svg.match(/viewBox="([^"]+)"/)[1];
    const body = svg.slice(svg.indexOf(">") + 1, svg.lastIndexOf("</svg>")).trim();
    const rule = /fill-rule="evenodd"/.test(svg.slice(0, svg.indexOf(">"))) ? ' fill-rule="evenodd"' : "";
    return `<symbol id="i-${name}" viewBox="${box}"${rule}>${body}</symbol>`;
  }))).join("");

export const version = async (path) =>
  createHash("sha256").update(await readFile(new URL(path, root))).digest("hex").slice(0, 8);

export async function renderPage(lang) {
  const [template, copy, stats] = await Promise.all([
    text("home/page.html"),
    text(`home/i18n/${lang}.json`).then(JSON.parse),
    text("home/stats.json").then(JSON.parse),
  ]);
  const fitStart = 3;
  const { js, ...strings } = copy;
  const pageData = {
    total: stats.downloads,
    models: stats.models,
    share: stats.share,
    ladder: stats.ladder.files,
    fit: stats.fit.files,
    t: js,
  };
  return fill(template, {
    ...strings,
    models: stats.models,
    likes: thousands(stats.likes),
    downloads: thousands(stats.downloads),
    downloads_rough: roughly(stats.downloads, lang),
    date: `<time datetime="${stats.date}">${dateText(stats.date, lang)}</time>`,
    plinth: stats.plinth,
    ladder_name: whole(stats.ladder.name),
    ladder_quant: stats.ladder.files[0][0],
    ladder_size: stats.ladder.files[0][1].toFixed(2),
    fit_name: whole(stats.fit.name),
    fit_count: stats.fit.files.length,
    fit_last: stats.fit.files.length - 1,
    fit_size: stats.fit.files[fitStart][0].toFixed(1),
    fit_quant: stats.fit.files[fitStart][1],
    big_em: bigEm(stats.downloads),
    social: social(copy, lang),
    hero_ticks: ticks(8, 32, 4, " GB"),
    chart_ticks: ticks(0, CHART_MAX, 8, ""),
    chart: chart(stats, copy),
    share_list: shareList(stats, copy),
    symbols: await symbols(["huggingface", "github", "bilibili", "x", "tiktok", "xiaohongshu", "kofi"]),
    css_v: await version("public/assets/home/home.css"),
    font_v: await version(`public/assets/home/fonts/rhr-500-${lang}.woff2`),
    js_v: await version("public/assets/home/home.js"),
    data: JSON.stringify(pageData).replace(/</g, "\\u003c"),
  });
}

export async function renderAll() {
  return Promise.all(LANGS.map(async (lang) => {
    const file = `public/${lang}/index.html`;
    await writeFile(new URL(file, root), await renderPage(lang));
    return file;
  }));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const file of await renderAll()) console.log(`rendered ${file}`);
}
