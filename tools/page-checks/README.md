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

## Preflight

`preflight.mjs` measures the [script] rules of `docs/photography-run/rooms/PREFLIGHT.md` (section 4) before a page
goes to Jack. Same headless Chrome (shared launch, gestures and screenshots in `cdp.mjs`), at 2x, at 2000x1200, 1440x900
and 1280x720, on a production build. 2 min 40 s for Abisko, 3 min 15 s for Australia. Run it on a quiet machine.

    node tools/page-checks/preflight.mjs <url> [--out <dir>] [--only gallery,rail,...] [--titles "<css selector>"] [--tier 0-4|auto]

One line per check (PASS, WARN or FAIL, the first finding on it, the rest indented under it); `report.json`, the contact
sheets and the evidence frames go to `--out` (default `$TMPDIR/preflight/<page>`). Exit 1 on any FAIL, 2 if the run broke.
`--titles` may be repeated. `--tier`: the rooms' quality governor is held at tier 0 with its own `?tier=` switch, because
in headless Chrome it misreads the refresh rate (takes 144 Hz for 60) and drops to the still frames within seconds;
`--tier 4` checks the lowest tier, `--tier auto` leaves it free. `KEEP=1` also writes the seam frames, `VERBOSE=1` times
the phases.

| check | what it measures | pass mark |
|---|---|---|
| gallery | each block of `section[data-visit]` with a photograph, clip, canvas or svg: the left and right edges of its media against the column's (the edges most blocks share); cells of a `.row` one gutter apart and one height; the vertical gap between neighbouring photograph/clip blocks; each image's own pixels (decoded from `currentSrc`, not `naturalWidth`, which a `w` srcset reports in CSS px) against its shown width x 2 | edges within 1 px unless the block spans the whole column box or window (full-bleed); gaps = the rows' `column-gap` (12 px) within 1 px, or wider only where the upper block's caption hangs in it; FAIL. Images under 0.9 natural px per device px: WARN |
| rail | at every screen of the down pass, both sizes: any element in the rail with overflow auto/scroll that overflows, and the pinned rail's content running below the window; every visible `<details>` in the rail opened and closed with real clicks | nothing overflows, closed or open; `scrollY` unchanged by opening and closing; FAIL |
| caption | every sixth of a screen down and back up at 2000x1200: the photograph `[data-room]`'s `data-active` names while `[data-now-title]` shows | at least 25% of it on screen; FAIL, WARN where only its `[data-room-photo]` text stand-in (a story) is on screen |
| canvases | every displayed canvas's backing store at each size, its density, and the most canvas on screen at once | 2.5 MP; WARN |
| titles | each `[data-announce]` (plus `--titles`), swept at a slow steady pace (a twentieth of a screen per 130 ms) at all three sizes: its heading (largest text in it) wholly in the window, clear of the rail, not cut off by an overflow or clip-path, effective opacity (own x ancestors' x colour alpha) 0.95 or more; where it first passes, a paint test (its box with the heading hidden must differ by more than the scene moves alone). Also any backing: background, background image, backdrop filter, box-shadow, a `::before`/`::after` with a background, a text-shadow blur over 3 px | 0.45 of a screen of scroll; FAIL. Backings: WARN |
| fling | the page flung in 2.5-screen bursts (8,000 px/s), about half a second between bursts; every frame sampled for the titles' readability; the first frame after each burst and one 400 ms later tiled in `fling.jpg` | each title readable 1.5 s; FAIL. The sheet is for looking: empty strips, half-faded frames |
| directions | one frame per screen arriving from above (down pass) and from below (up pass), 1 s settle each; mean luminance difference, and the same over the rail's strip; `directions.jpg` holds the six most different pairs and the four whose rail strips differ most | WARN at 25 (Abisko's cloud bank drifting on its own clock scores 16 to 18, Australia's waves 11 to 15); the sheet is the point: a real one-way difference can score less than a moving sea |
| seams | frames half a screen apart on the down pass, photographs and clips masked with 48 px round them (their shadows and captions), text and svg masked: rows where the luminance steps by 4/255 or more across two rows and holds across six (not a hairline, not a gradient), over 60% of an unmasked width of at least 40% of the window | the same page offset in both frames that show it; WARN with a crop `seam-N.jpg` |

What a page needs for the checks to work: it is built on `components/room/Room.astro` (the rail is `.rail` with
`.rail__inner`, the caption `[data-room-now] [data-now-title]`, the active photograph `[data-room][data-active]`, the
column `.scroll > section[data-visit]`, photographs `figure[data-photo]` with `.photo__frame`, rows `.row`); every
generated passage's and toy's title carries `data-announce` on the element holding the heading and its lines (the
largest text inside is taken as the heading); anything that stands for a photograph says `data-room-photo`. For the
two finished rooms, which predate `data-announce`: `--titles "[data-band-title]" --titles "[data-ice-call]"` (Abisko),
`--titles "[data-passage-title]"` (Australia).

Not measured (look instead): whether a title comes up only once its scene fills the screen, what is drawn over a
photograph, contrast of text on the painted ground, a toy's response to the pointer, anything at phone widths or under
reduced motion. The paint test runs once per title and size (where it first passes), so a title covered later in its
stretch is caught only by the evidence frame `title-N-<size>.jpg`; the fling's per-frame test is position and opacity
only. Seams within 48 px of a photograph, under text, or on the first and last half screen of the page are not seen,
and a horizon or other straight edge drawn on purpose across the window would be reported. The directions score
cannot tell a scene's own motion from a defect: read the sheet.

Calibration, October 3 (scratch builds, tier 0; Abisko 161 s, Australia 194 s). Abisko: rail FAIL (About this sky
makes the rail scroll: 1232 px of content in 1200, and 226 px below the window at 1440x900); caption FAIL at the edges
of passages (the tree named with 10% of it on screen as The lights comes up, a row's photograph at 12 and 20%:
room-client.ts takes a photograph at 4% of the window's area and keeps it while any sliver shows), WARN where the hunt
story stands for the snowmobiles photograph; The lights FAIL on the fling (flung past, never on screen; Click the ice
holds 2.1 s); The lights' radial veil and text-shadows and the held Click the ice card WARN as backings; five sky
canvases at 9.6 MP WARN; four full-width photographs WARN at 0.66 to 0.68 natural px per device px (the largest
rendition is 2200 px). Australia: both passage titles FAIL on the fling (readable under 0.1 s); the water canvas
(3 MP) and the gull (2.55 MP) WARN; nine full-width photographs WARN as above; the directions sheet's y 4800 pair (the
reading-room plan with its desks and rail from above, without either from below) is worth a look although it scores
4.7. Everything else passes on both. A synthetic page with one planted defect per check
(narrow centred row, 30 px gap, upscaled image, overflowing rail panel, caption naming an off-screen photograph,
8.6 MP canvas, a title shown for 80 px, a boxed title, a covered title, a band that changes with scroll direction,
hard tonal steps) fails or warns on every one.

## Arrivals

`arrive.mjs` checks what a visitor sees when they reach a scene some way other than scrolling down from the top: a
jump (the film recorder's scrollTo, Home, a scrollbar drag), a `#hash`, a resize while an island loads, a key pressed
during a transition, Enter while the intro still plays. Written November 3, 2026 for the implicit-state audit
(`docs/photography-run/STATE-AUDIT-2026-11-03.md`); `arrivals.json` holds a check for each fault it confirmed and each
suspect fixed since, beside controls that arrive the ordinary way.

    BASE=http://127.0.0.1:4397 node tools/page-checks/arrive.mjs [arrivals.json] [--only id,id] [--out <dir>]

Serve a static build (`cd site && npx astro build --outDir <scratch>/dist`, then `node tools/page-checks/tserve.mjs
<scratch>/dist 4397`), never the dev server. One line per check, PASS or FAIL with the assert that failed and the values
read; exit 1 on any FAIL. Steps and request rules (delay or abort by URL) are listed at the top of the script. The intro
is off under automation unless the address has `?intro=film`, so a check that should cross the intro must ask for it.
On November 3 the ten fault checks failed and the five controls passed, twice. On November 5, with the fixes, all 33
were run on a build from before them and on the fixed tree: each fault check failed before and passes after, and each
control passed on both. Each check gets a fresh headless Chrome. One Chrome kept for a whole run stopped answering, or
its page crashed, after 19 to 27 checks, five times in four runs; short reruns never did. A step that waits longer than
its time limit fails its check. The checks take about 10 minutes. A fix lands when its check passes and its control still
does.

## The ghost pointer flung past

`ghost-fling.mjs` (November 6, 2026) checks that a room's ghost pointer keeps its place on what it shows while the
page is flung under it (Jack, November 5: flung past Abisko's aurora, the pointer stayed "in the bottom 10th of your
screen ... hovering over the mailbox"). For each of the eight spots, in its own headless Chrome at 2000x1200 at 2, the
room is stepped down until that ghost starts, then flung 1,680 px at 9,000 px/s with every frame recorded in the page.

    BASE=http://127.0.0.1:4953 node tools/page-checks/ghost-fling.mjs [--out <dir>] [--only aurora,ice]

A spot passes when its frame's move matches its artifact's (within 1 px: the line or canvas named in the script, or the
page itself), the pointer is drawn there, and the visitor never ends it (`left` once its target leaves the window,
`done`, or still running on an artifact still on screen). The candle's floor, seen through the arch, has no box: only
its drawing is checked, and its frames are for looking. About 6 minutes.
