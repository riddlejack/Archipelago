#!/bin/zsh
# The release's one change (October 21, 2026): in a worktree of this repository at main's layout, the islands page
# moved from /lab/islands/ to /photography/ (words.ts ISLANDS_HREF, the page file, its noindex dropped; its sources page
# follows by itself, pages/[...islands]/sources.astro) and the covers page it displaces kept at /lab/covers/ (cut from
# every upload with the other lab pages). Every relative import of the two moved pages is written again from its new
# folder. With --commit, committed as one commit.
#
# The release branch is main plus this commit. When main moves, make the commit again rather than rebase it (a move
# conflicts with any edit main makes to either page):
#   git -C <wt> checkout -B release main && tools/ship/release-move.sh <wt> --commit
# It stops, changing nothing it has not reported, when a line it edits is no longer there as it expects.
set -euo pipefail
T=${1:?usage: release-move.sh <worktree> [--commit]}
P="$T/site/src/pages"
[[ -f $P/lab/islands.astro && -f $P/photography/index.astro && ! -e $P/lab/covers ]] || { echo "$T is not at main's layout" >&2; exit 2; }
git -C "$T" diff --quiet HEAD -- site/src || { echo "$T has uncommitted changes under site/src" >&2; exit 2; }
mkdir -p "$P/lab/covers"
git -C "$T" mv site/src/pages/photography/index.astro site/src/pages/lab/covers/index.astro
git -C "$T" mv site/src/pages/lab/islands.astro site/src/pages/photography/index.astro
python3 - "$T/site/src" <<'PY'
import os, re, sys
root = sys.argv[1]

def edit(path, reps):
    p = f'{root}/{path}'
    s = open(p).read()
    for a, b in reps:
        if s.count(a) != 1:
            sys.exit(f'{path}: expected one of {a[:70]!r}, found {s.count(a)}')
        s = s.replace(a, b)
    open(p, 'w').write(s)

# a relative module specifier after `from`, `import` or `import(`
SPEC = re.compile(r"((?:from|import)\s*\(?\s*)(['\"])(\.\.?/[^'\"]+)\2")

def relocate(path, was):
    p = f'{root}/{path}'
    now = os.path.dirname(path)
    def fix(m):
        rel = os.path.relpath(os.path.normpath(os.path.join(was, m.group(3))), now)
        return m.group(1) + m.group(2) + (rel if rel.startswith('.') else './' + rel) + m.group(2)
    s, n = SPEC.subn(fix, open(p).read())
    open(p, 'w').write(s)
    print(f'{path}: {n} relative imports written from {now}/')

relocate('pages/photography/index.astro', 'pages/lab')
relocate('pages/lab/covers/index.astro', 'pages/photography')
edit('islands/page/words.ts', [
    ("// The islands page (site/src/pages/lab/islands.astro):",
     "// The islands page (site/src/pages/photography/index.astro on the release branch, pages/lab/islands.astro on main):"),
    ("/** The islands page's address: every link to it goes through this one constant (lab/islands.astro now; it becomes\n"
     " *  '/photography/' at release). An island at `${ISLANDS_HREF}?island=<id>`. */\n"
     "export const ISLANDS_HREF = '/lab/islands/';",
     "/** The islands page's address: every link to it goes through this one constant (pages/photography/index.astro on the\n"
     " *  release branch; on main the lab page /lab/islands/). An island at `${ISLANDS_HREF}?island=<id>`. */\n"
     "export const ISLANDS_HREF = '/photography/';"),
    ("island (pages/[...islands]/sources.astro, data in colophon.ts). Under the islands page's address, so it moves with\n"
     " *  it at release and the upload's cut keeps it (tools/ship/cut.mjs keeps /lab/islands/ and what is under it). */",
     "island (pages/[...islands]/sources.astro, data in colophon.ts). Under the islands page's address, so it moved with\n"
     " *  it at release (/photography/sources/). */"),
])
edit('pages/photography/index.astro', [
    ("// Lab: the photography landing page as six islands (docs/photography-run/islands/ISLANDS.md, sections 1 and 9).",
     "// The photography landing page as six islands, at /photography/ (docs/photography-run/islands/ISLANDS.md, sections 1\n"
     "// and 9; on main it is the lab page /lab/islands/ until the release branch moves it here)."),
    ('    <meta name="robots" content="noindex" />\n', ''),
])
PY
if [[ ${2:-} == --commit ]]; then
  git -C "$T" add site/src/islands/page/words.ts site/src/pages/photography/index.astro site/src/pages/lab/covers/index.astro
  git -C "$T" commit -q -m "Release: the islands page at /photography/ (ISLANDS_HREF), indexed; its sources page follows to /photography/sources/; the covers page kept at /lab/covers/, cut from every upload"
  git -C "$T" log --oneline -1
fi
