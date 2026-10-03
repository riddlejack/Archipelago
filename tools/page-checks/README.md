# Page checks: looking at a room at Jack's window size, and measuring how it scrolls

Three small Node scripts (Node 22+, no dependencies) that drive Google Chrome headless with the GPU on
(`--use-angle=metal`) at 2000×1200 CSS px, the size of Jack's window, through the DevTools protocol. Written
October 2, 2026 for the Australia room; they work on any page.

- `node tools/page-checks/shot.mjs <url> <outPrefix> "<positions>" [settleMs] [width] [height]`
  Screenshots at scroll positions reached by real scroll gestures from the top (so scroll-driven scenes arrive
  the way a visitor meets them). A position is a page offset in px or `#id+offset` / `#id-offset`. Saved as JPEG
  1000 px wide; `FULL=1` keeps the full 2000 px (crop regions with Pillow to judge fine detail). Prints page errors.
- `QUIET=1 node tools/page-checks/scrollprof.mjs <url>`
  Scrolls the whole page twice in 1,200 px segments with compositor scroll gestures and prints, per pass, how many
  segments had an animation frame over 20 ms and the worst frame per segment. Without QUIET: a table per segment
  with script, layout and style shares, and long-animation-frame script attribution. The Abisko room is the bar:
  about 1 to 4 segments of 20 with a worst frame of 33 ms.
- `QUIET=1 node tools/page-checks/trace.mjs <url> <fromY> <toY>`
  Traces one stretch after a warm pass and prints frames presented, GPU-process busy ms, backpressure ms (the
  GPU process waiting for the graphics card: this is what scroll stutter looks like on this Mac), renderer main
  busy ms and GPU memory. Without QUIET: time by thread and event, and the longest single events.
  Env options for isolating a cause: `HIDE=<css selector>` (display:none from load), `DPR1=1` (the page sees
  devicePixelRatio 1), `NOFX=1` (no filters or masks), `KILLRAF=1` (kill every animation loop and remove every
  canvas 2.5 s after load), `VERIFY=1` (print what took effect).

Read the numbers on a quiet machine: other headless Chromes (another thread's screenshots, an orphaned run)
share the GPU and inflate everything. `pgrep -fl "Chrome --headless"` before measuring.

What they found on October 2: Australia's scroll stutter was GPU fill rate from the ocean rendering while off
screen at 11 MP and the valley's per-pixel shader cost (about 1,000 ms of GPU wait per stretch; 0 ms after).
