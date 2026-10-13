#!/bin/sh
# One thread measures frame timing at a time (several threads share this GPU).
#   tools/page-checks/timing-lock.sh acquire <owner> [wait_seconds=600]
#   tools/page-checks/timing-lock.sh release <owner>
#   tools/page-checks/timing-lock.sh status
#   tools/page-checks/timing-lock.sh quiet|loud <owner>
# acquire waits for the lock, takes it and records the owner; it exits 1 if it
# could not get it in time (then do NOT measure, and do NOT release).
# release removes the lock only if <owner> holds it. A lock older than 20
# minutes is taken to be left by a thread that was stopped, and is replaced.
# quiet (the holder only) asks every headless Chrome that cdp.mjs launches from the main tree's tools to wait (at most
# 60 s) before it starts, for the length of one bench; loud ends it, and release ends it too. The lock keeps other
# timings off the GPU, but not other threads' captures, which wrecked whole runs (October 12: 18 to 83 ms for one pose).
# One lock for the repository and all its worktrees: the main tree's (a worktree's own copy of this script, or of
# audit.mjs, used to take a lock of its own, so two threads could time at once; round six, October 10).
here="$(cd "$(dirname "$0")" && pwd)"
common="$(git -C "$here" rev-parse --path-format=absolute --git-common-dir 2>/dev/null)"
if [ -n "$common" ] && [ -d "$(dirname "$common")/tools/page-checks" ]; then LOCK="$(dirname "$common")/tools/page-checks/.timing-lock"; else LOCK="$here/.timing-lock"; fi
cmd="$1"; owner="$2"; wait="${3:-600}"
case "$cmd" in
  acquire)
    [ -n "$owner" ] || { echo "usage: timing-lock.sh acquire <owner> [wait_seconds]" >&2; exit 2; }
    end=$(( $(date +%s) + wait ))
    while :; do
      if mkdir "$LOCK" 2>/dev/null; then
        printf '%s\n' "$owner" > "$LOCK/owner"; echo "acquired by $owner"; exit 0
      fi
      if [ -d "$LOCK" ]; then
        age=$(( $(date +%s) - $(stat -f %m "$LOCK" 2>/dev/null || echo 0) ))
        if [ "$age" -gt 1200 ]; then
          echo "stale lock ($(cat "$LOCK/owner" 2>/dev/null || echo unknown), ${age}s): replacing" >&2
          rm -f "$LOCK/owner" "$LOCK/quiet"; rmdir "$LOCK" 2>/dev/null; continue
        fi
      fi
      [ "$(date +%s)" -ge "$end" ] && { echo "not acquired: held by $(cat "$LOCK/owner" 2>/dev/null || echo unknown)" >&2; exit 1; }
      sleep 5
    done ;;
  release)
    [ -n "$owner" ] || { echo "usage: timing-lock.sh release <owner>" >&2; exit 2; }
    held="$(cat "$LOCK/owner" 2>/dev/null)"
    if [ "$held" = "$owner" ]; then rm -f "$LOCK/owner" "$LOCK/quiet"; rmdir "$LOCK" && echo "released by $owner"; exit 0; fi
    echo "not released: held by ${held:-nobody}, not $owner" >&2; exit 1 ;;
  quiet|loud)
    [ -n "$owner" ] || { echo "usage: timing-lock.sh $cmd <owner>" >&2; exit 2; }
    held="$(cat "$LOCK/owner" 2>/dev/null)"
    [ "$held" = "$owner" ] || { echo "not $cmd: held by ${held:-nobody}, not $owner" >&2; exit 1; }
    if [ "$cmd" = quiet ]; then printf '%s\n' "$owner" > "$LOCK/quiet"; else rm -f "$LOCK/quiet"; fi; exit 0 ;;
  status)
    if [ -d "$LOCK" ]; then echo "held by $(cat "$LOCK/owner" 2>/dev/null || echo unknown)$([ -f "$LOCK/quiet" ] && echo ' (quiet)')"; else echo "free"; fi ;;
  *) echo "usage: timing-lock.sh acquire|release|status|quiet|loud <owner> [wait_seconds]" >&2; exit 2 ;;
esac
