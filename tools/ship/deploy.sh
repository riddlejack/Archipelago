#!/bin/zsh
# The site to Cloudflare Pages (October 12, 2026, islands-ship-r7; the cut wired in, round nine, October 16). Static
# files, uploaded by Wrangler; no build runs at Cloudflare (the islands' data is gitignored and lives only in main's
# working tree, so a clean checkout there could not build the site).
#
#   tools/ship/deploy.sh preview    https://preview.<project>.pages.dev: PUBLISH=1 with every room (MODE=preview),
#                                   behind a password (tools/ship/functions/_middleware.js)
#   tools/ship/deploy.sh production https://<project>.pages.dev and the custom domain: PUBLISH=1, every room (Australia public since October 15)
#   ... --dry-run                   every step but the upload: the cut folder is left in $WORK/<kind>/upload
#
# Once, before the first deploy (Jack's account): `npx wrangler login` (a browser window: Allow), then
# `npx wrangler pages project create jackriddle --production-branch production`, then the preview's user and password
# as secrets of the project's preview environment (a deploy made before they are set answers 503 until the next
# preview deploy). Wrangler 4's `pages secret put` has no --env (checked November 10, 2026: it sets production's), so
# set them in the dashboard: Workers & Pages > jackriddle > Settings > Variables and Secrets, the Preview environment,
# type Secret, PREVIEW_USER and PREVIEW_PASSWORD.
#
# Steps:
#   1. the ship build of REF (default main): tools/ship/review-build.sh with MODE, in its own worktree ($WORK/tree); a
#      publish build refuses while any shown photograph has no people mark (tools/curation/curate.sh, /people);
#   2. tools/ship/_headers and _redirects (the renamed rooms' old addresses, October 29, 2026) into the build (noindex on pages.dev; the islands' .bin served as a type Cloudflare
#      compresses, about 13 MB less a visit across the six; hashed assets cached for good);
#   3. the build served here (PORT_A) and visited headless by tools/ship/fetched.mjs: each island at its start view,
#      Enter, its room scrolled to the foot; every request recorded;
#   4. tools/ship/cut.mjs: the upload, without the lab pages, the superseded Hallstatt page and the island files no
#      visit fetched and no code names; robots.txt by kind, and for production the sitemap. For a preview, the
#      password: tools/ship/functions copied to $WORK/preview/functions, beside the upload (Wrangler compiles
#      ./functions of the folder it runs in, never one inside the folder it uploads); both kinds also get
#      tools/ship/functions-live (GET /api/github, the footer's GitHub graph fresh from GitHub, November 6; and the films'
#      byte ranges, November 21: Pages answers a Range on a static file with the whole file, which Safari will not play,
#      so _media-range.js slices video and audio, sized from media-sizes.json written here from the upload). Production
#      gets _routes.json in the upload so Functions run only for /api/* and *.mp4, *.webm, *.m4a; the preview's password
#      runs on every request;
#   5. the cut served (PORT_B) and visited again; tools/ship/cut-check.mjs fails the deploy on any failed request, on a
#      file the first visits fetched that the cut lacks, on an exception only the cut throws, on a dev host in a
#      shipped file;
#   6. no file over Pages' 25 MiB, fewer than 20,000 files, no .dev.vars or .env in the upload;
#   7. tools/ship/gate-check.mjs with `wrangler pages dev` here (PORT_B): preview, the password (a throwaway one) and the
#      films' ranges behind it; production (--production), no password anywhere, the films' ranges, and no function but
#      functions-live's;
#   8. `wrangler pages deploy upload`, run in $WORK/<kind> (not with --dry-run); before it, with a media host, the
#      files over the limit up to its bucket (tools/ship/media-up.sh), so no page names a film the bucket lacks.
# The media host (October 30, 2026; tools/ship/MEDIA-HOST.md): Pages takes no file over 25 MiB on any plan. After the
# build, the files over MEDIA_OVER in site/src/lib/media.ts's MEDIA_DIRS leave the build for $WORK/<kind>/media. With
# MEDIA_BASE set (the build's PUBLIC_MEDIA_BASE) the code fetches them from there, the visits get them from that
# folder (fetched.mjs), and they go to the R2 bucket MEDIA_BUCKET before the upload; with none, the code plays the
# smaller encodes and they are left out. A file over 25 MiB anywhere else still fails step 6.
# The visits, the cut's keep rule and robots.txt follow the islands page's address in the tree built (words.ts
# ISLANDS_HREF: /lab/islands/ on main, /photography/ on the release branch).
# Env: REF (default main), WORK (default ~/.cache/jackriddle-deploy), PROJECT (jackriddle), PORT_A/PORT_B (4891/4892,
# both must be free), PUBLIC_FROM (the site/public the build clones, default main's: review-build.sh), MEDIA_BASE (the
# media host, e.g. https://media.jackriddle.com; default none), MEDIA_BUCKET (jackriddle-media), MEDIA_OVER (bytes,
# default and at most Pages' 26214400; lower only to exercise the media host).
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
MEDIA_BASE=${${MEDIA_BASE:-}%/}
MEDIA_BUCKET=${MEDIA_BUCKET:-jackriddle-media}
MEDIA_OVER=${MEDIA_OVER:-26214400}
(( MEDIA_OVER <= 26214400 )) || { echo "MEDIA_OVER is at most Pages' 25 MiB (26214400)" >&2; exit 2; }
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
F="$O/functions"

echo "1. build ($MODE of $REF)"
PUBLIC_MEDIA_BASE=$MEDIA_BASE PUBLIC_MEDIA_OVER=$MEDIA_OVER MODE=$MODE "$HERE/review-build.sh" "$WORK/tree" "$O" "$REF"
cp "$HERE/_headers" "$D/_headers"
cp "$HERE/_redirects" "$D/_redirects"
ISLANDS_HREF=$(sed -n "s/^export const ISLANDS_HREF = '\([^']*\)'.*/\1/p" "$WORK/tree/site/src/islands/page/words.ts")
[[ -n $ISLANDS_HREF ]] || { echo "no ISLANDS_HREF in $WORK/tree/site/src/islands/page/words.ts" >&2; exit 1; }
export ISLANDS_HREF
echo "   the islands page at $ISLANDS_HREF"
# the files over the limit in the media folders: out of the build, to $O/media (for the bucket, or left out)
MEDIA_DIRS=($(sed -n "s/^export const MEDIA_DIRS.* = \[\(.*\)\];.*/\1/p" "$WORK/tree/site/src/lib/media.ts" | tr -d "' " | tr ',' ' '))
(( ${#MEDIA_DIRS} )) || { echo "no MEDIA_DIRS in $WORK/tree/site/src/lib/media.ts" >&2; exit 1; }
rm -rf "$O/media"; mkdir -p "$O/media"
for d in "${MEDIA_DIRS[@]}"; do
  [[ -d "$D${d%/}" ]] || continue
  for f in $(find "$D${d%/}" -type f -size +"${MEDIA_OVER}c"); do r=${f#$D}; mkdir -p "$O/media${r:h}"; mv "$f" "$O/media$r"; done
done
nm=$(find "$O/media" -type f | wc -l | tr -d ' ')
if (( nm )) && [[ -n $MEDIA_BASE ]]; then echo "   media host $MEDIA_BASE: $nm files over $MEDIA_OVER bytes, $(du -sh "$O/media" | cut -f1)"
elif (( nm )); then echo "   no media host: $nm files over $MEDIA_OVER bytes left out (the code plays smaller encodes)"; fi
export MEDIA_BASE MEDIA_DIR="$O/media"

pids=()
stop() { for p in "${pids[@]}"; do kill "$p" 2>/dev/null || true; done; }
trap stop EXIT
serve() { python3 -m http.server "$1" --bind 127.0.0.1 --directory "$2" >/dev/null 2>&1 & pids+=($!); for i in {1..50}; do curl -fs -o /dev/null "http://127.0.0.1:$1/" && return 0; sleep 0.2; done; echo "server on $1 did not start" >&2; return 1; }

echo "2. the build visited (each island, Enter, its room)"
serve $PORT_A "$D"
rm -rf "$O/fetched" "$O/fetched-cut" "$U" "$O/upload-CUT.txt" "$F"
timeout 1200 node "$HERE/fetched.mjs" "http://127.0.0.1:$PORT_A" "$O/fetched"

echo "3. the cut"
node "$HERE/cut.mjs" "$D" "$O/fetched" "$U" --kind "$KIND"
# the functions: /api/github and the films' byte ranges on both (functions-live), and the preview's password (its
# _middleware.js replaces production's, and serves the same ranges behind the password)
mkdir -p "$F" && cp -R "$HERE/functions-live/." "$F/"
[[ $KIND == preview ]] && cp -R "$HERE/functions/." "$F/"
node "$HERE/preview-media-sizes.mjs" "$U" "$F/media-sizes.json"
if [[ $KIND == production ]]; then
  # Functions only where they are needed: every other request is a static file, never a counted invocation
  print -r -- '{"version":1,"include":["/api/*","/*.mp4","/*.webm","/*.m4a"],"exclude":[]}' >"$U/_routes.json"
fi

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
secret=$(find "$U" \( -name .dev.vars -o -name '.env*' \) -print)
[[ -z "$secret" ]] || { echo "a secrets file in the upload (it would be public):"; echo "$secret"; exit 1; }
echo "upload: $n files, $(du -sh "$U" | cut -f1) on disk; what was left out: $O/upload-CUT.txt"

if [[ $KIND == preview ]]; then
  echo "6. the password and the films' ranges (wrangler pages dev, here)"
  node "$HERE/gate-check.mjs" "$O" "$PORT_B" "$ISLANDS_HREF"
else
  # production carries functions-live and nothing else: never the preview's password
  extra=$(cd "$F" && find . -type f ! -path ./api/github.js ! -path ./_middleware.js ! -path ./_media-range.js ! -path ./media-sizes.json)
  [[ -z "$extra" ]] || { echo "a production deploy carries only functions-live; also in $F:" >&2; echo "$extra" >&2; exit 1; }
  cmp -s "$F/_middleware.js" "$HERE/functions-live/_middleware.js" || { echo "production's _middleware.js is not functions-live's" >&2; exit 1; }
  echo "6. the films' ranges, no password (wrangler pages dev, here)"
  node "$HERE/gate-check.mjs" "$O" "$PORT_B" "$ISLANDS_HREF" --production
fi

if (( DRY )); then
  echo "dry run: stopped before the upload ($U)$( (( nm )) && [[ -n $MEDIA_BASE ]] && echo " and the media host's $nm files ($O/media)")"
  exit 0
fi
if (( nm )) && [[ -n $MEDIA_BASE ]]; then
  echo "7a. the media host's files to the bucket $MEDIA_BUCKET"
  "$HERE/media-up.sh" "$O/media" "$MEDIA_BUCKET"
fi
echo "7. upload"
cd "$O"   # ./functions here: /api/github on both, and the preview's password
npx -y wrangler@4 pages deploy upload --project-name "$PROJECT" --branch "$KIND" --commit-dirty=true \
  --commit-hash "$(git -C "$WORK/tree" rev-parse HEAD)" --commit-message "$(git -C "$WORK/tree" log -1 --format=%s | cut -c1-200)"
film=$(cd "$U" && find _islands -name '*.mp4' -print -quit)
auth=""; [[ $KIND == preview ]] && auth="-u '<user>:<password>' "
echo "then, on the address Wrangler printed: a film's range must answer 206 (Safari plays a <video> only so):"
echo "  curl -s -o /dev/null -D - $auth-H 'Range: bytes=0-1' <address>/$film | grep -i 'HTTP/\|content-range'"
if (( nm )) && [[ -n $MEDIA_BASE ]]; then
  big=$(cd "$O/media" && find . -type f -print -quit | cut -c2-)
  echo "and the media host must answer the site's origin (the films are fetched with CORS):"
  echo "  curl -s -o /dev/null -D - -H 'Origin: https://jackriddle.com' $MEDIA_BASE$big | grep -i 'HTTP/\|access-control-allow-origin'"
fi
