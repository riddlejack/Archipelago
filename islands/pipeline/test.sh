#!/usr/bin/env bash
# Run the pipeline's tests against the real archive (read-only; tests copy files into a temp dir).
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
root="$(dirname "$here")"
# Reuse run.sh's venv setup without running the pipeline.
PIPELINE_MODULE=unittest "$here/run.sh" discover -s "$here/tests" -t "$root" -v "$@"
