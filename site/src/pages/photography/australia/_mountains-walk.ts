// The rail's walk down (_Profile.astro) and the shoes on its steps, driven by _mountains.ts.
//
// The profile shows only while the mountains are on screen (after the fog has turned the ground), and draws its line
// once, the first time. The dot sits on the walk for the photograph in view when its place is known; for the others
// the note under the profile says they are placed by area only.
//
// The shoes are drawn in the room's ink and wash (the hand of Abisko's sled team, here in pale ink on the dark rail): a
// pair of wet trail shoes, one standing on the tread, its partner tipped over against it, laces loose. Left alone they
// sit still. On hover or focus a loose lace swings and settles, a drip gathers at the toe and falls onto the step, and
// Jack's line appears under the profile. Reduced motion: the drawing, still; the line still appears.
//
// Debug: ?shoes=poke repeats the hover every four seconds.
import type { LayerState } from '../../../components/room/layers';

type Pt = [number, number];
const TAU = Math.PI * 2;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
function hash(n: number) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** A smooth closed path through points (Catmull-Rom as Béziers). */
function smoothPath(pts: Pt[], closed = true): Path2D {
  const p = new Path2D();
  const n = pts.length;
  const at = (i: number): Pt => (closed ? pts[((i % n) + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]);
  const T = 1 / 6;
  p.moveTo(pts[0][0], pts[0][1]);
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    p.bezierCurveTo(p1[0] + (p2[0] - p0[0]) * T, p1[1] + (p2[1] - p0[1]) * T, p2[0] - (p3[0] - p1[0]) * T, p2[1] - (p3[1] - p1[1]) * T, p2[0], p2[1]);
  }
  if (closed) p.closePath();
  return p;
}

/** An ink line: drawn twice with a small tremor and a tapered weight, so it reads as a brush, not a vector stroke. */
function inkLine(g: CanvasRenderingContext2D, pts: Pt[], w: number, seed: number, alpha = 0.92, closed = false) {
  for (let pass = 0; pass < 2; pass++) {
    const q = pts.map(([x, y], i): Pt => [x + (hash(seed + i * 3.1 + pass * 17) - 0.5) * 0.35, y + (hash(seed + i * 7.3 + pass * 11) - 0.5) * 0.35]);
    g.lineWidth = w * (pass ? 0.55 : 1);
    g.strokeStyle = `rgba(232,228,218,${(alpha * (pass ? 0.9 : 0.55)).toFixed(3)})`;
    g.stroke(smoothPath(q, closed));
  }
}

interface ShoeOpts {
  x: number;
  y: number;
  rot: number;
  s: number;
  far: number;
  lace: number;
  seed: number;
}

/** One trail shoe in profile, toe to the right, sole on y = 0, about 24 units long, before transform. */
function shoe(g: CanvasRenderingContext2D, o: ShoeOpts) {
  g.save();
  g.translate(o.x, o.y);
  g.rotate(o.rot);
  g.scale(o.s, o.s);
  const out: Pt[] = [
    [0.6, -0.4],
    [-0.2, -2.6],
    [0.4, -6.4],
    [1.6, -9.6],
    [3.6, -10.6],
    [6.2, -9.6],
    [8.6, -10.8],
    [10.4, -10.2],
    [14.6, -7.2],
    [19.4, -5.0],
    [22.6, -3.6],
    [24.2, -1.8],
    [23.6, -0.2],
    [12, 0.3],
  ];
  const body = smoothPath(out);
  // wash: wet, darker low and at the heel; a cool grey-blue
  const grd = g.createLinearGradient(0, -11, 0, 0.5);
  grd.addColorStop(0, `rgba(150,168,190,${(0.34 * (1 - o.far * 0.4)).toFixed(3)})`);
  grd.addColorStop(0.6, `rgba(120,138,160,${(0.42 * (1 - o.far * 0.4)).toFixed(3)})`);
  grd.addColorStop(1, `rgba(88,100,118,${(0.6 * (1 - o.far * 0.4)).toFixed(3)})`);
  g.fillStyle = grd;
  g.fill(body);
  // the sole: a thick band with lugs
  g.fillStyle = `rgba(214,210,200,${(0.5 * (1 - o.far * 0.5)).toFixed(3)})`;
  const sole = smoothPath([
    [0.2, -1.6],
    [12, -1.2],
    [23.2, -1.7],
    [24.2, -0.6],
    [23, 0.6],
    [12, 0.9],
    [0.8, 0.6],
  ]);
  g.fill(sole);
  for (let i = 0; i < 8; i++) {
    g.fillStyle = `rgba(230,226,216,${(0.45 * (1 - o.far * 0.5)).toFixed(3)})`;
    g.fillRect(1.6 + i * 2.8, 0.6, 1.3, 0.7);
  }
  // the contour, heavier underneath
  g.lineCap = 'round';
  g.lineJoin = 'round';
  inkLine(g, out, 0.62, o.seed, 0.9 * (1 - o.far * 0.35), true);
  // the collar's opening and the heel tab
  inkLine(g, [[1.8, -9.4], [4.2, -8.0], [7.2, -8.6], [9.4, -10.0]], 0.6, o.seed + 3, 0.7);
  inkLine(g, [[0.9, -9.8], [1.5, -11.4], [2.6, -10.8]], 0.55, o.seed + 4, 0.7);
  // the toe cap and the midsole line
  inkLine(g, [[18.6, -4.8], [20.4, -2.6], [23.6, -1.6]], 0.5, o.seed + 5, 0.55);
  inkLine(g, [[0.6, -1.7], [12, -1.25], [23.4, -1.8]], 0.45, o.seed + 6, 0.5);
  // laces: crossings down the vamp, and one loose end that hangs over the side and swings
  for (let i = 0; i < 4; i++) {
    const a = 0.12 + i * 0.18;
    const x0 = 9 + a * 8;
    const y0 = -9.6 + a * 4.8;
    inkLine(g, [[x0 - 0.6, y0 - 0.4], [x0 + 1.4, y0 + 0.9]], 0.4, o.seed + 9 + i, 0.75);
    inkLine(g, [[x0 + 1.2, y0 - 0.6], [x0 - 0.2, y0 + 1.0]], 0.4, o.seed + 13 + i, 0.6);
  }
  const lx = 10.2;
  const ly = -9.8;
  const sw = o.lace;
  inkLine(g, [[lx, ly], [lx - 1.2 + sw * 0.6, ly + 2.6], [lx - 1.6 + sw * 1.6, ly + 5.4], [lx - 1.0 + sw * 2.6, ly + 7.6]], 0.42, o.seed + 21, 0.8, false);
  inkLine(g, [[lx + 0.4, ly], [lx + 1.6 + sw * 0.4, ly + 1.8], [lx + 2.2 + sw * 1.1, ly + 4.2]], 0.38, o.seed + 23, 0.65, false);
  // grit on the sole's edge
  for (let i = 0; i < 7; i++) {
    const t = hash(o.seed * 3 + i);
    g.fillStyle = `rgba(20,26,30,${(0.45 * (1 - o.far * 0.5)).toFixed(3)})`;
    g.beginPath();
    g.arc(1.5 + t * 21, 0.1 + hash(o.seed + i * 2) * 0.5, 0.18 + hash(i + o.seed) * 0.22, 0, TAU);
    g.fill();
  }
  g.restore();
}

export function mountWalk(room: HTMLElement) {
  const fig = room.querySelector<HTMLElement>('[data-walk]');
  if (!fig) return null;
  const dot = fig.querySelector<SVGGElement>('[data-walk-dot]');
  const note = fig.querySelector<HTMLElement>('[data-walk-note]');
  const btn = fig.querySelector<HTMLButtonElement>('[data-walk-shoes]');
  const canvas = fig.querySelector<HTMLCanvasElement>('[data-walk-shoes-canvas]');
  const story = fig.querySelector<HTMLElement>('[data-walk-story]');
  const known = JSON.parse(fig.dataset.known ?? '{}') as Record<string, { x: number; y: number }>;
  const mountainIds = new Set<string>(
    [...room.querySelectorAll<HTMLElement>('#mountains figure[data-photo]')].map((f) => f.dataset.photo ?? ''),
  );
  const poke = new URLSearchParams(location.search).get('shoes') === 'poke';
  let shown = false;
  let lastNote = '';
  let hoverAt = -1e9;
  let hovering = false;
  let hideTimer = 0;
  let lastDraw = '';
  const g = canvas?.getContext('2d') ?? null;
  const CW = 46;
  const CH = 30;
  const dpr = Math.min(3, (window.devicePixelRatio || 1) * 1.5);
  if (canvas) {
    canvas.width = CW * dpr;
    canvas.height = CH * dpr;
  }
  const draw = (now: number, still: boolean, gg: CanvasRenderingContext2D | null = g, sc = dpr, force = false) => {
    if (!gg) return;
    const g = gg;
    const t = (now - hoverAt) / 1000;
    // the lace: a damped swing after a touch; the drip: gathers, falls, splashes
    const swing = still ? 0 : Math.exp(-t * 1.6) * Math.sin(t * 7.5) * (t >= 0 ? 1 : 0);
    const drip = still || t < 0 || t > 2.6 ? -1 : t;
    const key = `${swing.toFixed(3)}|${drip.toFixed(2)}`;
    if (key === lastDraw && !force) return;
    if (!force) lastDraw = key;
    g.setTransform(sc, 0, 0, sc, 0, 0);
    g.clearRect(0, 0, CW, CH);
    // the rock by the steps they were left on: a low slab in wash, its top catching the light
    const rock = smoothPath([
      [1, 29.6],
      [2.2, 26.6],
      [8, 25.4],
      [22, 25.0],
      [36, 25.6],
      [42.5, 27.2],
      [44, 29.6],
    ]);
    const rg = g.createLinearGradient(0, 25, 0, 30);
    rg.addColorStop(0, 'rgba(120,136,150,0.42)');
    rg.addColorStop(1, 'rgba(60,72,84,0.12)');
    g.fillStyle = rg;
    g.fill(rock);
    inkLine(g, [[1.2, 29.2], [2.4, 26.6], [8, 25.4], [22, 25.0], [36, 25.6], [42.4, 27.2], [43.8, 29.4]], 0.5, 31, 0.6);
    // the partner, tipped forward onto its toe against the near one, heel in the air
    shoe(g, { x: 15.5, y: 17.6, rot: 0.42, s: 0.74, far: 0.5, lace: swing * 0.3 + 0.5, seed: 7 });
    shoe(g, { x: 6, y: 25.1, rot: 0.0, s: 0.8, far: 0, lace: swing, seed: 3 });
    // a darker wet patch on the stone under them
    g.fillStyle = 'rgba(8,12,16,0.32)';
    g.beginPath();
    g.ellipse(18, 25.6, 12, 0.9, 0, 0, TAU);
    g.fill();
    if (drip >= 0) {
      // at the toe of the near shoe: about (24.6, 25.4)
      const tx = 6 + 23.8 * 0.8;
      const ty = 25.1 - 1.6 * 0.8;
      g.fillStyle = 'rgba(200,214,230,0.85)';
      if (drip < 1.1) {
        const r = 0.45 + 0.6 * smooth(drip / 1.1);
        g.beginPath();
        g.ellipse(tx, ty + r, r * 0.85, r, 0, 0, TAU);
        g.fill();
      } else if (drip < 1.35) {
        const k = (drip - 1.1) / 0.25;
        g.beginPath();
        g.ellipse(tx, ty + 0.9 + k * k * 2.6, 0.55, 0.8, 0, 0, TAU);
        g.fill();
      } else {
        const k = smooth((drip - 1.35) / 1.2);
        g.strokeStyle = `rgba(200,214,230,${(0.7 * (1 - k)).toFixed(3)})`;
        g.lineWidth = 0.4;
        g.beginPath();
        g.ellipse(tx, ty + 3.6, 0.6 + k * 2.6, 0.25 + k * 0.5, 0, 0, TAU);
        g.stroke();
      }
    }
  };
  const showStory = (on: boolean) => {
    if (!story) return;
    window.clearTimeout(hideTimer);
    if (on) story.hidden = false;
    else hideTimer = window.setTimeout(() => (story.hidden = true), 900);
  };
  const touch = () => {
    hoverAt = performance.now();
    showStory(true);
  };
  if (btn) {
    btn.addEventListener('pointerenter', () => {
      hovering = true;
      touch();
    });
    btn.addEventListener('pointerleave', () => {
      hovering = false;
      showStory(false);
    });
    btn.addEventListener('focus', touch);
    btn.addEventListener('blur', () => showStory(false));
    btn.addEventListener('click', touch);
  }
  if (poke) window.setInterval(touch, 4000);
  draw(0, true);
  // debug: a large drawing of the shoes, for judging the hand (window.__shoes(12, ms after a touch))
  (window as unknown as { __shoes: unknown }).__shoes = (sc = 12, after = -1) => {
    const c = document.createElement('canvas');
    c.width = CW * sc;
    c.height = CH * sc;
    const x = c.getContext('2d')!;
    x.fillStyle = '#0d1822';
    x.fillRect(0, 0, c.width, c.height);
    const keep = hoverAt;
    if (after >= 0) hoverAt = performance.now() - after;
    draw(performance.now(), after < 0, x, sc, true);
    hoverAt = keep;
    return c.toDataURL('image/png');
  };

  return {
    wants: () => shown && performance.now() - hoverAt < 3000,
    frame(st: LayerState, dark: boolean) {
      const m = st.sections.find((s) => s.id === 'mountains');
      const col = st.sections.find((s) => s.id === 'colophon');
      const inView = !!m && dark && st.scrollY + st.vh > m.top + st.vh * 0.2 && st.scrollY < (col ? col.top : m.bottom) - st.vh * 0.3;
      if (inView !== shown) {
        shown = inView;
        fig.hidden = !inView;
        if (inView && fig.dataset.drawn === undefined) requestAnimationFrame(() => requestAnimationFrame(() => (fig.dataset.drawn = '')));
      }
      if (!shown) return;
      const id = st.active?.id ?? '';
      const k = known[id];
      if (dot) {
        if (k) {
          dot.setAttribute('transform', `translate(${k.x.toFixed(1)} ${k.y.toFixed(1)})`);
          dot.style.opacity = '1';
        } else dot.style.opacity = '0';
      }
      const txt = k
        ? 'The photograph in view: here, by its own GPS.'
        : mountainIds.has(id)
          ? 'The photograph in view: Blue Mountains, area only, so no place on the walk.'
          : ' ';
      if (note && txt !== lastNote) {
        note.textContent = txt;
        lastNote = txt;
      }
      draw(st.now, st.reducedMotion);
      void hovering;
    },
  };
}
