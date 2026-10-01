// The ice under the pointer (Abisko, the ice-fishing and lake-by-afternoon sub-sections). Jack, October 1, asked for cracks to grow slowly wherever the pointer rests and for a click to crack the ice black, like his photograph beside the trout.
//
// The white ground behind and between the photographs there (the gutters, the margins, the rail's ground
// beside them) is ice:
// - Dwell, not motion. While the pointer moves fast nothing happens. Resting (under DWELL_SPEED px/s for
//   DWELL_MS) on the ground, a fracture starts under it and grows for as long as the pointer stays near:
//   long, nearly straight primaries from one node, branches, hairlines, a milky white rim along the
//   cracks near the node and faint fracture planes fanning from the primaries, as in the room's ice-crack
//   photograph. The longer the dwell, the more primaries, the farther they run and the finer the
//   detail, up to a limit (REACH_TAU, REACH_MAX).
// - Moving slowly (between DWELL_SPEED and TRAIL_SPEED px/s) drags a wandering crack behind the pointer.
// - A click or a tap on the ground (never on a photograph, a link, a control or text) opens black ice: the
//   ice around the node goes dark and clear for a moment (blue-black, white fracture planes, trapped
//   bubbles), a larger fracture runs out from it, and the window frosts back over.
// - Healing. A fracture lingers (LINGER_MS) after it was last fed, then frosts over (HEAL_MS): the dark
//   line goes first, the white scar after. At most MAX_ALIVE fractures and MAX_BLACK black-ice windows at
//   once; a new one past the cap makes the oldest heal at once.
// - Restraint. Pale blue-grey on the white ground, drawn behind the page (photographs and text lie over
//   it), with a soft margin cut around every photograph and text block in the zone. Device resolution.
// - Cost. Nothing is drawn, and the canvas holds one pixel, while no fracture is alive; while one is, the
//   canvas is redrawn only on frames where something grew, healed or scrolled. Rects are read once per
//   layout (and the rail's when the photograph in view changes), never per frame.
// - Reduced motion, phones and the governor's still tier: no hover; a click or tap draws the finished
//   black-ice fracture at once, and it fades by a CSS opacity transition (no frames needed).
//
// Debug: ?ice=dwell:3 holds a fracture as three seconds of dwell would leave it; ?ice=click (or
// click:1.2, seconds since the click) holds a black-ice fracture; either takes @x,y for the node (x on the
// screen, y below the top of the lake story; default to the right of the story's title) and scrolls
// there. ?ice=trail holds a dragged crack across the same place. ?ice=off leaves the feature out.
import type { LayerState } from '../../../components/room/layers';

const DWELL_MS = 380;
const DWELL_SPEED = 28;
const TRAIL_SPEED = 240;
const NEAR_PX = 46;
const REACH_TAU = 3.4; // seconds of dwell for 63% of the full size
const REACH_MAX = 520; // px of path from the node at full size (scaled with the window)
const LINGER_MS = 5200;
const HEAL_MS = 5200;
const MAX_ALIVE = 6;
const MAX_BLACK = 2;

type RGB = [number, number, number];
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 1_000_000) / 1_000_000;
  };
}

interface Seg {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** path distance from the node at the segment's start, px (a later primary starts later) */
  d: number;
  len: number;
  /** 0 primary, 1 branch, 2 hairline */
  depth: number;
  w: number;
  /** the milky rim: strongest near the node */
  milk: number;
}
interface Plane {
  x: number;
  y: number;
  a: number;
  len: number;
  spread: number;
  side: number;
  d: number;
}
interface Fracture {
  kind: 'dwell' | 'black' | 'trail';
  x: number;
  y: number;
  segs: Seg[];
  planes: Plane[];
  /** px of path drawn now, and the size it is growing to */
  reach: number;
  target: number;
  max: number;
  /** seconds of dwell fed so far */
  energy: number;
  born: number;
  fed: number;
  /** heal progress 0..1, once started */
  heal: number;
  healFast: boolean;
  /** black ice: the window's cache, its radius, and when it opened */
  win?: HTMLCanvasElement;
  winR?: number;
  /** trail: the last point and heading, and the seed */
  tx?: number;
  ty?: number;
  ta?: number;
  r?: () => number;
  /** pinned for a debug capture: time does not pass for it */
  pinned?: number;
}

/** A fracture like the room's ice-crack photograph: 5 to 8 long, nearly straight primaries from one node. */
function grow(x: number, y: number, seed: number, max: number, black: boolean): { segs: Seg[]; planes: Plane[] } {
  const r = rng(seed);
  const segs: Seg[] = [];
  const planes: Plane[] = [];
  const n = (black ? 6 : 5) + Math.floor(r() * 3);
  const start = r() * Math.PI * 2;
  const run = (px: number, py: number, a: number, len: number, d0: number, w: number, milk: number, depth: number) => {
    let d = d0;
    let s = 0;
    while (s < len) {
      const step = depth === 0 ? 30 + r() * 52 : depth === 1 ? 12 + r() * 22 : 6 + r() * 12;
      a += (r() - 0.5) * (depth === 0 ? 0.1 : depth === 1 ? 0.28 : 0.45);
      const nx = px + Math.cos(a) * step;
      const ny = py + Math.sin(a) * step;
      segs.push({ x0: px, y0: py, x1: nx, y1: ny, d, len: step, depth, w: w * (1 - (0.55 * s) / len), milk: milk * Math.max(0, 1 - s / (len * 0.4)) });
      px = nx;
      py = ny;
      d += step;
      s += step;
      // fine hairlines feathering off the primaries and branches, short and frequent
      if (depth < 2 && r() < (depth === 0 ? 0.45 : 0.25)) {
        const side = r() < 0.5 ? -1 : 1;
        run(px, py, a + side * (0.5 + r() * 0.8), 6 + r() * 26, d + 90 + r() * 80, 0.5, 0, 2);
      }
      const p = depth === 0 ? 0.4 : depth === 1 ? 0.22 : 0;
      if (r() < p) {
        const side = r() < 0.5 ? -1 : 1;
        const bl = depth === 0 ? (len - s) * (0.2 + r() * 0.35) + 24 : 10 + r() * 34;
        run(px, py, a + side * (0.45 + r() * 0.7), bl, d + (depth === 0 ? 30 : 60), w * 0.55, milk * 0.35, depth + 1);
      }
    }
  };
  for (let i = 0; i < n; i++) {
    const a = start + (i / n) * Math.PI * 2 + (r() - 0.5) * 0.6;
    const len = max * (0.45 + r() * 0.55);
    // later primaries start later: a short dwell shows two or three, a long one all of them
    const d0 = i < 2 ? 0 : (i - 1) * max * 0.07;
    run(x, y, a, len, d0, 1, 1, 0);
    // the fracture planes seen through the ice: a pale sheet fanning off one side of the primary
    if (r() < 0.75) planes.push({ x, y, a, len: len * (0.35 + r() * 0.3), spread: 0.12 + r() * 0.22, side: r() < 0.5 ? -1 : 1, d: d0 });
  }
  segs.sort((p, q) => p.d - q.d);
  return { segs, planes };
}

/** The black-ice window: a dark, clear patch of lake ice with white fracture planes and trapped bubbles. */
function blackWindow(R: number, seed: number, dpr: number): HTMLCanvasElement {
  const r = rng(seed * 7 + 3);
  const size = Math.ceil(R * 2.3);
  const c = document.createElement('canvas');
  c.width = c.height = Math.ceil(size * dpr);
  const g = c.getContext('2d')!;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const cx = size / 2;
  const cy = size / 2;
  // an irregular outline: the radius wanders with two low harmonics
  const k1 = r() * 6.28;
  const k2 = r() * 6.28;
  const outline = (scale: number) => {
    g.beginPath();
    for (let i = 0; i <= 64; i++) {
      const t = (i / 64) * Math.PI * 2;
      const rr = R * scale * (1 + 0.16 * Math.sin(2 * t + k1) + 0.08 * Math.sin(3 * t + k2) + 0.05 * Math.sin(5 * t + k1 * 2));
      const x = cx + Math.cos(t) * rr;
      const y = cy + Math.sin(t) * rr * 0.86;
      if (i) g.lineTo(x, y);
      else g.moveTo(x, y);
    }
    g.closePath();
  };
  // the dark water seen through clear ice, feathered at its rim by stacked, shrinking fills
  g.save();
  g.filter = `blur(${Math.max(2, R * 0.09).toFixed(1)}px)`;
  for (const [s, a] of [
    [1.0, 0.32],
    [0.86, 0.38],
    [0.7, 0.42],
  ] as const) {
    outline(s);
    const grd = g.createRadialGradient(cx, cy, 0, cx, cy, R * s * 1.1);
    grd.addColorStop(0, `rgba(10,22,40,${a})`);
    grd.addColorStop(0.7, `rgba(16,32,54,${a * 0.9})`);
    grd.addColorStop(1, `rgba(30,52,78,${a * 0.5})`);
    g.fillStyle = grd;
    g.fill();
  }
  g.restore();
  // clip what follows to the window
  g.save();
  outline(0.92);
  g.clip();
  // white fracture planes: sheets fanning from the node, brightest near it
  const n = 6 + Math.floor(r() * 3);
  const a0 = r() * 6.28;
  for (let i = 0; i < n; i++) {
    const a = a0 + (i / n) * Math.PI * 2 + (r() - 0.5) * 0.5;
    const sp = 0.1 + r() * 0.2;
    const L = R * (0.8 + r() * 0.5);
    const grd = g.createRadialGradient(cx, cy, 0, cx, cy, L);
    grd.addColorStop(0, 'rgba(236,244,252,0.5)');
    grd.addColorStop(0.5, 'rgba(220,234,248,0.18)');
    grd.addColorStop(1, 'rgba(220,234,248,0)');
    g.fillStyle = grd;
    g.beginPath();
    g.moveTo(cx, cy);
    g.lineTo(cx + Math.cos(a - sp) * L, cy + Math.sin(a - sp) * L);
    g.lineTo(cx + Math.cos(a + sp) * L, cy + Math.sin(a + sp) * L);
    g.closePath();
    g.fill();
  }
  // the milky white filling of the cracks at the node, thick and tapering, as in the photograph
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (let i = 0; i < 4; i++) {
    const a = a0 + (i / 4) * Math.PI * 2 + (r() - 0.5) * 0.7;
    let x = cx;
    let y = cy;
    let w = 5 + r() * 4;
    let aa = a;
    g.strokeStyle = 'rgba(240,246,252,0.85)';
    for (let s = 0; s < R * (0.35 + r() * 0.35); s += 8) {
      aa += (r() - 0.5) * 0.3;
      const nx = x + Math.cos(aa) * 8;
      const ny = y + Math.sin(aa) * 8;
      g.lineWidth = w;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(nx, ny);
      g.stroke();
      x = nx;
      y = ny;
      w = Math.max(1, w * (0.88 + r() * 0.08));
    }
  }
  // trapped bubbles: small, white, some flattened, more towards the rim
  for (let i = 0; i < 70; i++) {
    const t = r() * 6.28;
    const rr = R * Math.sqrt(0.08 + r() * 0.92) * 0.9;
    const x = cx + Math.cos(t) * rr;
    const y = cy + Math.sin(t) * rr * 0.86;
    const b = 0.6 + r() * 1.9;
    g.fillStyle = `rgba(232,242,252,${(0.35 + r() * 0.45).toFixed(2)})`;
    g.beginPath();
    g.ellipse(x, y, b, b * (0.5 + r() * 0.5), r() * 3.14, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
  return c;
}

export interface IceDebug {
  mode: 'dwell' | 'click' | 'trail';
  /** seconds of dwell, or since the click */
  t: number;
  at: { x: number; y: number } | null;
}
export function readIceDebug(): IceDebug | null | 'off' {
  const v = new URLSearchParams(location.search).get('ice');
  if (!v) return null;
  if (v === 'off') return 'off';
  const m = /^(dwell|click|trail)(?::([\d.]+))?(?:@(-?[\d.]+),(-?[\d.]+))?$/.exec(v);
  if (!m) return null;
  return { mode: m[1] as IceDebug['mode'], t: m[2] ? Number(m[2]) : m[1] === 'dwell' ? 3 : 1.2, at: m[3] ? { x: Number(m[3]), y: Number(m[4]) } : null };
}

/**
 * Mount the ice on the fixed sky host. Returns the per-frame function and its measure (call on layout
 * changes): frame(st, dayK, still, dpr).
 */
export function mountIce(room: HTMLElement, sky: HTMLElement, lakeIds: Set<string>, debug: IceDebug | null) {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.dataset.ice = '';
  Object.assign(canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: '4' });
  canvas.width = canvas.height = 1;
  sky.appendChild(canvas);
  const ctx = canvas.getContext('2d')!;
  const mask = document.createElement('canvas');
  const mctx = mask.getContext('2d')!;

  const LINE: RGB = [78, 104, 136];
  const PLANE: RGB = [118, 146, 180];

  // --- layout, read once per layout change ---
  let zone = { top: 0, bottom: -1 };
  let cuts: { x: number; y: number; w: number; h: number; pad: number }[] = []; // document coordinates
  let railCuts: { x: number; y: number; w: number; h: number }[] = []; // viewport coordinates (the rail is pinned)
  let railRight = 0;
  let storyTop = 0;
  let storyTitle: { x: number; y: number; w: number; h: number } | null = null;
  let activeSeen: string | null | undefined;
  let W = 0;
  let H = 0;
  const measure = () => {
    const y = window.scrollY;
    const day = room.querySelector<HTMLElement>('#day');
    if (!day) return;
    const kids = [...day.children] as HTMLElement[];
    // the zone: from the first sub-section label (ice fishing) to the label of the dogs
    const labels = kids.filter((k) => k.matches('.visit__label--sub'));
    const lakeEls = [...day.querySelectorAll<HTMLElement>('[data-photo]')].filter((f) => lakeIds.has(f.dataset.photo ?? ''));
    if (!labels.length || !lakeEls.length) return;
    const first = labels[0].getBoundingClientRect();
    const dogs = labels.find((l) => /dogs/i.test(l.textContent ?? ''));
    const lastLake = lakeEls[lakeEls.length - 1].getBoundingClientRect();
    zone = { top: first.top + y - 60, bottom: (dogs ? dogs.getBoundingClientRect().top : lastLake.bottom + 80) + y - 10 };
    cuts = [];
    const pushCut = (r: DOMRect, pad: number) => {
      if (r.bottom + y < zone.top - 200 || r.top + y > zone.bottom + 200 || r.width === 0) return;
      cuts.push({ x: r.left, y: r.top + y, w: r.width, h: r.height, pad });
    };
    for (const f of day.querySelectorAll<HTMLElement>('figure[data-photo], [data-clip]')) pushCut(f.getBoundingClientRect(), 10);
    // text: the bounds of the words themselves (a range over the element), not its block, which may run the
    // full width of the column
    const range = document.createRange();
    for (const t of day.querySelectorAll<HTMLElement>('h2, h3, h4, p, li, dt, dd, summary, .day-wind')) {
      range.selectNodeContents(t);
      pushCut(range.getBoundingClientRect(), 14);
    }
    const story = day.querySelector<HTMLElement>('[id^="story-abisko-lake"], .story');
    storyTop = story ? story.getBoundingClientRect().top + y : zone.top + 400;
    const st = story?.querySelector<HTMLElement>('h3, h2');
    const sr = st?.getBoundingClientRect();
    storyTitle = sr ? { x: sr.left, y: sr.top + y, w: sr.width, h: sr.height } : null;
    measureRail();
    W = window.innerWidth;
    H = window.innerHeight;
  };
  const measureRail = () => {
    railCuts = [];
    const rail = room.querySelector<HTMLElement>('.rail');
    railRight = rail && window.innerWidth >= 960 ? rail.getBoundingClientRect().right : 0;
    if (!railRight) return;
    for (const el of room.querySelectorAll<HTMLElement>('.rail__inner > *')) {
      const r = el.getBoundingClientRect();
      if (r.height > 0 && r.width > 0 && getComputedStyle(el).opacity !== '0') railCuts.push({ x: r.left, y: r.top, w: r.width, h: r.height });
    }
  };

  // --- the pointer ---
  const NOT_GROUND = 'figure, a, button, video, img, input, label, select, textarea, summary, details, [data-clip], [data-map], [data-instrument], p, h1, h2, h3, h4, li, dt, dd, svg, [role="slider"], [data-viewer]';
  const ptr = { x: 0, y: 0, t: 0, speed: 0, on: false, ground: false, still: 0, touch: false };
  const onMove = (e: PointerEvent) => {
    if (e.pointerType === 'touch') {
      ptr.on = false;
      return;
    }
    const now = performance.now();
    const dt = Math.max(1, now - ptr.t);
    const d = Math.hypot(e.clientX - ptr.x, e.clientY - ptr.y);
    const v = (d / dt) * 1000;
    ptr.speed = ptr.on ? ptr.speed + (v - ptr.speed) * Math.min(1, dt / 90) : v;
    ptr.x = e.clientX;
    ptr.y = e.clientY;
    ptr.t = now;
    ptr.on = true;
    const t = e.target as Element | null;
    ptr.ground = !!t && !t.closest(NOT_GROUND);
  };
  window.addEventListener('pointermove', onMove, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => (ptr.on = false));
  window.addEventListener('pointerdown', (e) => (ptr.touch = e.pointerType === 'touch'), { passive: true, capture: true });

  const frs: Fracture[] = [];
  let seed = 17;
  let dirty = false;
  let sized = false;
  let lastScroll = -1;
  let lastNow = 0;
  let scale = 1;
  let dprNow = 1;
  let stillNow = false;
  let dwellAt: { x: number; y: number; since: number } | null = null;
  let trail: Fracture | null = null;

  const inZone = (docY: number, x: number) => docY >= zone.top && docY <= zone.bottom && x >= 0 && x <= W;

  const retire = () => {
    // past the caps, the oldest heals at once
    const alive = frs.filter((f) => f.heal < 1);
    const blacks = alive.filter((f) => f.kind === 'black');
    if (blacks.length > MAX_BLACK) blacks[0].healFast = true;
    const n = alive.filter((f) => !f.healFast).length;
    if (n > MAX_ALIVE) alive.find((f) => !f.healFast)!.healFast = true;
  };

  const add = (kind: Fracture['kind'], x: number, y: number, now: number): Fracture => {
    const black = kind === 'black';
    const max = REACH_MAX * scale * (black ? 1.2 : 0.75 + ((seed * 37) % 100) / 400);
    const s = seed++;
    const { segs, planes } = kind === 'trail' ? { segs: [], planes: [] } : grow(x, y, s, max, black);
    const f: Fracture = { kind, x, y, segs, planes, reach: 0, target: 0, max, energy: 0, born: now, fed: now, heal: 0, healFast: false };
    if (black) {
      f.winR = Math.round((95 + ((s * 53) % 40)) * Math.max(0.7, scale));
      f.win = blackWindow(f.winR, s, dprNow);
    }
    if (kind === 'trail') {
      f.tx = x;
      f.ty = y;
      f.ta = Math.random() * 6.28;
      f.r = rng(s * 11);
    }
    frs.push(f);
    retire();
    return f;
  };

  /** extend a dragged crack towards the pointer (document coordinates) */
  const drag = (f: Fracture, x: number, y: number, now: number) => {
    const r = f.r!;
    let guard = 0;
    while (Math.hypot(x - f.tx!, y - f.ty!) > 22 && guard++ < 20) {
      const want = Math.atan2(y - f.ty!, x - f.tx!);
      // ice keeps its heading in straight runs and turns in kinks: towards the pointer, with a wander
      let da = ((want - f.ta! + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      da = Math.max(-0.7, Math.min(0.7, da));
      f.ta! += (Math.abs(da) > 0.18 ? da : da * 0.3) + (r() - 0.5) * 0.4;
      const step = 16 + r() * 14;
      const nx = f.tx! + Math.cos(f.ta!) * step;
      const ny = f.ty! + Math.sin(f.ta!) * step;
      const d = f.reach;
      f.segs.push({ x0: f.tx!, y0: f.ty!, x1: nx, y1: ny, d, len: step, depth: 0, w: 0.85, milk: 0.35 });
      if (r() < 0.2) {
        // a short twig off the side
        const side = r() < 0.5 ? -1 : 1;
        let a = f.ta! + side * (0.6 + r() * 0.6);
        let px = nx;
        let py = ny;
        const n = 1 + Math.floor(r() * 3);
        for (let i = 0; i < n; i++) {
          a += (r() - 0.5) * 0.4;
          const L = 7 + r() * 12;
          const qx = px + Math.cos(a) * L;
          const qy = py + Math.sin(a) * L;
          f.segs.push({ x0: px, y0: py, x1: qx, y1: qy, d: d + step, len: L, depth: 2, w: 0.5, milk: 0 });
          px = qx;
          py = qy;
        }
      }
      f.tx = nx;
      f.ty = ny;
      f.reach += step;
      f.target = f.reach;
      f.max = f.reach;
      f.fed = now;
      dirty = true;
    }
  };

  // --- clicks and taps: black ice ---
  const onClick = (e: MouseEvent) => {
    if (debug) return;
    const t = e.target as Element | null;
    if (!t || t.closest(NOT_GROUND) || !t.closest('.room')) return;
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed) return;
    const docY = e.clientY + window.scrollY;
    if (zone.bottom < zone.top || !inZone(docY, e.clientX)) return;
    const now = performance.now();
    const f = add('black', e.clientX, docY, now);
    if (stillNow) {
      // finished at once, then a fade by CSS: no frames are needed under reduced motion
      for (const o of frs) if (o !== f) o.heal = 1;
      f.reach = f.target = f.max;
      f.energy = 99;
      f.pinned = 900;
      canvas.style.transition = 'none';
      canvas.style.opacity = '1';
      dirty = true;
      draw(lastSt ?? null, true);
      void canvas.offsetWidth;
      canvas.style.transition = 'opacity 6s ease 2.5s';
      canvas.style.opacity = '0';
    } else {
      f.target = f.max;
      f.energy = 4;
      dirty = true;
    }
    ping();
  };
  room.addEventListener('click', onClick);
  canvas.addEventListener('transitionend', () => {
    if (canvas.style.opacity !== '0') return;
    frs.length = 0;
    release();
  });
  /** wake the room's frame loop (a still page gets a frame on the next scroll; a live one is running) */
  let ping = () => {};
  const setPing = (fn: () => void) => (ping = fn);

  const size = (vw: number, vh: number) => {
    const w = Math.round(vw * dprNow);
    const h = Math.round(vh * dprNow);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    sized = true;
  };
  const release = () => {
    if (!sized) return;
    canvas.width = canvas.height = 1;
    mask.width = mask.height = 1;
    sized = false;
    for (const f of frs) if (f.win) f.win.width = f.win.height = 1;
  };

  // --- drawing ---
  let lastSt: LayerState | null = null;
  const draw = (st: LayerState | null, force = false) => {
    if (!st) return;
    if (!dirty && !force && st.scrollY === lastScroll) return;
    lastScroll = st.scrollY;
    dirty = false;
    const live = frs.filter((f) => f.heal < 1);
    if (!live.length) {
      release();
      return;
    }
    if (!sized || canvas.width !== Math.round(st.vw * dprNow)) size(st.vw, st.vh);
    const oy = -st.scrollY;
    ctx.setTransform(dprNow, 0, 0, dprNow, 0, 0);
    ctx.clearRect(0, 0, st.vw, st.vh);
    ctx.lineCap = 'round';
    for (const f of live) {
      const h = f.heal;
      const lineK = (1 - smooth(h * 1.7)) * dayK;
      const scarK = (1 - smooth((h - 0.15) / 0.85)) * dayK;
      // off screen: skip
      if (f.y + oy + f.max < -20 || f.y + oy - f.max > st.vh + 20) continue;
      // black ice: the window, opening fast, frosting back over
      if (f.win && f.winR) {
        const age = (f.pinned ?? st.now - f.born) / 1000;
        const open = smooth(age / 0.35);
        const frost = smooth((age - 2.2) / 4.2);
        const a = open * (1 - frost) * dayK;
        if (a > 0.004) {
          const s = (0.7 + 0.3 * open) * (f.win.width / dprNow);
          ctx.globalAlpha = a;
          ctx.drawImage(f.win, f.x - s / 2, f.y + oy - s / 2, s, s);
        }
        // the rime that comes back over it
        const rime = Math.sin(Math.PI * frost) * 0.5 * dayK;
        if (rime > 0.01) {
          ctx.globalAlpha = rime;
          const g = ctx.createRadialGradient(f.x, f.y + oy, 0, f.x, f.y + oy, f.winR * 1.05);
          g.addColorStop(0, 'rgba(255,255,255,0.9)');
          g.addColorStop(0.7, 'rgba(246,250,253,0.6)');
          g.addColorStop(1, 'rgba(246,250,253,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(f.x, f.y + oy, f.winR * 1.05, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      const reach = f.reach;
      // the fracture planes: pale sheets fanning off the primaries, as deep as the crack has run
      for (const p of f.planes) {
        const L = Math.min(p.len, reach - p.d);
        if (L <= 4) continue;
        const a0 = p.a;
        const a1 = p.a + p.side * p.spread;
        const g = ctx.createLinearGradient(p.x, p.y + oy, p.x + Math.cos(a0) * L, p.y + oy + Math.sin(a0) * L);
        const k = 0.034 * scarK;
        g.addColorStop(0, `rgba(${PLANE[0]},${PLANE[1]},${PLANE[2]},${(k * 1.2).toFixed(3)})`);
        g.addColorStop(1, `rgba(${PLANE[0]},${PLANE[1]},${PLANE[2]},0)`);
        ctx.fillStyle = g;
        // feathered: the same sheet three times, narrower each time, so its side edge has no line
        for (const f2 of [1, 0.66, 0.33]) {
          const a2 = p.a + p.side * p.spread * f2;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y + oy);
          ctx.lineTo(p.x + Math.cos(a0) * L, p.y + oy + Math.sin(a0) * L);
          ctx.lineTo(p.x + Math.cos(a2) * L * (0.95 - 0.15 * f2), p.y + oy + Math.sin(a2) * L * (0.95 - 0.15 * f2));
          ctx.closePath();
          ctx.fill();
        }
      }
      // the detail comes with the dwell: hairlines only once the fracture has been fed a while
      const hair = smooth((f.energy - 0.9) / 1.6);
      const branch = smooth((f.energy - 0.25) / 0.9);
      // the milky white rim along the cracks near the node, per segment so its width tapers smoothly
      ctx.lineJoin = 'round';
      for (const s of f.segs) {
        if (s.d >= reach) break;
        const m = f.kind === 'black' ? Math.max(s.milk, s.depth === 0 ? 0.3 : 0) : s.milk;
        if (m < 0.05 || s.depth === 2) continue;
        const k = Math.min(1, (reach - s.d) / s.len);
        ctx.beginPath();
        ctx.moveTo(s.x0, s.y0 + oy);
        ctx.lineTo(s.x0 + (s.x1 - s.x0) * k, s.y0 + oy + (s.y1 - s.y0) * k);
        ctx.strokeStyle = `rgba(255,255,255,${(0.5 * scarK).toFixed(3)})`;
        ctx.lineWidth = 3 + 9 * m;
        ctx.stroke();
        ctx.strokeStyle = `rgba(255,255,255,${(0.8 * scarK).toFixed(3)})`;
        ctx.lineWidth = 1.6 + 4.5 * m;
        ctx.stroke();
        ctx.strokeStyle = `rgba(${PLANE[0]},${PLANE[1]},${PLANE[2]},${(0.08 * m * scarK).toFixed(3)})`;
        ctx.lineWidth = 1 + 3 * m;
        ctx.stroke();
      }
      // then the lines and the hairlines, batched into a few paths by width class
      for (const pass of [1, 2]) {
        const buckets = new Map<number, Path2D>();
        for (const s of f.segs) {
          if (s.d >= reach) break;
          if (pass === 2 && s.depth !== 2) continue;
          if (pass === 1 && s.depth === 2) continue;
          const k = Math.min(1, (reach - s.d) / s.len);
          const x1 = s.x0 + (s.x1 - s.x0) * k;
          const y1 = s.y0 + (s.y1 - s.y0) * k;
          const wc = Math.round(s.w * 4);
          const key = wc * 4 + s.depth;
          let p = buckets.get(key);
          if (!p) buckets.set(key, (p = new Path2D()));
          p.moveTo(s.x0, s.y0 + oy);
          p.lineTo(x1, y1 + oy);
        }
        for (const [key, p] of buckets) {
          const wc = Math.floor(key / 4);
          const depth = key % 4;
          {
            const ak = depth === 0 ? 0.62 : depth === 1 ? 0.5 * branch : 0.36 * hair;
            if (ak <= 0.01) continue;
            ctx.strokeStyle = `rgba(${LINE[0]},${LINE[1]},${LINE[2]},${(ak * lineK).toFixed(3)})`;
            ctx.lineWidth = Math.max(0.45, depth === 2 ? 0.45 : 0.35 + wc * 0.22);
            ctx.stroke(p);
            // the white scar beside the line, offset a hair: the light side of the fracture plane
            if (depth < 2) {
              ctx.strokeStyle = `rgba(255,255,255,${(0.7 * scarK).toFixed(3)})`;
              ctx.lineWidth = 0.8;
              ctx.save();
              ctx.translate(0.7, 0.9);
              ctx.stroke(p);
              ctx.restore();
            }
          }
        }
      }
    }
    // never over a photograph or under text: a soft margin cut around each on screen, drawn at a quarter
    // of CSS resolution (a blur there is cheap) and laid on scaled up, as the frost's cut-outs are
    const q = 0.25;
    const mw = Math.ceil(st.vw * q);
    const mh = Math.ceil(st.vh * q);
    if (mask.width !== mw || mask.height !== mh) {
      mask.width = mw;
      mask.height = mh;
    }
    mctx.setTransform(1, 0, 0, 1, 0, 0);
    mctx.clearRect(0, 0, mw, mh);
    mctx.filter = 'blur(1.5px)';
    mctx.fillStyle = '#000';
    for (const c of cuts) {
      const y = c.y + oy;
      if (y + c.h < -30 || y > st.vh + 30) continue;
      mctx.fillRect((c.x - c.pad) * q, (y - c.pad) * q, (c.w + c.pad * 2) * q, (c.h + c.pad * 2) * q);
    }
    for (const c of railCuts) mctx.fillRect((c.x - 12) * q, (c.y - 12) * q, (c.w + 24) * q, (c.h + 24) * q);
    mctx.filter = 'none';
    ctx.globalCompositeOperation = 'destination-out';
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(mask, 0, 0, mw / q, mh / q);
    ctx.globalCompositeOperation = 'source-over';
  };

  // --- the frame ---
  let dayK = 1;
  let pinnedDone = false;
  const frame = (st: LayerState, k: number, still: boolean, dpr: number) => {
    lastSt = st;
    dayK = k;
    if (st.vw !== W || st.vh !== H) measure();
    if (dpr !== dprNow) {
      dprNow = dpr;
      sized = false;
      dirty = true;
    }
    scale = Math.min(1.25, Math.max(0.6, st.vw / 1440));
    if (still !== stillNow) {
      stillNow = still;
      if (!still) {
        canvas.style.transition = 'none';
        canvas.style.opacity = '1';
      }
    }
    if (st.active?.id !== activeSeen) {
      activeSeen = st.active?.id;
      measureRail();
      dirty = true;
    }
    const now = st.now;
    const dt = Math.min(0.1, Math.max(0, (now - (lastNow || now)) / 1000));
    lastNow = now;

    if (debug && !pinnedDone && zone.bottom > zone.top) {
      pinnedDone = true;
      pinDebug(st);
    }

    // the pointer: dwell feeds a fracture, slow motion drags one, fast motion does nothing
    if (!still && !debug && ptr.on && !ptr.touch) {
      // no events for a while means the pointer is resting
      const idle = now - ptr.t;
      const speed = idle > 90 ? 0 : ptr.speed;
      const docY = ptr.y + st.scrollY;
      const ok = ptr.ground && inZone(docY, ptr.x) && k > 0.5;
      if (ok && speed < DWELL_SPEED) {
        if (!dwellAt || Math.hypot(ptr.x - dwellAt.x, docY - dwellAt.y) > 8) dwellAt = { x: ptr.x, y: docY, since: now };
        if (now - dwellAt.since > DWELL_MS) {
          let f = frs.find((o) => o.kind !== 'trail' && o.heal === 0 && !o.healFast && Math.hypot(o.x - ptr.x, o.y - docY) < NEAR_PX);
          if (!f) {
            trail = null;
            f = add('dwell', ptr.x, docY, now);
          }
          f.energy += dt;
          f.target = f.max * (1 - Math.exp(-f.energy / REACH_TAU)) + Math.min(40, f.max * 0.1);
          f.fed = now;
        }
      } else if (ok && speed < TRAIL_SPEED) {
        dwellAt = null;
        if (!trail || trail.heal > 0 || trail.healFast || trail.reach > 900 * scale) trail = add('trail', ptr.x, docY, now);
        drag(trail, ptr.x, docY, now);
      } else {
        dwellAt = null;
        if (speed >= TRAIL_SPEED || !ok) trail = null;
      }
    }

    // growth and healing
    for (const f of frs) {
      if (f.pinned !== undefined) continue;
      if (f.reach < f.target) {
        // a fracture runs out fast at first and slows; black ice shoots out
        const v = (f.kind === 'black' ? 900 : 260) * scale;
        f.reach = Math.min(f.target, f.reach + Math.max(v * dt * (1 - f.reach / (f.max * 1.05)), 18 * dt));
        dirty = true;
      }
      if (f.kind === 'black' && f.energy < 4.5) {
        f.energy += dt;
        dirty = true;
      }
      if (f.kind === 'black' && now - f.born < 7000) dirty = true;
      const linger = f.healFast ? 0 : f.kind === 'black' ? LINGER_MS + 3000 : LINGER_MS;
      if (now - f.fed > linger) {
        const was = f.heal;
        f.heal = Math.min(1, f.heal + (dt * 1000) / (f.healFast ? 900 : HEAL_MS));
        if (f.heal !== was) dirty = true;
      }
    }
    for (let i = frs.length - 1; i >= 0; i--) if (frs[i].heal >= 1 && frs[i].pinned === undefined) frs.splice(i, 1);
    if (still && !frs.length) dwellAt = null;
    draw(st);
  };

  /** Whether the ice has anything to move: a fracture alive, or a pointer that may be dwelling in the zone. */
  const wants = (st: LayerState) => {
    if (frs.some((f) => f.heal < 1 && f.pinned === undefined)) return true;
    if (!ptr.on || stillNow) return false;
    const docY = ptr.y + st.scrollY;
    return docY >= zone.top && docY <= zone.bottom;
  };

  const pinDebug = (st: LayerState) => {
    if (!debug) return;
    let x: number;
    let y: number;
    if (debug.at) {
      x = debug.at.x;
      y = storyTop + debug.at.y;
    } else if (storyTitle) {
      x = Math.min(st.vw - 160, storyTitle.x + storyTitle.w + 0.3 * (st.vw - storyTitle.x - storyTitle.w));
      y = storyTitle.y + storyTitle.h / 2;
    } else {
      x = st.vw * 0.75;
      y = storyTop + 40;
    }
    window.scrollTo({ top: y - st.vh * 0.5, behavior: 'instant' as ScrollBehavior });
    const now = st.now;
    if (debug.mode === 'trail') {
      const f = add('trail', x - 260, y + 40, now);
      for (let i = 0; i <= 26; i++) drag(f, x - 260 + i * 20, y + 40 - Math.sin(i / 5) * 30, now);
      f.pinned = 0;
    } else if (debug.mode === 'click') {
      const f = add('black', x, y, now);
      const t = debug.t;
      f.pinned = t * 1000;
      f.energy = Math.min(4.5, 4 + t);
      // the run out at t seconds, as the frame loop would have it
      f.reach = Math.min(f.max, 900 * scale * t * 0.8);
      f.target = f.max;
    } else {
      const f = add('dwell', x, y, now);
      f.energy = debug.t;
      f.target = f.max * (1 - Math.exp(-f.energy / REACH_TAU)) + Math.min(40, f.max * 0.1);
      f.reach = f.target;
      f.pinned = 0;
    }
    dirty = true;
  };

  return { frame, measure, wants, setPing, canvas };
}
