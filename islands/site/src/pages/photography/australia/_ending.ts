// The Australia room's ending (_Ending.astro, slot `ending`: the last screen of the mountains section), mounted by
// _mountains.ts. The valley behind it goes to night as the beat comes up (_mountains-valley.ts, ENDING); here, the
// shoes on a step in the dark, the rail's mark drawn larger (_mountains-shoes.ts, the same drawing and the same pale
// ink, with a pen as fine for its size as the mark's is for its own), on a suggestion of a step: its top edge and the
// next one down, in the same ink.
//
// The arrival: the first time the beat's close is wholly on screen the shoes ease in, then the line (the CSS; nothing
// is hidden before the script runs). The pointer on the shoes swings the loose lace, which settles, as on the rail's
// mark. Reduced motion and phones (under 960 px): all of it simply there and still.
import { brush, type Pt } from './_mountains-ink';
import { PALE, drawShoes, type Style } from './_mountains-shoes';

/** The drawing's window, in its own units (the shoes stand on the step's top edge at about y = 1.08). */
export const VIEW = { x0: -0.35, y0: 0.42, w: 3.1, h: 1.22 };
/** The rail's pale ink, with a finer pen: the mark's (0.02) is made for 26 px a unit, this for about 140. */
const STYLE: Style = { ...PALE, weight: 0.0085 };

const ink = (a: number) => `rgba(${PALE.ink[0]},${PALE.ink[1]},${PALE.ink[2]},${a.toFixed(3)})`;

/** The step: its top edge (the mark's own line, run on a little each way), and the next step's edge below it, fainter
 *  and shorter. Both taper out at their ends; nothing closes them into a block. */
function drawStep(g: CanvasRenderingContext2D) {
  const lw = STYLE.weight!;
  const top: Pt[] = [[-0.32, 1.118], [0.4, 1.08], [0.9, 1.085], [1.4, 1.075], [1.9, 1.09], [2.72, 1.074]];
  g.fillStyle = ink(0.6);
  brush(g, top, lw * 0.95, { seed: 11, tin: 0.14, tout: 0.18, tremor: 0.5, step: 0.03 });
  const next: Pt[] = [[-0.33, 1.5], [0.25, 1.486], [0.85, 1.497], [1.38, 1.488]];
  g.fillStyle = ink(0.28);
  brush(g, next, lw * 0.8, { seed: 17, tin: 0.22, tout: 0.4, tremor: 0.5, step: 0.03 });
}

function paint(canvas: HTMLCanvasElement, t: number) {
  const g = canvas.getContext('2d');
  if (!g) return;
  const k = canvas.width / VIEW.w;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, canvas.width, canvas.height);
  g.setTransform(k, 0, 0, k, -VIEW.x0 * k, -VIEW.y0 * k);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  drawStep(g);
  drawShoes(g, STYLE, t, { fern: false, step: false });
}

export function mountEnding(room: HTMLElement) {
  const el = room.querySelector<HTMLElement>('[data-au-slot="ending"]');
  const close = el?.querySelector<HTMLElement>('[data-ending-close]');
  const canvas = el?.querySelector<HTMLCanvasElement>('[data-ending-shoes]');
  if (!el || !close || !canvas) return;
  const quiet = matchMedia('(prefers-reduced-motion: reduce), (max-width: 959px)');

  // the drawing, at the box's size (redrawn only when that changes, or while the lace moves)
  let hoverAt = -1e9;
  let raf = 0;
  let shown = -1;
  const fit = (force = false) => {
    const r = canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(r.width * dpr));
    const h = Math.max(1, Math.round((w * VIEW.h) / VIEW.w));
    if (!force && canvas.width === w && canvas.height === h) return;
    canvas.width = w;
    canvas.height = h;
    paint(canvas, shown);
  };
  fit(true);
  if ('ResizeObserver' in window) new ResizeObserver(() => fit()).observe(canvas);

  // the pointer: the loose lace swings and settles (about three seconds, at most 30 drawings a second); a second touch
  // waits until the first has all but settled, so the lace never jumps
  const tick = (now: number) => {
    const t = (now - hoverAt) / 1000;
    const tk = t > 3.2 ? -1 : Math.round(t * 30) / 30;
    if (tk !== shown) {
      shown = tk;
      paint(canvas, tk);
    }
    raf = tk < 0 ? 0 : requestAnimationFrame(tick);
  };
  canvas.addEventListener('pointerenter', () => {
    const now = performance.now();
    if (quiet.matches || now - hoverAt < 2200) return;
    hoverAt = now;
    if (!raf) raf = requestAnimationFrame(tick);
  });

  // the arrival, once: only when the beat is still below the screen (a reload partway down shows it as it is)
  if (!quiet.matches && 'IntersectionObserver' in window && el.getBoundingClientRect().top > window.innerHeight * 0.5) {
    el.dataset.wait = '';
    const io = new IntersectionObserver(
      (es) => {
        if (!es.some((e) => e.isIntersecting)) return;
        el.dataset.in = '';
        io.disconnect();
      },
      { threshold: 0.98 },
    );
    io.observe(close);
  }
}
