#!/usr/bin/env bash
# scripts/deploy.sh — one command to publish public/ to the Cloudflare Pages
# project sc117-site (production branch: main).
#
#   CLOUDFLARE_API_TOKEN=... ./scripts/deploy.sh            # deploy
#   ./scripts/deploy.sh --dry-run                           # plan only, no network
#   ./scripts/deploy.sh --help
#
# The token is read from CLOUDFLARE_API_TOKEN and is never echoed, logged or
# written to disk. Without it the script refuses to run (a --dry-run plan still
# works, and says the real deploy would be refused).
#
# Project: sc117-site   Directory: public/   Branch: main
# See INFRASTRUCTURE.md for the deployment model, rollback and costs.

set -euo pipefail

PROJECT_NAME="sc117-site"
BRANCH="main"
PAGES_HOST="sc117-site.pages.dev"

DRY_RUN=0

usage() {
  cat <<'EOF'
scripts/deploy.sh — deploy public/ to the Cloudflare Pages project sc117-site

  CLOUDFLARE_API_TOKEN=... scripts/deploy.sh            deploy public/ to production
  CLOUDFLARE_API_TOKEN=... scripts/deploy.sh --dry-run  print the plan, make no request
                                                        (works without a token)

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

[ -d "$PUBLIC_DIR" ] || die "missing $PUBLIC_DIR/ — run this from the repo checkout."

required=(
  "$PUBLIC_DIR/index.html"
  "$PUBLIC_DIR/zh/index.html"
  "$PUBLIC_DIR/en/index.html"
  "$PUBLIC_DIR/assets/tokens.css"
  "$PUBLIC_DIR/assets/site.css"
  "$PUBLIC_DIR/robots.txt"
  "$PUBLIC_DIR/sitemap.xml"
)
for file in "${required[@]}"; do
  [ -f "$file" ] || die "missing $file — publish nothing rather than a half site."
done

if [ ! -f "$PUBLIC_DIR/assets/og.png" ]; then
  echo "warning: $PUBLIC_DIR/assets/og.png is missing; OG/Twitter tags point at it." >&2
fi

FILE_COUNT="$(find "$PUBLIC_DIR" -type f | wc -l | tr -d ' ')"
SIZE="$(du -sh "$PUBLIC_DIR" | cut -f1)"

HAS_TOKEN=0
if [ -n "${CLOUDFLARE_API_TOKEN:-}" ]; then
  HAS_TOKEN=1
fi

# ---------- dry run --------------------------------------------------------

if [ "$DRY_RUN" -eq 1 ]; then
  echo "sc117.org deploy — DRY RUN"
  echo "  repo            $REPO_ROOT"
  echo "  source dir      $PUBLIC_DIR/ ($FILE_COUNT files, $SIZE)"
  echo "  pages project   $PROJECT_NAME"
  echo "  branch          $BRANCH  (production)"
  echo "  token           $([ "$HAS_TOKEN" -eq 1 ] && echo 'CLOUDFLARE_API_TOKEN is set (value not shown)' || echo 'CLOUDFLARE_API_TOKEN is NOT set')"
  echo ""
  echo "  would run:"
  echo "    npx -y wrangler@4 pages deploy $PUBLIC_DIR --project-name $PROJECT_NAME --branch $BRANCH --commit-dirty=true"
  echo ""
  if [ "$HAS_TOKEN" -eq 1 ]; then
    echo "  dry run: no request was made. Re-run without --dry-run to upload."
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

Create a token with the "Cloudflare Pages: Edit" permission on the account that
owns the sc117-site project, then:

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

echo "deploying $PUBLIC_DIR/ ($FILE_COUNT files, $SIZE) to $PROJECT_NAME ($BRANCH)"

# Capture output so we can extract the deployment URL; echo it back verbatim.
LOG="$(mktemp)"
cleanup() { rm -f "$LOG"; }
trap cleanup EXIT

status=0
if ! "${WRANGLER[@]}" pages deploy "$PUBLIC_DIR" \
      --project-name "$PROJECT_NAME" \
      --branch "$BRANCH" \
      --commit-dirty=true 2>&1 | tee "$LOG"; then
  status=1
fi

if [ "$status" -ne 0 ]; then
  echo "error: wrangler pages deploy failed; nothing was published." >&2
  exit 1
fi

# Prefer the immutable per-deployment URL, fall back to the project hostname.
DEPLOY_URL="$(grep -Eo "https://[A-Za-z0-9._-]+\.${PAGES_HOST//./\\.}" "$LOG" | tail -n 1 || true)"
if [ -z "$DEPLOY_URL" ]; then
  DEPLOY_URL="$(grep -Eo 'https://[A-Za-z0-9._-]+\.pages\.dev' "$LOG" | tail -n 1 || true)"
fi

echo ""
if [ -n "$DEPLOY_URL" ]; then
  echo "deployed: $DEPLOY_URL"
  echo "live:     https://sc117.org  (custom domain on the same project)"
else
  echo "deployed, but the deployment URL was not found in wrangler output." >&2
  echo "check the latest deployment: cf pages deployments list --project-name $PROJECT_NAME" >&2
fi
