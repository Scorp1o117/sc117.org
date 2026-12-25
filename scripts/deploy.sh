#!/usr/bin/env bash
# scripts/deploy.sh — EMERGENCY deploy of the sc117.org site.
#
# Normal deploys are automatic: pushing to main builds and deploys the Worker
# `sc117-org` with Cloudflare Workers Builds, driven by wrangler.jsonc. You do
# not need this script for a normal release — see INFRASTRUCTURE.md §3 for the
# current connection status.
#
# Use it only when that pipeline is broken or unavailable (Workers Builds out of
# build minutes, a stuck build, a hotfix while the push is blocked). It runs
# `wrangler deploy` from the repo root against the same wrangler.jsonc, so the
# result is the same Worker, the same assets directory and the same custom domain
# — it just skips CI.
#
#   CLOUDFLARE_API_TOKEN=... ./scripts/deploy.sh            # deploy now
#   ./scripts/deploy.sh --dry-run                           # plan only, no network
#   ./scripts/deploy.sh --help
#
# The token is read from CLOUDFLARE_API_TOKEN and is never echoed, logged or
# written to disk. Without it the script refuses to deploy (a --dry-run plan still
# works, and says the real deploy would be refused).
#
# Worker: sc117-org   Assets: public/   Custom domain: sc117.org (wrangler.jsonc)
# See INFRASTRUCTURE.md for the deployment model, rollback and costs.

set -euo pipefail

WORKER_NAME="sc117-org"
CONFIG_FILE="wrangler.jsonc"
SITE_HOST="sc117.org"

DRY_RUN=0

usage() {
  cat <<'EOF'
scripts/deploy.sh — emergency deploy of the sc117.org Worker (sc117-org)

Normal deploys are automatic: pushing to main triggers Cloudflare Workers Builds.
Use this only when that pipeline is unavailable.

  CLOUDFLARE_API_TOKEN=... scripts/deploy.sh            deploy the Worker now
  scripts/deploy.sh --dry-run                           print the plan, make no
                                                        request (no token needed)

Flags:
  -n, --dry-run   Validate inputs and print what would run; nothing is uploaded.
  -h, --help      This text.

Environment:
  CLOUDFLARE_API_TOKEN   Required for a real deploy. Never printed.
  WRANGLER_BIN           Optional wrangler binary; defaults to `wrangler`, then
                         `npx -y wrangler@4`.
EOF
}

for arg in "$@"; do
  case "$arg" in
    -n|--dry-run) DRY_RUN=1 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "error: unknown argument: $arg (try --help)" >&2; exit 2 ;;
  esac
done

# Repo root = parent of this script, so the script works from anywhere.
SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd -- "$SCRIPT_DIR/.." && pwd)"
cd "$REPO_ROOT"

PUBLIC_DIR="public"

die() { echo "error: $*" >&2; exit 1; }

# ---------- preflight (no network) -----------------------------------------

[ -f "$CONFIG_FILE" ] || die "missing $CONFIG_FILE — wrangler deploy needs it to know the Worker name, assets dir and custom domain."
[ -d "$PUBLIC_DIR" ] || die "missing $PUBLIC_DIR/ — run this from the repo checkout."

required=(
  "$PUBLIC_DIR/index.html"
  "$PUBLIC_DIR/zh/index.html"
  "$PUBLIC_DIR/en/index.html"
  "$PUBLIC_DIR/404.html"
  "$PUBLIC_DIR/assets/home/home.css"
  "$PUBLIC_DIR/assets/home/home.js"
  "$PUBLIC_DIR/assets/home/ridge.webp"
  "$PUBLIC_DIR/support/index.html"
  "$PUBLIC_DIR/assets/support/support.css"
  "$PUBLIC_DIR/assets/support/support.js"
  "$PUBLIC_DIR/assets/support-crypto.js"
  "$PUBLIC_DIR/robots.txt"
  "$PUBLIC_DIR/sitemap.xml"
)
for file in "${required[@]}"; do
  [ -f "$file" ] || die "missing $file — publish nothing rather than a half site."
done

if [ ! -f "$PUBLIC_DIR/assets/og.png" ]; then
  echo "warning: $PUBLIC_DIR/assets/og.png is missing; OG/Twitter tags point at it." >&2
fi

# The Worker name in wrangler.jsonc must match what this script reports.
CONFIG_NAME="$(grep -Eo '"name"[[:space:]]*:[[:space:]]*"[^"]+"' "$CONFIG_FILE" | head -n 1 | sed -E 's/.*"name"[[:space:]]*:[[:space:]]*"([^"]+)".*/\1/')"
[ -n "$CONFIG_NAME" ] || die "$CONFIG_FILE has no \"name\"; refusing to guess which Worker to deploy."
if [ "$CONFIG_NAME" != "$WORKER_NAME" ]; then
  die "$CONFIG_FILE declares Worker \"$CONFIG_NAME\" but this script expects \"$WORKER_NAME\" — fix one of them before deploying."
fi

FILE_COUNT="$(find "$PUBLIC_DIR" -type f | wc -l | tr -d ' ')"
SIZE="$(du -sh "$PUBLIC_DIR" | cut -f1)"

HAS_TOKEN=0
if [ -n "${CLOUDFLARE_API_TOKEN:-}" ]; then
  HAS_TOKEN=1
fi

# ---------- dry run --------------------------------------------------------

if [ "$DRY_RUN" -eq 1 ]; then
  echo "sc117.org deploy — DRY RUN (emergency path; normal deploys are on push to main)"
  echo "  repo            $REPO_ROOT"
  echo "  config          $CONFIG_FILE (worker $WORKER_NAME)"
  echo "  source dir      $PUBLIC_DIR/ ($FILE_COUNT files, $SIZE)"
  echo "  custom domain   $SITE_HOST (declared in $CONFIG_FILE; Cloudflare owns its DNS record)"
  echo "  token           $([ "$HAS_TOKEN" -eq 1 ] && echo 'CLOUDFLARE_API_TOKEN is set (value not shown)' || echo 'CLOUDFLARE_API_TOKEN is NOT set')"
  echo ""
  echo "  would run:"
  echo "    wrangler deploy   # from $REPO_ROOT, reads $CONFIG_FILE"
  echo ""
  if [ "$HAS_TOKEN" -eq 1 ]; then
    echo "  dry run: no request was made. Re-run without --dry-run to deploy."
  else
    echo "  dry run: no request was made."
    echo "  note: without CLOUDFLARE_API_TOKEN the real deploy would refuse to run."
  fi
  exit 0
fi

# ---------- real deploy ----------------------------------------------------

if [ "$HAS_TOKEN" -ne 1 ]; then
  cat >&2 <<'EOF'
error: CLOUDFLARE_API_TOKEN is not set — refusing to deploy.

Create a token with "Workers Scripts: Edit" on the account that owns the
sc117-org Worker. If the custom domain has to be (re)attached, the token also
needs "Workers Routes: Edit" and "DNS: Edit" on the sc117.org zone. Then:

  export CLOUDFLARE_API_TOKEN=...      # or: CLOUDFLARE_API_TOKEN=... scripts/deploy.sh

Never commit the token; never pass it as a command-line argument.
EOF
  exit 1
fi

# Resolve wrangler: prefer a local install, then npx (no global install needed).
if [ -n "${WRANGLER_BIN:-}" ]; then
  WRANGLER=("$WRANGLER_BIN")
elif command -v wrangler >/dev/null 2>&1; then
  WRANGLER=(wrangler)
else
  WRANGLER=(npx -y wrangler@4)
  echo "note: no local wrangler found; using npx -y wrangler@4" >&2
fi

echo "deploying worker $WORKER_NAME from $PUBLIC_DIR/ ($FILE_COUNT files, $SIZE)"

# Capture output so we can extract the version id; echo it back verbatim.
LOG="$(mktemp)"
cleanup() { rm -f "$LOG"; }
trap cleanup EXIT

status=0
if ! "${WRANGLER[@]}" deploy 2>&1 | tee "$LOG"; then
  status=1
fi

if [ "$status" -ne 0 ]; then
  echo "error: wrangler deploy failed; the live site was not changed." >&2
  exit 1
fi

VERSION_ID="$(grep -Eo 'Current Version ID: *[0-9a-f-]{8,}' "$LOG" | tail -n 1 | sed -E 's/.*: *//' || true)"

echo ""
if [ -n "$VERSION_ID" ]; then
  echo "deployed: worker $WORKER_NAME, version $VERSION_ID"
else
  echo "deployed: worker $WORKER_NAME (version id not found in wrangler output)"
fi
echo "live:     https://$SITE_HOST  (custom domain on the Worker)"
echo "verify:   curl -sI https://$SITE_HOST/ && curl -sI https://$SITE_HOST/zh/"
