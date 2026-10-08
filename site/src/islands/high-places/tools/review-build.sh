#!/usr/bin/env bash
# The static copy Jack opens: a production build of the site into <dir>-new, moved into <dir> only if it
# completed (the shared tree sometimes fails to build while another thread is mid-edit, and a failed build must
# not empty the folder being served). Serve <dir> with:  python3 -m http.server 4374 --bind 127.0.0.1 --directory <dir>
#   site/src/islands/high-places/tools/review-build.sh <dir>
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
site="$(cd "$here/../../../.." && pwd)"
dir="${1:?the folder being served}"
for try in 1 2 3 4; do
  if (cd "$site" && npx astro build --outDir "$dir-new" > "$dir-build.log" 2>&1) && grep -q 'Complete!' "$dir-build.log"; then
    mkdir -p "$dir"
    rsync -a --delete "$dir-new/" "$dir/"
    echo "built (try $try): $dir"
    exit 0
  fi
  echo "the tree did not build (try $try); waiting" >&2
  sleep 40
done
grep -n -i error -A 6 "$dir-build.log" | head -20 >&2
exit 1
