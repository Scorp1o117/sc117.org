# INFRASTRUCTURE.md — sc117.org

Single source of truth for how `sc117.org` is built, deployed, served and paid for.
Everything here was read back from the live account on **2026-12-08** with the read-only
Cloudflare CLI (`cf`); the commands used are listed in
[Verifying this document](#verifying-this-document). Nothing in this document was applied
to production — the files in `infra/` and `scripts/` describe the state and can replay it,
but the `dns-apply` tool has never run against the zone.

Repo layout of the infrastructure pieces:

| Path | What it is |
|---|---|
| `INFRASTRUCTURE.md` | this document |
| `public/` | the deployable site (no build step) |
| `infra/dns.json` | every DNS record in the zone, declarative, JSON |
| `infra/dns-apply.mjs` | idempotent, dry-run-by-default applier for `infra/dns.json` |
| `infra/redirect-www.json` | the `www → apex` Redirect Rule as data |
| `scripts/deploy.sh` | one command to publish `public/` to Pages |
| `SPEC.md` | the design contract for the site itself |

## 1. Domains

One Cloudflare zone (`sc117.org`, id `04ac3a91…e955cd6`, account
`2d8c4bd8…7cfb83`, plan: free). Four hostnames are in use; all four are `CNAME`s with
TTL auto (`ttl: 1` in the API).

| Hostname | Record | Target | Proxy | Served by | Purpose |
|---|---|---|---|---|---|
| `sc117.org` | `CNAME` | `sc117-site.pages.dev` | **proxied** | Cloudflare Pages project `sc117-site` | the brand site (apex is the canonical host) |
| `www.sc117.org` | `CNAME` | `sc117-site.pages.dev` | **proxied** | Cloudflare Pages, then a zone Redirect Rule answers 301 | legacy/typo URL, must land on the apex |
| `plinth.sc117.org` | `CNAME` | `scorp1o117.github.io` | **DNS only** | GitHub Pages (Plinth repo) | the Plinth app site |
| `bench.sc117.org` | `CNAME` | `scorp1o117.github.io` | **DNS only** | GitHub Pages (BenchLocal-Results repo) | the benchmark database site |

There is no `A`/`AAAA` record at the apex and no `sc117.org → 301` page rule; the apex is
served by Pages directly. The project also answers on `sc117-site.pages.dev` and on
`<deployment-hash>.sc117-site.pages.dev`.

Notes on the two proxied records: they are ordinary proxied `CNAME`s (Cloudflare flattens
the apex), which is what lets Universal SSL and Always Use HTTPS apply. Proxying Plinth and
Bench is deliberately **not** done — GitHub Pages issues and renews its own certificate for
the custom domain, and proxying would break that validation unless the owner switched to a
Cloudflare certificate strategy. Expected serving behaviour, verified with `curl -I`:

| Request | Response |
|---|---|
| `https://sc117.org/` | `200` (Pages) |
| `https://sc117.org/zh/` | `200` (Pages) |
| `https://sc117.org/assets/og.png` | `200` (`image/png`, via Pages) |
| `http://sc117.org/` | `301 → https://sc117.org/` (Always Use HTTPS) |
| `https://www.sc117.org/zh/?a=1&b=2` | `301 → https://sc117.org/zh/?a=1&b=2` (path + query preserved) |
| `https://plinth.sc117.org/` | `200` from `Server: GitHub.com` |
| `https://bench.sc117.org/` | `200` from `Server: GitHub.com` |
| `http://plinth.sc117.org/`, `http://bench.sc117.org/` | `301 → https://…` (GitHub "Enforce HTTPS") |

## 2. Hosting: the Pages project

| Field | Value |
|---|---|
| Project | `sc117-site` (id `c50d31e8-67c8-4bad-a73e-6b6b36209714`) |
| Project hostname | `sc117-site.pages.dev` |
| Custom domains on the project | `sc117.org` only (`sc117-site.pages.dev` + `sc117.org`); `www.sc117.org` is **not** a Pages custom domain — it is a DNS record plus a Redirect Rule |
| Production branch | `main` |
| Build config | `build_config.destination_dir = "public"`, build command **empty**, no root dir — the site has no build step, so a Git-connected build publishes `public/` as-is. Manual `ad_hoc` uploads carry their own null build config and are unaffected. |
| Functions | `false` — pure static assets |
| Latest deployment at time of writing | `cb2f6b71-78ed-42d8-b51b-e8fdb18aef17`, production, `2026-12-08T05:38:44Z`, commit `4c134ed`, trigger type **`ad_hoc`** |
| Preview deployments | the project supports them (`--branch` ≠ `main`), but none are published automatically |

`ad_hoc` is the important bit: **the latest deployment was uploaded by hand from a laptop,
not by a git integration.** Nothing in the project configuration references GitHub yet; the
owner has chosen the Pages GitHub App (§3) but has not authorized it in the dashboard, so a
push to `main` still does not deploy.

## 3. How the site is deployed today

Manual, one command, from a checkout of this repo:

```sh
./scripts/deploy.sh                       # requires CLOUDFLARE_API_TOKEN in the env
# which runs:
npx -y wrangler@4 pages deploy public --project-name sc117-site --branch main
```

Authentication is a Cloudflare API token with **Cloudflare Pages: Edit** on the account,
supplied as `CLOUDFLARE_API_TOKEN` (the script refuses to run without it and never prints
it). Using an existing local `cf` CLI session also works for the same upload
(`scripts/deploy.sh` itself always demands the token; the equivalent wrangler call inherits
whatever credentials the environment provides).

Deploy checklist, in order:

1. `bash scripts/deploy.sh --dry-run` — file count, target project/branch, no network call.
2. `bash scripts/deploy.sh` with the token exported — prints the immutable deployment URL
   (`https://<hash>.sc117-site.pages.dev`) and reminds you the apex is the custom domain.
3. Open `https://sc117.org/zh/` and `https://sc117.org/en/` once; the deployment URL and
   `https://sc117.org/assets/og.png` should both return 200.

### Automatic deploys — option 1 chosen, awaiting owner authorization

Two options were considered. **Option 1 (Cloudflare Pages GitHub App) is the chosen path**;
the owner will authorize it in the dashboard. **Option 2 (GitHub Action + API token) stays
documented as the fallback** if the App integration is ever unavailable or unwanted. Both
work unchanged because the site has no build step.

| Option | Status | What it needs | Trade-offs |
|---|---|---|---|
| **1. Cloudflare Pages GitHub integration** | **chosen** — authorization pending | a one-time authorization by the repo owner in the Cloudflare dashboard (see [Connect the repository](#connect-the-repository-one-time-owner-action)), choosing repo `Scorp1o117/sc117.org`, branch `main`, empty build command, output dir `public` | every push to `main` deploys; PR branches get preview URLs for free. To be done by the **owner** only — it changes account-level project settings, not something a worker should do. |
| **2. GitHub Action + API token** | **fallback** | repo secret `CLOUDFLARE_API_TOKEN` (Pages: Edit) and a workflow running `wrangler pages deploy public --project-name sc117-site --branch main` | deploy only from CI, no dashboard authorization, token rotation is the owner's job; more moving parts to keep working (`infra/` files stay authoritative). |

### Connect the repository (one-time, owner action)

The repository is already prepared: the Pages project's `build_config` points at `public/`
and the build command is empty, so the wizard needs no build step.

1. Open the dashboard at **Workers & Pages → `sc117-site` → Settings → Builds & deployments
   → Connect to Git** (account `2d8c4bd8…7cfb83`).
2. Authorize the **Cloudflare Pages GitHub App** for the owner's GitHub account and grant it
   access to `Scorp1o117/sc117.org`.
3. Fill the wizard with exactly:

   | Wizard field | Value |
   |---|---|
   | Repository | `Scorp1o117/sc117.org` |
   | Framework preset | **None** |
   | Build command | **empty** (no build step) |
   | Build output directory | `public` |
   | Production branch | `main` |

4. Save. Do not change the custom domains or the DNS records; `sc117.org` stays the Pages
   custom domain and `www` keeps its Redirect Rule.
5. Verify afterwards:

   * push a commit to `main`;
   * in **Deployments** a new production deployment appears within a minute with trigger
     type **`git:main`** (not `ad_hoc`), building with no build command and deploying
     `public/`;
   * `curl -sI https://sc117.org/` returns `200`, and `https://sc117.org/zh/` plus
     `https://sc117.org/assets/og.png` still return `200`.

Until that authorization is done, **a push to `main` changes nothing live** — the site only
changes when someone runs `scripts/deploy.sh`.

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
* Zone SSL mode is **Full (strict)** (`ssl: strict`; changed `2026-12-08T06:09:57Z`). Pages
  presents a valid certificate chain, so strict mode verifies the origin certificate end to
  end — there is no insecure-origin fallback left.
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

## 6. DNS as code

`infra/dns.json` holds one object per record (`name`, `type`, `content`, `proxied`, `ttl`,
`comment`, plus a `why` note). JSON rather than YAML on purpose: no parser dependency,
nothing to install, and `node` can read it directly. `ttl: 1` means "auto" in the Cloudflare
API; all four records are auto.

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
* deletions require **both** `--apply` and `--prune`; `--apply` alone never deletes;
* the diff key is `(name, type)`; `content`, `proxied`, `ttl` and `comment` are compared and
  updated when they differ. The Cloudflare token is never printed.

**Current state (2026-12-08): none of the four live records carries the managed prefix yet**
— they still have their hand-written Phase 1/2 comments. A dry run therefore reports four
blocked records and zero changes. Tag them once with the commands the plan prints (or create
the records with the applier on a fresh zone), and the same command becomes a no-op.

## 7. Rollback

Three levels, cheapest first.

1. **Bad content, good infrastructure** — redeploy the last known-good deployment:
   `cf pages deployments list --project-name sc117-site`, then in the dashboard pick the
   previous production deployment and *Rollback to this deployment* (or re-run
   `./scripts/deploy.sh` from an older commit). Every deployment keeps its own
   `https://<hash>.sc117-site.pages.dev` URL, so the old build can also be inspected first.
2. **Custom domain broken** (certificate or routing) — remove the `sc117.org` custom domain
   from the Pages project (dashboard → project → Custom domains), which sends the apex back
   to `sc117-site.pages.dev`. Re-add it afterwards; Universal SSL re-issues within minutes.
   `www` is unaffected by this because it is not a Pages custom domain.
3. **DNS damage** — every record is in `infra/dns.json`. Restore by re-creating the four
   records (dashboard, or `cf dns records create`), or by pointing a record back at
   `sc117-site.pages.dev` (proxied) / `scorp1o117.github.io` (DNS only). The Redirect Rule
   is in `infra/redirect-www.json` and can be pasted back into the dashboard. Because the
   applier refuses to touch untagged records, a revert of this repo can never delete a
   record by accident.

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
| Cloudflare Pages (`sc117-site`) | Free | unlimited static requests and bandwidth, 500 build-minutes/month, 100 custom domains/project; direct upload does not consume build minutes |
| Redirect Rules (Single Redirects) | Free | 10 dynamic redirect rules (we use 1) |
| GitHub Pages (`plinth`, `bench`) | Free | 1 GB site size, 100 GB/month soft bandwidth, 10 builds/hour — public repos only |
| GitHub Actions | Free | 2,000 minutes/month on private repos; unlimited on public repos |

What would start costing money:

* **Workers Paid ($5/mo)** — only if Pages Functions or a Worker is added, or if static
  request volume ever leaves the free tier (it does not for a site this size). Pages
  Functions on the free plan stop at 100,000 invocations/day.
* **Cloudflare Pro ($20/mo+)** — needed for WAF custom rules, image optimisation, more
  Redirect Rules than the free 10, page-level cache rules, or a higher Universal SSL
  guarantee. None of that is required here.
* **Pages build overage** — 500 build-minutes/month once the GitHub integration is
  connected and the project starts building often (with an empty build command each build is
  seconds).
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
design (SPEC.md §0). Refresh them by hand or with a script, then redeploy.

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

* Rotate the Pages API token if it was ever pasted somewhere; store it in the repo secret or
  password manager, never in the repo.
* If Universal SSL ever shows "pending" after a domain change, `cf ssl universal settings get
  -z sc117.org` reports the state; nothing else needs touching.
* Preview deployments accumulate; they cost nothing, delete old ones only for tidiness.

## Verifying this document

Read-only, safe to run any time:

```sh
cf zones list                                              # zone id, status, plan
cf dns records list -z sc117.org --per-page 1000           # the four records above
cf pages get sc117-site                                    # project, domains, latest deployment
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

* **Automatic deploys are wired but not yet authorized.** The Pages project has no git
  integration yet (latest deployment is `ad_hoc`). The owner chose option 1 in §3 and will
  authorize it in the dashboard; option 2 remains the documented fallback.
* **DNS records are not tagged yet.** They still carry Phase 1/2 comments, so
  `infra/dns-apply.mjs` reports them as blocked until someone adopts them once (§6).
* **`www` is not a custom domain on the Pages project.** It works purely through the DNS
  record plus the Redirect Rule; if someone adds it as a Pages custom domain later, the
  redirect rule keeps winning for browsers (rule runs before the origin) — worth knowing
  before "fixing" it.
* **TLS is hardened, not default.** Zone `ssl` is `strict` and `min_tls_version` is `1.2`
  (both set 2026-12-08). The DNS-only `plinth` / `bench` hostnames never go through
  Cloudflare TLS, so those settings do not describe them.
* **The like count on the page is stale** by 3 (3,156 shown vs 3,159 measured).
* `public/assets/og.png` is generated by hand from `public/assets/og.html`; there is no build
  step that regenerates it, so a copy change can silently desync the OG image.
