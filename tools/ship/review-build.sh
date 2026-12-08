#!/bin/zsh
# Jack's one review build (round seven, "One place for him to look"): main as it stands, every room in the navigation.
#
#   tools/ship/review-build.sh <tree> <out> [ref]
#   MODE=publish | preview tools/ship/review-build.sh ...   (for tools/ship/deploy.sh)
#
# <tree> is a git worktree of this repository used for nothing else. It is moved to <ref> (default main) detached,
# and its site/public is replaced by an APFS clone of main's working tree's (the islands' data, the warm-sea bakes,
# the fallback pictures and riders.bin/elk.bin are gitignored and live only there). The build is the ship build
# (validate, astro build, stage-renditions) with PUBLIC_REVIEW=1 (site/src/lib/live.ts: nothing hidden). The result
# replaces <out>/dist by rename, so a server already serving <out>/dist (python3 -m http.server --directory) serves
# the new build at the next request. Prints the commit it built.
# MODE (default review): review = PUBLIC_REVIEW=1; publish = PUBLISH=1 (refuses while a shown photograph has no people
# mark; every room since October 15); preview = both (the https preview for other machines: cleared photographs, every room).
# PUBLIC_FROM (default main's working tree's site/public): the site/public to clone instead (a builder's worktree's, to
# dry-run a deploy with data it changed).
set -euo pipefail
M="$HOME/Documents/ChatGPT/Personal Website"
T=${1:?tree}; O=${2:?out}; REF=${3:-main}
[[ "$(cd "$T" && pwd -P)" == "$(cd "$M" && pwd -P)" ]] && { echo "refusing to build in main's tree" >&2; exit 2; }
# forced: the tree's site/public is the last build's clone of main's working tree, whose untracked files (the kit's
# fonts until main tracked them, October 21) would otherwise stop the checkout; the tree is used for nothing else
git -C "$T" checkout -q -f --detach "$REF"
rm -rf "$T/site/public" && cp -Rc "${PUBLIC_FROM:-$M/site/public}" "$T/site/public"
git -C "$T" checkout -q -- site/public   # tracked files as committed at REF
[[ -e "$T/site/node_modules" ]] || ln -s "$M/site/node_modules" "$T/site/node_modules"
[[ -e "$T/pipeline/.venv" ]] || ln -s "$M/pipeline/.venv" "$T/pipeline/.venv"
mkdir -p "$O"
# no symbolic link in the clone reaches the build: Astro copies what one points at, so main's working tree's
# _islands/abisko/fallback/fallback -> australia/fallback (October 16) shipped Australia's 55 fallback files a second
# time under Abisko's folder, every name also Abisko's own, so the cut kept them (about 400 MB nothing asks for;
# November 23). Only the clone's links go (main's working tree is untouched); git tracks no link under site/public.
find "$T/site/public" -type l -print -delete >"$O/links-left-out.txt"
cd "$T/site"
rm -rf dist
case ${MODE:-review} in
  review) export PUBLIC_REVIEW=1 ;;
  publish) export PUBLISH=1 ;;
  preview) export PUBLISH=1 PUBLIC_REVIEW=1 ;;
  *) echo "MODE must be review, publish or preview" >&2; exit 2 ;;
esac
node scripts/validate-content.mjs >"$O/build.log" 2>&1 || { tail -20 "$O/build.log"; exit 1; }
ASTRO_TELEMETRY_DISABLED=1 npx astro build >>"$O/build.log" 2>&1 || { tail -20 "$O/build.log"; exit 1; }
node scripts/stage-renditions.mjs >>"$O/build.log" 2>&1 || { tail -20 "$O/build.log"; exit 1; }
python3 -I "$M/tools/ship/clone-dist.py" public dist >>"$O/build.log" 2>&1 || true   # dist as clones of public (November 5)
# a tab left open on the build before keeps working: its hashed code files are kept beside the new ones (else the
# island's code answers 404 and the page stands on a picture that ignores the hand: Jack's Sand to sea, October 13)
[[ -d "$O/dist/_astro" ]] && { cp -Rnc "$O/dist/_astro/" dist/_astro/ 2>/dev/null || true; }   # cp -n answers 1 when it skips one
[[ -d "$O/dist" ]] && mv "$O/dist" "$O/dist.old"
mv dist "$O/dist"
rm -rf "$O/dist.old"
echo "${MODE:-review} build of $(git -C "$T" log --oneline -1 | cut -c1-90) in $O/dist"
