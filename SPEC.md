# sc117.org 主页规格（v4）

定稿日期 2026-12。中文主页 `/zh/`，英文主页 `/en/`，`/` 按浏览器语言跳转。`/support/` 有自己的规格（`SUPPORT-PAGE.md`），不受本文约束。

一句话：一座雪山从照片变成像素，讲“量化”；后面每一屏用一个能动手的小东西讲一件事。设计已经由主人认可，改版面或文案前先问主人。

## 1. 每一屏

| 屏 | 锚点 | 内容 | 可以做什么 | 代码 |
|---|---|---|---|---|
| 首屏 1 | `#top` | 你好，这里是 SC117；社交账号；四个项目 | 抖音号、小红书号点击复制，其余是链接 | `hero.js` `mountain.js` |
| 首屏 2 | | 体积小了很多，山还是那座山 | 拖尺子选显存，雪山按能用的档位变粗或变细 | `hero.js` `title.js` `vram.js` |
| 下载量 | | 总下载、模型数、点赞数、数据日期 | 数字滚轮；下载构成条可指可用方向键 | `count.js` |
| 装得下哪些 | `#rule` | 各模型真实文件的体积 | 拖尺子；指圆点看档位；方向键逐个看 | `chart.js` `vram.js` |
| FIT-GGUF | `#proj` | 要多大就做多大 | 拖盒子右侧把手，层重新排满 | `fit.js` |
| Plinth | `#plinth` | 放上去就能用 | 方块可以拎起来扔；换模型 | `drop.js` |
| BenchLocal-Results | `#bench` | 同一套题，同一台机器 | 重新开跑；动画是示意 | `race.js` |
| 支持 | `#support` | Ko-fi、爱发电、感谢名单 | 点显卡添显存，不扣钱 | `card.js` |
| 页脚 | | 社交账号、`contact@sc117.org` | | |

两把尺子是同一个数，拖一把另一把跟着动。文件不超过显存的 85% 算装得下，其余留给上下文。

## 2. 视觉

- 字体：只用 Resource Han Rounded CN（SIL OFL 1.1），300 只用于数字，正文 400，标题 500，强调 700。自己托管，按页面用字裁剪。
- 颜色（`home/home.css` 顶部的变量）：墨 `#0a0f1a`、正文 `#2b3446`、次要 `#566074`、蓝 `#1f4fc4`、浅底 `#edf2fc`、深底 `#081428`、薄荷 `#69e9c8`。FIT 区用自己的橙，Plinth 区用自己的灰。
- 正文对比度不低于 4.5:1，大字不低于 3:1。像素画面上的小字要垫深色底。
- 不用 3D，不用动漫或卡通人物，不用装饰性图标。
- 没有合适标志的模型用首字母方块，不借用来源不明的头像。

## 3. 动效

- 动画跟手、有惯性。画布只在屏幕内且有东西在动时才运行。
- 四倍降速的 CPU 上不低于 50 fps。
- `prefers-reduced-motion`：没有动画，每个场景直接停在最终状态，内容不少。
- 没有 WebGL：雪山是静止照片，其余照常。
- 没有 JavaScript：页面是一篇能读完的长文，链接都能点，抖音号和小红书号直接写出来。

## 4. 文案

- 文案在 `home/i18n/zh.json` 和 `home/i18n/en.json`，两份的键必须一致。中文是原稿，英文按意思写，不逐字译。
- 用词直白，不夸大。示意的画面要注明是示意。
- 页面上不出现本机地址和端口。
- 英文页的社交账号顺序是 X、Hugging Face、GitHub、Bilibili、Douyin、RedNote，中文页是哔哩哔哩、X、Hugging Face、GitHub、抖音、小红书。

## 5. 数据

- 模型数、下载数、点赞数、下载构成、文件体积来自 Hugging Face，Plinth 版本号来自 GitHub release。全部写在 `home/stats.json`，由 `scripts/refresh-stats.mjs` 更新。
- 页面写明数据日期。访客的浏览器不请求这些接口。
- 图表里有哪些模型，在 `scripts/refresh-stats.mjs` 顶部指定。

## 6. 技术约束

- `public/` 就是上线内容。脚本只在改动时由人运行，产物提交进仓库。
- 零第三方请求。主页资源用相对路径；`404.html` 会在任意深度返回，所以用根路径。
- 图片 AVIF 加 WebP，首屏图预加载。
- 改主页不能动 `/support/`、`/games/`、`/assets/support/`、`/assets/email/`：HF 模型卡和邮件在引用它们。

## 7. SEO

- 每页有 title、description、自指的 canonical、三条 `hreflang`（`zh-CN`、`en`、`x-default`）、OG 和 Twitter 图、JSON-LD。
- 分享图 1200×630：`assets/home/og-zh.jpg`、`assets/home/og-en.jpg`，`/` 用 `assets/og.png`。
- `/`：`en*` 去 `en/`，其余去 `zh/`；没有 JavaScript 时去 `zh/`。
- 不存在的网址返回 `404.html`，状态码 404。

## 8. 验收

1. `node --test "test/*.test.mjs"` 全过。
2. 1440×900、1024×768、390×844、360×740，中英文各一遍：无报错，无横向滚动，文字不重叠。
3. 每个交互用鼠标和键盘各做一次，焦点始终看得见。
4. 分别关掉 JavaScript、关掉 WebGL、打开减少动态效果，各看一遍。
5. 四倍 CPU 降速下动画不低于 50 fps。
