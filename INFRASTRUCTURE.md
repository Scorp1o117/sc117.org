# INFRASTRUCTURE.md — sc117.org

Single source of truth for how `sc117.org` is built, deployed, served and paid for.
Everything here was read back from the live account on **2026-12-08** with the read-only
Cloudflare CLI (`cf`) and plain `curl -I` probes; the commands used are listed in
[Verifying this document](#verifying-this-document). Nothing in this document was applied
to production — the files in `infra/` and `scripts/` describe the state and can replay it.

Repo layout of the infrastructure pieces:

| Path | What it is |
|---|---|
| `INFRASTRUCTURE.md` | this document |
| `wrangler.jsonc` | the deployable definition: Worker name, assets directory, custom domain |
| `public/` | the site itself — uploaded verbatim as Worker static assets (no build step) |
| `infra/dns.json` | every DNS record in the zone, declarative JSON, plus the Cloudflare-owned ones |
| `infra/dns-apply.mjs` | idempotent, dry-run-by-default applier for `infra/dns.json` |
| `infra/redirect-www.json` | the `www → apex` Redirect Rule as data |
| `scripts/deploy.sh` | emergency `wrangler deploy` (normal deploys come from Workers Builds) |
| `SPEC.md` | the design contract for the site itself |

## 1. Domains

One Cloudflare zone (`sc117.org`, id `04ac3a91…e955cd6`, account
`2d8c4bd8…7cfb83`, plan: free). Four hostnames are in use. **Three are managed records**
(proxied `CNAME`s, TTL auto) and **the apex is not a record this repo manages at all** —
Cloudflare created it and keeps it for the Worker custom domain.

| Hostname | Record | Target | Proxy | Served by | Purpose |
|---|---|---|---|---|---|
| `sc117.org` | `AAAA` | `100::` | **proxied** | Cloudflare — placeholder for the `sc117-org` Worker custom domain | the brand site (apex is the canonical host) |
| `www.sc117.org` | `CNAME` | `sc117.org` | **proxied** | the apex above, then a zone Redirect Rule answers 301 | legacy/typo URL, must land on the apex |
| `plinth.sc117.org` | `CNAME` | `scorp1o117.github.io` | **DNS only** | GitHub Pages (Plinth repo) | the Plinth app site |
| `bench.sc117.org` | `CNAME` | `scorp1o117.github.io` | **DNS only** | GitHub Pages (BenchLocal-Results repo) | the benchmark database site |

The apex `AAAA 100::` record is **`read_only` in the API, has no comment, and carries
`meta.origin_worker_id`**. That trio is the signature of a Cloudflare-managed custom domain:
it appears when `sc117.org` is attached to the Worker, it is recreated on the next deploy if
it is removed, and it cannot be edited by hand. It is therefore described in `infra/dns.json`
under `worker_managed` and the applier skips it — see [§6](#6-dns-as-code). The way to
change the apex is `wrangler.jsonc`, not DNS.

`www` points at `sc117.org`, not at any hosting product. That is deliberate: the Redirect
Rule fires at the edge before an origin is chosen, so `www` keeps working, with path and
query preserved, across any future move of the apex (Worker today, Pages if rolled back).

Notes on the two proxied records: they are ordinary proxied records, which is what lets
Universal SSL and Always Use HTTPS apply. Proxying Plinth and Bench is deliberately **not**
done — GitHub Pages issues and renews its own certificate for the custom domain, and
proxying would break that validation unless the owner switched to a Cloudflare certificate
strategy.

Expected serving behaviour, verified with `curl -I` on 2026-12-08:

| Request | Response |
|---|---|
| `https://sc117.org/` | `200` (`CF-Cache-Status: HIT`, `Server: cloudflare`) |
| `https://sc117.org/zh/`, `https://sc117.org/en/` | `200` |
| `https://sc117.org/assets/og.png` | `200` (`Content-Type: image/png`) |
| `https://sc117.org/nope-test` | `404` (Worker assets `not_found_handling: none`) |
| `http://sc117.org/` | `301 → https://sc117.org/` (Always Use HTTPS) |
| `https://www.sc117.org/zh/?a=1&b=2` | `301 → https://sc117.org/zh/?a=1&b=2` (path + query preserved) |
| `workers.dev` hostname of the Worker | `404` — the `workers.dev` subdomain is disabled; the site is only on the custom domain |
| `https://plinth.sc117.org/` | `200` from `Server: GitHub.com` |
| `https://bench.sc117.org/` | `200` from `Server: GitHub.com` |
| `http://plinth.sc117.org/`, `http://bench.sc117.org/` | `301 → https://…` (GitHub "Enforce HTTPS") |

## 2. Hosting: the `sc117-org` Worker

The site is a static-assets Worker: no build step and almost no server code. `public/` is
uploaded as static assets and Cloudflare serves them directly. `src/index.js` only sees the
requests no asset matches: `/support/hf-banner` (the image Hugging Face model cards embed) and
the supporters endpoints, which answer 503 until the D1 binding is filled in
(`docs/support-page/SUPPORTERS.md`); every other request goes back to the assets, so all other
URLs behave exactly as before.

| Field | Value |
|---|---|
| Worker | `sc117-org` (id `4ed798f6-…-a64c51b4`, script tag `sc117-org`) |
| Config file | `wrangler.jsonc` at the repo root — the only deploy configuration |
| `compatibility_date` | `2026-12-08` |
| Assets | `assets.directory = "./public"`, `assets.binding = "ASSETS"`; `html_handling: auto-trailing-slash`, `not_found_handling: none`, `run_worker_first: false`, `base_path: /` |
| Custom domain | `routes: [{ "pattern": "sc117.org", "custom_domain": true }]` — Cloudflare creates and owns the apex DNS record (§1) |
| `workers.dev` subdomain | **disabled** (`subdomain.enabled = false`); the Worker answers only on `sc117.org` |
| Live version | version `10` (`4a99e105-…`), deployed `2026-12-08T06:35:00Z` |
| Observability | off (no logs, no traces) |
| Functions / SSR | none, except `/support/hf-banner` (`src/hf-banner.mjs`) and the supporters endpoints (`src/supporters/`), which fall through to the assets for everything else |

`wrangler.jsonc` is committed and authoritative. Because there is no build step, the file
does not need a `build` section: `wrangler deploy` uploads `public/` as-is.

```jsonc
{
  "name": "sc117-org",
  "compatibility_date": "2026-12-08",
  "main": "src/index.js",
  "assets": { "directory": "./public", "binding": "ASSETS" },
  "routes": [{ "pattern": "sc117.org", "custom_domain": true }]
}
```

### The retired Pages project `sc117-site`

The site used to be served by Cloudflare Pages. That project (id
`c50d31e8-67c8-4bad-a73e-6b6b36209714`) **still exists but is retired**: `sc117.org` is no
longer one of its custom domains (only `sc117-site.pages.dev` remains), so it serves nothing
on the brand domain. It is kept on purpose as a **rollback copy** of the last Pages build —
deployment `cb2f6b71-78ed-42d8-b51b-e8fdb18aef17`, production, `2026-12-08T05:38:44Z`,
commit `4c134ed`, trigger type `ad_hoc`, reachable at
`https://cb2f6b71.sc117-site.pages.dev`.

Leave it alone unless you are rolling back (§7). Do not delete it while it is the only
pre-Worker copy of the site.

## 3. How the site is deployed

**Deploy model: push to `main` → Workers Builds builds and deploys `sc117-org` from this
repo, using `wrangler.jsonc`.** That is the intended and primary path. There is nothing to
compile: a build is seconds of upload and the artifact is `public/` verbatim.

### Status of the automation (verified 2026-12-08)

**Workers Builds is connected and deploys on push.** Measured twice, with no local `wrangler`
run in between:

| Push | Resulting Worker deployment |
|---|---|
| `eee4e5a` "build: declare the site as an assets-only Worker" | `057f9ead` at 06:32:22Z, about a minute later |
| merge of PR #4 (`a439c22`) | `dacff5fc` at 06:44:41Z, 33 seconds later |

`cf builds list --worker sc117-org` returns zero rows even while this works, and
`cf builds workers get sc117-org` answers `[12040]`, so those two commands are **not** a
reliable test on this account. Believe `cf workers deployments list`: a new deployment id
appearing right after a push is the proof.

Older deployments in that list also carry `source: "wrangler"`, because Workers Builds runs
`wrangler deploy` inside the build container — the source field does not distinguish the two
paths. The only hand-run deploys were the 06:34–06:35Z ones that attached the custom domain.

### If a push ever stops deploying (reconnect steps)

The pipeline was connected from the dashboard once; these are the same steps if it comes loose.

1. Dashboard → **Workers & Pages → `sc117-org` → Settings → Build** → **Connect** /
   *Connect to Git* (account `2d8c4bd8…7cfb83`).
2. Authorize the Cloudflare Workers GitHub App for `Scorp1o117/sc117.org`.
3. Fill the wizard with exactly:

   | Wizard field | Value |
   |---|---|
   | Repository | `Scorp1o117/sc117.org` |
   | Production branch | `main` |
   | Build command | **empty** (no build step) |
   | Deploy command | `npx wrangler deploy` (the default) |
   | Root directory | repo root (`/`) — `wrangler.jsonc` lives there |

4. Save. Do not touch custom domains or DNS: `sc117.org` is already the Worker's custom
   domain and its record belongs to Cloudflare (§1).
5. Verify with a trivial push: a new deployment id must appear, and
   `curl -sI https://sc117.org/` must stay `200`.

### Emergency path: `scripts/deploy.sh`

For the case where the automatic pipeline is broken, out of build minutes, stuck, or not yet
connected — an explicit, auditable one-liner from a checkout:

```sh
bash scripts/deploy.sh --dry-run           # plan only: repo, config, worker, file count; no network
CLOUDFLARE_API_TOKEN=... bash scripts/deploy.sh   # the real thing
# which runs, from the repo root:
wrangler deploy                            # reads wrangler.jsonc → worker sc117-org
```

The script refuses to run without `CLOUDFLARE_API_TOKEN` (a `--dry-run` plan works without
it), checks that `wrangler.jsonc` exists, that its `name` is `sc117-org`, and that the
required files are present before uploading anything. It never prints the token. The token
needs **Workers Scripts: Edit** on the account; add **Workers Routes: Edit** and
**DNS: Edit** on the `sc117.org` zone only if the custom domain has to be re-attached.

A manual `wrangler deploy` produces a new Worker version exactly like an automated build
does, so rollback semantics are identical (§7).

Deploy checklist, in order:

1. `bash scripts/deploy.sh --dry-run` — config, worker name, file count, no network call.
2. `bash scripts/deploy.sh` with the token exported — prints the Worker name, the version id
   and the live hostname.
3. `curl -sI https://sc117.org/` and `https://sc117.org/zh/` once; the cache may serve the
   previous version for a moment, `cf workers versions list --script-name sc117-org` shows
   what is current.

## 4. TLS

* **Universal SSL** is enabled (`enabled: true`, certificate authority setting
  `lets_encrypt`), and the active certificate pack covers exactly `sc117.org` and
  `*.sc117.org`. So the apex and every subdomain are covered by Cloudflare's edge
  certificate without any per-host configuration.
* Served edge certificates today: apex `CN=sc117.org` from Google Trust Services `WE1`;
  `www.sc117.org` `CN=sc117.org` from Let's Encrypt `YE1` — both are Cloudflare's, both
  valid until `2027-03-08`, both renewed automatically.
* **Always Use HTTPS** is on (`always_use_https: on`); `http://` requests to the apex and to
  `www` are answered by Cloudflare with a 301 before anything reaches the origin.
  Automatic HTTPS Rewrites are on too.
* Zone SSL mode is **Full (strict)** (`ssl: strict`; set `2026-12-08T06:09:57Z`). A Worker
  custom domain is served on Cloudflare's own edge, so strict mode still holds: there is no
  insecure-origin fallback left in the path.
* Minimum TLS version is **1.2** (`min_tls_version: 1.2`). TLS 1.0/1.1 handshakes against
  the `sc117.org` zone are refused at the edge. Both settings are the hardened state, not
  pending work.
* Verified after hardening with `curl -sI`: `https://sc117.org/`, `https://sc117.org/zh/` and
  `https://sc117.org/assets/og.png` all return `200` with a valid chain, and
  `https://www.sc117.org/` still answers `301 → https://sc117.org/`.
* The two DNS-only subdomains are **not covered by Universal SSL and are unaffected by the
  zone TLS settings**: `plinth` and `bench` are DNS only, so Cloudflare never terminates TLS
  for them and `ssl` / `min_tls_version` never applied. GitHub Pages issues and renews a
  Let's Encrypt certificate per custom domain (`CN=plinth.sc117.org`,
  `CN=bench.sc117.org`, Let's Encrypt `YR2`, valid until `2027-03-08`) and "Enforce HTTPS"
  is on in both repos — that setting is what produces the `http → https` 301 on those hosts.
  Do not add a Cloudflare proxy to those records without changing that plan first.

## 5. The `www → apex` redirect

A single zone Redirect Rule in the `http_request_dynamic_redirect` phase — ruleset
**"www to apex"** (id `3579b29a…f5db755`, version 1), stored as data in
`infra/redirect-www.json`:

```json
{
  "expression": "(http.host eq \"www.sc117.org\")",
  "action": "redirect",
  "action_parameters": {
    "from_value": {
      "status_code": 301,
      "preserve_query_string": true,
      "target_url": { "expression": "concat(\"https://sc117.org\", http.request.uri.path)" }
    }
  }
}
```

The target is built with `http.request.uri.path`, which already starts with `/`, and the
query string is re-appended by `preserve_query_string` — so `/zh/?a=1` survives intact.
There is no applier for this file: redirect rules are edited in the dashboard or with
`cf rulesets entrypoint update http_request_dynamic_redirect`. `www` must stay proxied or
the rule never runs.

The rule is independent of the hosting product: it answers before the apex record is
consulted, so `www` behaved identically under Pages and under the Worker, and will behave
identically if the apex ever moves back to Pages (§7).

## 6. DNS as code

`infra/dns.json` holds one object per record (`name`, `type`, `content`, `proxied`, `ttl`,
`comment`, plus a `why` note). JSON rather than YAML on purpose: no parser dependency,
nothing to install, and `node` can read it directly. `ttl: 1` means "auto" in the
Cloudflare API; all records are auto.

It has two lists:

| List | Meaning |
|---|---|
| `records` | records **this tool owns**. Each one must carry a `comment` starting with `managed-by: sc117-infra`. These are the only records ever created, updated or deleted. |
| `worker_managed` | records **Cloudflare owns** for the Worker custom domain (today: the apex `AAAA 100::`). Described so the file covers the whole zone; never created, updated, deleted or pruned. |

An entry inside `records` may also opt out with `"managed": false` — same skip treatment,
for anything that belongs to another system. A `worker_managed` name may **not** also appear
in `records` as an address record (`A`/`AAAA`/`CNAME`): the applier refuses to load that
file, because it would fight Cloudflare for the same name. `TXT`/`MX` on the same name is
allowed.

Apply and check:

```sh
node infra/dns-apply.mjs                 # DRY RUN (default): prints the plan, exits 0, writes nothing
node infra/dns-apply.mjs --zone sc117.org
node infra/dns-apply.mjs --apply         # create + update managed records only
node infra/dns-apply.mjs --apply --prune # additionally delete managed records dropped from dns.json
```

Ownership contract enforced by the applier:

* it reads live state with `cf dns records list -z <zone> --per-page 1000` (it never talks to
  the API itself, and it exits non-zero if the zone cannot be read);
* a record is **managed** only if its comment starts with `managed-by: sc117-infra`
  (`managed_comment_prefix` in `infra/dns.json`);
* records without that prefix are never overwritten and never deleted — if one occupies a
  name/type pair the file wants, the plan reports it as **blocked** and prints the exact
  one-time `cf dns records edit` command to adopt it;
* records declared in `worker_managed` (or flagged `"managed": false`) are listed under
  `not ours`, with their live state for reference, and are excluded from the diff, from
  `blocked` and from pruning — **even if a stray tagged record happens to sit on that name**,
  so `--apply --prune` can never delete the Worker's apex record;
* deletions require **both** `--apply` and `--prune`; `--apply` alone never deletes;
* the diff key is `(name, type)`; `content`, `proxied`, `ttl` and `comment` are compared and
  updated when they differ. The Cloudflare token is never printed.

**Current state (2026-12-08): no drift.** The three managed records already carry the managed
prefix and match the file, and the apex is reported as Cloudflare's, so a dry run prints zero
creates, zero updates and zero deletions:

```text
sc117.org DNS plan — DRY RUN
  zone          sc117.org
  source        infra/dns.json (3 records)
  live          4 records, 3 tagged "managed-by: sc117-infra"

  + create      0
  ~ update      0
  = unchanged   3
      www.sc117.org CNAME -> sc117.org  proxied=true ttl=auto
      plinth.sc117.org CNAME -> scorp1o117.github.io  proxied=false ttl=auto
      bench.sc117.org CNAME -> scorp1o117.github.io  proxied=false ttl=auto
  ! blocked     0
  - prune       0  (candidates only; pass --prune to allow deletion)
  · not ours    1  (never created, updated or deleted by this tool)
      sc117.org AAAA -> 100::  proxied=true ttl=auto  [live matches; Cloudflare (Worker custom domain: sc117-org, declared in wrangler.jsonc)]

  result: nothing to do; live state already matches infra/dns.json for every managed record.
  dry run: no API writes were made. Re-run with --apply to perform creates and updates.
```

Before the apex became Worker-managed this file declared a proxied `CNAME
sc117.org → sc117-site.pages.dev`; applying that today would collide with the `read_only`
`AAAA` placeholder. That record was moved out of `records` for exactly this reason.

## 7. Rollback

Cheapest first. Levels 1–2 are Worker-native and take minutes.

1. **Bad content, good Worker** — roll the Worker back to the previous version:
   ```sh
   cf workers versions list --script-name sc117-org
   cf workers deployments list --script-name sc117-org
   ```
   then dashboard → **Workers & Pages → `sc117-org` → Deployments → Rollback**, picking the
   version to restore (or re-run `bash scripts/deploy.sh` from an older commit). Every
   version keeps its id, so the previous state is identifiable rather than guessed.
2. **Worker deployment broken (route/custom domain)** — the apex record is Cloudflare's, so
   do not hand-edit DNS. Re-deploy with the `routes` entry in `wrangler.jsonc` intact; if the
   custom domain was detached, re-attach it in the dashboard (**Settings → Domains &
   Routes**) or with `wrangler deploy`, and Cloudflare recreates the `AAAA 100::` record
   within a minute. Universal SSL re-issues if needed. `www` is unaffected throughout.
3. **Hosting product rollback — back to Pages** (only if the Worker path is unusable). The
   retired project still holds the last good build, so this is a supported move:
   1. Detach the custom domain from the Worker: remove the `routes` entry from
      `wrangler.jsonc` and `wrangler deploy` (or dashboard → Worker → **Domains & Routes** →
      remove `sc117.org`). Cloudflare removes its placeholder apex record with it.
   2. Add `sc117.org` as a custom domain on the Pages project `sc117-site` (dashboard →
      project → **Custom domains**). Pages writes the apex record itself — do not add one by
      hand, and do not add the old `CNAME` to `infra/dns.json` while the Worker owns the
      apex.
   3. Do **not** touch `www`: it is a proxied `CNAME` to `sc117.org` plus the Redirect Rule,
      so it follows the apex back to Pages with no change (§1, §5).
   4. Verify `https://sc117.org/`, `https://sc117.org/zh/`, `https://www.sc117.org/zh/?a=1`
      and re-check that `ssl` is still `strict` and `min_tls_version` still `1.2`.
   The previous Pages rollback (redeploying an older Pages deployment, e.g.
   `https://cb2f6b71.sc117-site.pages.dev`) still works *within* Pages if you end up there.
4. **DNS damage** — every record this repo owns is in `infra/dns.json`. Restore the three
   managed records with `cf dns records create` or the dashboard (or re-run the applier on a
   fresh zone). The Redirect Rule is in `infra/redirect-www.json` and can be pasted back into
   the dashboard. Because the applier refuses to touch untagged records and skips
   `worker_managed` names, a revert of this repo can never delete a record by accident.

If GitHub Pages certs break on the subdomains, the fix is on GitHub's side
(repo → Settings → Pages → re-save the custom domain, then re-enable Enforce HTTPS), not in
Cloudflare.

## 8. Costs

Everything in use is on free plans today: **$0/month**.

| Service | Tier | Free allowance in play |
|---|---|---|
| Cloudflare DNS + proxy | Free | unlimited records, unmetered proxied requests |
| Universal SSL | Free | automatic certs for `sc117.org` + `*.sc117.org` |
| SSL / Always Use HTTPS / Automatic HTTPS Rewrites | Free | — |
| Cloudflare Workers (`sc117-org`) | Free | **static-asset requests are free and unlimited**; the free plan's 100,000 requests/day Worker-script limit is irrelevant here because `run_worker_first` is `false` and there is no script to invoke; assets storage is free |
| Workers Builds | Free | 3,000 build minutes/month, 20-minute timeout, 90-day build log retention (a build for this site is seconds of upload) |
| Redirect Rules (Single Redirects) | Free | 10 dynamic redirect rules (we use 1) |
| Pages project `sc117-site` (retired) | Free | idle: no builds, no traffic; 500 build-minutes/month if it is ever reconnected, unlimited static requests |
| GitHub Pages (`plinth`, `bench`) | Free | 1 GB site size, 100 GB/month soft bandwidth, 10 builds/hour — public repos only |
| GitHub Actions | Free | 2,000 minutes/month on private repos; unlimited on public repos (no workflow exists) |

What would start costing money:

* **Workers Paid ($5/mo)** — only if a Worker *script* is added (SSR, redirects in code) and
  it exceeds 100,000 requests/day, or if a larger assets limit is needed. Static-asset-only
  traffic does not get there.
* **Workers Builds overage** — 3,000 build-minutes/month on Free; exceeding it stalls builds
  (and eventually needs the paid 6,000 + $0.005/min). A no-build-step site uses seconds each.
* **Cloudflare Pro ($20/mo+)** — needed for WAF custom rules, image optimisation, more
  Redirect Rules than the free 10, page-level cache rules, or a higher Universal SSL
  guarantee. None of that is required here.
* **Bandwidth egress on GitHub Pages** — only if a public repo exceeds ~100 GB/month; this
  is a soft limit and a warning, not an invoice.
* **Extra zones / Registrar** — the domain registration itself (renewal) is the one recurring
  cost outside Cloudflare and is not part of this repo.
* **Load Balancing, Argo, Logpush, R2, D1, Images** — none in use; adding any of them is a
  new line item.

## 9. Maintenance

### Hugging Face numbers on the page

The slab on `/zh/` and `/en/` shows **51** public models, **6.10M** downloads,
**3,156** likes and the date **2026-12**. Those numbers are typed into
`public/zh/index.html` and `public/en/index.html` (`slab-num` spans and the meta
descriptions); nothing fetches them at runtime — the site has zero third-party requests by
design (SPEC.md §0). Refresh them by hand or with a script, then deploy.

Exact query (public models only, all of the author's repos):

```sh
curl -s "https://huggingface.co/api/models?author=SC117&limit=1000"
```

Aggregate it as: model count = array length, downloads = `sum(.downloads)`, likes =
`sum(.likes)`:

```sh
curl -s "https://huggingface.co/api/models?author=SC117&limit=1000" \
  | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const m=JSON.parse(s);console.log(m.length, m.reduce((a,x)=>a+(x.downloads||0),0), m.reduce((a,x)=>a+(x.likes||0),0))})'
```

Measured with that query on **2026-12-08**: 51 models, 6,097,711 downloads, 3,159 likes.
The page's `51` and `6.10M` still hold; `3,156` is three likes behind, so the like count is
the only stale figure. Update both language files together and change the `2026-12` stamp
whenever the numbers move (SPEC.md §4 requires both files to stay in sync).

Everything else on the page (4 engine targets, 14 FIT-GGUF tiers, 0 third-party requests,
the four-row model table) is static copy — change it only with a SPEC.md update.

### Other routine jobs

* **Rotate the deploy API token** if it was ever pasted somewhere; store it in the repo
  secret / password manager, never in the repo. `scripts/deploy.sh` reads it from the
  environment and never prints it.
* **Check DNS drift** occasionally with `node infra/dns-apply.mjs` (dry run). Zero creates,
  zero updates and the apex under `not ours` is the healthy output.
* **Check the automation still works** after any repo or Worker rename with
  `cf builds workers get sc117-org`; if it answers `[12040]`, the git connection is gone and
  pushes are silently not deploying (§3).
* If Universal SSL ever shows "pending" after a domain change, `cf ssl universal settings get
  -z sc117.org` reports the state; nothing else needs touching.
* Keep the Pages project `sc117-site` around while it is the rollback copy (§7); delete it
  only once a Worker-level rollback has been exercised and is trusted.
* `public/assets/og.png` is rasterised by hand from `public/assets/og.html`; nothing
  regenerates it, so a copy change can silently desync the OG image.

## Verifying this document

Read-only, safe to run any time:

```sh
cf zones list                                              # zone id, status, plan
cf dns records list -z sc117.org --per-page 1000           # the four records above
cf workers get sc117-org                                   # Worker, custom domain, workers.dev status
cf workers versions list --script-name sc117-org           # what is live, version by version
cf builds workers get sc117-org                             # is Workers Builds connected?
cf builds list --worker sc117-org                           # build history
cf pages get sc117-site                                     # the retired project, its domains
cf rulesets entrypoint get http_request_dynamic_redirect -z sc117.org
cf ssl universal settings get -z sc117.org
cf ssl certificate-packs list -z sc117.org
cf zones settings get always_use_https -z sc117.org        # also: ssl, min_tls_version
node infra/dns-apply.mjs                                   # DNS drift, dry run
bash scripts/deploy.sh --dry-run                           # deploy plan, no upload
```

Anything that writes — `--apply`, `--prune`, `scripts/deploy.sh` without `--dry-run`,
dashboard edits — is an owner decision and was deliberately **not** run while producing this
document.

## Known gaps and live-state notes

Recorded honestly so the next person does not have to rediscover them:

* **Workers Builds is not connected yet.** The Worker has no build configuration
  (`cf builds workers get sc117-org` → `[12040]`), there are no builds and no deploy hooks,
  and every live version was uploaded by `wrangler` by hand. Pushes to `main` do not deploy
  until the owner does §3's one-time connection. This is the only reason
  `scripts/deploy.sh` is still the practical path.
* **The apex is Cloudflare's, not ours.** `sc117.org AAAA 100::` is `read_only` with
  `meta.origin_worker_id`; it is declared under `worker_managed` and the applier skips it.
  Anything that recreates a `CNAME` there fights the Worker and breaks the apex.
* **`www` is deliberately not a custom domain anywhere.** It is a proxied `CNAME` to
  `sc117.org` plus the Redirect Rule, which is why it survived the Pages → Worker move with
  no change and is unaffected by a rollback.
* **TLS is hardened, not default.** Zone `ssl` is `strict` and `min_tls_version` is `1.2`
  (both set 2026-12-08). The DNS-only `plinth` / `bench` hostnames never go through
  Cloudflare TLS, so those settings do not describe them.
* **The like count on the page is stale** by 3 (3,156 shown vs 3,159 measured).
* **`public/assets/og.png` is generated by hand** from `public/assets/og.html`; there is no
  build step that regenerates it, so a copy change can silently desync the OG image.

## Email (sc117.org)

**Receiving — Cloudflare Email Routing (free, unlimited).** The apex MX records are
`route1/2/3.mx.cloudflare.net` (priorities 77/69/67), created by Email Routing. There is one
verified destination, the owner's Gmail, and a few literal forwarding rules. Two of the
addresses are public (listed here and on the site footer); the private ones (personal use and
aliases) are deliberately **not** written down in this public repository:

| Address | Rule |
|---|---|
| `contact@sc117.org` | forward to the owner's Gmail — the public/official contact, also on the site footer |
| `dev@sc117.org` | forward — the publicly listed developer address (site footer) |

Catch-all is **disabled** on purpose: only the configured addresses accept mail.

**Sending — Resend (free tier: 3,000 emails/month, 100/day).** The domain `sc117.org` is verified
in Resend (region us-east-1) with three records this repository manages:

| Type | Name | Content | Proxy |
|---|---|---|---|
| TXT | `resend._domainkey` | `p=MIGfMA0…IDAQAB` (218 chars) | n/a |
| CNAME | `send` | `send.forge.rmta.net` | DNS only |
| CNAME | `rsend` | `rsend.forge.rmta.net` | DNS only |

Sending paths: HTTPS API `POST https://api.resend.com/emails` with a `re_…` key, or SMTP relay
`smtp.resend.com:465` with username `resend` and the same key as password. **The API key is never
stored in this repository** — it lives in the owner's password manager; create or rotate it under
Resend → API Keys.

**DNS for mail.** SPF: `v=spf1 include:_spf.mx.cloudflare.net include:_spf.google.com ~all`.
DMARC: `_dmarc` = `v=DMARC1; p=none; rua=mailto:contact@sc117.org; adkim=r; aspf=r`. Cloudflare's
Email Routing also publishes `cf2024-1._domainkey`.

**Verified 2026-12-08:** test messages sent through the Resend API from
`contact@sc117.org` to `dev@`, `contact@` and the private addresses all reported `delivered`
and all landed in the destination Gmail, which proves both directions in one shot.

> Do not add an MX record for a third-party mail host at the apex while Email Routing is enabled:
> it replaces Cloudflare's MX records and stops delivery.
