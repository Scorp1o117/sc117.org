# /support — sponsor page (Ko-fi + 爱发电)

Branch `Scorp1o117/support-page`, merged into `main` by fast-forward and deployed by Workers
Builds. The site has no build step: `public/` is the artifact, so "builds" means
`wrangler deploy --dry-run` reads it (verified, see below).

Link the Hugging Face banners to **`https://sc117.org/support/`** (with the trailing slash) so the
request is not a redirect.

## Files

| File | What |
|---|---|
| `public/support/index.html` | the page: bilingual markup, inline pre-paint script, the sky layer, Ko-fi iframe, Afdian deep link, the crypto card |
| `public/assets/support.css` | all styles for `/support` only (the home pages have their own in `assets/home/`) |
| `public/assets/support.js` | manual controls: language, swap, amount, crypto tabs and copy button, Ko-fi ready state, iframe focus ring, sky parallax |
| `public/assets/support-crypto.js` | the three crypto addresses — the only place in the source where they are written |
| `public/assets/support-qr.js` | the QR encoder the crypto card draws its codes with: qrcode-generator 2.0.4 by Kazuhiko Arase (MIT), vendored and minified, so nothing leaves the site for a QR code |
| `scripts/test-crypto-addresses.js` | checks the three addresses against the values the owner gave, their formats, and that each is written exactly once under `public/` |
| `public/assets/support/fonts/ResourceHanRounded-{Regular,Medium,Bold}.woff2` | the page's typeface, subset to the characters it paints (36.8 / 36.8 / 37.3 KB) |
| `public/assets/support/fonts/OFL.txt` | the SIL OFL 1.1 licence the font is distributed under |
| `scripts/subset-font.py` | regenerates the three subsets and prints the fallback metrics (see **Typeface**) |
| `scripts/build-backdrop.js` | regenerates the sky and the mascot pictures from the source art (see **Art**) |
| `public/support/zh/index.html` | Chinese share link: carries the Chinese Open Graph card, then sends the visitor to `/support/?lang=zh&region=cn` |
| `public/assets/support/sky-wide-{640,960,1280,1600,1920,2172}.{avif,webp}`, `sky-wide-1600.jpg` | the sky behind the whole page on desktop and tablet, one picture in six sizes (AVIF 7–34 KB, WebP 9–51 KB, one JPEG fallback) |
| `public/assets/support/sky-tall-{480,720,941}.{avif,webp}`, `sky-tall-941.jpg` | the same sky in portrait, for phones (AVIF 13–29 KB, WebP 19–47 KB, one JPEG fallback) |
| `public/assets/support/mascot-{a,b,c}-{240,480,640,760,900,1100}.{avif,webp}`, `mascot-{a,b,c}-640.png` | the three full-body mascots; no longer on the page since the layout was centred (see **Layout and screen size**) |
| `public/assets/support/sticker-{kofi,afdian,crypto}.webp` | transparent chibi stickers for the three cards (15, 18 and 18 KB) |
| `public/assets/support/og-banner.jpg`, `og-banner-zh.jpg`, `og.jpg`, `og-zh.jpg`, `og.html` | finished 3:1 banners and their 1200×630 Open Graph letterboxes; `og.html` is the source |
| `src/index.js` | the site's server code: it routes `/support/hf-banner`, the supporters endpoints and `/support/admin`, and hands every other request to the assets |
| `src/hf-banner.mjs` | `/support/hf-banner` (see below) |
| `src/supporters/` | the supporters list: the Ko-fi and Afdian webhooks, the crypto claim check, the public list and the review page (see `docs/support-page/SUPPORTERS.md`) |
| `test/*.test.mjs`, `test/fixtures/` | the supporters unit tests and the recorded chain responses they replay |
| `public/support/banners/<style>-<lang>.{webp,jpg}` | the six Hugging Face banners (cafe, night, watercolor × en, zh) at 1600×533, 147–339 KB WebP and 186–237 KB JPEG |
| `public/sitemap.xml` | one added `<url>` for `/support/` with zh / en / x-default alternates |
| `docs/support-page/` | evidence: screenshots, `evidence.json`, interaction checks, viewport matrix, layout and contrast checks, rendered audits |
| `docs/support-page/screenshots-crypto/` | the crypto card: desktop and phone, Chinese and English, including the copied state |
| `docs/support-page/screenshots-layout/` | the centred three-card layout: 1440×900, 1920×1080 and 2560×1440 first screens in Chinese, 1440×900 in English, 390×844 in Chinese |
| `docs/support-page/screenshots-supporters/` | the supporters list on desktop and phone in both languages, the claim form and the review page |

The page itself adds no analytics and no third-party script, and no CDN; the only one is the
cookieless Web Analytics Cloudflare injects at the edge (`static.cloudflareinsights.com`), which
the owner keeps on. It is not in this repo and not in the HTML this Worker serves — Cloudflare adds
it to every page of the zone, the home pages included. The only third-party request the page itself
makes is the Ko-fi iframe; inside that frame Ko-fi loads its own things (PayPal, Google Tag Manager,
Cloudflare Insights, Google Fonts), which the page does not control. The page's own typeface is
served from this repo (`public/assets/support/fonts/`), so nothing about it needs a network the
visitor may not have.

## How the page decides what to show

An inline script in `<head>` runs before the first paint and sets `data-lang` and `data-region` on
`<html>`; everything else is CSS attribute selectors, so nothing moves afterwards (measured layout
shift: 0 on all four main shots).

1. `?lang=zh|en` and `?region=cn|intl` in the URL win.
2. Otherwise a choice the visitor made before (`localStorage["sc117.support"]`).
3. Otherwise detection: `navigator.language` starting with `zh`, **or** `Intl.DateTimeFormat()
   .resolvedOptions().timeZone` equal to `Asia/Shanghai`, `Asia/Chongqing`, `Asia/Urumqi`,
   `Asia/Harbin`, `Asia/Hong_Kong`, `Asia/Macau` or `Asia/Taipei` → 爱发电 first, Chinese UI.
   Everything else → Ko-fi first, English UI.

Both cards are always on the page; the region only decides which one is first, and the first one
gets the gradient hairline, the "推荐 / Recommended" badge and the stronger shadow. The swap control
(`换一下 / Swap`) flips the order, animates the two cards past each other on opposite arcs, announces
the change in a live region, and remembers the choice. The language links are real links
(`?lang=…`), so they also work without JavaScript.

Checked with ten locale / time-zone pairs (en-US + New York, zh-CN + Shanghai, en-US + Shanghai,
zh-TW + New York, en-GB + London, ja-JP + Tokyo, en-US + Hong Kong, en-US + Taipei, en-US +
Singapore, fr-FR + Paris): all ten produced the expected language and order.

### Layout and screen size

One layer sits behind the content: the **sky**, one picture fixed to the viewport that covers it at
every size, so there is no second image to join to and no seam; what falls outside the frame is
cropped sky. The full-body **mascot** that stood on the left was taken off the page when the layout
was centred; her pictures are still in `public/assets/support/` and `scripts/build-backdrop.js`
still regenerates them, but the page no longer loads them. The small stickers on the three
cards stay.

The title block and the cards share one column that is centred in the page — at most 1560 px wide,
with the same margin on both sides — over the open sky.

- **Wide screens (≥ 1200 px).** The three cards stand in one row: equal width, the same 22 px gap
  between them, tops and heights aligned (439 px each at 1440 px, 479 px at 1920 px and above). The
  first screen holds all three titles and the main controls — the Afdian pay button, the whole
  Ko-fi panel, and the crypto card's tabs, address and QR code (measured at 1440×900, 1920×1080
  and 2560×1440).
- **Medium widths (900–1199 px).** The two cards that can come first share the first row and the
  crypto card runs under both.
- **Phones and tablets (< 900 px).** One column: the title, then the cards in order. The order
  control moves into the header row, left of the language switch. With Ko-fi first below 840 px of
  height the title block is hidden: there is no room above the first card, and the pay control has
  to stay in the first screen.

The region still decides which of Ko-fi and Afdian comes first, and the first one keeps the badge
and the selected edge; the crypto card is always third and never carries either.

The Ko-fi panel is 560 px tall and its pay button ends 498 px into it, so what sits above the panel
decides whether paying needs a scroll. The page removes the least important thing first:

| Viewport | What changes |
|---|---|
| desktop, ≥ 840 px high | eyebrow, headline, tagline and the reassurance line in the title block |
| desktop, < 840 px high | no eyebrow, no reassurance line (it moves under the cards); tighter title block |
| desktop, < 740 px high | with Ko-fi first the title block is hidden (the panel carries its own "Support SC117" line); with 爱发电 first it stays |
| desktop, < 660 px high | the order control moves into the header row |
| phones, ≥ 840 px high | headline and tagline under the header |
| phones, < 840 px high | with Ko-fi first the title block is hidden; with 爱发电 first it stays |
| any, < 765 px high | tighter cards; the sticker ends above the second line of the lede |
| any, ≤ 340 px wide | the lede drops to 13 px and the sticker to 72 px, so the lede stays on one line |

The pay button never moves within a tier, and the order control is always visible.

## What was verified

### 爱发电 (Afdian)

- **User id** `20d18af0f2c511f1be5a525400c8052f`, from the public profile API
  `https://ifdian.net/api/user/get-profile-by-slug?url_slug=SC117`. The same response shows
  `custom_plan: 1` (custom-amount sponsorship is switched on, plan name "POWER Lv.∞ ·难道是无尽能源🤔？").
- **Deep link works without extra steps.**
  `https://ifdian.net/order/create?user_id=20d18af0f2c511f1be5a525400c8052f&custom_price=5.00`
  opens the checkout titled "支付赞助SC117的方案 | 爱发电" with the plan, 支付宝 / 微信支付, the amount
  presets and "你需要支付 ￥5" already filled in. Amounts tested: 1 → ￥1, 0.5 → ￥0.50, 5.00 → ￥5,
  8.88 → ￥8.88, 50.00 → ￥50, 10000, 20000, 30000 all render. `custom_price=0`, `custom_price=abc`
  and `custom_price=50000` / `99999` render no amount, so the page caps the custom field at ¥30,000
  (verified working) and rejects anything outside ¥1–¥30,000 before the link is used. `month=3`
  multiplies (50 × 3 = ￥150); the page does not send it.
- **An account is needed to pay.** Pressing 去支付 without logging in shows "请填写手机或邮箱" next
  to the login field, so the card says "需要登录爱发电账号 / Afdian account needed" up front.
- **In-app browser.** With a WeChat in-app user agent (MicroMessenger 8.0.49, Android, 390×844) the
  same link renders the full checkout with WeChat Pay selected and a login sheet offering
  微信快捷登录. Afdian's own note there says Alipay on mobile needs the app or "在浏览器打开".
  All payment links on the page are plain same-tab links (no `target`, no popups).
- **Embedding is technically possible but not used.** `https://ifdian.net/a/SC117` sends no
  `X-Frame-Options` and no CSP `frame-ancestors`, and it rendered inside a cross-origin iframe in
  Edge with no frame-busting. It is still a plain link, because the profile page adds a step
  (the visitor has to find 为TA发电) and payment inside an iframe is not something Alipay or WeChat
  Pay allow; the deep link goes straight to checkout in the top-level tab.
- The profile link `https://ifdian.net/a/SC117` stays in the card as the "see my page first" link.

### Ko-fi

- The embed `https://ko-fi.com/sc117/?hidefeed=true&widget=true&embed=true&preview=true` returns
  200 **without** `X-Frame-Options` to a normal browser user agent, and the panel renders inside the
  page: "Support SC117", One time / Monthly, amount, Display name, Your message, "Tip $5". In the
  narrowest card used here (a 1280 px window, where the frame is 288 px wide) the panel still
  renders in full.
- The panel posts a postrobot handshake from origin `https://ko-fi.com` to its parent once it is up
  (about 3.3 s after navigation in the tests). The page uses that message as its ready signal: the
  skeleton fades out when it arrives, and if no message arrives within 9 s the page shows "支付面板
  没有加载出来，可以直接在 Ko-fi 上完成支付 / The payment panel didn't load…" with the link. A plain
  "在 Ko-fi 上打开 / Open on Ko-fi" link is always in the card head.
- No email or password field is visible in the panel (the Email / Password inputs exist in the DOM
  but are hidden login fields), which is what the card's "无需注册账号 / No account needed" claims.
- **Known risk:** Cloudflare sometimes answers the iframe with a challenge (403 +
  `X-Frame-Options: SAMEORIGIN`). It did so for headless default user agents every time, and for a
  normal user agent after several rapid loads from one address. That is why the fallback notice and
  the always-visible link exist. The screenshots in `docs/support-page/screenshots/` were taken
  with a normal Chrome/Edge user agent; the script retries a shot until the panel is up (1–3
  attempts) and records the attempt count in `evidence.json`.

### Crypto

- **Three networks, one address each**, behind three tabs: EVM (Ethereum, Base, Arbitrum and BNB
  Chain — USDC, USDT, ETH), Solana (USDC, SOL) and Bitcoin mainnet (BTC). Every tab states what is
  accepted, repeats the warning that coins sent on the wrong network cannot be recovered and that
  nothing may be sent from other networks such as Tron, shows the whole address in the page's
  monospace face (wrapping inside the card, selectable by hand), a copy button with a
  「已复制 / Copied」 state, and a QR code of the address.
- **The addresses are written once**, in `public/assets/support-crypto.js`. The text on the card,
  what the copy button puts on the clipboard and what the QR code encodes are all rendered from
  that constant by `support.js`, so the three cannot drift apart.
- **The QR code is drawn in the page** by the vendored local encoder in
  `public/assets/support-qr.js` (qrcode-generator 2.0.4, MIT): no third-party QR service and no
  external script is called. It holds the plain address, without a `bitcoin:` or `ethereum:`
  prefix, and is 168 px wide.
- **Checked.** `node scripts/test-crypto-addresses.js` asserts the three addresses against the
  values the owner gave, their formats (0x followed by 40 lowercase hex digits; base58 decoding to
  32 bytes; a valid bech32 checksum on a witness v0 20-byte program) and that each is written
  exactly once under `public/`. In a real browser, for every tab and in both languages, the
  address on the page, the clipboard after pressing the copy button and the decoded QR pixels are
  compared with the constant; all three matched, locally and on the live site.

### Render checks (real Edge through playwright-core, local static server)

- `docs/support-page/screenshots/`: desktop 1440×900 and mobile 390×844 in zh and en, the loaded
  panel on its own, the first paint with the skeleton, the blocked fallback, the swap mid-flight,
  the no-JavaScript page, the 1024×768 and 360×640 layouts, the owner's 2576×988 window, and one
  1440×900 shot per mascot.
- `evidence.json`: per shot the detected language and region, the mascot, paint timings, largest
  contentful paint, layout shift (0), card and button boxes, and where the Ko-fi pay button ended up
  in the viewport.
- `viewport-matrix.txt`: 21 viewports × both regions. The primary pay control is inside the first
  screen in every case from 360×640 up, with no horizontal overflow anywhere. Ko-fi pay button
  bottom: 791 px at 1440×900, 800 px at 390×844, 798 px at 360×844, 633 px at 360×640, 737 px at
  1024×768, 753 px at 1280×800 and at 1366×768, 775 px from 1920×1080 up. The one miss is 320×568
  with Ko-fi first (button at 587–633 px), below the 360 px floor in the brief.
- `layout-checks.txt`: 24 viewports × both regions. Nothing covers the title, a badge, a link, the
  order control, the amount chips, a pay button, the lede, a trust item or the "why" list; no text
  leaves its box; no horizontal overflow. The mascot is inside the viewport at every size (never
  cropped), exactly one picture is shown, she overlaps no card, no control and no text run, and on
  desktop the content column starts clear of her. The stickers are 100 px tall on desktop (80 px on
  phones, 78 px on short screens, 72 px below 340 px) in each card's top-right corner.
- `contrast-checks.txt`: every visible text run in eight viewports × both regions, measured against
  the lightest (or darkest) pixel actually painted behind it. All pass WCAG AA; the worst large
  text is the gradient headline at 4.10:1 (needs 3:1) and the worst body text is the trust row at
  5.54:1 (needs 4.5:1). A second, stricter probe that takes the darkest pixel behind each run
  instead of the lightest also passes everywhere (worst 4.60:1).
- `interaction-checks.txt`: 52 of 52 pass — detection for ten locales, swap (order, DOM order,
  hint, live region, persistence, URL clean-up, motion through many in-between positions on an
  arc), amount chips and custom amount (link, label, invalid amounts blocked with focus moved to
  the field), language switch, URL parameters beating the stored choice, same-tab payment links, tab
  order and focus rings, arrow keys in the amount group, no-JavaScript fallback, sky parallax
  (follows the scroll, eases in, settles without lean, starts unshifted), mascot (one picture shown,
  only that one fetched, the same art through a language switch, a swap, a scroll and a resize, a
  new visit may show another pose, never the same pose twice in a row), reduced motion (swap is
  instant, the amount marker does not glide, ambient animation off, the sky does not drift).
- **Late font.** With the three font files held back for 900 ms so the fallback paints first, the
  swap measures 0 layout shift in nine configurations (1440×900 en and cn, 1440×900 zh, 1920×1080,
  1280×720, 1024×768, 390×844 en and zh, 360×640). No element moves more than 2.7 px, and Chromium
  records nothing under 3 px.
- `rendered-audit-without-kofi.md` and `rendered-audit.md`: design-director rendered audit of the
  build before the typeface and the Plinth port (0 overflow, 0 contrast failures, 0 small targets,
  0 missing or obscured focus, 0 console errors, 0 layout shift at 1440×900, 1024×768, 390×844,
  360×640 and 320×568; the live-frame variant adds 2 console errors and 1 failed request from
  `ko-fi.com`, which are the Cloudflare challenge described above). Not repeated for this build —
  the checks above cover the same ground.
- Static lint: 0 failures on the page, the stylesheet, the script and the share link. Warnings
  accepted on purpose: the font stacks (the self-hosted face, its two metric-matched fallbacks and
  the system roles behind them); two static "1:1 contrast" hits on `.lang-link:hover` and
  `.quiet-link:hover`, which are the hover wash over a surface the analyser cannot see and are
  measured in the render above; `user-select: none` on the pay button; eleven radius values, the
  chip / card / embed / panel / pill steps.
- `scripts/deploy.sh --dry-run` reads `public/` (112 files, 20 MB) and makes no request.

## Hugging Face banner endpoint

Model cards embed:

```html
<a href="https://sc117.org/support/?from=hf"><img src="https://sc117.org/support/hf-banner?r=REPO_NAME"></a>
```

`GET /support/hf-banner` is answered by `src/hf-banner.mjs`, routed there by `src/index.js`; every
other request still goes straight to the static assets.

- **Language.** Always the English banner, whatever `Accept-Language` says: Hugging Face is
  an English-language site (owner, 2026-12-11). The Chinese banners stay as fixed images.
- **Style.** One of `cafe`, `night`, `watercolor`, picked at random per request. The `pop`
  banner is not used.
- **Format.** `image/webp` when `Accept` lists `image/webp` with a non-zero `q`, otherwise the
  JPEG fallback. `Content-Type` always matches what is sent.
- **Headers.** `Cache-Control: public, max-age=600`, `Vary: Accept`.
- **`?r=`.** Informational only: it is never read, and no value of it can make the request fail.
- **Fixed images.** `/support/banners/<style>-<lang>.webp` and `.jpg` are plain static assets,
  for when one specific picture is wanted.

Checked against `wrangler dev` before the release: 13 header combinations returned the expected
language, format and headers; 30 requests spread over all three styles; `/`, `/zh/`, `/en/`,
`/support/`, `/support/zh/`, `/assets/site.css` and `/nope-test` (404) answered as before.

## Design

Direction: the banner, made usable, with the approved sky artwork as the whole page, dressed in the
furniture of the Plinth desktop app ("Basalt Period"). The sky is fixed behind everything; the
title block, the three cards and the line under the cards are frosted glass (a white tint over a
blur, with a 95 % white fallback where `backdrop-filter` is missing, as in old WeChat or QQ
webviews).
Ice-blue ground, saturated blue gradient, the heavy italic display line and the sparkles come from
the Hugging Face banner the visitor just clicked; the payment controls are still the plainest, most
solid things on the page (one dark button, one white panel, nothing decorative near them).

### What came from the Plinth app

Read-only, from `D:\Workspace\plinth\plinth` on `main`; nothing there was changed.

| Plinth file | What came across |
|---|---|
| `design/tokens/tokens.css` | the token names and values in the `:root` block of `support.css`: radii (tile 3, day-box 18, row 22, panel 26, card 28, slab 34, full 9999), layout (card padding 20, control height 44 / 36, hairline 1 px, outline 1.5 px, focus 2 px + 2 px offset), icon stroke 1.5, the type scale (`--type-*`) and the motion tokens (`--motion-*`, `--t-fast`, `--t-select`, `--t-base`, `--t-press`, `--t-release`) |
| `design/mockups/app.css` | the component shapes: the capsule button (44 px min height, `--type-button`, hover opacity, press scale .97 with an instant exit), the flat pebble card with one radius, the coloured ellipse badge (24 px tall, `--type-badge`, uppercase with 3 px tracking, a plain variant for Han and numbers), the segmented control with its gliding white pill, the input with its 1.5 px outline and `danger-wash` error state, the thin-line `svg.icon` |
| `crates/plinth-desktop/ui/js/motion.js` | `flip()` (three keyframes, the middle one 55 % of the way along an arc), `swapIn()` (opacity plus a small rise on `--motion-short` / `--motion-ease-enter`), the token readers `tok` / `ms` / `px` / `curve` and `reduceMotion()` — ported as plain JS in `support.js`, no framework |
| `crates/plinth-desktop/ui/css/fonts.css` | the font setup this page reuses: the family name, the weight mapping (Regular 400, Medium 500–600, Bold 700 and up; the release has no 600) and the `unicode-range` that leaves U+00B7 to the system font |

Adapted instead of copied, because the page sits on a photograph rather than the app's paper:

- `--color-secondary` is `#5A5D5F`, one step darker than the app's `#66696B`: behind the frosted
  cards the sky is darker than paper, and body text has to stay at 4.5:1 over the darkest part of it.
- The app's pebble, chip and hairline surfaces are the tints of the frosted cards; the sky is never
  replaced by Basalt colours, and the badge is the app's mist (`#CAD6E2`) with ink text.
- Kept as approved: the sky, the GPT art and stickers, the layout, the frosted cards and the
  region-based order.

The headline's gradient span is an inline-block with room on its right: an italic glyph leans past
its advance width, and with `background-clip: text` the overhang has no background to paint on, so
the last "7" of SC117 lost its top-right corner. The fix was checked on zoomed crops of the
rendered title at 1440, 390 and 360 px in both languages.

Motion follows the same rule as the app — it behaves like an object, nothing starts or stops
instantly — and never in front of a payment control: the selected amount's marker glides on the
app's spring and overshoots slightly, the two cards swap along opposite arcs (x and y ease
differently, so the path curves), the region name and badge that come in with the swap rise into
place, press and hover answer with opacity and a slight scale, sparkles and the skeleton sheen ease
in and out, and the sky drifts up slightly slower than the page scrolls — it follows the scroll
position with an eased step and leans a few pixels sideways while it moves, so it starts and stops
softly on a slight curve. Nothing on the payment path animates in on load: the pay controls are in
the first frame. `prefers-reduced-motion: reduce` collapses every distance to zero and stops the
ambient loops (the app's rule: movement collapses, opacity and colour feedback stay).

Accessibility: one `h1`, labelled landmarks, a skip link, visible focus rings on every control
including the iframe (the parent document gets no focus event when the focus enters a frame, so
`support.js` marks it one tab stop ahead), 44 px touch targets, labelled iframe, live region for the
swap, `color-scheme: light`. Text contrast was measured on the rendered page (see above).

**Conflict with the old contract, on purpose.** `SPEC.md` and `README.md` (both older than the
current home pages) say brand blue may appear only inside the 117 mark. The brief for this page asks
for the banner's visual language, and the live home pages already use blue gradients and cyan
accents. The new colours therefore live in `public/assets/support.css` under `--sp-*` tokens and
touch nothing else. If the Basalt rule is still binding, this page is the file to revisit.

## Typeface

**Resource Han Rounded CN 0.990** (SIL OFL 1.1, © 2018-2022 Cyano Hao, portions © 2014-2021 Adobe),
self-hosted and subset to the characters this page can paint. No CDN and no Google Fonts: the page
has to load in China without a VPN, and the only external request it makes is the Ko-fi iframe.

- **Where it comes from.** The site had no web font, so the setup is the one the Plinth app already
  uses (`crates/plinth-desktop/ui/css/fonts.css`, `crates/plinth-desktop/ui/fonts/FONTS.md`): the
  same family name, weight mapping and `unicode-range`. The full TTFs (14 MB each) stay outside the
  repo.
- **What is in the subset.** Every character found in `public/support/index.html`,
  `public/support/zh/index.html`, `public/assets/support.js` (the strings it swaps in at run time)
  and `public/assets/support.css` (its `content:` strings), plus Basic Latin and `¥`: 260 characters,
  none missing from the font, 294 glyphs per file. Three weights, because the page paints 400, 600
  and 700 — Regular 32.2 KB, Medium 32.2 KB, Bold 32.7 KB (WOFF2, hinting removed, `kern` / `ccmp` /
  `locl` / `tnum` / `pnum` / `palt` / `vert` / `vrt2` / `calt` / `liga` kept). `OFL.txt` sits next to
  them: the subsets are Modified Versions under the same licence, and the only Reserved Font Name is
  "Source", which the upstream name does not use.
- **Regenerating it.** `python scripts/subset-font.py <dir with ResourceHanRoundedCN-*.ttf>` rewrites
  the three files and prints the fallback metrics; it needs `fonttools` and `brotli`. Run it whenever
  the page text changes — the subset only holds the characters it finds, so a new character would
  silently fall back to a system font.
- **Loading.** `font-display: swap`, and only the Bold subset is preloaded: Bold is the weight of the
  headline, the card titles and the badge that fill the first screen. Regular and Medium arrive with
  the stylesheet.
- **Fallback.** `RHR Fallback` (Latin) and `RHR Fallback CJK` are `local()` faces carrying the
  subset's metrics — `size-adjust` scales Segoe UI to the subset's average advance at that weight,
  and the ascent / descent / line-gap overrides give every fallback face the subset's line box. The
  numbers are printed by the script. Latin and CJK are two families on purpose: Chromium picks one
  face per family before it looks at `unicode-range`, so a CJK face whose weight range overlaps the
  Latin ones shadows them and the browser falls through to an unadjusted system font.


## Art

The page uses the GPT Image set from `D:\Workspace\sc117-assets\sponsor-2026-12\gpt\`, converted
here with sharp. The Nano Banana files copied in earlier are gone from the repo. The backdrop and
the mascots come from `…\gpt\bg2\` and are rebuilt by
`node scripts/build-backdrop.js [dir with bg-sky-wide.png, bg-sky-tall.png, mascot-*.png]` (needs
`sharp`); it writes into `public/assets/support/` and prints the trimmed mascot sizes, which are
the aspect ratio the reserved box in `support.css` is built on.

- sky, desktop and tablet: `bg-sky-wide.png` (2172×724) — sky only, the glowing 117 arrow in the
  left third, calm open sky in the middle for the cards, a level horizon, plain sky at both ends →
  six AVIF and six WebP sizes (640–2172) plus one JPEG fallback, as a `<picture>` with
  `srcset` / `sizes` and a preload of the AVIF set. It is anchored to its left edge and covers the
  viewport, so the arrow is in frame at every width and it is the plain right-hand end that gets
  cropped on narrower windows.
- sky, phones: `bg-sky-tall.png` (941×1672) — the same sky in portrait, arrow at the top, clouds at
  the bottom → three sizes (480–941) plus a JPEG fallback, centred.
- The old `hero-sky.png` set and the flipped cloud tile that continued it are deleted: the sky is
  one picture now, so there is nothing to join and no seam.
- mascots: `mascot-a-cloud-sit.png` (sits on a cloud, chin on hand, small wave), `mascot-b-star.png`
  (floating, offering a glowing star) and `mascot-c-welcome.png` (open-palm "this way", eyes closed
  in a grin). All three are trimmed to their opaque pixels, padded by 8 px so no edge is cut (the
  cloud-sit source has stray opaque pixels on its bottom edge), and exported at six widths
  (240–1100) in AVIF and WebP plus one PNG fallback each. None of them is mirrored: the 117 hair
  clip keeps pointing up-right. One is shown per visit, at random, never the same one twice in a row.
- cards: `sticker-kofi-mug.png` and `sticker-afdian-heart.png`, trimmed and scaled to 228 px high
  WebP with alpha (15 and 18 KB). Each peeks out of its card's top-right corner, out of flow and
  behind the Ko-fi panel, and the lede's first line is kept clear of it by a float the width of
  the sticker, so no text or control is covered and the pay button does not move.
- Open Graph: `hf-banner-en-cafe.png` and `hf-banner-zh-cafe.png` (2172×724, text baked in) →
  `og-banner.jpg` / `og-banner-zh.jpg` (1600×533), letterboxed to 1200×630 in `og.jpg` and
  `og-zh.jpg` so Twitter, Facebook and LinkedIn do not crop their sides. The page's own tags use
  `og.jpg`; `og-zh.jpg` is served by the share link `/support/zh/`.
- Not used on the page itself: the night and watercolor banner variants (the banner endpoint
  serves them) and the two 3:1 platform headers. The pop variant is not used anywhere.

All page text and every button are real HTML; nothing textual is baked into a page image.

### First-screen weight

Pictures the first screen loads, against the build before (the sky photo plus its cloud tile):

| Viewport | Sky | Mascot | Total | Before |
|---|---|---|---|---|
| 1440×900 | 34 KB | 62–83 KB | 96–117 KB | 93 KB |
| 1920×1080 | 34 KB | 78–101 KB | 112–135 KB | 107 KB |
| 2576×988 | 34 KB | 62–83 KB | 96–117 KB | 133 KB |
| 1024×768 | 34 KB | 42–56 KB | 76–90 KB | 81 KB |
| 390×844 | 13 KB | 17–23 KB | 30–36 KB | 62 KB |

The mascot range is the three poses. At 2× the phone picks the 480 px mascot instead of the 240 px
one, which is still lighter than before (55–69 KB against 93 KB). The fonts (97 KB for the three
subsets) and the stylesheet are unchanged.

## Open questions

1. **Open Graph language.** The page's own tags carry the English card. `/support/zh/` is a small
   static page that carries the Chinese card and then sends the visitor to
   `/support/?lang=zh&region=cn`; it is not linked from the page, only for sharing. It is the one
   thing here that was not asked for in so many words: delete `public/support/zh/` if a single
   share card is enough. With JavaScript off the redirect still works, but the page then shows its
   English default.
2. **WeChat crops share images to 5:4**, which would cut the sides of the 3:1 banner inside the
   letterbox. A 5:4 card would be a separate asset.
3. **Short phones with Ko-fi first.** Below 840 px of viewport height (for example an iPhone SE in
   Safari with both toolbars showing) the title block is hidden so the Tip button stays in the
   first screen: there is no room above the first card, and the pay control may not move. With
   爱发电 first it stays at every height tested.
4. **Ko-fi panel language.** The panel is English only; the Chinese card says "面板为英文界面".
5. **Dark mode** is not implemented (light only), as the brief allowed.
6. **The check scripts** (server, screenshot, matrix, layout, contrast, interaction and audit
   drivers) are in `D:\Workspace\_scratch\pw`, outside the repo, because they need
   `playwright-core`, `sharp` and a local Edge. Say if they should be committed.
7. **Largest contentful paint.** The mascot is now the largest paint on the page and the element
   Chromium reports (76–108 ms locally; the sky is reported on the layouts where the mascot is
   hidden). Both the sky and the mascot are preloaded or fetched at high priority.
8. **Narrow desktop windows.** Between 900 and 1179 px the cards stack in the right column, so the
   second card's pay control is below the fold (the first card's is in the first screen). From
   1180 px both are side by side. At 1280 px the English lede on the 爱发电 card wraps to three
   lines because of the sticker.
9. **The mascot's height on very wide windows.** She is capped at the height of the column she
   stands beside, so that her feet stay above the footer. At 3440×1440 the cards end well above the
   fold and that makes her 61 % of the viewport height instead of 78 %. A taller picture would need
   the footer pushed down or a shorter card group.
