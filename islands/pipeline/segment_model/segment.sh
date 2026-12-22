#!/usr/bin/env bash
# The composition segmentation's model run (T16), in its own venv so the pipeline never needs torch.
#   pipeline/segment_model/segment.sh fetch                  download and check the pinned weights (network, no account)
#   pipeline/segment_model/segment.sh run [--force]          segment the analysed set; write composition.json
#   pipeline/segment_model/segment.sh verify                 re-run the model and compare with composition.json
#   pipeline/segment_model/segment.sh overlay --out DIR      photo beside its label map, for the sample check
# Every command takes --weights DIR (or PHOTO_SEGMENT_WEIGHTS); see python -m pipeline.segment --help.
# The enrich stage that copies the results into content.json runs with pipeline/run.sh and needs none of this.
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
pipe="$(dirname "$here")"
root="$(dirname "$pipe")"
venv="$here/.venv"
if [ ! -x "$venv/bin/python" ]; then
  python3 -m venv "$venv"
fi
stamp="$venv/.requirements.sha256"
want="$(cat "$here/requirements.txt" "$pipe/requirements.txt" | shasum -a 256 | cut -d' ' -f1)"
if [ ! -f "$stamp" ] || [ "$(cat "$stamp")" != "$want" ]; then
  "$venv/bin/python" -m pip install --disable-pip-version-check -r "$here/requirements.txt" -r "$pipe/requirements.txt"
  echo "$want" > "$stamp"
fi
export PYTHONPATH="$root${PYTHONPATH:+:$PYTHONPATH}"
exec "$venv/bin/python" -m pipeline.segment "$@"
