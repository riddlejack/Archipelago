#!/bin/zsh
# The site to Cloudflare Pages (October 12, 2026, islands-ship-r7). Static files, uploaded by Wrangler; no build runs
# at Cloudflare (the islands' data is gitignored and lives only in main's working tree, so a clean checkout there could
# not build the site).
#
#   tools/ship/deploy.sh preview    https://preview.<project>.pages.dev: PUBLISH=1 with every room (MODE=preview)
#   tools/ship/deploy.sh production https://<project>.pages.dev and the custom domain: PUBLISH=1, every room (Australia public since October 15)
#
# Once, before the first deploy (Jack's account): `npx wrangler login` (a browser window: Allow), then
# `npx wrangler pages project create jackriddle --production-branch production`.
#
# Steps: the ship build cut from main (tools/ship/review-build.sh with MODE, in its own worktree; a publish build
# refuses while any shown photograph has no people mark: tools/curation/curate.sh, /people), then tools/ship/_headers
# into the build (noindex on pages.dev; the islands' .bin served as a type Cloudflare compresses, about 13 MB less a
# visit across the six; hashed assets cached for good), a check that no file is over Pages' 25 MiB limit and the
# count under 20,000, and `wrangler pages deploy`.
set -euo pipefail
M="$HOME/Documents/ChatGPT/Personal Website"
KIND=${1:?preview or production}
PROJECT=${PROJECT:-jackriddle}
WORK=${WORK:-$HOME/.cache/jackriddle-deploy}
case $KIND in
  preview) MODE=preview ;;
  production) MODE=publish ;;
  *) echo "preview or production" >&2; exit 2 ;;
esac
mkdir -p "$WORK"
[[ -d "$WORK/tree/.git" || -f "$WORK/tree/.git" ]] || git -C "$M" worktree add -q --detach "$WORK/tree" main
MODE=$MODE "$M/tools/ship/review-build.sh" "$WORK/tree" "$WORK/$KIND" main
D="$WORK/$KIND/dist"
cp "$M/tools/ship/_headers" "$D/_headers"
big=$(find "$D" -type f -size +25M)
[[ -z "$big" ]] || { echo "over Pages' 25 MiB limit:"; echo "$big"; exit 1; }
n=$(find "$D" -type f | wc -l | tr -d ' ')
(( n < 20000 )) || { echo "$n files: over Pages' 20,000"; exit 1; }
echo "$n files, $(du -sh "$D" | cut -f1)"
cd "$M/site"
npx -y wrangler@4 pages deploy "$D" --project-name "$PROJECT" --branch "$KIND" --commit-dirty=true \
  --commit-hash "$(git -C "$WORK/tree" rev-parse HEAD)" --commit-message "$(git -C "$WORK/tree" log -1 --format=%s | cut -c1-200)"
