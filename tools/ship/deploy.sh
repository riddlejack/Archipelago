#!/bin/zsh
# The site to Cloudflare Pages (October 12, 2026, islands-ship-r7; the cut wired in, round nine, October 16). Static
# files, uploaded by Wrangler; no build runs at Cloudflare (the islands' data is gitignored and lives only in main's
# working tree, so a clean checkout there could not build the site).
#
#   tools/ship/deploy.sh preview    https://preview.<project>.pages.dev: PUBLISH=1 with every room (MODE=preview)
#   tools/ship/deploy.sh production https://<project>.pages.dev and the custom domain: PUBLISH=1, every room (Australia public since October 15)
#   ... --dry-run                   every step but the upload: the cut folder is left in $WORK/<kind>/upload
#
# Once, before the first deploy (Jack's account): `npx wrangler login` (a browser window: Allow), then
# `npx wrangler pages project create jackriddle --production-branch production`.
#
# Steps:
#   1. the ship build of REF (default main): tools/ship/review-build.sh with MODE, in its own worktree ($WORK/tree); a
#      publish build refuses while any shown photograph has no people mark (tools/curation/curate.sh, /people);
#   2. tools/ship/_headers into the build (noindex on pages.dev; the islands' .bin served as a type Cloudflare
#      compresses, about 13 MB less a visit across the six; hashed assets cached for good);
#   3. the build served here (PORT_A) and visited headless by tools/ship/fetched.mjs: each island at its start view,
#      Enter, its room scrolled to the foot; every request recorded;
#   4. tools/ship/cut.mjs: the upload, without the lab pages, the superseded Hallstatt page and the island files no
#      visit fetched and no code names; robots.txt by kind, and for production the sitemap;
#   5. the cut served (PORT_B) and visited again; tools/ship/cut-check.mjs fails the deploy on any failed request, on a
#      file the first visits fetched that the cut lacks, on an exception only the cut throws, on a dev host in a
#      shipped file;
#   6. no file over Pages' 25 MiB, fewer than 20,000 files;
#   7. `wrangler pages deploy` of the cut folder (not with --dry-run).
# Env: REF (default main), WORK (default ~/.cache/jackriddle-deploy), PROJECT (jackriddle), PORT_A/PORT_B (4891/4892,
# both must be free), PUBLIC_FROM (the site/public the build clones, default main's: review-build.sh).
set -euo pipefail
HERE=${0:A:h}
M="$HOME/Documents/ChatGPT/Personal Website"
DRY=0
args=()
for a in "$@"; do if [[ $a == --dry-run ]]; then DRY=1; else args+=("$a"); fi; done
KIND=${args[1]:-}
REF=${REF:-main}
PROJECT=${PROJECT:-jackriddle}
WORK=${WORK:-$HOME/.cache/jackriddle-deploy}
PORT_A=${PORT_A:-4891}
PORT_B=${PORT_B:-4892}
case $KIND in
  preview) MODE=preview ;;
  production) MODE=publish ;;
  *) echo "usage: deploy.sh preview|production [--dry-run]" >&2; exit 2 ;;
esac
for p in $PORT_A $PORT_B; do
  [[ $p == 4810 ]] && { echo "port 4810 is Jack's review build" >&2; exit 2; }
  lsof -nP -iTCP:$p -sTCP:LISTEN >/dev/null 2>&1 && { echo "port $p is in use: set PORT_A / PORT_B" >&2; exit 2; }
done
mkdir -p "$WORK"
[[ -d "$WORK/tree/.git" || -f "$WORK/tree/.git" ]] || git -C "$M" worktree add -q --detach "$WORK/tree" "$REF"
O="$WORK/$KIND"
D="$O/dist"
U="$O/upload"

echo "1. build ($MODE of $REF)"
MODE=$MODE "$HERE/review-build.sh" "$WORK/tree" "$O" "$REF"
cp "$HERE/_headers" "$D/_headers"

pids=()
stop() { for p in "${pids[@]}"; do kill "$p" 2>/dev/null || true; done; }
trap stop EXIT
serve() { python3 -m http.server "$1" --bind 127.0.0.1 --directory "$2" >/dev/null 2>&1 & pids+=($!); for i in {1..50}; do curl -fs -o /dev/null "http://127.0.0.1:$1/" && return 0; sleep 0.2; done; echo "server on $1 did not start" >&2; return 1; }

echo "2. the build visited (each island, Enter, its room)"
serve $PORT_A "$D"
rm -rf "$O/fetched" "$O/fetched-cut" "$U" "$O/upload-CUT.txt"
timeout 1200 node "$HERE/fetched.mjs" "http://127.0.0.1:$PORT_A" "$O/fetched"

echo "3. the cut"
node "$HERE/cut.mjs" "$D" "$O/fetched" "$U" --kind "$KIND"

echo "4. the cut visited and checked"
serve $PORT_B "$U"
timeout 1200 node "$HERE/fetched.mjs" "http://127.0.0.1:$PORT_B" "$O/fetched-cut"
node "$HERE/cut-check.mjs" "$U" "$O/fetched-cut" "$O/fetched"
stop; pids=()

echo "5. limits"
big=$(find "$U" -type f -size +25M)
[[ -z "$big" ]] || { echo "over Pages' 25 MiB limit:"; echo "$big"; exit 1; }
n=$(find "$U" -type f | wc -l | tr -d ' ')
(( n < 20000 )) || { echo "$n files: over Pages' 20,000"; exit 1; }
echo "upload: $n files, $(du -sh "$U" | cut -f1) on disk; what was left out: $O/upload-CUT.txt"

if (( DRY )); then
  echo "dry run: stopped before the upload ($U)"
  exit 0
fi
echo "6. upload"
cd "$M/site"
npx -y wrangler@4 pages deploy "$U" --project-name "$PROJECT" --branch "$KIND" --commit-dirty=true \
  --commit-hash "$(git -C "$WORK/tree" rev-parse HEAD)" --commit-message "$(git -C "$WORK/tree" log -1 --format=%s | cut -c1-200)"
