# sc117.org 站点实现规格（Design Contract v3）

方向 **A · 基座**。配色**保持 Plinth 的 Basalt 不动**（纸色 + 近黑 + 赭红），只把 `117-brand-pack` 的**主标志**引进来。内容、令牌、结构、验收都在这里；实现时不得自行改文案或加板块。

品牌来源：`C:\Users\15403\Pictures\117-brand-pack`，已复制到 `public/assets/brand/`（原文件不动）。

## 0. 产出结构

```
public/
  index.html          语言路由（见 §5）
  zh/index.html       中文主页（主推）
  en/index.html       English home
  assets/tokens.css   设计令牌（唯一色板来源）
  assets/site.css     布局与组件
  assets/brand/…      品牌包副本（已就位，不要改）
  assets/og.html      1200×630 OG 图源（维护者另行栅格化为 og.png）
  robots.txt
  sitemap.xml
README.md
```

- 纯静态：零框架、零构建、零第三方请求（无 CDN、无外部字体、无埋点、无分析）。
- 引用一律相对路径（`../assets/...`）。
- 不生成 `/docs/`、`/blog/`、`/api/`。

## 1. 品牌资产用法

| 文件 | 用途 |
|---|---|
| `assets/brand/117-primary.svg` | 导航左标志，高 **26px**；OG 图 |
| `assets/brand/117-white.svg` | 深色页脚内的标志，高 **20px** |
| `assets/brand/117-avatar-light.svg` | `<link rel="icon" type="image/svg+xml">` |
| `assets/brand/117-avatar-light-32.png` / `-64.png` | favicon PNG 兜底（`sizes="32x32"` / `"64x64"`） |

规则（品牌包 README）：
- 标志不拉伸、不改渐变方向、不重画；清空区 ≥ 1 个笔画宽度。
- 头像文件自带底色，不得再去底。
- **品牌蓝只属于标志本身**，不扩散到按钮、链接、数字、背景。

## 2. 设计令牌（tokens.css）

```css
:root{
  color-scheme: light;
  --paper:#E8E8E5;
  --paper-raised:#F4F4F1;
  --surface:#FFFFFF;
  --ink:#131414;
  --slab-1:#0B0C0C;
  --slab-2:#2A2C2C;
  --oxide:#B5482A;
  --text:#4A4D48;
  --muted:#5F6360;
  --faint:#83867F;
  --line:#D3D4CE;
  --line-soft:#DDDED8;
  --radius:11px;
  --shell:1180px;
}
```

- 字体：`'Segoe UI Variable Display','Segoe UI',system-ui,'Microsoft YaHei',sans-serif`；数字/标签：`ui-monospace,'Cascadia Mono',Consolas,monospace`。
- 字号：桌面 h1 58/1.02/-0.045em、h2 19、正文 16、卡文 12.8、标签 11；移动 h1 36、正文 14、卡文 12.5。
- 断点：`≤900px` 单列；`≤1280px` 边距 24；桌面边距 40。

## 3. 页面结构

1. **nav**：`117-primary.svg`(26px) + `SC117`／`项目 模型 关于`（`#projects #models #about`）／`中`（当前反白）`EN` + `GitHub ↗`。
2. **hero**：eyebrow + h1（句号用 `--oxide`）+ lede + `看项目`（→`#projects`）/`模型库 ↗`（→`https://huggingface.co/SC117`）。
3. **slab**：深色条 `--slab-1→--slab-2`，顶部 1px `rgba(255,255,255,.18)`，内含四个铭刻数字。
4. **stats**：三格，数字用 `--ink` 等宽体 30px。
5. **projects**：三张 `--paper-raised` 卡（Plinth / BenchLocal-Results / FIT-GGUF），细边框、无大阴影。
6. **models**：4 行表格 + 右上 `Hugging Face ↗`。
7. **about**：一段话。
8. **footer**：深色，左 `117-white.svg`(20px) + `SC117`，右四个链接。

每页 1 个 `h1`，section 用 `h2`，卡片标题 `h3`；`header/nav/main/section/footer` 齐全。

## 4. 文案（逐字，勿改）

### 4.1 中文 `/zh/`

- title：`SC117 — 本地模型、量化与推理工具`
- description：`SC117 打磨开源模型的本地推理：51 个公开量化模型、BenchLocal-Results 评测数据库、Windows 推理台 Plinth。`
- eyebrow：`OPEN MODELS · LOCAL INFERENCE · QUANTIZATION`
- h1：`把本地模型的<br>地基打好<em>。</em>`
- lede：`SC117 做三件事：把开源权重量化到能跑，把跑起来的模型摆进真实评测，把这一切做成 Windows 上双击就能用的东西。`
- 按钮：`看项目`｜`模型库 ↗`
- slab：`51` 公开模型｜`6.10M` 下载｜`3,156` likes｜`2026-12` 数据更新
- stats：`4` 推理引擎适配（llama.cpp / Strata / PolyStrata / Basalt）｜`14` FIT-GGUF 体积档位（7–13.5 GiB）｜`0` 第三方请求 · 全站静态
- 项目卡：
  - **Plinth** — chip `v0.1 · 开发中` — `Windows 本地大模型一站式推理：先体检硬件，再判断模型能不能跑，然后下载、起引擎，最后给你一个固定的 <code>127.0.0.1:17870/v1</code>。` → `plinth.sc117.org`
  - **BenchLocal-Results** — chip `在线` — `可追溯的本地模型评测数据库：固定硬件上跑同一套题，评分口径公开，每个模型一页，能查来源。` → `bench.sc117.org`
  - **FIT-GGUF** — chip `工具链` — `给一个目标体积，做 tensor 级混合精度，产出可复现的 GGUF。Qwen3.8-27B 首发 14 档，22/22 目标零字节误差。` → `github.com/Scorp1o117/FIT-GGUF`
- 模型表（`模型 / 下载 / likes`）：Qwen3.8-Flash-Next-GSQ-RCO-abliterated 3,619,092 1,063｜Qwen4-35B-A3B-abliterated · UD-GGUF 1,578,002 394｜Swift-1.5-Qwen3.8-Flash-Next · GSQ-RCO 261,344 195｜Qwen4-35B-A3B-abliterated · Strata 255,666 305
- about：`SC117 是一个小规模的开源项目集合：量化与消融实验、公开评测数据、Windows 推理工具。模型与代码都开源，每个数字的口径和限制写在各自仓库里。`
- footer：`SC117`｜GitHub｜Hugging Face｜`X @Scorp1o_117`｜`模型 Apache-2.0 · 站点 MIT`

### 4.2 English `/en/`

- title：`SC117 — open models, quantization, local inference`
- description：`SC117 builds local-first tooling for open models: 51 public quantized releases, the BenchLocal-Results database, and Plinth, a Windows inference app.`
- eyebrow：同中文
- h1：`Local models,<br>on solid ground<em>.</em>`
- lede：`SC117 does three things: quantize open weights until they run, put the running models through real benchmarks, and wrap all of it into something you double-click on Windows.`
- buttons：`Projects`｜`Model library ↗`
- slab：`51` public models｜`6.10M` downloads｜`3,156` likes｜`2026-12` updated
- stats：`4` engine targets (llama.cpp / Strata / PolyStrata / Basalt)｜`14` FIT-GGUF size tiers (7–13.5 GiB)｜`0` third-party requests, fully static
- projects：
  - **Plinth** — chip `v0.1 · in development` — `One Windows app for local models: it checks your hardware, judges whether a model will run before downloading it, fetches the files, starts an engine, and gives every app one fixed address at <code>127.0.0.1:17870/v1</code>.` → `plinth.sc117.org`
  - **BenchLocal-Results** — chip `live` — `A traceable benchmark database: the same task set on fixed hardware, published scoring rules, one page per model, sources included.` → `bench.sc117.org`
  - **FIT-GGUF** — chip `toolchain` — `Give it a target size and it mixes tensor precisions to produce a reproducible GGUF. Qwen3.8-27B shipped 14 tiers, 22/22 targets hit with zero byte error.` → `github.com/Scorp1o117/FIT-GGUF`
- models 表头：`Model / Downloads / Likes`，数据同中文
- about：`SC117 is a small open-source effort: quantization and abliteration work, public benchmark data, and Windows inference tooling. Models and code are open, and the limits of every number are written down in the repositories.`
- footer：`SC117`｜GitHub｜Hugging Face｜`X @Scorp1o_117`｜`models Apache-2.0 · site MIT`

## 5. 交互与状态

- `scroll-behavior:smooth`；`prefers-reduced-motion:reduce` 关闭平滑与所有过渡。
- hover：链接变 `--oxide` 并加 1px 下划线；不做位移/缩放/发光。
- 焦点：`outline:3px solid rgba(181,72,42,.32); outline-offset:3px`，全部可交互元素键盘可达。
- 语言切换是普通链接：`/zh/` 的 `EN` → `/en/`，反之亦然，**不靠 JS**。
- 根 `index.html`：内联脚本读 `navigator.language`，`en*` → `en/`，其余 → `zh/`；`<noscript>` 里 `<meta http-equiv="refresh" content="0;url=zh/">`。

## 6. SEO

- 每页 canonical 自指；`hreflang` 三条（`zh-CN`、`en`、`x-default`）。
- OG：`og:type=website`、`og:title`、`og:description`、`og:url`、`og:image=https://sc117.org/assets/og.png`（1200×630）；Twitter `summary_large_image`。
- `sitemap.xml`：`/zh/`、`/en/` 两条，带 `xhtml:link` 交替。
- `robots.txt`：`Allow: /` + `Sitemap: https://sc117.org/sitemap.xml`。
- JSON-LD：`Organization`（`SC117`，`https://sc117.org`，sameAs GitHub / Hugging Face / X）+ `WebSite`。
- favicon：`117-avatar-light.svg` + 32/64 PNG。

## 7. 验收（报告逐条给结果）

1. 三页都能直接打开，无 404（相对路径全对）。
2. `grep -RIn "http" public/` 里除链接、canonical、OG、sitemap、JSON-LD 外，**不得**出现在 `src=`/`href=` 的资源引用上；无外部字体、无外部脚本。
3. 移动 390px 无横向滚动；1280px 三段栅格成立。
4. 键盘 Tab 走完全部链接，焦点可见。
5. 每页 1 个 `h1`，`lang` 正确，语义标签齐全。
6. `prefers-reduced-motion` 生效。
7. 品牌：nav 里 `117-primary.svg` 高 26px、footer 里 `117-white.svg` 高 20px，未见拉伸；favicon 三份都在。
8. 报告贴：文件清单、`grep` 结果、每页 `<title>` 与 canonical 实际值。

禁止：改文案、加板块、加动画库/分析脚本/第三方字体、动 `plinth.sc117.org` 与 `bench.sc117.org` 的任何配置、改 `public/assets/brand/` 里的品牌文件、把品牌蓝用到标志以外的任何地方。
