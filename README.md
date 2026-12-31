# sc117.org

Static brand site for SC117. The files in `public/` are the deployable artifact: no framework, no
build on deploy, no third-party requests.

A push to `main` deploys: Cloudflare Workers Builds deploys the Worker `sc117-org` from
`wrangler.jsonc` (see `INFRASTRUCTURE.md` §3).

## Preview

```sh
npx -y serve public        # then open http://localhost:3000/zh/
```

Any static file server works. `npx -y wrangler@4 dev` also runs the Worker, which serves the 404
page and `/support/hf-banner`.

## Structure

```
public/                 what is deployed
  index.html            language router: zh* goes to /zh/, everything else and no JavaScript to /en/
  zh/, en/index.html    home pages, GENERATED from home/
  404.html              answered by src/not-found.mjs
  _headers              caching of assets/home/ and of the support page's files
  assets/home/          CSS, JS, pictures, icons and fonts of the home pages, GENERATED from home/
  assets/og.png         share picture of /, GENERATED
  assets/hf/            logos and 117 pixel images for Hugging Face model cards
  assets/brand/sc117/   SC117 brand pack copy (icon, wordmarks, favicon), do not edit
  assets/brand/117-*    the earlier 117 logo, keep: e-mails already sent load it
  support/, games/, assets/support*, assets/email/    not part of the home pages (SUPPORT-PAGE.md)
support/                sources of the support page (SUPPORT-PAGE.md)
home/                   sources of the home pages
  page.html             the template both languages share
  i18n/zh.json, en.json the copy
  stats.json            every number on the page, written by scripts/refresh-stats.mjs
  home.css, js/         styles and scripts, one file per scene
  art/, icons/          the mountain and the logos
  og.html               the share picture
src/                    the Worker
scripts/                see below
test/                   node --test "test/*.test.mjs"
```

## Changing the home pages

Never edit `public/zh/index.html`, `public/en/index.html` or `public/assets/home/` by hand. Change
the source, run the script, commit both.

| What changed | Run |
| --- | --- |
| Numbers (models, downloads, likes, file sizes, Plinth version) | `node scripts/refresh-stats.mjs` (`--dry-run` only shows the difference) |
| Copy or template | `node scripts/render-home.mjs`; with new characters, the font too |
| New characters in the copy or in `404.html` | `python scripts/subset-home-font.py <dir with ResourceHanRoundedCN-*.ttf>`, then `node scripts/build-home.mjs` |
| CSS, JS or icons | `node scripts/build-home.mjs` |
| The mountain | `node scripts/build-home.mjs --pictures` |
| Headline, mountain or logo in the share pictures | `node scripts/render-og.mjs` |

Then run `node --test "test/*.test.mjs"`. It fails when a generated page is out of date, when a
character is missing from the font, or when something is loaded from another site.

`refresh-stats.mjs` and `render-home.mjs` need nothing but Node. The others need a few tools once:

```sh
npm install --no-save esbuild sharp playwright-core    # build-home.mjs, render-og.mjs
pip install fonttools brotli                            # subset-home-font.py
```

The full font (14 MB per weight) is not in the repo; get it from
https://github.com/CyanoHao/Resource-Han-Rounded.

`refresh-stats.mjs` reads public endpoints of Hugging Face and GitHub and needs no token. Visitors
never request them: the numbers are written into the page, with their date.

## Conventions

- `SPEC.md` is the design contract. When this README and the contract disagree, the contract wins.
- Both languages come from one template, and both copy files have the same keys.
- Paths are relative (`../assets/…`), except in `404.html`. Nothing is loaded from a CDN.
- CSS, JS and fonts are cached for good, so their addresses carry a hash of their content.

## Infrastructure

`INFRASTRUCTURE.md` is the source of truth for domains, DNS, TLS, deployment, rollback and
costs. It is replayable: the zone records live in `infra/dns.json` (applied with
dry-run-by-default `node infra/dns-apply.mjs`), the `www → apex` redirect rule in
`infra/redirect-www.json`, the Worker definition in `wrangler.jsonc`, and
`scripts/deploy.sh` is the emergency `wrangler deploy` for when the automatic build is
unavailable.

## Licence

Site code MIT. Models released under Apache-2.0. The font and the icons have their own licences, see
`THIRD-PARTY-NOTICES.md`.
