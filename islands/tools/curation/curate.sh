#!/usr/bin/env bash
# Start the local curation page (127.0.0.1 only; a tool for Jack, not a public surface).
#   tools/curation/curate.sh [--open] [--port N] [other options: --help]
# /people: only the photographs a publish build would refuse for want of a people mark, with the Mac's suggestion
# (tools/curation/people-suggest.py writes content/photography/people-suggested.json).
# Marks are written to content/photography/review.csv. content.json changes only
# when pipeline/run.sh runs again and applies them.
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PIPELINE_MODULE=pipeline.curate exec "$root/pipeline/run.sh" "$@"
