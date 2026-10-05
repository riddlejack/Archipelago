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
//    - The foot. The haze ends at the top of the drawn rock's band and goes out, unevenly, over the FOOT_FADE of
//      a screen above it (`hazeTo`, `fadeBottom`): the drawing and everything to the foot of #meteora stand on
//      the pale field alone, whose colour there is on the room as --haze-foot.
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
/** the haze goes out over this share of a window above the drawn rock */
const FOOT_FADE = 0.5;
/** the passage's dark begins this far above the water's foot, px: above the 110 px the water goes out over
 *  (_lake.ts, FOOT_FADE) and its own way in (80 px), so its top is under water that is whole */
const DARK_UNDER = 220;
/** the afternoon's sky about where the haze's first bands cross it (the middle of the pane at 18:46, _night.ts) */
const UNDER_SKY: RGB = [140, 186, 240];
/** the rail's lines the haze passes behind; the room's title comes back with the passage's own */
const PINNED = '.rail__title, .hp-rail__places, .hp-rail__parts li, .rail__now';
const KEEP = '.rail__title';

/** February's water at rest: the hue of the boat frame's and the dusk ferry frame's water, as the water module
 *  takes it (lightness 0.19, chroma 0.03). */
export function lakeDark(): RGB {
  const photos = water.photos as unknown as Record<string, { mid: number[] } | undefined>;
  let a = 0;
  let b = 0;
  for (const id of ['hallstatt-feb-20250224-004', 'hallstatt-feb-20250224-005']) {
    const m = photos[id]?.mid;
    if (!m) continue;
    a += m[1] * Math.cos((m[2] * Math.PI) / 180);
    b += m[1] * Math.sin((m[2] * Math.PI) / 180);
  }
  const hue = a || b ? ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360 : 211;
  return lchToRgb([0.19, 0.03, hue]);
}

function start(hosts: LayerHosts): ((st: LayerState) => void) | null {
  const room = hosts.room;
  const section = room.querySelector<HTMLElement>('#meteora');
  const gap = section?.querySelector<HTMLElement>('[data-haze-gap]');
  // the opening photograph: the first of the part's own
  const opener = section?.querySelector<HTMLElement>(':scope > figure[data-photo]');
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
    ground: opener,
    groundTo: section,
    hazeTo: rockSlot ?? undefined,
    fadeBottom: (vh) => FOOT_FADE * vh,
    feedGovernor: true,
    // one heavy canvas at a time: the pen waits while the haze draws
    onActive: (on) => rock?.pause(on),
    // the passage's title, held: the room's one card (_held.ts)
    titleHeld: heldTitle,
  });
  if (rockEl) {
    rock = mountRock(rockEl, {
      paused: haze.active(),
      // strokes laid at once: the haze stands for those few frames
      onLaying: (on) => haze.hold(on),
    });
  }
  // the pale ground is there: Meteora's type takes the dark inks (_MeteoraMist.astro)
  room.dataset.hpMeteora = '';

  // --- the rock's title, flung past -------------------------------------------------------------------------------
  // Its places are read when the layout changes, never on scroll: the band's top and foot on the page, and where
  // the title and its heading stand in the pinned stage.
  const band = rockEl;
  const stage = band?.querySelector<HTMLElement>('[data-rock-stage]') ?? null;
  const title = band?.querySelector<HTMLElement>('[data-rock-title]') ?? null;
  const wide = matchMedia('(min-width: 960px)');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let dirty = true;
  let live = false;
  let bandTop = 0;
  let bandFoot = 0;
  let stageH = 0;
  let titleTop = 0; // in the stage
  let head = [0, 0]; // its heading's top and foot, in the stage
  let armed = true;
  let until = -1;
  let raf = 0;
  const flag = (el: HTMLElement, name: string, on: boolean) => {
    if (el.hasAttribute(name) !== on) el.toggleAttribute(name, on);
  };
  // (the room's one card, _held.ts: told to let go, its hold is over now and it goes by its own fade)
  const gate = heldTitle(() => {
    until = Math.min(until, performance.now());
    if (!raf) raf = requestAnimationFrame(tick);
  });
  const read = () => {
    dirty = false;
    live = !!band && !!stage && !!title && wide.matches && !reduce.matches;
    if (!band || !stage || !title || !rockSlot) return;
    if (!live) {
      flag(title, 'data-held', false);
      flag(rockSlot, 'data-lift', false);
      title.style.removeProperty('--hp-rock-o');
      gate.drop();
      gate.here(false);
      return;
    }
    // (its own place: not where it is held)
    const was = title.hasAttribute('data-held');
    if (was) title.removeAttribute('data-held');
    const y = window.scrollY;
    const b = band.getBoundingClientRect();
    const s = stage.getBoundingClientRect();
    const t = title.getBoundingClientRect();
    const h = (title.querySelector('h2') ?? title).getBoundingClientRect();
    if (was) title.setAttribute('data-held', '');
    bandTop = b.top + y;
    bandFoot = b.bottom + y;
    stageH = s.height;
    titleTop = t.top - s.top;
    head = [h.top - s.top, h.bottom - s.top];
  };
  const tick = () => {
    raf = 0;
    held(window.scrollY, performance.now());
  };
  const held = (y: number, now: number) => {
    if (dirty) read();
    if (!live || !title || !rockSlot) return;
    const vh = window.innerHeight;
    // the drawing at least as far along as the scroll over the last of its band
    if (bandFoot > bandTop) rock?.floor((y - (bandFoot - stageH - (FLOOR_SPAN + FLOOR_END) * vh)) / (FLOOR_SPAN * vh));
    // the stage's top in the window: coming up with the band, pinned, then leaving with the band's foot
    const top = y < bandTop ? bandTop - y : Math.min(0, bandFoot - stageH - y);
    // (its heading whole in the window, on its stage)
    const whole = top + head[0] >= 0 && top + head[1] <= vh;
    if (y + vh < bandTop) armed = true;
    else if (armed && whole) {
      armed = false;
      until = now + HOLD_MS;
    }
    const timed = !armed && now < until + FADE_MS;
    // held: its own place has gone up past where a held title stands, and the room's one card is its own
    const wants = timed && top + titleTop < HELD_TOP;
    const k = wants ? gate.take() : 0;
    if (!wants) gate.drop();
    const on = k > 0;
    flag(title, 'data-held', on);
    flag(rockSlot, 'data-lift', on);
    // (up in its own place where a card stands: on its stage, in the top of the window)
    gate.here(!on && whole && top + head[0] < HELD_ZONE * vh);
    const o = on ? (now >= until ? Math.max(0, 1 - (now - until) / FADE_MS) : 1) * k : 1;
    if (o >= 0.999) title.style.removeProperty('--hp-rock-o');
    else title.style.setProperty('--hp-rock-o', o.toFixed(3));
    if (timed && !raf) raf = requestAnimationFrame(tick);
  };
  const relayout = () => {
    dirty = true;
    if (!raf) raf = requestAnimationFrame(tick);
  };
  // the hold while the rock draws (see LOCK). Places are the ones read at layout; nothing is measured here.
  let lockedSince = 0;
  let holdAt = 0;
  window.addEventListener(
    'wheel',
    (e) => {
      if (!live || dirty || !rock || e.deltaY <= 0 || e.ctrlKey || rock.done() || !rock.ready()) return;
      const y = window.scrollY;
      const vh = window.innerHeight;
      const at = bandTop + LOCK * vh;
      const pinEnd = bandFoot - stageH;
      if (y >= pinEnd || y + e.deltaY <= at) return;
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
    state: () => ({ haze: haze.state(), rock: rock?.state() ?? null, lock: { since: lockedSince, at: holdAt, bandTop, pinEnd: bandFoot - stageH }, title: { live, armed, holding: performance.now() < until, held: !!title?.hasAttribute('data-held') } }),
  };
  return (st) => held(st.scrollY, st.now);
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
