// Render public/support/index.html from support/page.html and the copy in support/i18n/*.json.
// No dependencies.
//
//   node scripts/render-support.mjs
//
// One page holds both languages: the visitor's is picked before the first paint and the other one
// stays hidden. {{name}} becomes both versions of a string, {{en.name}} one of them as plain text,
// {{@name}} an aria-label that support.js switches with the language. An unknown name throws.
// The menu, the accounts and their icons come from the home pages (scripts/render-home.mjs).

import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { escape, social, symbols, version } from "./render-home.mjs";
import { ORDER_URL } from "../support/js/format.js";

const root = new URL("../", import.meta.url);
const text = (path) => readFile(new URL(path, root), "utf8");
const json = async (path) => JSON.parse(await text(path));
const LANGS = ["en", "zh"];
const CHAINS = ["evm", "solana", "bitcoin"];

const line = (name) => `<svg class="l" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const attr = (lang) => `data-t="${lang}"${lang === "zh" ? ' lang="zh-CN"' : ""}`;
const both = (en, zh) => (en === zh ? en : `<span ${attr("en")}>${en}</span><span ${attr("zh")}>${zh}</span>`);
// ¥ is set a little smaller than the digits
const AMOUNT = '<span class="amt" data-amt>¥5</span>';

const chain = (name) => `<div class="chain" id="p-${name}" role="tabpanel" aria-labelledby="c-${name}" data-chain="${name}">
<p class="net">{{net_${name}}}</p>
<p class="warn">${line("warn")}<span>{{warn}}</span></p>
<div class="to jsonly"><div class="qr" data-qr role="img"{{@qr}}></div><code data-addr></code></div>
<button type="button" class="buy jsonly" data-copy><span class="idle">${line("copy")}{{copy}}</span><span class="done" aria-hidden="true">${line("check")}{{copied}}</span></button>
</div>`;

function nav(home) {
  const of = (lang) => {
    const t = home[lang], page = `../${lang}/`;
    const [other, name, label] = lang === "zh" ? ["en", "EN", ' aria-label="EN, English"'] : ["zh", "中文", ""];
    return `<nav ${attr(lang)} aria-label="${escape(t.nav_label)}"><a href="${page}#rule">${t.nav_rule}</a><a href="${page}#proj">${t.nav_tools}</a><a href="#pay" aria-current="page">${t.nav_support}</a><a href="https://huggingface.co/SC117"><svg class="i" aria-hidden="true"><use href="#i-huggingface"/></svg>Hugging Face</a><a class="gh" href="https://github.com/Scorp1o117"><svg class="i" aria-hidden="true"><use href="#i-github"/></svg>GitHub</a><a class="lang" href="?lang=${other}" data-set-lang="${other}" lang="${other === "zh" ? "zh-CN" : "en"}" hreflang="${other === "zh" ? "zh-CN" : "en"}"${label}>${name}</a></nav>`;
  };
  return LANGS.map(of).join("");
}

export async function renderSupport() {
  const [template, en, zh, homeEn, homeZh] = await Promise.all([
    text("support/page.html"), json("support/i18n/en.json"), json("support/i18n/zh.json"), json("home/i18n/en.json"), json("home/i18n/zh.json"),
  ]);
  const copy = { en, zh }, home = { en: homeEn, zh: homeZh };
  const font = async (path) => `../assets/${path}?v=${await version(`public/assets/${path}`)}`;
  const fonts = {
    en: [await font("home/fonts/rhr-500-en.woff2")],
    zh: [await font("home/fonts/rhr-500-zh.woff2"), await font("support/fonts/rhr-500-more.woff2")],
  };
  const preset = [5, 20, 50].map((n) => `<a href="${ORDER_URL}${n}.00">¥${n}</a>`).join(" ");
  const values = {
    amt: AMOUNT,
    check: line("check"), out: line("out"), go: line("go"),
    order_url: escape(ORDER_URL),
    nojs_amounts: `<span lang="zh-CN">没有启用 JavaScript，默认显示英文。直接选金额：</span> ${escape(preset).replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')}`,
    chains: CHAINS.map(chain).join("\n"),
    nav: nav(home),
    social: LANGS.map((lang) => `<ul class="soc" ${attr(lang)} aria-label="${escape(home[lang].soc_label)}">${social(home[lang], lang)}</ul>`).join(""),
    symbols: await symbols(["huggingface", "github", "bilibili", "x", "tiktok", "xiaohongshu", "kofi"]),
    zh_title_js: JSON.stringify(zh.title),
    preload: JSON.stringify(fonts).replace(/"/g, "'"),
    home_css_v: await version("public/assets/home/home.css"),
    css_v: await version("public/assets/support/support.css"),
    js_v: await version("public/assets/support/support.js"),
    buddy_v: await version("public/assets/support/buddy.js"),
    sprite_v: await version("public/assets/support/117-sprite.png"),
    data: JSON.stringify({ t: Object.fromEntries(LANGS.map((lang) => [lang, { title: copy[lang].title, ...copy[lang].js, aria: copy[lang].aria }])) }).replace(/</g, "\\u003c"),
  };
  const get = (from, key) => key.split(".").reduce((o, k) => o?.[k], from);
  let out = template;
  for (let depth = 0; out.includes("{{"); depth++) {
    if (depth > 4) throw new Error("placeholders nest too deep");
    out = out.replace(/\{\{(@?[\w.]+)\}\}/g, (whole, key) => {
      if (key[0] === "@") {
        if (!en.aria[key.slice(1)]) throw new Error(`unknown label ${whole}`);
        return ` aria-label="${escape(en.aria[key.slice(1)])}" data-label="${key.slice(1)}"`;
      }
      if (values[key] !== undefined) return values[key];
      const one = get(copy, key);
      if (typeof one === "string") return escape(one);
      if (typeof en[key] !== "string") throw new Error(`unknown placeholder ${whole}`);
      return both(en[key], zh[key]);
    });
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await writeFile(new URL("public/support/index.html", root), await renderSupport());
  console.log("rendered public/support/index.html");
}
