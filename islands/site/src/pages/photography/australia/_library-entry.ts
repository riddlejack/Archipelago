// The way into the library: the passage (the 70vh gap between the opener and the reading room) where the light falls
// the way eyes adjust walking indoors in the evening, from the sand to black. Its ground is _library-ground.ts (painted
// from _library-dusk.ts, the one place its colours, its progress and its timings come from); this file sets where the
// room's inks switch (the gap's data-swap), draws the green lights, shows the line, hides the rail through the
// stretch where no ink can be read, and gives the library's date line its own ink through the fall (labelInk).
//
// The lights (Jack's third review: placed at random like fireflies, sinking and shimmering, adrift, over the rail as well): the library's green lamps adrift in the
// dark, over the whole screen, rail included (a fixed canvas over the grounds and under the page, so the rail's text
// and the photographs stand over them). Each appears somewhere new (blue-noise placement: the farthest of a few
// random candidates from those already lit), fades up, shimmers irregularly, wanders slowly down and sideways, and
// fades out; another appears elsewhere. Depth sets each one's size, brightness and softness (far ones small, dim and
// blurred; near ones larger with a white-green core) and its parallax against the scroll. Green only (Jack's fourth review preferred all black with the green; the amber companions a few once had are gone). They come as
// the ground darkens and only where it is dark (lightVis on the ground at their height), fill the passage, thin as the
// first photograph arrives, and a few linger in the margins beside the first rows. Their own clock; the scroll only
// says how many are wanted. One canvas, a capped number of sprites, nothing drawn and no frames wanted when none is
// alive. Reduced motion and narrow screens: a still scatter.
//
// Debug: ?entry=0.6 pins the passage's progress (0..1) for every layer of the passage.
import type { LayerState } from '../../../components/room/layers';
import { GAP_VH, LINE_AT, MARGINS_FROM, RAIL_INKS, SWAP, groundAt, labToRgb, labelInk, lightDensity, lightVis, lineOpacity, passageAt, railHidden } from './_library-dusk';

const smooth = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

interface Light {
  x: number; // css px at spawn
  y: number;
  sy: number; // scrollY at spawn (parallax)
  z: number; // depth 0 far .. 1 near
  born: number; // seconds
  tIn: number;
  hold: number;
  tOut: number;
  vy: number; // px/s down
  vx: number;
  wa: number; // wander amplitude px
  ww: number; // wander rad/s
  ph: number[]; // phases
  fq: number[]; // shimmer rad/s
}

/** A soft radial sprite. */
function sprite(size: number, stops: [number, string][]): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const r = size / 2;
  const grad = g.createRadialGradient(r, r, 0, r, r, r);
  for (const [o, col] of stops) grad.addColorStop(o, col);
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return c;
}

export function mountEntry(host: HTMLElement, _sky: HTMLElement | null, opts: { still: boolean; debug: string | null }) {
  const gap = host.closest<HTMLElement>('.ground-gap');
  if (!gap) return null;
  gap.dataset.swap = String(SWAP);
  const room = host.closest<HTMLElement>('.room');
  const line = host.querySelector<HTMLElement>('[data-entry-line]');
  // The rail through the fall: fully readable or fully gone (the room's rule for passages). Through the stretch where
  // no rail ink holds 4.5:1 on the ground (railHideRange in _library-dusk.ts) the rail fades out on its own clock
  // and comes back, in the new inks, once both night inks hold again: the same hook the water uses (_coast.ts),
  // inline opacity and visibility on .rail; the two passages are never on screen together.
  const rail = room?.querySelector<HTMLElement>('.rail') ?? null;
  let railGone = false;
  // The library's date line rides up through the fall in the column: its ink follows the ground under its middle
  // (labelInk), inline only where that differs from the room's muted ink, so the room's own ink takes over seamlessly.
  const label = room?.querySelector<HTMLElement>('#library > .visit__label') ?? null;
  let labelMid = 0; // the line of text's middle below the library's top, px
  let lastLabel = '';
  const measureLabel = () => {
    const sec = label?.parentElement;
    if (!label || !sec) return;
    const cs = getComputedStyle(label);
    const pt = parseFloat(cs.paddingTop) || 0;
    const pb = parseFloat(cs.paddingBottom) || 0;
    const r = label.getBoundingClientRect();
    labelMid = r.top - sec.getBoundingClientRect().top + pt + (r.height - pt - pb) / 2;
  };

  // the canvas: fixed over the whole screen, over the grounds (the sky host, the living ground's fields) and under the
  // page (z-index 0, after them in the room; the column and the rail stand at 1 and 2)
  const canvas = document.createElement('canvas');
  canvas.className = 'au-lights';
  canvas.setAttribute('aria-hidden', 'true');
  Object.assign(canvas.style, { position: 'fixed', left: '0', top: '0', zIndex: '0', pointerEvents: 'none', visibility: 'hidden' });
  const anchor = room?.querySelector('.au-amb') ?? room?.querySelector('.room-rise') ?? room?.querySelector('[data-layer-sky]');
  if (anchor) anchor.after(canvas);
  else (room ?? host).prepend(canvas);
  const ctx = canvas.getContext('2d')!;

  const glow = sprite(64, [
    [0, 'rgba(80,230,140,1)'],
    [0.22, 'rgba(48,210,112,0.55)'],
    [0.55, 'rgba(41,201,105,0.14)'],
    [1, 'rgba(41,201,105,0)'],
  ]);
  const core = sprite(32, [
    [0, 'rgba(232,255,238,1)'],
    [0.35, 'rgba(176,250,200,0.9)'],
    [0.7, 'rgba(70,225,130,0.25)'],
    [1, 'rgba(41,201,105,0)'],
  ]);

  let vw = 0;
  let vh = 0;
  let dpr = 1;
  let colL = 0;
  let colR = 0;
  const layout = (w: number, h: number) => {
    vw = w;
    vh = h;
    // at most about 2.5 megapixels, whatever the window (soft lights: the browser scales the canvas up)
    dpr = Math.min(1.5, window.devicePixelRatio || 1, Math.sqrt(2.5e6 / Math.max(1, w * h)));
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    const r = host.getBoundingClientRect();
    colL = r.left;
    colR = r.right;
    measureLabel();
  };
  new ResizeObserver(() => {
    const r = host.getBoundingClientRect();
    colL = r.left;
    colR = r.right;
  }).observe(host);

  const lights: Light[] = [];
  const cap = () => Math.round(Math.min(72, Math.max(22, (vw * vh) / 36000)));

  // the ground's lightness under a point of the screen, at progress p
  const groundL = (p: number, y: number) => groundAt(p, y / vh)[0];

  /** a place for a new light: the farthest of a few random candidates from those alive (blue noise), where it is
   *  dark, clear of the line, and after the first photograph only in the margins beside the rows */
  const place = (p: number, scrollY: number): [number, number] | null => {
    const margins = p > MARGINS_FROM;
    const lineY = (0.5 + (LINE_AT - p) * GAP_VH) * vh;
    const showLine = lineOpacity(p) > 0.05;
    let best: [number, number] | null = null;
    let bestD = -1;
    for (let k = 0; k < 10; k++) {
      let x = Math.random() * vw;
      if (margins) {
        const left = colL + 24;
        const right = vw - (colR - 24);
        const u = Math.random() * (left + Math.max(0, right));
        x = u < left ? u : colR - 24 + (u - left);
      }
      const y = Math.random() * vh;
      if (lightVis(groundL(p, y)) < 0.5) continue;
      if (showLine && Math.abs(y - lineY) < 34 && Math.abs(x - (colL + colR) / 2) < 300) continue;
      let d = Infinity;
      for (const l of lights) {
        const ly = l.y - (scrollY - l.sy) * (0.1 + 0.3 * l.z);
        d = Math.min(d, (l.x - x) ** 2 + (ly - y) ** 2);
      }
      if (d > bestD) {
        bestD = d;
        best = [x, y];
      }
    }
    return best;
  };

  const spawn = (t: number, p: number, scrollY: number) => {
    const at = place(p, scrollY);
    if (!at) return;
    const z = Math.pow(Math.random(), 1.5);
    const R = () => Math.random();
    lights.push({
      x: at[0],
      y: at[1],
      sy: scrollY,
      z,
      born: t,
      tIn: 1.2 + 1.4 * R(),
      hold: 2.5 + 5.5 * R(),
      tOut: 1.6 + 1.6 * R(),
      vy: (3 + 8 * z) * (0.7 + 0.6 * R()),
      vx: (R() - 0.5) * 4,
      wa: 5 + 11 * R(),
      ww: (Math.PI * 2) / (7 + 6 * R()),
      ph: [R() * 6.3, R() * 6.3, R() * 6.3, R() * 6.3],
      fq: [Math.PI * 2 * (0.5 + 1.1 * R()), Math.PI * 2 * (0.06 + 0.14 * R()), Math.PI * 2 * (2.2 + 1.6 * R())],
    });
  };

  const life = (l: Light, a: number) => smooth(a / l.tIn) * (1 - smooth((a - l.tIn - l.hold) / l.tOut));
  const shimmer = (l: Light, a: number) =>
    1 + 0.2 * Math.sin(l.fq[0] * a + l.ph[0]) * (0.55 + 0.45 * Math.sin(l.fq[1] * a + l.ph[1])) + 0.08 * Math.sin(l.fq[2] * a + l.ph[2]);

  // one light at a screen place, with its level (0..1)
  const drawOne = (x: number, y: number, z: number, level: number) => {
    const bright = (0.4 + 0.6 * z) * level;
    if (bright < 0.004) return;
    const R = 5 + 13 * z;
    ctx.globalAlpha = Math.min(1, 0.55 * bright);
    ctx.drawImage(glow, x - R, y - R, 2 * R, 2 * R);
    // the core: crisp and white-green when near, soft and dim when far
    const c = (0.9 + 2.0 * z) * (2.2 - 1.2 * z);
    ctx.globalAlpha = Math.min(1, (0.3 + 0.7 * z) * level);
    ctx.drawImage(core, x - c, y - c, 2 * c, 2 * c);
  };

  // the still scatter (reduced motion, narrow screens): a fixed blue-noise set, the first n of it shown
  let still: { x: number; y: number; z: number }[] | null = null;
  const makeStill = () => {
    let s = 11;
    const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0), s / 4294967296);
    const pts: { x: number; y: number; z: number }[] = [];
    for (let i = 0; i < 40; i++) {
      let best = { x: 0, y: 0 };
      let bestD = -1;
      for (let k = 0; k < 12; k++) {
        const c = { x: rnd(), y: rnd() };
        let d = Infinity;
        for (const q of pts) d = Math.min(d, (q.x - c.x) ** 2 + (q.y - c.y) ** 2);
        if (d > bestD) {
          bestD = d;
          best = c;
        }
      }
      pts.push({ ...best, z: Math.pow(rnd(), 1.5) });
    }
    return pts;
  };

  let shown = false;
  let lastT = 0;
  let lastLine = '';
  let lastStillKey = '';
  let busy = false;
  const show = (on: boolean) => {
    if (on === shown) return;
    shown = on;
    canvas.style.visibility = on ? 'visible' : 'hidden';
    if (!on) ctx.clearRect(0, 0, canvas.width, canvas.height);
  };

  return {
    frame(st: LayerState) {
      const t = st.now / 1000;
      const dt = Math.min(0.1, Math.max(0, t - lastT));
      lastT = t;
      const p = passageAt(st);
      (window as unknown as { __entryP?: number | null }).__entryP = p;
      if (line) {
        const o = (p === null ? 0 : lineOpacity(p)).toFixed(3);
        if (o !== lastLine) line.style.opacity = lastLine = o;
      }
      const gone = p !== null && railHidden(p, st.vh, railGone);
      if (gone !== railGone && rail) {
        railGone = gone;
        rail.style.transition = gone ? 'opacity 160ms ease, visibility 0s linear 160ms' : 'opacity 200ms ease, visibility 0s';
        rail.style.opacity = gone ? '0' : '';
        rail.style.visibility = gone ? 'hidden' : '';
      }
      if (st.vw !== vw || st.vh !== vh) layout(st.vw, st.vh);
      if (label) {
        const lib = st.sections.find((s) => s.id === 'library');
        let ink = '';
        if (p !== null && lib && p < 1) {
          const s = (lib.top - st.scrollY + labelMid) / st.vh;
          if (s > -0.05 && s < 1.05) {
            const c = labelInk(labToRgb(groundAt(p, s)));
            const muted = RAIL_INKS[room?.dataset.ink === 'day' ? 'day' : 'night'][1];
            if (c.some((v, i) => v !== muted[i])) ink = `rgb(${c.join(' ')})`;
          }
        }
        if (ink !== lastLabel) label.style.color = lastLabel = ink;
      }
      const density = p === null ? 0 : lightDensity(p);
      const isStill = opts.still || st.reducedMotion || st.vw < 960;
      busy = false;

      if (isStill || p === null) {
        lights.length = 0;
        if (density <= 0 || p === null) {
          show(false);
          lastStillKey = '';
          return;
        }
        const key = `${p.toFixed(3)}:${vw}x${vh}`;
        if (key === lastStillKey) return;
        lastStillKey = key;
        still ??= makeStill();
        show(true);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, vw, vh);
        ctx.globalCompositeOperation = 'lighter';
        const n = still.length * Math.min(1, density * Math.min(1, cap() / still.length));
        still.forEach((q, i) => {
          const k = Math.min(1, Math.max(0, n - i));
          if (k <= 0) return;
          const x = q.x * vw;
          const y = q.y * vh;
          if (p > MARGINS_FROM && x > colL + 24 && x < colR - 24) return;
          drawOne(x, y, q.z, k * lightVis(groundL(p, y)) * 0.85);
        });
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
        return;
      }

      // the field's own clock: lights appear while fewer are alive than wanted, one at a time
      const want = Math.round(cap() * density);
      const alive = lights.length;
      if (alive < want && Math.random() < dt * (1.5 + 8 * ((want - alive) / Math.max(1, want)))) spawn(t, p, st.scrollY);
      // too many for the place (the first photograph has come): the excess begin to go now
      if (alive > want * 1.15 + 1) {
        let excess = alive - Math.ceil(want * 1.15);
        for (const l of lights) {
          if (excess <= 0) break;
          const a = t - l.born;
          if (a < l.tIn + l.hold) {
            l.hold = Math.max(0, a - l.tIn);
            excess--;
          }
        }
      }
      for (let i = lights.length - 1; i >= 0; i--) {
        const l = lights[i];
        const a = t - l.born;
        const y = l.y + l.vy * a - (st.scrollY - l.sy) * (0.1 + 0.3 * l.z);
        if (a > l.tIn + l.hold + l.tOut || y < -60 || y > vh + 60) lights.splice(i, 1);
      }
      if (!lights.length) {
        show(false);
        busy = want > 0;
        return;
      }
      show(true);
      busy = true;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, vw, vh);
      ctx.globalCompositeOperation = 'lighter';
      for (const l of lights) {
        const a = t - l.born;
        const x = l.x + l.vx * a + l.wa * Math.sin(l.ww * a + l.ph[3]);
        const y = l.y + l.vy * a - (st.scrollY - l.sy) * (0.1 + 0.3 * l.z);
        const level = life(l, a) * shimmer(l, a) * lightVis(groundL(p, y));
        drawOne(x, y, l.z, level);
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    },
    wants() {
      return busy;
    },
  };
}
