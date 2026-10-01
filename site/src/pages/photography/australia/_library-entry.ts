// The way into the library: a short passage (70vh, the gap between the opener and the reading room) where the
// light falls the way eyes adjust walking indoors in the evening: the opener's sand, through warm amber, to the
// reading room's deep blue-black. The ground is one fixed layer over the whole screen (rail included), its colour a
// pure function of the scroll (the middle of the screen crossing the gap, as the room's own ground is computed),
// so it eases the same way down and up. It falls steeply through the middle lightnesses, and the room's inks switch
// once there (the gap's data-swap), so no text is ever mid-grey on mid-grey.
//
// As it darkens a loose field of the library's green lamps comes on in the dark (drawn as the plan draws them:
// emerald points with a soft glow, a white-green core) along a few desk lines receding toward the first
// photograph, with an amber glint of desk light under some; one quiet line: the evening before, ten stops darker.
// Reduced motion and phones: the gradient, and the lamps still. The canvas draws only while the gap is on screen.
//
// Debug: ?entry=0.6 pins the passage's progress (0..1).
import type { LayerState } from '../../../components/room/layers';

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const sm = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};

// OKLCH stops (l, c, h) along the passage's progress
// The first half stays near the sand (the opener's living ground lies over its own section, page-anchored, until the
// room's ground turns, so the two must not part); at the turn the light falls steeply through the middle (the room's
// inks switch there, data-swap) into amber dusk, deep brown, and the reading room's blue-black.
const STOPS: [number, number, number, number][] = [
  [0.0, 0.935, 0.022, 73], // the opener's sand (the room's day ground)
  [0.25, 0.91, 0.035, 72],
  [0.42, 0.875, 0.05, 68],
  [0.465, 0.83, 0.07, 62],
  [0.51, 0.52, 0.1, 52], // the steep fall, where the inks switch
  [0.6, 0.36, 0.085, 46], // amber dusk
  [0.72, 0.22, 0.05, 40], // deep amber-brown
  [0.86, 0.13, 0.02, 255], // the floor's blue-black
  [1.0, 0.085, 0.008, 260], // the reading room's black
];
export const ENTRY_SWAP = 0.47;

function oklchToRgb(l: number, c: number, h: number): [number, number, number] {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const l_ = l + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = l - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = l - 0.0894841775 * a - 1.291485548 * b;
  const L = l_ ** 3;
  const M = m_ ** 3;
  const S = s_ ** 3;
  const r = 4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S;
  const g = -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S;
  const bl = -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S;
  const enc = (x: number) => Math.round(255 * clamp01(x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055));
  return [enc(r), enc(g), enc(bl)];
}
/** The passage's ground at progress p, mixed in OKLab. */
export function entryColour(p: number): [number, number, number] {
  const q = clamp01(p);
  let i = 0;
  while (i < STOPS.length - 2 && q > STOPS[i + 1][0]) i++;
  const [p0, l0, c0, h0] = STOPS[i];
  const [p1, l1, c1, h1] = STOPS[i + 1];
  const t = sm((q - p0) / (p1 - p0));
  const a0 = c0 * Math.cos((h0 * Math.PI) / 180);
  const b0 = c0 * Math.sin((h0 * Math.PI) / 180);
  const a1 = c1 * Math.cos((h1 * Math.PI) / 180);
  const b1 = c1 * Math.sin((h1 * Math.PI) / 180);
  const a = a0 + (a1 - a0) * t;
  const b = b0 + (b1 - b0) * t;
  const l = l0 + (l1 - l0) * t;
  const c = Math.hypot(a, b);
  const h = (Math.atan2(b, a) * 180) / Math.PI;
  return oklchToRgb(l, c, h);
}

// the passage's progress, for the rail's meter (null when the passage is not on screen)
let progress: number | null = null;
export const entryProgress = () => progress;

interface FieldLamp {
  x: number; // 0..1 across the canvas
  y: number; // 0..1 down
  s: number; // size, css px
  at: number; // the progress at which it comes on
  jit: number;
  glint: number; // 0 none, else the amber glint's length, css px
  level: number;
  on: boolean;
  t0: number;
}

function warmUp(t: number, j: number): number {
  if (t <= 0) return 0;
  const k = [0, 0.03, 0.065, 0.11, 0.16, 0.24].map((x) => x * (0.85 + 0.3 * j));
  const v = [0, 0.75, 0.12 + 0.1 * j, 0.9, 0.5 + 0.15 * j, 1];
  if (t >= k[5]) return 1;
  for (let i = 1; i < 6; i++) if (t < k[i]) return v[i - 1] + ((v[i] - v[i - 1]) * (t - k[i - 1])) / (k[i] - k[i - 1]);
  return 1;
}

export function mountEntry(host: HTMLElement, sky: HTMLElement | null, opts: { still: boolean; debug: string | null }) {
  const gap = host.closest<HTMLElement>('.ground-gap');
  if (!gap) return null;
  gap.dataset.swap = String(ENTRY_SWAP);
  const pinned = opts.debug !== null && /^[\d.]+$/.test(opts.debug) ? Number(opts.debug) : null;

  // the ground: fixed, over the whole screen, behind everything
  const ground = document.createElement('div');
  ground.className = 'au-entryground';
  ground.setAttribute('aria-hidden', 'true');
  Object.assign(ground.style, { position: 'absolute', inset: '0', pointerEvents: 'none', opacity: '0' });
  sky?.appendChild(ground);

  // the lamps: a canvas over the gap
  const wrap = host.querySelector<HTMLElement>('[data-entry-canvas]') ?? host;
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  Object.assign(canvas.style, { position: 'absolute', left: '0', top: '0', display: 'block', pointerEvents: 'none' });
  wrap.appendChild(canvas);
  const ctx = canvas.getContext('2d')!;
  const line = host.querySelector<HTMLElement>('[data-entry-line]');

  // A loose field along five desk lines receding toward a point low in the passage (the first photograph is below):
  // pairs of shades, nearer ones larger; most come on as it darkens, a few last.
  let s = 7;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0), s / 4294967296);
  const lamps: FieldLamp[] = [];
  const vpx = 0.52;
  const vpy = 1.08;
  for (let r = 0; r < 5; r++) {
    const x0 = [-0.05, 0.16, 0.42, 0.7, 1.02][r] + (rnd() - 0.5) * 0.06;
    const y0 = 0.28 + rnd() * 0.06;
    for (let k = 0; k < 6; k++) {
      if (rnd() < 0.22) continue;
      const u = (k + 0.4 + rnd() * 0.3) / 7.2; // along the line toward the vanishing point
      const x = x0 + (vpx - x0) * u;
      const y = y0 + (vpy - y0) * u;
      if (y > 0.97) continue;
      const near = 1 - u;
      const size = 1.6 + 3.2 * near;
      const at = 0.42 + 0.42 * clamp01((y - 0.25) / 0.7) * 0.4 + rnd() * 0.32;
      for (const side of [-1, 1]) {
        if (rnd() < 0.15) continue;
        lamps.push({ x: x + side * 0.006 * (0.5 + near), y, s: size, at: at + rnd() * 0.05, jit: rnd(), glint: rnd() < 0.55 ? 8 + 26 * near : 0, level: 0, on: false, t0: 0 });
      }
    }
  }

  let cssW = 0;
  let cssH = 0;
  let dpr = 1;
  let docTop = 0;
  const layout = () => {
    const r = host.getBoundingClientRect();
    cssW = r.width;
    cssH = r.height;
    docTop = r.top + window.scrollY;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    canvas.style.width = `${cssW}px`;
    canvas.style.height = `${cssH}px`;
    dirty = true;
  };
  let dirty = true;
  layout();
  new ResizeObserver(layout).observe(host);

  const draw = (t: number) => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    ctx.globalCompositeOperation = 'lighter';
    for (const l of lamps) {
      if (l.level <= 0.003) continue;
      const x = l.x * cssW;
      const y = l.y * cssH;
      const L = l.level;
      if (l.glint) {
        // the desk light under the shade: a short amber streak, soft at its ends
        const g = ctx.createLinearGradient(x - l.glint, 0, x + l.glint, 0);
        g.addColorStop(0, 'rgba(228,115,39,0)');
        g.addColorStop(0.5, `rgba(240,140,60,${0.42 * L})`);
        g.addColorStop(1, 'rgba(228,115,39,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - l.glint, y + l.s * 0.9, l.glint * 2, Math.max(1, l.s * 0.45));
      }
      // the glow, then the glass, then its white-green core
      const R = l.s * 5;
      const gl = ctx.createRadialGradient(x, y, 0, x, y, R);
      gl.addColorStop(0, `rgba(60,220,120,${0.32 * L})`);
      gl.addColorStop(0.35, `rgba(41,201,105,${0.1 * L})`);
      gl.addColorStop(1, 'rgba(41,201,105,0)');
      ctx.fillStyle = gl;
      ctx.fillRect(x - R, y - R, 2 * R, 2 * R);
      ctx.fillStyle = `rgba(41,201,105,${0.9 * L})`;
      ctx.beginPath();
      ctx.arc(x, y, l.s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(200,255,220,${0.75 * L})`;
      ctx.beginPath();
      ctx.arc(x, y - l.s * 0.15, l.s * 0.38, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    dirty = false;
  };

  let lastCss = '';
  let lastOp = '';
  let busy = false;
  let lastT = performance.now() / 1000;
  return {
    frame(st: LayerState) {
      const t = st.now / 1000;
      const dt = Math.min(0.1, Math.max(0, t - lastT));
      lastT = t;
      // read live: the photographs above load late and move it
      const hr = host.getBoundingClientRect();
      const gapTop = hr.top;
      if (Math.abs(hr.height - cssH) > 0.5 || Math.abs(hr.width - cssW) > 0.5) layout();
      void docTop;
      const p = pinned ?? (st.vh / 2 - gapTop) / cssH;
      const onScreen = gapTop < st.vh && gapTop + cssH > 0;
      progress = p > -0.02 && p < 1.02 ? clamp01(p) : null;
      (window as unknown as { __entryP?: number }).__entryP = p;
      // the ground: opaque across the passage; under the reading room's own black just after it
      const op = p <= 0 ? 0 : p <= 1 ? 1 : 1 - sm((p - 1) / 0.35);
      const opS = op.toFixed(3);
      if (opS !== lastOp) ground.style.opacity = lastOp = opS;
      if (op > 0) {
        const [r, g, b] = entryColour(p);
        const css = `rgb(${r} ${g} ${b})`;
        if (css !== lastCss) ground.style.background = lastCss = css;
      }
      // the line, set where it is dark: it comes up as the dark arrives
      if (line) line.style.opacity = (sm((p - 0.55) / 0.15) * (1 - sm((p - 1.05) / 0.2))).toFixed(3);
      busy = false;
      if (!onScreen && !dirty) return;
      const still = opts.still || st.reducedMotion;
      for (const l of lamps) {
        let want: number;
        if (still) want = 1;
        else want = p >= l.at ? 1 : 0;
        if (want && !l.on) {
          l.on = true;
          l.t0 = t;
        } else if (!want && l.on) l.on = false;
        let v: number;
        if (still) v = 1;
        else if (l.on) v = warmUp(t - l.t0, l.jit);
        else v = Math.max(0, l.level - dt * 2.5);
        if (Math.abs(v - l.level) > 0.002) {
          dirty = true;
          if (!still) busy = true;
        }
        l.level = v;
      }
      if (dirty && onScreen) draw(t);
    },
    wants() {
      return busy;
    },
  };
}
