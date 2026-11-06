// THE RAISED FROND (November 6, 2026; bead site-7xd, the wow that needs no server). In Jack's Palm Sunday frames of
// 13 April 2025 nearly everyone in the square holds a frond up: the man folding his on his knee, the cardinals, the
// crowd seen through the palms. Over Rome's fronds the visitor's pointer becomes one more of them: a palm frond held
// up from below the window, its tip where the pointer is, swaying in that morning's modelled wind as the crowd's
// fronds do (_rome-fronds.ts hands it the same wind), parting the crowd's fronds as the pointer always has, and a
// click waves it while the crowd's gust goes out as before.
//
// Where: only where the fronds answer the pointer (_rome-fronds.ts answers(): among the fronds, off the photographs)
// and only for a mouse. Over a photograph, a word of the title or a link the pointer is the pointer again. Never on a
// touch screen, under reduced motion, in the still picture (a phone, tier 4) or with the clock pinned. ?held=off: the
// pointer as it was.
//
// How it is drawn: one canvas fixed to the window (it follows the pointer, not the scroll), a little wider than the
// frond and the window's height, painted each frame the frond is shown with _palms-fronds.ts's own frond (makeFrond,
// pose, paint: the crowd's nearest size), and its stalk run on down past the window's foot in its stem's ink, so it
// is held from below and ends nowhere on the screen.
import { makeFrond, paint, pose, type Pose } from './_palms-fronds';

export interface HeldWind {
  /** the frond's bend now (radians): the wind's steady push and its sway, as the crowd's fronds take it */
  bend: number;
  /** the clock (s) */
  t: number;
  /** the gust's share 0..1 */
  gust: number;
}
export interface HeldHandle {
  /** the pointer (window px) and whether the fronds answer it there; call on every move and every frame */
  at(x: number, y: number, on: boolean): void;
  wave(): void;
  frame(w: HeldWind): void;
  shown(): boolean;
  state(): Record<string, unknown>;
  destroy(): void;
}

const none: HeldHandle = { at() {}, wave() {}, frame() {}, shown: () => false, state: () => ({ off: true }), destroy() {} };

export function heldFrond(opts: { allowed: () => boolean }): HeldHandle {
  if (typeof window === 'undefined' || new URLSearchParams(location.search).get('held') === 'off') return none;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return none;
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.dataset.hcHeld = '';
  canvas.style.cssText = 'position:fixed;left:0;top:0;z-index:30;pointer-events:none;will-change:transform;display:none;';
  document.body.appendChild(canvas);
  const g = canvas.getContext('2d')!;
  const style = document.createElement('style');
  style.textContent = 'html.hc-held-on, html.hc-held-on * { cursor: none !important; }';
  document.head.appendChild(style);
  // the crowd's nearest size, a palm (the frond on the man's knee, rome-first-20250413-002, gave the palms' colours)
  const f = makeFrond('palm', 2, 70413);
  const P: Pose = { x: 0, y: 0, L: 0, lean: 0, bend: 0, push: 0, gust: 0, t: 0, lk: 0.85, px: 0, py: 0, pr: 0, pk: 0 };
  let x = 0;
  let y = 0;
  let mouse = false;
  let on = false;
  let waved = -1e9;
  let painted = 0;
  let W = 0;
  let H = 0;
  let L = 0;
  let px = 1;
  let shownAt = 0;
  const size = () => {
    const vh = window.innerHeight;
    L = Math.round(0.4 * vh);
    W = Math.round(0.95 * L);
    H = vh;
    px = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * px);
    canvas.height = Math.round(H * px);
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;
  };
  size();
  const onPointer = (e: PointerEvent) => {
    mouse = e.pointerType === 'mouse';
  };
  window.addEventListener('pointermove', onPointer, { passive: true, capture: true });
  window.addEventListener('resize', size);
  const show = (v: boolean) => {
    if (v === on) return;
    on = v;
    canvas.style.display = v ? '' : 'none';
    document.documentElement.classList.toggle('hc-held-on', v);
    if (v) shownAt = performance.now();
  };
  return {
    at(nx, ny, answers) {
      x = nx;
      y = ny;
      show(answers && mouse && opts.allowed());
    },
    wave() {
      if (on) waved = performance.now();
    },
    shown: () => on,
    frame(w) {
      if (!on) return;
      // a wave: the frond swung from side to side over about two seconds, as a hand waves one
      const tau = (performance.now() - waved) / 1000;
      const swing = tau < 2.6 ? 0.36 * Math.sin(tau * Math.PI * 2 * 1.35) * Math.exp(-tau / 0.75) : 0;
      // (held leaning a little toward the window's middle, as an arm holds one up)
      const lean = (x < window.innerWidth / 2 ? 0.1 : -0.1) + swing;
      // its tip at the pointer: the base 0.93 of its length under it, along the lean
      const bx = W / 2;
      const by = y + 0.93 * L * Math.cos(lean);
      canvas.style.transform = `translate3d(${(x - 0.93 * L * Math.sin(lean) - bx).toFixed(1)}px,0,0)`;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, canvas.width, canvas.height);
      g.setTransform(px, 0, 0, px, 0, 0);
      // the stalk, from the frond's base on down past the window's foot
      if (by < H + 4) {
        const ex = bx - (H + 10 - by) * Math.tan(lean) * 0.6;
        g.strokeStyle = f.stem;
        g.lineCap = 'round';
        g.lineWidth = Math.max(3, 0.018 * L);
        g.beginPath();
        g.moveTo(bx, by);
        g.lineTo(ex, H + 10);
        g.stroke();
      }
      P.x = bx;
      P.y = by;
      P.L = L;
      P.lean = lean;
      P.bend = w.bend;
      P.push = 0;
      P.gust = w.gust;
      P.t = w.t;
      P.pk = 0;
      P.pr = 0;
      pose(f, P);
      // (it comes up over a fifth of a second when the pointer comes onto the fronds)
      g.globalAlpha = Math.min(1, (performance.now() - shownAt) / 200);
      paint(g, f, P, px);
      g.globalAlpha = 1;
      painted++;
    },
    state: () => ({ on, mouse, x, y, L, painted, waving: performance.now() - waved < 2600 }),
    destroy() {
      window.removeEventListener('pointermove', onPointer, { capture: true });
      window.removeEventListener('resize', size);
      document.documentElement.classList.remove('hc-held-on');
      canvas.remove();
      style.remove();
    },
  };
}
