# sc117.org

Static brand site for SC117. No build step, no framework, no third-party requests — the
files in `public/` are the deployable artifact.

A push to `main` deploys: Cloudflare Workers Builds deploys the static-assets Worker
`sc117-org` from `wrangler.jsonc` (see `INFRASTRUCTURE.md` §3 for the connection status).

## Preview

```sh
npx -y serve public        # then open http://localhost:3000/zh/
```

Any static file server works (`/` redirects by browser language, `/zh/` and `/en/` are the real pages).

## Structure

```
public/
  index.html          language router (inline JS, <noscript> meta refresh fallback)
  zh/index.html       Chinese home (primary)
  en/index.html       English home
  assets/tokens.css   design tokens — the only place colour is defined
  assets/site.css     layout and components
  assets/brand/       117 brand pack copy — do not edit these files
  assets/og.html      source for assets/og.png (1200×630)
  robots.txt
  sitemap.xml
```

`assets/og.png` is not in the repo: rasterise `assets/og.html` at 1200×630 (scale 1) and save
the result to `public/assets/og.png` before the first deploy. All OG/Twitter tags already point
at `https://sc117.org/assets/og.png`.

## Conventions

- **Colour:** Basalt only — paper `#E8E8E5`, ink `#131414`, slabs `#0B0C0C`–`#2A2C2C`, a single
  oxide accent `#B5482A`. Put new colours in `tokens.css` or not at all.
- **Brand mark:** `117-primary.svg` at 26px in the nav, `117-white.svg` at 20px in the footer,
  never stretched, never recoloured. The mark is the only place brand blue/mint may appear.
- **Paths:** always relative (`../assets/…`). Nothing may be loaded from a CDN.
- **Copy:** lives in `zh/index.html` and `en/index.html`; keep both in sync and change wording
  only with a spec update in `SPEC.md`.

`SPEC.md` is the design contract (structure, copy, tokens, acceptance checks). When this README
and the contract disagree, the contract wins.

## Infrastructure

`INFRASTRUCTURE.md` is the source of truth for domains, DNS, TLS, deployment, rollback and
costs. It is replayable: the zone records live in `infra/dns.json` (applied with
dry-run-by-default `node infra/dns-apply.mjs`), the `www → apex` redirect rule in
`infra/redirect-www.json`, the Worker definition in `wrangler.jsonc`, and
`scripts/deploy.sh` is the emergency `wrangler deploy` for when the automatic build is
unavailable.

## Licence

Site code MIT. Models released under Apache-2.0.
