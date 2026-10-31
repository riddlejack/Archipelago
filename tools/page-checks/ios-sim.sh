#!/bin/zsh
# The islands page in Safari on a booted iOS simulator, headless (islands-ship-r6, ship-phones). The simulator has no
# DevTools here, so the page reports itself: ?diag=post (site/src/islands/page/diag.ts) sends its diag line as JSON
# every 2 s to /__diag on the page's server, and this reads the server's request log.
#
#   tools/page-checks/ios-sim.sh <udid> <origin> <server log> <outDir> [island ...]
#   tools/page-checks/ios-sim.sh 8B5458BA-... http://127.0.0.1:4792 /tmp/server.log /tmp/ios abisko wyoming
#
# Boot the device first with `xcrun simctl boot <udid>` (never `open -a Simulator`: that is a window), and serve the
# static build with `python3 -u -m http.server` writing its log to <server log>. Per island: Safari is quit (a fresh
# WebContent process), the page opened, the diag posts read until the island is up, failed or 120 s passed, then
# 10 s more (the governor's windows); then a screenshot (<island>.jpg) and the physical footprint of the
# simulator's WebKit processes (the WebContent process with the page, and the GPU process). Prints one JSON line per
# island and writes them to <outDir>/ios.jsonl. The simulator draws on this Mac's GPU: its frame times and tiers mean
# nothing about a phone; its backend, errors, layout and memory do. simctl cannot tap or drag.
set -u
U=$1; ORIGIN=$2; LOG=$3; OUT=$4; shift 4
ISLANDS=(abisko australia sand-to-sea high-places holy-cities wyoming)
(( $# )) && ISLANDS=($@)
mkdir -p "$OUT"
typeset -A QUERY
QUERY=(abisko 'cut=shore100&' sand-to-sea 'extent=cb&plants=kit&')
lastdiag() { # the last /__diag post after line $1 of the log, decoded, or empty
  tail -n +$(( $1 + 1 )) "$LOG" | grep '__diag' | tail -1 | python3 -c "
import sys,urllib.parse,re
l=sys.stdin.read(); m=re.search(r'__diag\?(\S+)',l)
print(urllib.parse.unquote(m.group(1)) if m else '')"
}
fp() { # phys_footprint MB of a pid
  footprint "$1" 2>/dev/null | awk '/phys_footprint:/ {print $2, $3; exit}'
}
webkit() { # the simulator's WebKit processes of a kind: pid list
  ps -axo pid,command | grep "CoreSimulator.*com.apple.WebKit.$1" | grep -v grep | awk '{print $1}'
}
for I in $ISLANDS; do
  xcrun simctl terminate "$U" com.apple.mobilesafari >/dev/null 2>&1
  /bin/sleep 2
  mark=$(wc -l < "$LOG")
  t0=$(date +%s)
  xcrun simctl openurl "$U" "$ORIGIN/lab/islands/?island=$I&${QUERY[$I]:-}diag=post"
  d=''
  while (( $(date +%s) - t0 < 120 )); do
    /bin/sleep 2
    d=$(lastdiag $mark)
    [[ -n $d ]] || continue
    print -r -- "$d" | python3 -c "import sys,json; d=json.load(sys.stdin); sys.exit(0 if (d['upS'] is not None or d['failed']) else 1)" && break
  done
  /bin/sleep 10
  d=$(lastdiag $mark)
  xcrun simctl io "$U" screenshot --type=jpeg "$OUT/$I.jpg" >/dev/null 2>&1
  wc_mem=''; for p in $(webkit WebContent); do wc_mem="$wc_mem $(fp $p)"; done
  gpu_mem=''; for p in $(webkit GPU); do gpu_mem="$gpu_mem $(fp $p)"; done
  line=$(print -r -- "$d" | python3 -c "
import sys,json
d=json.loads(sys.stdin.read().strip() or '{}'); d['island']='$I'; d['wall_s']=$(( $(date +%s) - t0 ))
d['webcontent_footprint']='${wc_mem# }'.strip(); d['gpu_process_footprint']='${gpu_mem# }'.strip()
print(json.dumps(d))")
  print -r -- "$line" | tee -a "$OUT/ios.jsonl"
done
