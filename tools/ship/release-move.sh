#!/bin/zsh
# The release's one change (October 21, 2026): in a worktree of this repository at main's layout, the islands page
# moved from /lab/islands/ to /photography/ (words.ts ISLANDS_HREF, the page file, its noindex dropped; its sources page
# follows by itself, pages/[...islands]/sources.astro) and the covers page it displaces kept at /lab/covers/ (cut from
# every upload with the other lab pages). With --commit, committed as one commit.
#
# The release branch is main plus this commit. When main moves, make the commit again rather than rebase it (a move
# conflicts with any edit main makes to either page):
#   git -C <wt> checkout -B release main && tools/ship/release-move.sh <wt> --commit
set -euo pipefail
T=${1:?usage: release-move.sh <worktree> [--commit]}
P="$T/site/src/pages"
[[ -f $P/lab/islands.astro && -f $P/photography/index.astro && ! -e $P/lab/covers ]] || { echo "$T is not at main's layout" >&2; exit 2; }
git -C "$T" diff --quiet HEAD -- site/src || { echo "$T has uncommitted changes under site/src" >&2; exit 2; }
mkdir -p "$P/lab/covers"
git -C "$T" mv site/src/pages/photography/index.astro site/src/pages/lab/covers/index.astro
git -C "$T" mv site/src/pages/lab/islands.astro site/src/pages/photography/index.astro
python3 - "$T/site/src" <<'PY'
import sys
root = sys.argv[1]
def edit(path, reps, every=()):
    p = f'{root}/{path}'
    s = open(p).read()
    for a, b in reps:
        if s.count(a) != 1: sys.exit(f'{path}: expected one of {a[:70]!r}, found {s.count(a)}')
        s = s.replace(a, b)
    for a, b in every:
        if a not in s: sys.exit(f'{path}: no {a!r}')
        s = s.replace(a, b)
    open(p, 'w').write(s)
edit('islands/page/words.ts', [
    ("// The islands page (site/src/pages/lab/islands.astro):",
     "// The islands page (site/src/pages/photography/index.astro on the release branch, pages/lab/islands.astro on main):"),
    ("""/** The islands page's address: every link to it goes through this one constant (lab/islands.astro now; it becomes
 *  '/photography/' at release). An island at `${ISLANDS_HREF}?island=<id>`. */
export const ISLANDS_HREF = '/lab/islands/';""",
     """/** The islands page's address: every link to it goes through this one constant (pages/photography/index.astro on the
 *  release branch; on main the lab page /lab/islands/). An island at `${ISLANDS_HREF}?island=<id>`. */
export const ISLANDS_HREF = '/photography/';"""),
    ("""island (pages/[...islands]/sources.astro, data in colophon.ts). Under the islands page's address, so it moves with
 *  it at release and the upload's cut keeps it (tools/ship/cut.mjs keeps /lab/islands/ and what is under it). */""",
     """island (pages/[...islands]/sources.astro, data in colophon.ts). Under the islands page's address, so it moved with
 *  it at release (/photography/sources/). */"""),
])
edit('pages/photography/index.astro', [
    ("// Lab: the photography landing page as six islands (docs/photography-run/islands/ISLANDS.md, sections 1 and 9).",
     "// The photography landing page as six islands, at /photography/ (docs/photography-run/islands/ISLANDS.md, sections 1\n// and 9; on main it is the lab page /lab/islands/ until the release branch moves it here)."),
    ("import { ROOMS, roomConfigOf } from '../photography/_home/_home';", "import { ROOMS, roomConfigOf } from './_home/_home';"),
    ('    <meta name="robots" content="noindex" />\n', ''),
])
edit('pages/lab/covers/index.astro', [], every=[("from './_home/", "from '../../photography/_home/"), ("'../../components/", "'../../../components/")])
PY
if [[ ${2:-} == --commit ]]; then
  git -C "$T" add site/src/islands/page/words.ts site/src/pages/photography/index.astro site/src/pages/lab/covers/index.astro
  git -C "$T" commit -q -m "Release: the islands page at /photography/ (ISLANDS_HREF), indexed; its sources page follows to /photography/sources/; the covers page kept at /lab/covers/, cut from every upload"
  git -C "$T" log --oneline -1
fi
