# /support — sponsor page (Ko-fi + 爱发电)

Branch `Scorp1o117/support-page`. Nothing pushed, merged or deployed. The site has no build step:
`public/` is the artifact, so "builds" means `wrangler deploy --dry-run` reads it (verified, see below).

Link the Hugging Face banners to **`https://sc117.org/support/`** (with the trailing slash) so the
request is not a redirect.

## Files

| File | What |
|---|---|
| `public/support/index.html` | the page: bilingual markup, inline pre-paint script, Ko-fi iframe, Afdian deep link |
| `public/assets/support.css` | all styles for `/support` only (the home pages keep `tokens.css` / `site.css`) |
| `public/assets/support.js` | manual controls: language, swap, amount, Ko-fi ready state, iframe focus ring |
| `public/support/zh/index.html` | Chinese share link: carries the Chinese Open Graph card, then sends the visitor to `/support/?lang=zh&region=cn` |
| `public/assets/support/hero-{640,960,1280,1600}.webp` | hero art, one picture in four sizes (34 / 64 / 88 / 118 KB) |
| `public/assets/support/sticker-{kofi,afdian}.webp` | transparent chibi stickers for the two cards (15 and 18 KB) |
| `public/assets/support/og-banner.jpg`, `og-banner-zh.jpg`, `og.jpg`, `og-zh.jpg`, `og.html` | finished 3:1 banners and their 1200×630 Open Graph letterboxes; `og.html` is the source |
| `public/sitemap.xml` | one added `<url>` for `/support/` with zh / en / x-default alternates |
| `docs/support-page/` | evidence: screenshots, `evidence.json`, interaction checks, viewport matrix, rendered audits |

No analytics, no third-party script, no CDN, no web font. The only third-party request the page
makes is the Ko-fi iframe; inside that frame Ko-fi loads its own things (PayPal, Google Tag Manager,
Cloudflare Insights, Google Fonts), which the page does not control.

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
gets the gradient hairline, the "推荐 / Recommended" badge and the tinted surface. The swap control
(`换一下 / Swap`) flips the order, animates the two cards past each other on opposite arcs, announces
the change in a live region, and remembers the choice. The language links are real links
(`?lang=…`), so they also work without JavaScript.

Checked with ten locale / time-zone pairs (en-US + New York, zh-CN + Shanghai, en-US + Shanghai,
zh-TW + New York, en-GB + London, ja-JP + Tokyo, en-US + Hong Kong, en-US + Taipei, en-US +
Singapore, fr-FR + Paris): all ten produced the expected language and order.

### Screen height

The Ko-fi panel is 560 px tall and its pay button ends 498 px into it, so what sits above the panel
decides whether paying needs a scroll. The page removes the least important thing first:

| Viewport height | What changes |
|---|---|
| ≥ 840 px | full hero with the art band |
| < 840 px | no art band; on desktop the headline and the two support lines share one row |
| < 765 px | the reassurance line moves under the cards; tighter header, deck head and cards |
| < ~710 px (phones) / 716 px (desktop) | with Ko-fi first the hero is hidden (the panel carries its own "Support SC117" line); with 爱发电 first the headline stays |
| < ~640 px (phones) / 660 px (desktop) | the swap control moves into the header row |

The swap control and the pay button never move.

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
  page: "Support SC117", One time / Monthly, amount, Display name, Your message, "Tip $5".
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
  with a normal Chrome/Edge user agent, where the panel loaded every time.

### Render checks (real Edge through playwright-core, local static server)

- `docs/support-page/screenshots/`: desktop 1440×900 and mobile 390×844 in zh and en, the loaded
  panel on its own, the first paint with the skeleton, the blocked fallback, the swap mid-flight,
  the no-JavaScript page, and the 1024×768 and 360×640 layouts.
- `evidence.json`: per shot the detected language and region, paint timings, layout shift (0), card
  and button boxes, and where the Ko-fi pay button ended up in the viewport.
- `viewport-matrix.txt`: 17 viewports × both regions. The primary pay control is inside the first
  screen in every case from 360×640 up, with no horizontal overflow anywhere. Ko-fi pay button
  bottom: 893 px at 1440×900, 830 px at 390×844, 796 px at 360×844, 595 px at 360×640, 758 px at
  1024×768. The one miss is 320×568 with Ko-fi first (button at 578–624 px), below the 360 px
  floor in the brief.
- `interaction-checks.txt`: 41 of 41 pass — detection for ten locales, swap (order, DOM order,
  hint, live region, persistence, URL clean-up, mid-flight motion), amount chips and custom amount
  (link, label, invalid amounts blocked with focus moved to the field), language switch, URL
  parameters beating the stored choice, same-tab payment links, tab order and focus rings, arrow
  keys in the amount group, no-JavaScript fallback, reduced motion.
- `rendered-audit-without-kofi.md`: design-director rendered audit with the Ko-fi frame replaced by
  a local stub of the same size — **passed** at 1440×900, 1024×768, 390×844, 360×640 and 320×568
  (0 overflow, 0 contrast failures, 0 small targets, 0 missing or obscured focus, 0 console errors,
  0 layout shift). `rendered-audit.md` is the same audit against the live Ko-fi frame: identical
  except for 2 console errors and 1 failed request from `ko-fi.com`, which are the Cloudflare
  challenge described above.
- Static lint: 0 failures on the page, the stylesheet, the script and the share link. Warnings accepted on purpose: the font stacks are
  three system roles with fallbacks; the two "ease-in" hits are continuous loops (sparkles, skeleton
  sheen) that must ease in and out; the 520 ms swap is a large surface; thirteen radius values are
  the chip / card / embed / panel / pill steps.
- `wrangler deploy --dry-run` reads 100 files from `public/` and makes no request;
  `scripts/deploy.sh --dry-run` passes its preflight.

## Design

Direction: the banner, made usable. Ice-blue ground, saturated blue gradient, white cards, the heavy
italic display line, sparkles and diagonal light streaks all come from the Hugging Face banner the
visitor just clicked; the payment controls are the plainest, most solid things on the page (one
saturated button, one white panel). The hero is the sky picture with the headline on its open sky
inside a frosted panel, the same construction as the finished banners. Typography is system-only:
Segoe UI Variable / system-ui for display and text, a monospace for the eyebrow and the wordmark.

Motion is physical and never in front of a payment control: the selected chip's marker slides with a
slight overshoot, the button's arrow travels on a curve because x and y ease differently, the two
cards swap along opposite arcs, sparkles and the skeleton sheen ease in and out. Nothing on the
payment path animates in on load. `prefers-reduced-motion: reduce` turns all of it into instant
state changes.

Accessibility: one `h1`, labelled landmarks, a skip link, visible focus rings on every control
including the iframe (the parent document gets no focus event when the focus enters a frame, so
`support.js` marks it one tab stop ahead), 44 px touch targets, labelled iframe, live region for the
swap, `color-scheme: light`. Text contrast was measured: white on the button gradient stays at or
above 5.2:1, body text at 7.9:1 and the faintest text at 5.0:1 on the canvas.

**Conflict with the old contract, on purpose.** `SPEC.md` and `README.md` (both older than the
current home pages) say brand blue may appear only inside the 117 mark. The brief for this page asks
for the banner's visual language, and the live home pages already use blue gradients and cyan
accents. The new colours therefore live in `public/assets/support.css` under `--sp-*` tokens and
touch nothing else. If the Basalt rule is still binding, this page is the file to revisit.

## Art

The page uses the GPT Image set from `D:\Workspace\sc117-assets\sponsor-2026-12\gpt\`, converted
here with sharp. The Nano Banana files copied in earlier are gone from the repo.

- hero: `hero-sky.png` (1672×941) → four WebP sizes, one picture with `srcset` / `sizes` and a
  responsive preload. It is the LCP image: 34–64 KB on phones, 88 KB on a 1× desktop.
- cards: `sticker-kofi-mug.png` and `sticker-afdian-heart.png`, trimmed and scaled to 228 px high
  WebP with alpha (15 and 18 KB). Each stands on its card's top-left corner, out of flow, so the
  head row keeps its height and the pay button does not move.
- Open Graph: `hf-banner-en-cafe.png` and `hf-banner-zh-cafe.png` (2172×724, text baked in) →
  `og-banner.jpg` / `og-banner-zh.jpg` (1600×533), letterboxed to 1200×630 in `og.jpg` and
  `og-zh.jpg` so Twitter, Facebook and LinkedIn do not crop their sides. The page's own tags use
  `og.jpg`; `og-zh.jpg` is served by the share link `/support/zh/`.
- Not used on the page: the night, pop and watercolor banner variants, and the two 3:1 platform
  headers.

All page text and every button are real HTML; nothing textual is baked into a page image.

## Open questions

1. **Open Graph language.** The page's own tags carry the English card. `/support/zh/` is a small
   static page that carries the Chinese card and then sends the visitor to
   `/support/?lang=zh&region=cn`; it is not linked from the page, only for sharing. It is the one
   thing here that was not asked for in so many words: delete `public/support/zh/` if a single
   share card is enough. With JavaScript off the redirect still works, but the page then shows its
   English default.
2. **WeChat crops share images to 5:4**, which would cut the sides of the 3:1 banner inside the
   letterbox. A 5:4 card would be a separate asset.
3. **Short phones with Ko-fi first.** Below about 640 px of viewport height (for example an iPhone SE
   in Safari with both toolbars showing) the Tip button is partly below the fold; the panel is
   visible and a short scroll reaches it. With 爱发电 first every tested size fits.
4. **Ko-fi panel language.** The panel is English only; the Chinese card says "面板为英文界面".
5. **Dark mode** is not implemented (light only), as the brief allowed.
6. **The check scripts** (server, screenshot, matrix, interaction and audit drivers) are in
   `D:\Workspace\_scratch\pw`, outside the repo, because they need `playwright-core`, `sharp` and a
   local Edge. Say if they should be committed.
