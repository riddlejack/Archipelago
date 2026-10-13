# tools/page-checks/quiet.sh (islands-engine-r7, October 12): source it in a MEASURE script that holds the timing lock as $QOWNER. The lock keeps other
# timings off the GPU but not other threads' captures, which wreck a bench (r7-lever's 21:17 run: 18 to 83 ms for one
# pose). qb <command...> runs one bench under the lock's quiet (timing-lock.sh quiet: new headless Chromes launched by
# the main tree's cdp.mjs wait up to 60 s), after waiting up to QUIET_MAX s (default 120) for running ones to finish;
# it retries up to three times if a headless Chrome is alive when it ends, and prints the output with the try count.
QL="$HOME/Documents/ChatGPT/Personal Website/tools/page-checks/timing-lock.sh"   # the main tree's: one lock for every worktree
nheadless() { pgrep -f 'Chrome.*--headless' | wc -l | tr -d ' '; }
qb() {
  local t i out n0 n1
  for t in 1 2 3; do
    "$QL" quiet "$QOWNER" >/dev/null || true
    i=0; while [ "$(nheadless)" -gt 0 ] && [ $i -lt ${QUIET_MAX:-120} ]; do sleep 2; i=$((i+2)); done
    n0=$(nheadless)
    out=$(ISLAND_QUIET_SELF=1 "$@" 2>&1)
    n1=$(nheadless)
    "$QL" loud "$QOWNER" >/dev/null || true
    if [ "$n0" -eq 0 ] && [ "$n1" -eq 0 ]; then echo "$out quiet-try$t"; return 0; fi
    sleep 3
  done
  echo "$out NOISY(before $n0 after $n1)"
}
