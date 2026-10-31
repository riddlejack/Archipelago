#!/usr/bin/env bash
# Build (if needed) and serve the sort page. Usage: tools/triage/sort.sh [--rebuild] [port]
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"; root="$(cd "$here/../.." && pwd)"
PY="$root/pipeline/.venv/bin/python"; [ -x "$PY" ] || PY=python3
port=8772; rebuild=0
for a in "$@"; do case "$a" in --rebuild) rebuild=1;; [0-9]*) port="$a";; esac; done
if [ "$rebuild" = 1 ] || [ ! -f "$here/cache/sort-index.json" ]; then "$PY" "$here/sort_build.py"; fi
exec "$PY" "$here/sort_serve.py" "$port"
