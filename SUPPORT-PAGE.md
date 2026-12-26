# /support — support page (爱发电, Ko-fi, crypto)

One page for both languages at `/support/`, in the look of the home pages. Link to
**`https://sc117.org/support/`** with the trailing slash, so the request is not a redirect.

## Files

| File | What |
|---|---|
| `support/page.html` | the template of the page, with the inline script that settles language and payment way before the first paint |
| `support/i18n/zh.json`, `en.json` | all copy, including what the scripts write |
| `support/support.css` | what the page adds to `home.css` |
| `support/js/` | `main` language switch, `page` shared strings and tabs, `pay` the panel, `card` the graphics card, `why` the three scenes, `board` the supporters, `claim` the form, `format` amounts, dates and links (also used by the tests) |
| `support/js/buddy.js` | 117-chan, the pixel companion, built into a file of its own (see **117-chan**) |
| `support/fonts.json` | the characters the page adds to the home fonts, written by `scripts/subset-support-font.py` |
| `support/og.html` | the share pictures |
| `public/support/index.html`, `public/assets/support/support.{css,js}`, `buddy.js`, `fonts/rhr-*`, `og.jpg`, `og-zh.jpg` | GENERATED from the above |
| `public/support/zh/index.html` | written by hand: the Chinese share link. It carries the Chinese share card, then sends the visitor to `/support/?lang=zh&region=cn` |
| `public/assets/support/117-sprite.png` | the pictures of 117-chan: 8 × 5 cells of 72×88 px, feet on row 86. Her hair clip is the SC117 icon of December 2026. Drawn for this page; never resample it |
| `public/assets/support-crypto.js` | the three crypto addresses, the only place where they are written |
| `public/assets/support-qr.js` | qrcode-generator 2.0.4 by Kazuhiko Arase (MIT), vendored and minified |
| `src/hf-banner.mjs`, `public/support/banners/` | `/support/hf-banner` (see below) |
| `src/supporters/` | the list, the webhooks, the claim check and the review page (`docs/support-page/SUPPORTERS.md`) |
| `test/support.test.mjs` | the page: up to date, same strings in both languages, amounts, links, fonts, no address in the HTML, no third party |
| `test/buddy.test.mjs` | 117-chan: the reactions, their order of priority, where she may stand, walking and the bubbles |
| `docs/support-page/` | evidence for the pages before 2026-12-25; the facts it proves about Afdian, Ko-fi and the addresses still hold, its screenshots and layout numbers do not |

The page uses `public/assets/home/home.css`, the home fonts, `home/js/lib.js` and the menu,
accounts and icons of `scripts/render-home.mjs`. None of these was changed for it. After a change
to them, build this page again too; the tests notice when it is stale.

## Changing the page

| What changed | Run |
|---|---|
| Copy or template | `node scripts/render-support.mjs`; with new characters, the font too |
| New characters | `python scripts/subset-support-font.py <dir with ResourceHanRoundedCN-*.ttf>`, then `node scripts/build-support.mjs` |
| CSS or JS, or anything in `home/` | `node scripts/build-support.mjs` |
| Headline or card in the share pictures | `node scripts/render-support-og.mjs` |

Then `node --test "test/*.test.mjs"` and `node scripts/test-crypto-addresses.js`. The tools are the
same as for the home pages (`README.md`).

## What the page does

- **Language and payment way.** URL (`?lang=zh|en`, `?region=cn|intl`), then the choice made before
  (`localStorage` `sc117.support`, `{lang, region}`), then detection from browser language and time
  zone. `cn` opens 爱发电, `intl` opens Ko-fi. Choosing one of these two is remembered; crypto is not.
  Any choice removes `lang` and `region` from the address and leaves the rest, such as `?from=hf`.
- **One panel, three ways.** Ko-fi's frame gets its address only once Ko-fi is chosen, so visitors
  who start with 爱发电 make no request to it. Switching away and back does not load it again.
- **The card.** `chipsFor()` turns an amount into 1–12 chips on a logarithmic scale; Ko-fi and crypto
  show a fixed number, because the page does not know the amount. It is a picture and says so under
  the card: no conversion of money into memory, and nothing that looks like a completed payment.
- **The supporters.** The board and the text list below it are the same entries, 24 at a time,
  newest first. A chip is chosen by pointing, tapping or with the arrow keys (one tab stop), and the
  readout shows amount, message, channel and date. Names and messages are only written with
  `textContent`. They are set in the system's Chinese font on purpose: a subset font would miss
  characters in the middle of a name.
- **Claiming a transfer.** The same form and answers as before, see `SUPPORTERS.md`.
- **Without JavaScript** all three ways are shown below each other: preset links for 爱发电, a link to
  Ko-fi, and a link to the file with the addresses.

## 117-chan (117酱)

A pixel figure, named by the owner, who stands on the bottom edge of the window, follows the visitor and reacts to what
they do. The owner asked for her on this page only (2026-12-25), as an exception to "no anime
pictures on the site": do not put her on the home pages or anywhere else.

- **Apart from paying.** The page only calls `tell(what)` (`support/js/page.js`), which sends an
  `sc117` event on `document`. `main.js` fetches `buddy.js` and the sprite after `load`, when the
  browser is idle. If either is missing or fails, she stays away and nothing else changes.
- **`buddy.js` has two halves.** Pure functions first: `next(state, event)` decides the reaction,
  `pose(state, now)` the picture, `place`, `sinkAt` and `follow` where she stands. `start()` below
  them does the drawing. Priority: dragged, poked, paying, anything else, idle.
- **Never in the way.** She keeps clear of links, buttons, fields, labels, the QR code, the address,
  the claim form and the Ko-fi frame: she walks to the nearest free place, and where there is none
  she sinks behind the bottom edge or half off the side. Only her own pixels take the pointer, and
  not where something clickable lies under them. On touch devices she hides while a field has the
  focus.
- **Phones.** A sideways drag picks her up, an upward one scrolls the page as usual, and holding her
  shows the button that puts her away.
- **Putting her away.** The button above her head, or the text button in the footer. Remembered in
  `localStorage` `sc117.buddy` (`on` / `off`).
- **Sharp pixels.** She is laid out at 72×88 and enlarged by a transform to a whole number of device
  pixels per sprite pixel, on whole device pixels. Layout sizes are rounded to 1/64 px and blur.
- **At rest** she runs on timers, without animation frames, and in a hidden tab not at all.
- **Reduced motion:** she stays in the corner and only changes pose.
- **What she says** is `js.buddy` in `support/i18n/`. At most 14 Chinese characters, never the same
  line twice in a row, never sad about a small amount or about somebody leaving. The characters are
  in a font file of their own (`rhr-500-said.woff2`), fetched with the first bubble that needs it.
- She and her bubbles are hidden from screen readers; the footer button is not.

## Layout

The pay button is on the first screen at every size from 360×640 up. It ends at (Ko-fi is always the
lowest of the three):

| Viewport | 爱发电 | crypto | Ko-fi |
|---|---|---|---|
| 1440×900, 1280×720, 1024×768 | 480–505 | 586–631 | 695 |
| 390×844 | 589–632 | 678–737 | 811–830 |
| 360×740 | 579–622 | 571–631 | 705–724 |
| 360×640 | 579–622 | 501–541 | 634 |

- Two columns from 901 px. The first section keeps its height when the way changes, so nothing below
  moves.
- One column below: title, slim card, panel. Up to 760 px wide and 800 px high, visitors who
  *start* with Ko-fi get the card below the panel; up to 730 px high the sentence goes, and up to
  690 px the title is only there for screen readers. This follows the way at load (`data-start`), not
  the current one, so the tabs never move under the finger. Someone who starts with 爱发电 on such a
  small phone and changes to Ko-fi has to scroll to its button.

## What was verified before, and still holds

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
  page: "Support SC117", One time / Monthly, amount, Display name, Your message, "Tip $5". It was
  seen to render in full down to a width of 288 px; the narrowest frame of this page is 292 px.
- The panel posts a postrobot handshake from origin `https://ko-fi.com` to its parent once it is up
  (about 3.3 s after navigation in the tests). The page uses that message as its ready signal: the
  skeleton fades out when it arrives, and if no message arrives within 9 s the page shows "支付面板
  没有加载出来，可以直接去 Ko-fi 付款 / The payment panel did not load…" with the link. A plain
  "在 Ko-fi 上打开 / Open on Ko-fi" link is always under the panel.
- The panel is 560 px tall and its pay button ends 498 px into it. What stands above the panel
  therefore decides whether paying needs a scroll (see **Layout**).
- No email or password field is visible in the panel (the Email / Password inputs exist in the DOM
  but are hidden login fields), which is what the card's "不用注册 / No account needed" claims.
- **Known risk:** Cloudflare sometimes answers the iframe with a challenge (403 +
  `X-Frame-Options: SAMEORIGIN`). It did so for headless default user agents every time, and for a
  normal user agent after several rapid loads from one address. That is why the fallback notice and
  the always-visible link exist.

### Crypto

- **Three networks, one address each**, behind three tabs inside the panel: EVM (Ethereum, Base, Arbitrum and BNB
  Chain — USDC, USDT, ETH), Solana (USDC, SOL) and Bitcoin mainnet (BTC). Every tab states what is
  accepted, repeats the warning that coins sent on the wrong network cannot be recovered and that
  nothing may be sent from other networks such as Tron, shows the whole address in a
  monospace face, in groups of four (the gaps are only drawn: selecting it by hand copies it whole), a copy button with a
  「已复制 / Copied」 state, and a QR code of the address.
- **The addresses are written once**, in `public/assets/support-crypto.js`. The text in the panel,
  what the copy button puts on the clipboard and what the QR code encodes are all rendered from
  that constant by `support.js`, so the three cannot drift apart.
- **The QR code is drawn in the page** by the vendored local encoder in
  `public/assets/support-qr.js` (qrcode-generator 2.0.4, MIT): no third-party QR service and no
  external script is called. It holds the plain address, without a `bitcoin:` or `ethereum:`
  prefix, is 148 px wide (124 px on phones), and the encoder is only loaded once crypto is chosen.
- **Checked.** `node scripts/test-crypto-addresses.js` asserts the three addresses against the
  values the owner gave, their formats (0x followed by 40 lowercase hex digits; base58 decoding to
  32 bytes; a valid bech32 checksum on a witness v0 20-byte program) and that each is written
  exactly once under `public/`. In a real browser, for every tab and in both languages, the
  address on the page, the clipboard after pressing the copy button and the decoded QR pixels are
  compared with the constant; all three matched.

## Checks of this version (2026-12-25, Edge through playwright-core)

- 54 first screens (nine sizes from 360×640 to 1920×1080, two languages, three ways): no error, no
  horizontal overflow, no overlap, pay button on screen.
- 132 checks with mouse, keyboard and touch: amounts and limits, checkout link, Ko-fi on demand,
  ready signal and 9 s notice, QR codes decoded from the painted pixels, clipboard with and without
  permission, every answer of the claim form (against a stand-in), 18, 30, 60 and 100 entries, long
  names and messages, HTML in names, empty list, failed list and failed next page, language switch,
  share link, no JavaScript, reduced motion.
- No animation frame is requested while no canvas is moving on screen.
- Layout shift 0 at four sizes in both languages, with fonts held back 900 ms and the list 700 ms.
- First screen without the Ko-fi frame: about 267 KB in Chinese, 80 KB in English
  (compressed). 117-chan adds 44 KB after that, and 12 KB with the first Chinese bubble.
- 117-chan: 732 checks of her position (four sizes, two languages, three ways, several scroll positions)
  without overlap and with the pay button under its own centre; every reaction triggered once; every
  pixel compared for click-through; exact pixels at nine sizes with scales from 1 to 3; no animation
  frame in 8 s at rest, asleep or in a hidden tab.
- axe-core: no violation. Text on the board, which it cannot judge, is at least 7:1.
- CPU slowed down four times: 150 fps or more on a 170 Hz screen in every animation; longest single
  frame 129 ms, when 24 chips land on the board.
- Local Worker with a local database: `/support/`, `/support/zh/`, `/support/hf-banner`,
  `/support/admin` (403 without Cloudflare Access, as it should), the list, and a Ko-fi push with a
  dash and 400 characters, which arrives whole.
- The Ko-fi panel itself was a stand-in in these checks: Cloudflare answers headless browsers with a
  challenge.

The page adds no analytics and no third-party script. Cloudflare injects its cookieless Web Analytics
at the edge (`static.cloudflareinsights.com`), which the owner keeps on. The only third-party request
of the page is the Ko-fi frame, which loads its own things (PayPal, Google Tag Manager, fonts).

## The garbled message of 2026-12-07

One entry (allenhsy) read `passed鈥攖hough`: the UTF-8 bytes of `—t` were read as GBK when Ko-fi's
CSV export was imported by hand on 2026-12-17. The stored row was corrected on 2026-12-25. The webhook
reads UTF-8 and was never affected. The same message still ends after 200 characters, because
`cleanText()` cut every message there; the limit for Ko-fi and Afdian is now 1000 and a cut text ends
in "…". The missing end can only be copied from Ko-fi.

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
The redesign of the page (2026-12) did not touch the endpoint or its pictures.

## Old pictures

The backdrop, mascot and sticker pictures of the earlier page, its two share banners and `og.html`
were removed from `public/assets/support/` on 2026-12-25 (last in commit `727b724`).
`scripts/build-backdrop.js`, which made the backdrop and mascots, is kept; no page needs it.
