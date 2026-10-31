#!/bin/zsh
# Whatever main is, to a release copy, to the deploy's dry runs (October 28, 2026, publish-ready). Re-run it after
# anything lands; nothing in it is outward (no login, no upload, no DNS).
#
#   tools/ship/release.sh                  the release branch remade from main, then deploy.sh --dry-run for
#                                          production and preview
#   tools/ship/release.sh production       one kind only (production or preview)
#   REF=<branch> tools/ship/release.sh     the release made from another ref instead of main (a worker's branch)
#
# Steps:
#   1. the release worktree ($WORK/release, made once): `git checkout -f -B release <REF>`, then that ref's own
#      tools/ship/release-move.sh --commit (the islands page from /lab/islands/ to /photography/). The release branch is
#      always made again from REF, never rebased (release-move.sh says why);
#   2. for each kind, REF=release tools/ship/deploy.sh <kind> --dry-run, from the release's own tools: the ship build
#      with main's working tree's site/public cloned in (the gitignored films, renditions and island data live only
#      there; review-build.sh), the visits, the cut, the cut's visits and checks, Pages' limits (no file over 25 MiB,
#      fewer than 20,000 files, no secrets file), and for the preview the password gate;
#   3. the kind's dist and upload removed once its dry run passes (a real deploy builds them again; KEEP=1 keeps
#      them): the logs, the visits' records and upload-CUT.txt stay in $WORK/<kind>/.
# Each dry run's whole output goes to $WORK/<kind>/dry-run.log; this prints its summary lines. Exits 1 on the first
# kind that fails.
#
# The upload itself, once Jack has logged in (deploy.sh's header has the one-time setup), is deploy.sh without
# --dry-run on the release branch this made: REF=release tools/ship/deploy.sh production (then preview).
# Env: REF (default main), WORK (default ~/.cache/jackriddle-deploy, deploy.sh's), KEEP=1, and deploy.sh's PORT_A,
# PORT_B, PUBLIC_FROM and the media host's MEDIA_BASE, MEDIA_BUCKET and MEDIA_OVER (tools/ship/MEDIA-HOST.md).
set -euo pipefail
M="$HOME/Documents/ChatGPT/Personal Website"
REF=${REF:-main}
export WORK=${WORK:-$HOME/.cache/jackriddle-deploy}
kinds=("$@")
(( ${#kinds} )) || kinds=(production preview)
for k in "${kinds[@]}"; do [[ $k == production || $k == preview ]] || { echo "usage: release.sh [production|preview]..." >&2; exit 2; }; done
R="$WORK/release"
mkdir -p "$WORK"

echo "release of $(git -C "$M" log --oneline -1 "$REF" | cut -c1-100)"
[[ -e "$R/.git" ]] || git -C "$M" worktree add -q --detach "$R" "$REF"
git -C "$R" checkout -q -f -B release "$REF"
"$R/tools/ship/release-move.sh" "$R" --commit | sed 's/^/  /'

for kind in "${kinds[@]}"; do
  O="$WORK/$kind"
  mkdir -p "$O"
  echo "$kind dry run (log: $O/dry-run.log)"
  if ! REF=release "$R/tools/ship/deploy.sh" "$kind" --dry-run >"$O/dry-run.log" 2>&1; then
    echo "  FAILED; the end of the log:"
    tail -25 "$O/dry-run.log" | sed 's/^/  /'
    exit 1
  fi
  grep -E '^(publish|preview) build of|the islands page at|media host|^(production|preview) upload|^cut check|^upload:|^gate check' "$O/dry-run.log" | sed 's/^ *//; s/^/  /'
  # an island visit with a failed request or an error (High places' two stairs films, aborted by the browser on Enter
  # before and after the cut alike, are expected); cut-check.mjs has already failed the run on any the cut alone has
  grep -E '^[a-z-]+: up .*(, [1-9][0-9]* failed|errors [1-9])' "$O/dry-run.log" | sed 's/^/  visit: /' || true
  largest=$(find "$O/upload" -type f -print0 | xargs -0 stat -f '%z %N' | sort -n | tail -1)
  echo "  largest file: $(( ${largest%% *} / 1048576 )).$(( ${largest%% *} % 1048576 * 10 / 1048576 )) MiB ${largest#* $O/upload}"
  [[ ${KEEP:-0} == 1 ]] || rm -rf "$O/dist" "$O/upload" "$O/functions" "$O/media"
  echo "  passed"
done
echo "release $(git -C "$R" rev-parse --short release): every dry run passed; nothing was uploaded"
