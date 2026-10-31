// The rail's instrument in the room: the section through the ground (lab/_high-places-section.ts; markup in
// _RailSection.astro), for the whole page.
//
// - The part. The Hallstatt section shows unless the instrument's own place in the window is inside #meteora,
//   where Meteora's does. It changes as one piece (the lab's setPart: the old section goes, the new one draws in
//   as one line). On the way into Meteora the change falls while the rail's lines are away under the haze.
// - The dot. The room already tracks the photograph in view for the caption (LayerState.active: the hovered or
//   focused photograph, else the one in view, none in a gap). Its place and how sure it is come from the content
//   set (_RailSection.astro); a photograph with no known place there ("area only") has no dot, and neither has a gap.
// - The climb. setClimb(heightFt | null), exported here and on window as __hpSection.setClimb: the climb scene
//   calls it with the height it shows and the dot rides the track at that height, its label that number; null
//   gives the dot back to the photograph in view. Called before the instrument is mounted, it is kept.
// - Inks and fades. The instrument is not one of the blocks the grounds give an ink to (the water's list is
//   _lake.ts's). It stands between the last of the parts' lines and the caption, so it takes its ink from the
//   line above it and is as far away as the more faded of the two; while the two are in inks of different tone
//   (a change of ground is passing under it: the water's crossing, the foot of a pale part) it is away
//   altogether, and comes back in the new ink. So it leaves and returns with the rail's lines at every
//   full-screen scene, whichever module moves them. But where the afternoon's light arrives on the water under the
//   rail (October 16, 2026), the lines and the instrument's own heading, drawing and About each take an ink of
//   their own from the water under them (lab/_high-places-dawn.ts, TURN_X; data-water-turn-ink): the two inks
//   either side of it differ there and it stays, whole, its quieter labels in the ink at full strength.
//   ?railink=old: away there, as before. Its neighbours' styles are read only when something on them,
//   or on the rail, has changed. The tone of its ink is on it as data-ink-tone: in a dark ink (a pale ground) its
//   quieter labels are set in the muted ink at full strength, not thinned, so they keep 4.5:1 (_RailSection.astro).
// - About opens inline and never moves the page (the lab module holds the page's scroll).
//
// Debug: the lab's own, each of which the page then leaves alone: ?section=meteora|hallstatt pins the part,
// ?section-point=<lat>,<lon> the dot, ?section-climb=<feet>, ?section-about. window.__hpSection.state().
import { mount as mountSection, type PartKey, type SectionHandle } from '../../lab/_high-places-section';
import { registerRoomLayer, type LayerHosts, type LayerState } from '../../../components/room/layers';
import { DAWN_INK_PALE } from '../../lab/_high-places-dawn';

const ROOM = 'high-places';

let handle: SectionHandle | null = null;
let climb: number | null = null;

/** The climb scene's hook: the dot rides the track at this height in feet; null gives it back to the photograph in view. */
export function setClimb(heightFt: number | null): void {
  climb = heightFt === null || heightFt === undefined || !Number.isFinite(heightFt) ? null : heightFt;
  handle?.setClimb(climb);
}

/** 'pale' or 'dark': the tone of a CSS colour as a custom property holds it (hex, rgb(), oklch(), oklab(), color(srgb)). */
function tone(css: string): 'pale' | 'dark' {
  const s = css.trim().toLowerCase();
  let m: RegExpExecArray | null;
  let rgb: number[] | null = null;
  if ((m = /^#([0-9a-f]{3,8})$/.exec(s))) {
    const h = m[1];
    rgb = h.length <= 4 ? [0, 1, 2].map((i) => parseInt(h[i] + h[i], 16)) : [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  } else if ((m = /^rgba?\(([^)]+)\)$/.exec(s))) {
    rgb = m[1].split(/[\s,/]+/).filter(Boolean).slice(0, 3).map((v) => (v.endsWith('%') ? parseFloat(v) * 2.55 : parseFloat(v)));
  } else if ((m = /^color\(srgb\s+([^)]+)\)$/.exec(s))) {
    rgb = m[1].split(/[\s/]+/).filter(Boolean).slice(0, 3).map((v) => parseFloat(v) * 255);
  } else if ((m = /^ok(?:lch|lab)\(\s*([\d.]+)(%?)/.exec(s))) {
    return parseFloat(m[1]) / (m[2] ? 100 : 1) > 0.6 ? 'pale' : 'dark';
  }
  if (!rgb || rgb.some((v) => !Number.isFinite(v))) return 'pale';
  const lin = rgb.map((v) => {
    const x = v / 255;
    return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2] > 0.2 ? 'pale' : 'dark';
}

function start(hosts: LayerHosts): ((st: LayerState) => void) | null {
  const room = hosts.room;
  const rail = room.querySelector<HTMLElement>('.rail');
  const inner = rail?.querySelector<HTMLElement>('.rail__inner') ?? null;
  const box = rail?.querySelector<HTMLElement>('.hp-rail__section') ?? null;
  const root = box?.querySelector<HTMLElement>('[data-hps]') ?? null;
  if (!rail || !inner || !box || !root) return null;

  const q = new URLSearchParams(location.search);
  const pinPart = q.has('section');
  const pinPoint = q.has('section-point');
  const section = mountSection(root, { debug: true });
  handle = section;
  if (climb !== null && !q.has('section-climb')) section.setClimb(climb);

  let places: Record<string, [number, number, string]> = {};
  try {
    places = JSON.parse(box.querySelector('[data-hp-places]')?.textContent ?? '{}');
  } catch {
    places = {};
  }

  // --- where the instrument stands in the window while the rail is stuck: read when the rail's layout changes ---------
  let geoDirty = true;
  let stuck = false;
  let mid = 0;
  const readGeo = () => {
    geoDirty = false;
    stuck = getComputedStyle(inner).position === 'sticky';
    const r = box.getBoundingClientRect();
    mid = (r.top + r.bottom) / 2 - inner.getBoundingClientRect().top + (parseFloat(getComputedStyle(inner).top) || 0);
  };
  const relayout = () => {
    geoDirty = true;
  };
  window.addEventListener('resize', relayout, { passive: true });
  if ('ResizeObserver' in window) new ResizeObserver(relayout).observe(inner);

  // --- the inks and the fade, from the lines beside it -------------------------------------------------------------------
  const above = rail.querySelector<HTMLElement>('.hp-rail__parts li:last-child');
  const below = rail.querySelector<HTMLElement>('.rail__now');
  /** the instrument's pieces the water gives an ink of their own under the turn (_lake.ts, RAIL_PIECES) */
  const pieces = [...box.querySelectorAll<HTMLElement>('.hps__what, .hps__sec > svg, .hps__sec > svg text, .hps-about')];
  const written = new Map<string, string>();
  const put = (name: string, value: string) => {
    if (written.get(name) === value) return;
    written.set(name, value);
    if (value) box.style.setProperty(name, value);
    else box.style.removeProperty(name);
  };
  /** what the neighbours' inks and fades can depend on, as text: compared each frame, styles read only when it changes */
  const signature = () =>
    !above || !below
      ? ''
      : [rail.style.cssText, inner.style.cssText, above.style.cssText, below.style.cssText, above.dataset.waterInk, below.dataset.waterInk, above.dataset.waterTurnInk, below.dataset.waterTurnInk, pieces.map((p) => p.dataset.waterTurnInk ?? '').join(), above.dataset.hazeOn, below.dataset.hazeOn, above.className, below.className, room.dataset.ink, room.style.getPropertyValue('--ink'), room.style.getPropertyValue('--ink-muted')].join('|');
  let seen = '\u0000';
  let mirrorRaf = 0;
  const mirror = (force = false) => {
    if (!above || !below) return;
    const sig = signature();
    if (!force && sig === seen) return;
    seen = sig;
    const ca = getComputedStyle(above);
    const cb = getComputedStyle(below);
    const inkA = ca.getPropertyValue('--ink').trim();
    const inkB = cb.getPropertyValue('--ink').trim();
    const t = tone(inkA);
    // (where the turn is under the rail the inks either side differ, and the instrument has its own: it stays)
    const turn = !!(above.dataset.waterTurnInk || below.dataset.waterTurnInk || pieces.some((p) => p.dataset.waterTurnInk));
    const o = turn || t === tone(inkB) ? Math.min(Number(ca.opacity), Number(cb.opacity)) : 0;
    // (the ink changes only while it is away, or within one tone)
    if (box.dataset.inkTone !== t) box.dataset.inkTone = t;
    // (on the lake's water the pale ink only just holds whole, as the dark ink does on a pale ground: _RailSection.astro)
    const whole = turn || t === 'dark' || inkA.toLowerCase() === DAWN_INK_PALE.ink;
    if (box.hasAttribute('data-ink-whole') !== whole) box.toggleAttribute('data-ink-whole', whole);
    put('--ink', inkA);
    put('--ink-muted', ca.getPropertyValue('--ink-muted').trim());
    put('--hp-inst-o', !Number.isFinite(o) || o >= 0.999 ? '' : o <= 0.001 ? '0' : o.toFixed(3));
  };
  // changes that come between the room's frames (another module's own loop, a media query): looked at next frame
  if (above && below && 'MutationObserver' in window) {
    const mo = new MutationObserver(() => {
      if (!mirrorRaf)
        mirrorRaf = requestAnimationFrame(() => {
          mirrorRaf = 0;
          mirror();
        });
    });
    for (const el of [rail, inner, above, below]) mo.observe(el, { attributes: true });
    for (const el of pieces) mo.observe(el, { attributes: true, attributeFilter: ['data-water-turn-ink'] });
    for (const mq of ['(prefers-reduced-motion: reduce)', '(min-width: 960px)']) matchMedia(mq).addEventListener('change', () => mirror(true));
  }

  // --- the part and the dot ---------------------------------------------------------------------------------------------
  let part: PartKey = 'hallstatt';
  let shown: string | null | undefined;
  const apply = (st: LayerState) => {
    if (geoDirty) readGeo();
    mirror();
    if (!pinPart) {
      const m = st.sections.find((s) => s.id === 'meteora');
      const y = st.scrollY + mid;
      const want: PartKey = stuck && m && y >= m.top && y < m.bottom ? 'meteora' : 'hallstatt';
      if (want !== part) {
        part = want;
        section.setPart(part);
      }
    }
    if (!pinPoint) {
      const id = st.active?.id ?? null;
      if (id !== shown) {
        shown = id;
        const p = id ? places[id] : undefined;
        if (p) section.setPoint(p[0], p[1], p[2]);
        else section.setPoint(null);
      }
    }
  };

  (window as unknown as { __hpSection: Record<string, unknown> }).__hpSection = {
    setClimb,
    get handle() {
      return section;
    },
    state: () => ({ ...section.state(), climb, shown: shown ?? null, stuck, mid: Math.round(mid), ink: written.get('--ink') ?? '', o: written.get('--hp-inst-o') ?? '' }),
  };
  return apply;
}

// (the hook is there before the instrument: a height set early is kept)
(window as unknown as { __hpSection: Record<string, unknown> }).__hpSection = { setClimb };

let apply: ((st: LayerState) => void) | null = null;
registerRoomLayer(ROOM, {
  mount(hosts) {
    apply = start(hosts);
  },
  frame(st) {
    apply?.(st);
  },
});
