# Phase 4 report — SC117 infrastructure documented and replayable

PR: https://github.com/Scorp1o117/sc117.org/pull/2 (open, base `main`, 2 commits, 7 files)
Delivered: INFRASTRUCTURE.md, infra/dns.json, infra/dns-apply.mjs, infra/redirect-www.json,
scripts/deploy.sh, README pointer, .gitattributes (LF for .sh/.mjs/.json/.md).
No Cloudflare resource, DNS record, project or setting was created, changed or deleted.

## Verification output (exact)

### node infra/dns-apply.mjs  — exit 0, dry run, no writes

```
sc117.org DNS plan — DRY RUN
  zone          sc117.org
  source        infra/dns.json (4 records)
  live          4 records, 0 tagged "managed-by: sc117-infra"

  + create      0
  ~ update      0
  = unchanged   0
  ! blocked     4
      sc117.org CNAME -> sc117-site.pages.dev  proxied=true ttl=auto
        live record e038f3f1f3d20fb927427c5b6ed86d59 is untagged and will NOT be touched
        live comment: "Cloudflare Pages (sc117-site) apex"
        wanted:       "managed-by: sc117-infra: Cloudflare Pages sc117-site apex (proxied)"
        adopt once by hand: cf dns records edit e038f3f1f3d20fb927427c5b6ed86d59 --body '{"comment":"managed-by: sc117-infra: Cloudflare Pages sc117-site apex (proxied)"}'
      www.sc117.org CNAME -> sc117-site.pages.dev  proxied=true ttl=auto
        live record a9162987c1afe3feb633d5931d8fe610 is untagged and will NOT be touched
        live comment: "www -> apex (301 via Redirect Rule)"
        wanted:       "managed-by: sc117-infra: www -> apex 301 via Redirect Rule (proxied)"
        adopt once by hand: cf dns records edit a9162987c1afe3feb633d5931d8fe610 --body '{"comment":"managed-by: sc117-infra: www -> apex 301 via Redirect Rule (proxied)"}'
      plinth.sc117.org CNAME -> scorp1o117.github.io  proxied=false ttl=auto
        live record f1ceda5964556f1d25bfaab8d139a08e is untagged and will NOT be touched
        live comment: "GitHub Pages custom domain (Phase 2)"
        wanted:       "managed-by: sc117-infra: GitHub Pages custom domain, DNS only"
        adopt once by hand: cf dns records edit f1ceda5964556f1d25bfaab8d139a08e --body '{"comment":"managed-by: sc117-infra: GitHub Pages custom domain, DNS only"}'
      bench.sc117.org CNAME -> scorp1o117.github.io  proxied=false ttl=auto
        live record 86222793ceb0df65320902f40b572270 is untagged and will NOT be touched
        live comment: "GitHub Pages custom domain (Phase 2)"
        wanted:       "managed-by: sc117-infra: GitHub Pages custom domain, DNS only"
        adopt once by hand: cf dns records edit 86222793ceb0df65320902f40b572270 --body '{"comment":"managed-by: sc117-infra: GitHub Pages custom domain, DNS only"}'
  - prune       0  (candidates only; pass --prune to allow deletion)

  result: no managed changes; 4 untagged record(s) block adoption. Tag them once with the commands above, then re-run.
  dry run: no API writes were made. Re-run with --apply to perform creates and updates.
  note: untagged records are outside this tool; tag them once (commands above) or edit dns.json.
sc117.org deploy — DRY RUN
  repo            /d/Workspace/sc117.org/unicornfish
  source dir      public/ (18 files, 246K)
  pages project   sc117-site
  branch          main  (production)
  token           CLOUDFLARE_API_TOKEN is NOT set

  would run:
    npx -y wrangler@4 pages deploy public --project-name sc117-site --branch main --commit-dirty=true

  dry run: no request was made.
  note: without CLOUDFLARE_API_TOKEN the real deploy would refuse to run.
```

### Differences between the live state and the brief

1. Automatic deploys: neither option exists. The latest production deployment
   (cb2f6b71, commit 4c134ed, 2026-12-08T05:38:44Z) has trigger type `ad_hoc`; the project has
   no git integration and no build config. `wrangler pages deploy public ...` is the whole model.
2. www.sc117.org is NOT a Pages custom domain. The project's domains are only
   `sc117-site.pages.dev` and `sc117.org`. www works via its proxied CNAME plus the zone
   Redirect Rule, exactly as briefed.
3. Live Redirect Rule matches the brief, with the details now recorded:
   expression `(http.host eq "www.sc117.org")`, action redirect, status 301,
   preserve_query_string true, target `concat("https://sc117.org", http.request.uri.path)`.
   Verified: `curl -I https://www.sc117.org/zh/?a=1&b=2` -> 301 https://sc117.org/zh/?a=1&b=2.
4. TLS: Universal SSL on, active pack covers sc117.org + *.sc117.org (CA setting lets_encrypt),
   but served edge certs are mixed: apex Google Trust Services WE1 (CN=sc117.org),
   www Let's Encrypt YE1 (CN=sc117.org), both valid to 2027-03-08. Zone SSL mode is Full, not
   Full (strict), and min TLS is 1.0 — Cloudflare defaults, documented as optional hardening,
   not as decided.
5. GitHub Pages: plinth/bench serve per-host Let's Encrypt YR2 certs (CN=<host>, valid to
   2027-03-08) and both answer http -> https 301, i.e. Enforce HTTPS is on (verified, not assumed).
6. DNS records are untagged: all four still carry their Phase 1/2 comments
   ("Cloudflare Pages (sc117-site) apex", "www -> apex (301 via Redirect Rule)",
   "GitHub Pages custom domain (Phase 2)" x2), none has the `managed-by: sc117-infra` prefix.
   The applier therefore reports them as blocked and changes nothing; it prints the exact
   one-time `cf dns records edit <id> --body '{"comment":...}'` commands for adoption.
   Ownership rule respected: untagged records are never touched, deletions need --apply --prune.
7. Hugging Face numbers drifted: query https://huggingface.co/api/models?author=SC117&limit=1000
   on 2026-12-08 returns 51 models, 6,097,711 downloads, 3,159 likes. The page shows 51 /
   6.10M / 3,156, so only the like count is stale (by 3). Left unfixed deliberately: copy
   changes belong to a SPEC.md update, not this PR.
8. Only four DNS records exist in the zone (no A/AAAA at apex, no mail records), all ttl auto
   (API ttl 1); apex and www proxied, plinth and bench DNS-only.

## How the applier was exercised without touching production

`CF_CLI=<stub>.js node infra/dns-apply.mjs` against a stubbed cf that returns a fixture with a
matching tagged record, a drifted tagged record, an untagged squatter, a stale managed record
and an unrelated TXT: create, update, unchanged, blocked, prune-candidate and "not ours" paths
all rendered correctly, and `--apply` / `--apply --prune` produced the expected operation list
(stub only, no network). Unreadable zone (`--zone nonexistent-zone-xyz`) exits 1; bad flag
exits 2 (via fail()); --help exits 0.

## Deploy script

`bash scripts/deploy.sh --dry-run` -> exit 0, no network, prints the wrangler command.
Without the token and without --dry-run -> exit 1 with instructions, token never echoed.
With a dummy token and a stub wrangler -> prints `deployed: https://<hash>.sc117-site.pages.dev`
and "live: https://sc117.org"; grep for the dummy token value in full output = 0 occurrences.

## What is left (all owner decisions)

- Adopt the four DNS comments once (plan prints the commands), then `--apply` is a no-op.
- Pick a deploy automation option (§3 of INFRASTRUCTURE.md): dashboard GitHub app authorization
  by the owner, or a GitHub Action with a Pages:Edit token in repo secrets. Neither is set up.
- Optional hardening: SSL mode to Full (strict), min TLS to 1.2.
- Refresh the stale like count (3,156 -> 3,159) with a SPEC.md copy update.
