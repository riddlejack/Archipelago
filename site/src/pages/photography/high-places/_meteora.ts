// Meteora in the room (#meteora): the haze lab's one module and the drawn rock, set into the page.
//
// 1. The haze (lab/_high-places-haze.ts), mounted once on the room, rail and column alike: the passage in the `mist`
//    slot (_MeteoraMist.astro), the pale field from the opening photograph's top to the foot of #meteora, and the
//    thinned haze behind the rows.
//    - The hand-off from February. The passage's stretch begins above the foot of #hallstatt-february
//      (_MeteoraMist.astro), in the open water under the last row, so the first bands rise over the water and the
//      water runs on under the bank. Under both the module lays the dark the passage rises from itself, from
//      DARK_UNDER px above the water's foot (under the water, which is whole there) to the passage's foot: the
//      water's last 110 px go out into that, not into the room's live ambient, which would be whatever the last
//      photographs in view left it (a lighter blue on the way back up from Meteora). The dark is February's
//      water's own: the colour the water module rests at (lab/_high-places-water.ts, FEB_LAKE, which is not
//      exported: the same recipe from the same record).
//    - The rail. Its lines are the passage's `pinned` lines: each goes ahead of the haze's front and all come
//      back together, in the dark ink, as the photograph rises. The room's title is a `keep` line: away only
//      while the front passes under it, back dark with the passage's own title. The instrument is not in the
//      list: it takes its ink and its fade from the lines beside it (_section.ts). A line that has gone on below
//      the foot of #meteora is given back to the page (the part below sets its own).
//    - The foot (October 8, 2026). Where the picture moves, the pale ground gives way as haze: it thins and clears
//      as the page comes down, from under the last row to the head of #sunset, and the low sun comes through it,
//      first as a brightness in the haze, then itself (`clear`; the haze module's head says how). What it opens on
//      is the lake's water in the evening's light (_lake.ts; the light is _night.ts's). Where the sun stands in the
//      window is asked of that module (sunUnder() below: window.__night.sun), and the level gradient it lays under
//      the foot to take the pale out is not laid while the haze clears itself (_night.ts, on the room's
//      data-haze-clears).
//      In the still pictures the ground is as it was: the haze goes out, unevenly, over the FOOT_FADE of a screen
//      above the section's foot (`fadeBottom`), the field ends on the foot, whose colour is on the room as
//      --haze-foot, and _night.ts takes that colour out under it.
// 2. The rock, drawn (lab/_high-places-rock.ts) in the `rock` slot (_MeteoraRock.astro). Its title stands in the
//    drawing's pinned stage and goes with it. Flung past before it has been readable HOLD_MS, it is held at the top
//    of the column, where its own place went out, on a card of the pale ground for the rest of that time, then
//    fades (as the passage's title is, and the lake's two). Only on the way down, from 960 px, with motion. One
//    card at a time in the whole room (_held.ts): the passage's title and the rock's each ask there for it.
//    The drawing holds the page while it draws, as the lake's stack does (_lake.ts, LOCK; Jack, October 5, 2026: the rock holds the page briefly, and the drawing quickens with a faster scroll): once its stage has the window (LOCK of a screen past that), wheel scrolling further down is
//    held until the drawing is done, and each held push hurries the pen (three times its pace: 8 s left alone,
//    about 2.7 s pushed all the way). Never longer than LOCK_MAX_MS from the first held push, once in a visit, and
//    not at all until its strokes are loaded or while the haze has the frames. Scrolling by other means is not
//    held: for that, over the last of the band (from FLOOR_SPAN + FLOOR_END of a screen before the stage starts to
//    leave) the drawing is at least as far along as the scroll, so the stage always leaves fully drawn; and from
//    there down the drawing is whole whenever it is met (a visit that starts below it, too).
//
// One heavy canvas at a time. The haze's canvas draws from the passage's first band to the haze's foot leaving
// the top of the window; the rock's stage is whole in the window from that moment. While the haze draws, the
// rock's pen is held (pause): it sets out when the haze has stopped, and if the visitor goes back up while it
// is drawing it waits where it is. When the rock lays strokes at once (the rest of the drawing after its stage
// has left, or the whole of it after a resize: a few frames) the haze is held for those frames (hold).
// The one stretch where two canvases draw is the hand-off from February: the haze rises over water that is still
// rippling, from the passage's top meeting the foot of the window until the water's foot has left its top (1.26
// screens). The water is the lake act's (_lake.ts) and answers the pointer there; holding it under the rising
// haze would stop its rings where its ripple still shows, and the haze cannot stand while the page moves.
//
// Debug: the lab pieces' own (?haze=, ?hazeat=, ?rock=, ?rockperf, ?tier=); window.__meteora holds the two handles
// and state().
import water from '../../../atmosphere/records/generated/high-places/water.json';
import { lchToRgb, mount as mountHaze, type HazeHandle, type RGB } from '../../lab/_high-places-haze';
import { mount as mountRock, type RockHandle } from '../../lab/_high-places-rock';
import { registerRoomLayer, type LayerHosts, type LayerState } from '../../../components/room/layers';
import { HELD_ZONE, heldTitle } from './_held';

const ROOM = 'high-places';
/** the rock's title, flung past: it stays this long from when it could first be read, then goes in FADE_MS; held,
 *  it stands this far from the window's top (the lake's titles' own numbers, _lake.ts) */
const HOLD_MS = 1800;
const FADE_MS = 400;
const HELD_TOP = 30;
/** the drawing's hold on the page and its floor (see 2 above): the lake's own numbers */
const LOCK = 0.03;
const LOCK_MAX_MS = 4500;
const FLOOR_SPAN = 0.28;
const FLOOR_END = 0.12;
/** the rock in its row: the floor begins this share of a screen past the row standing in the middle of the window */
const FLOOR_FROM = 0.1;
/** the haze goes out over this share of a window above the drawn rock */
const FOOT_FADE = 0.5;
/** the passage's dark begins this far above the water's foot, px: above the 110 px the water goes out over
 *  (_lake.ts, FOOT_FADE) and its own way in (80 px), so its top is under water that is whole */
const DARK_UNDER = 220;
/** the afternoon's sky about where the haze's first bands cross it (the middle of the pane at 18:46, _night.ts) */
const UNDER_SKY: RGB = [140, 186, 240];
/** the rail's lines the haze passes behind; the room's title comes back with the passage's own */
const PINNED = '.rail__out, .rail__title, .hp-rail__places, .hp-rail__parts li, .rail__now';
const KEEP = '.rail__title';

/** February's water at rest: the hue of the dusk ferry frame's water, as the water module takes it (lightness 0.19,
 *  chroma 0.03). The boat frame's water was averaged in until Jack cut it on November 27 (the hue moved under a
 *  degree, 211.6 to 212.3). */
export function lakeDark(): RGB {
  const photos = water.photos as unknown as Record<string, { mid: number[] } | undefined>;
  let a = 0;
  let b = 0;
  for (const id of ['hallstatt-feb-20250224-007']) {
    const m = photos[id]?.mid;
    if (!m) continue;
    a += m[1] * Math.cos((m[2] * Math.PI) / 180);
    b += m[1] * Math.sin((m[2] * Math.PI) / 180);
  }
  const hue = a || b ? ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360 : 211;
  return lchToRgb([0.19, 0.03, hue]);
}

/** Where the low sun stands in the window under the haze's foot, at a scroll position: _night.ts says it
 *  (window.__night.sun: the column its glitter lies in on the lake's water, and its height in the sky's window), so
 *  the brightness in the haze and the sun on the water stand in one place. Null where that module is not there. */
function sunUnder(): (y: number) => { x: number; y: number } | null {
  type Night = { sun?: (y: number) => { x: number; y: number } | null };
  return (y) => {
    const p = (window as unknown as { __night?: Night }).__night?.sun?.(y) ?? null;
    return p ? { x: p.x, y: p.y } : null;
  };
}

function start(hosts: LayerHosts): ((st: LayerState) => void) | null {
  const room = hosts.room;
  const section = room.querySelector<HTMLElement>('#meteora');
  const gap = section?.querySelector<HTMLElement>('[data-haze-gap]');
  // the opening photograph, or row: the first of the part's own
  const opener = section?.querySelector<HTMLElement>(':scope > :is(figure[data-photo], .row, .row-wrap)');
  if (!section || !gap || !opener) return null;
  const feb = room.querySelector<HTMLElement>('#hallstatt-february');
  const rockSlot = section.querySelector<HTMLElement>('[data-slot="rock"]');
  const rockEl = rockSlot?.querySelector<HTMLElement>('[data-rock]') ?? null;

  let rock: RockHandle | null = null;
  const haze: HazeHandle = mountHaze(room, {
    gap,
    title: gap.querySelector<HTMLElement>('[data-haze-title]'),
    pinned: PINNED,
    keep: KEEP,
    // (what the passage rises from: the afternoon's sky, which _night.ts lays under this whole part; until October 5,
    // 2026 it was February's dark water, laid by the module itself with `darkAbove`)
    dark: UNDER_SKY,
    // (the part's label stands over the opening photograph now: the pale ground begins at the label)
    ground: section.querySelector<HTMLElement>(':scope > .visit__label--sub') ?? opener,
    groundTo: section,
    fadeBottom: (vh) => FOOT_FADE * vh,
    // the foot: the pale gives way as haze, onto the evening's water, the low sun coming through it
    clear: { under: UNDER_SKY, sun: sunUnder() },
    feedGovernor: true,
    // the passage's title, held: the room's one card (_held.ts)
    titleHeld: heldTitle,
  });
  if (rockEl) {
    // (the drawing is in the gallery now, on the haze: the two canvases draw together for its few seconds; until
    // October 5, 2026 the pen waited for the haze to leave, `paused` and `onActive`)
    rock = mountRock(rockEl, {
      // strokes laid at once: the haze stands for those few frames
      onLaying: (on) => haze.hold(on),
    });
  }
  // the pale ground is there: Meteora's type takes the dark inks (_MeteoraMist.astro)
  room.dataset.hpMeteora = '';

  // --- the drawing in its row --------------------------------------------------------------------------------------
  // It draws by itself once its row is in the window (the module's own clock). Once the row stands in the middle of
  // the window, wheel scrolling further down is held until the drawing is done, and each held push hurries it; never
  // longer than LOCK_MAX_MS, not before its strokes are in. For scrolling that is not held, the drawing is at least
  // as far along as the scroll over FLOOR_SPAN of a screen from FLOOR_FROM past that place. Places are read when the
  // layout changes, never on scroll.
  const wide = matchMedia('(min-width: 960px)');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let dirty = true;
  let live = false;
  let at = 0; // the scroll at which the row stands in the middle of the window
  let raf = 0;
  const read = () => {
    dirty = false;
    live = !!rockEl && wide.matches && !reduce.matches;
    if (!rockEl) return;
    const r = rockEl.getBoundingClientRect();
    at = r.top + window.scrollY - Math.max(0, (window.innerHeight - r.height) / 2);
  };
  const tick = () => {
    raf = 0;
    held(window.scrollY);
  };
  const held = (y: number) => {
    if (dirty) read();
    if (!live) return;
    const vh = window.innerHeight;
    rock?.floor((y - (at + FLOOR_FROM * vh)) / (FLOOR_SPAN * vh));
  };
  const relayout = () => {
    dirty = true;
    if (!raf) raf = requestAnimationFrame(tick);
  };
  let lockedSince = 0;
  let holdAt = 0;
  window.addEventListener(
    'wheel',
    (e) => {
      if (!live || dirty || !rock || e.deltaY <= 0 || e.ctrlKey || rock.done() || !rock.ready()) return;
      const y = window.scrollY;
      const vh = window.innerHeight;
      if (y >= at + (FLOOR_FROM + FLOOR_SPAN) * vh || y + e.deltaY <= at) return;
      const now = performance.now();
      if (!lockedSince) {
        lockedSince = now;
        holdAt = Math.max(at, y);
      }
      if (now - lockedSince > LOCK_MAX_MS) return;
      // (Chrome lets a wheel event be cancelled only if the first of its gesture was: where it cannot be, the page
      // is put back)
      if (e.cancelable) e.preventDefault();
      // (a push already on its way when the hold began may carry the page a little further: it is held where that
      // leaves it, never put back up)
      if (e.cancelable && y > holdAt) holdAt = y;
      else if (y !== holdAt) window.scrollTo(0, holdAt);
      rock.hurry();
    },
    { passive: false },
  );
  window.addEventListener('resize', relayout, { passive: true });
  window.addEventListener('load', relayout);
  wide.addEventListener('change', relayout);
  reduce.addEventListener('change', relayout);
  const column = room.querySelector('.scroll');
  if (column && 'ResizeObserver' in window) new ResizeObserver(relayout).observe(column);

  (window as unknown as { __meteora: Record<string, unknown> }).__meteora = {
    haze,
    rock,
    state: () => ({ haze: haze.state(), rock: rock?.state() ?? null, lock: { since: lockedSince, holdAt, at, live } }),
  };
  return (st) => held(st.scrollY);
}

let apply: ((st: LayerState) => void) | null = null;
registerRoomLayer(ROOM, {
  mount(hosts) {
    apply = start(hosts);
  },
  // (the haze follows the scroll itself, and the drawing runs on its own clock: only the rock's title is the page's)
  frame(st) {
    apply?.(st);
  },
});
