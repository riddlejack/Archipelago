#!/usr/bin/env bash
# Build (if needed) and serve the triage page. Usage: tools/triage/triage.sh [--rebuild] [--port N]
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"; root="$(cd "$here/../.." && pwd)"
PY="$root/pipeline/.venv/bin/python"; [ -x "$PY" ] || PY=python3
port=8771; rebuild=0
for a in "$@"; do case "$a" in --rebuild) rebuild=1;; --port) :;; [0-9]*) port="$a";; esac; done
if [ "$rebuild" = 1 ] || [ ! -f "$here/cache/index.json" ]; then "$PY" "$here/build.py"; fi
exec "$PY" "$here/serve.py" "$port"
