#!/usr/bin/env bash
# Run the photography pipeline from a clean checkout.
#   pipeline/run.sh [--archive PATH] [other options: python -m pipeline --help]
# Creates pipeline/.venv on first use and reinstalls only when requirements.txt changes.
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
root="$(dirname "$here")"
venv="$here/.venv"
if [ ! -x "$venv/bin/python" ]; then
  python3 -m venv "$venv"
fi
stamp="$venv/.requirements.sha256"
want="$(shasum -a 256 "$here/requirements.txt" | cut -d' ' -f1)"
if [ ! -f "$stamp" ] || [ "$(cat "$stamp")" != "$want" ]; then
  "$venv/bin/python" -m pip install --disable-pip-version-check -r "$here/requirements.txt"
  echo "$want" > "$stamp"
fi
export PYTHONPATH="$root${PYTHONPATH:+:$PYTHONPATH}"
exec "$venv/bin/python" -m "${PIPELINE_MODULE:-pipeline}" "$@"
