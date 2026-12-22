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
# Waiters queue in arrival order (October 29: a fast retry loop won every hand-over and starved the 5 s pollers for
# hours). Each acquire keeps a ticket in .timing-lock.queue, refreshed every 2 s; release hands the lock straight to the
# oldest live ticket (the lock never comes free in between, so a waiter outside the queue can't take it), and only the
# queue's head may take a free lock. Call the main tree's copy of this script, so every waiter is in the one queue.
# quiet (the holder only) asks every headless Chrome that cdp.mjs launches from the main tree's tools to wait (at most
# 60 s) before it starts, for the length of one bench; loud ends it, and release ends it too. The lock keeps other
# timings off the GPU, but not other threads' captures, which wrecked whole runs (October 12: 18 to 83 ms for one pose).
# One lock for the repository and all its worktrees: the main tree's (a worktree's own copy of this script, or of
# audit.mjs, used to take a lock of its own, so two threads could time at once; round six, October 10).
here="$(cd "$(dirname "$0")" && pwd)"
common="$(git -C "$here" rev-parse --path-format=absolute --git-common-dir 2>/dev/null)"
if [ -n "$common" ] && [ -d "$(dirname "$common")/tools/page-checks" ]; then LOCK="$(dirname "$common")/tools/page-checks/.timing-lock"; else LOCK="$here/.timing-lock"; fi
QUEUE="$LOCK.queue"
cmd="$1"; owner="$2"; wait="${3:-600}"
# the oldest ticket refreshed in the last 10 s (tickets are <epoch>.<pid>.<owner>; a waiter that died stops refreshing)
head_ticket() {
  now=$(date +%s)
  for t in $(ls "$QUEUE" 2>/dev/null | sort -t. -k1,1n -k2,2n); do
    [ $(( now - $(stat -f %m "$QUEUE/$t" 2>/dev/null || echo 0) )) -le 10 ] && { echo "$t"; return; }
  done
}
case "$cmd" in
  acquire)
    [ -n "$owner" ] || { echo "usage: timing-lock.sh acquire <owner> [wait_seconds]" >&2; exit 2; }
    end=$(( $(date +%s) + wait ))
    mkdir -p "$QUEUE"
    ticket="$(date +%s).$$.$(printf '%s' "$owner" | tr -c 'A-Za-z0-9_-' '_')"
    : > "$QUEUE/$ticket"
    trap 'rm -f "$QUEUE/$ticket"' EXIT INT TERM
    while :; do
      touch "$QUEUE/$ticket"
      # handed over by the holder's release
      if [ "$(cat "$LOCK/grant" 2>/dev/null)" = "$ticket" ]; then
        printf '%s\n' "$owner" > "$LOCK/owner"; rm -f "$LOCK/grant"; rm -f "$QUEUE/$ticket"; trap - EXIT INT TERM
        echo "acquired by $owner"; exit 0
      fi
      # a hand-over to a waiter that has since gone (its ticket stale or removed) passes to the head
      g="$(cat "$LOCK/grant" 2>/dev/null)"
      # (only while the lock still reads "handing to": once the waiter has written its own name the grant is spent,
      # and a reader that saw the grant just before it was cleared must not take it; October 29, 22:23)
      if [ -n "$g" ] && [ "$g" != "$ticket" ] && [ "$(head_ticket)" = "$ticket" ] \
         && case "$(cat "$LOCK/owner" 2>/dev/null)" in "(handing to"*) true ;; *) false ;; esac \
         && { [ ! -f "$QUEUE/$g" ] || [ $(( $(date +%s) - $(stat -f %m "$QUEUE/$g" 2>/dev/null || echo 0) )) -gt 10 ]; }; then
        printf '%s\n' "$ticket" > "$LOCK/grant"; continue
      fi
      # a free lock goes to the queue's head only
      if [ "$(head_ticket)" = "$ticket" ] && mkdir "$LOCK" 2>/dev/null; then
        printf '%s\n' "$owner" > "$LOCK/owner"; rm -f "$QUEUE/$ticket"; trap - EXIT INT TERM
        echo "acquired by $owner"; exit 0
      fi
      if [ -d "$LOCK" ]; then
        age=$(( $(date +%s) - $(stat -f %m "$LOCK" 2>/dev/null || echo 0) ))
        if [ "$age" -gt 1200 ]; then
          echo "stale lock ($(cat "$LOCK/owner" 2>/dev/null || echo unknown), ${age}s): replacing" >&2
          rm -f "$LOCK/owner" "$LOCK/quiet" "$LOCK/grant"; rmdir "$LOCK" 2>/dev/null; continue
        fi
      fi
      [ "$(date +%s)" -ge "$end" ] && { echo "not acquired: held by $(cat "$LOCK/owner" 2>/dev/null || echo unknown)" >&2; exit 1; }
      sleep 2
    done ;;
  release)
    [ -n "$owner" ] || { echo "usage: timing-lock.sh release <owner>" >&2; exit 2; }
    held="$(cat "$LOCK/owner" 2>/dev/null)"
    if [ "$held" = "$owner" ]; then
      rm -f "$LOCK/quiet"
      next="$(head_ticket)"
      if [ -n "$next" ]; then
        # hand straight over: the lock stays taken, so nobody outside the queue can take it in between
        rm -f "$LOCK/owner" "$LOCK/grant"; printf '%s\n' "(handing to ${next#*.*.})" > "$LOCK/owner"; printf '%s\n' "$next" > "$LOCK/grant"
        echo "released by $owner, handed to ${next#*.*.}"; exit 0
      fi
      rm -f "$LOCK/owner"; rmdir "$LOCK" && echo "released by $owner"; exit 0
    fi
    echo "not released: held by ${held:-nobody}, not $owner" >&2; exit 1 ;;
  quiet|loud)
    [ -n "$owner" ] || { echo "usage: timing-lock.sh $cmd <owner>" >&2; exit 2; }
    held="$(cat "$LOCK/owner" 2>/dev/null)"
    [ "$held" = "$owner" ] || { echo "not $cmd: held by ${held:-nobody}, not $owner" >&2; exit 1; }
    if [ "$cmd" = quiet ]; then printf '%s\n' "$owner" > "$LOCK/quiet"; else rm -f "$LOCK/quiet"; fi; exit 0 ;;
  status)
    if [ -d "$LOCK" ]; then echo "held by $(cat "$LOCK/owner" 2>/dev/null || echo unknown)$([ -f "$LOCK/quiet" ] && echo ' (quiet)')"; else echo "free"; fi
    q="$(ls "$QUEUE" 2>/dev/null | sort -t. -k1,1n -k2,2n | sed 's/^[0-9]*\.[0-9]*\.//' | tr '\n' ' ')"
    if [ -n "$q" ]; then echo "queue: $q"; fi ;;
  *) echo "usage: timing-lock.sh acquire|release|status|quiet|loud <owner> [wait_seconds]" >&2; exit 2 ;;
esac
