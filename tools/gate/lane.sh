#!/bin/bash
# lane.sh DIR OUT BASE : draws every job in DIR/jobs that OUT lacks, one after another. Start it twice for two at once; a third runs 16 GB out of memory.
dir=$1; out=$2; export BASE=$3; here=$(dirname "$0"); mkdir -p "$out"
for job in "$dir"/jobs/*.json; do
  id=$(basename "$job" .json)
  [ -s "$out/$id.json" ] && continue
  mkdir "$out/$id.taken" 2>/dev/null || continue
  for go in 1 2; do timeout 1500 node "$here/shoot.mjs" "$job" "$out" > "$out/$id.log" 2>&1 && break; done
  rmdir "$out/$id.taken"; echo "$(date +%T) $id $([ -s "$out/$id.json" ] && echo drawn || echo FAILED)"
done
