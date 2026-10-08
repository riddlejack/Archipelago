// Meteora's ridges and pillars standing in the haze (High places room, the ground of #meteora): flat backlit
// silhouettes at four depths, laid in the page above the pale field and under everything else the haze module
// draws there (lab/_high-places-haze.ts mounts this and tells it the layout).
//
// Jack, October 7, 2026, found the haze behind Meteora's photographs flat, and his brief asked for a sense of distance, suggesting Meteora's pillars as backlit silhouettes at several depths, as in his own frames.
//
// The outlines are his: the ridges and pillars are traced from his photographs of that afternoon (the far skyline,
// the darker ridge and the long slope of DSC_7805; the Holy Trinity monastery on its pillar and the flat-topped
// pillar of DSC_7796; the tall tower and the fluted towers under the monasteries of DSC_7783; the cliff of
// DSC_7817; the rock dome and the figure standing by it of DSC_7805) by
// pipeline/high_places_pillars.py, which finds each edge in the frame and keeps it as points
// (_high-places-pillars.json). Nothing is redrawn by hand, and no photograph is laid in the page: only its edge.
// For the room's colophon: "The ridges and pillars standing in the haze are outlines traced from my photographs of
// that afternoon."
//
// What is drawn. Each outline is one SVG path, closed straight down from its two ends and filled with one flat
// tone, so it is crisp at any size. Its tone is the frame's own colour under that skyline, stepped toward the
// haze's pale by its depth: the far skyline the palest and bluest, each nearer thing a step darker and greyer, as
// the ridges of DSC_7805 step; the darkest is held no darker than the haze's own shade, so the room's inks hold on
// it (floor() tells the haze module, which works the inks out). Every silhouette stands IN the haze: it is whole
// at its skyline and goes to nothing downward, by height and not by its own outline (air is thickest low down, so a
// low shoulder is paler than a high top), and it has no foot. Its closing sides are never seen: an end its frame's
// own edge cuts stands past the page's edge, and any other end goes into the haze sideways before it is reached.
// One sun, the record's: a silhouette is paler toward the side the sun stood on. (A thin warm rim on the edges
// facing the sun was tried and taken out, October 8, 2026: a skyline faces up along its whole length, so the rim
// ran the whole outline and read as a drawn line, a second hand, not as light.)
//
// Where they stand. Composed for a tall page at 2000 x 1200, as a hanging scroll is: far at the top, near at the foot.
// - The stage: the lower passage, where the bank has thinned (the page's last screen and a quarter above the opening
//   photograph). The three ridges of DSC_7805 stand in register with each other, as the frame has them, and are
//   what the thinning front uncovers first; under them the fluted towers at the page's right edge and the dome
//   with its figure, then the nearest, the monastery on its pillar, which has gone into the haze before the part's
//   label. Nothing of the stage reaches the photograph.
// - The rail's column, down the section: three more, each a rock with a body (the cliff, the flat-topped pillar, the
//   tower), each wider than the column, so its top passes behind the photographs' left edge well clear of any
//   corner and only its near flank and its top show. In the gutters and at the rows' edges they are a change of
//   tone, and each is a step paler than its depth's tone in the stage: the ground is full in the passage and quiet
//   beside photographs. None is laid under a row's foot, and the last has gone well above the part's foot. (St Stephen's roofs
//   of DSC_7799 were traced and stood here first: at the column's width a roofline with no rock under it was a
//   row of small bumps behind the rail's type, and it was taken out, October 8, 2026.)
//
// How they move. Nothing here is placed by script after layout. The nearest depth is in the page. The three farther
// ones ride the page a little slower (RATES), each moved by the compositor alone: a transform animated on the
// root's view timeline (animation-timeline), so the distances open and close as the page moves. Each silhouette is
// laid where that drift brings it home at the moment it is composed for (the stage: the passage's foot at the foot
// of the window; the column's: itself in the middle of the window). Without scroll-driven animations, under
// reduced motion, and wherever the haze is a still, all four are in the page.
//
// Where the haze is a still (reduced motion, below 960 px, the governor's last tier met before the passage) its
// bank does not thin: it stands whole over the stage down to its foot above the photograph. The stage is not laid
// there (it would never be seen); the rail's column keeps its three where there is a column. So below 960 px, where
// there is no rail column, the ground is as it was, without silhouettes. That is a shortfall, not a design: showing
// them there would mean recomposing the still bank, which is not this module's.
//
// ?pillars=0: the ground without them.
import data from './_high-places-pillars.json';

type RGB = [number, number, number];
type Lab = [number, number, number];
type Lch = [number, number, number];

interface Shape {
  frame: string;
  kind: string;
  size: number[];
  box: number[];
  colour: number[] | null;
  pts: number[];
}
const SHAPES = (data as unknown as { shapes: Record<string, Shape> }).shapes;

/** How fast each depth rides the page, farthest first (1: with the page). */
export const RATES = [0.84, 0.89, 0.94, 1] as const;
/** The lightness (OKLab) of each depth's tone at its skyline, by step: 0 the far skyline .. 5 the nearest pillars.
 *  The field is at 0.905; the haze's own shade, the darkest it paints, at 0.69. */
const STEP_L = [0.852, 0.826, 0.795, 0.762, 0.74, 0.715];
/** How much paler a silhouette is at the sun's edge of the page than at the other (toward the lit haze). */
const SUN_PALE = 0.18;
/** The design's page: every placement below is in px of a host this wide and a window this high. */
const DW = 2000;
const DH = 1200;

interface Place {
  shape: string;
  /** its depth: 0 the farthest .. 3 the nearest (RATES) */
  depth: 0 | 1 | 2 | 3;
  /** its tone's step (STEP_L) */
  step: number;
  /** the width its outline is drawn at, design px */
  w: number;
  /** its left edge, design px from the host's left edge; with `right`, how far its right end runs past the host's
   *  right edge (an outline its frame's edge cuts stands at the page's edge, cut there too) */
  x: number;
  right?: boolean;
  /** where its top is at home. The stage: design px above (negative) the passage's foot. The column's: the share of
   *  the ground's height below the ground's top */
  y: number;
  /** it has gone into the haze this far below its top, design px */
  fade: number;
  /** its ends go into the haze sideways over this share of its width: [left, right] */
  ends?: [number, number];
}
// The three ridges of DSC_7805 in register: frame px to design px at RIDGE_K, the frame's px RIDGE_X0 at the host's
// left edge, the far skyline's top RIDGE_TOP above the passage's foot.
const RIDGE_K = 0.83;
const RIDGE_X0 = 421;
const RIDGE_TOP = -1300;
const ridge = (name: string): Pick<Place, 'w' | 'x' | 'y'> => {
  const b = SHAPES[name].box;
  return { w: (b[2] - b[0]) * RIDGE_K, x: (b[0] - RIDGE_X0) * RIDGE_K, y: RIDGE_TOP + (b[1] - SHAPES.far.box[1]) * RIDGE_K };
};
const STAGE: Place[] = [
  { shape: 'far', depth: 0, step: 0, ...ridge('far'), fade: 460, ends: [0.1, 0] },
  { shape: 'mid', depth: 0, step: 1, ...ridge('mid'), fade: 430, ends: [0.14, 0] },
  { shape: 'slope', depth: 1, step: 2, ...ridge('slope'), fade: 480, ends: [0, 0.16] },
  { shape: 'flutes', depth: 2, step: 3, w: 620, x: 30, right: true, y: -850, fade: 560, ends: [0.14, 0] },
  { shape: 'dome', depth: 2, step: 4, w: 900, x: 420, y: -600, fade: 320, ends: [0.14, 0.2] },
  { shape: 'trinity', depth: 3, step: 5, w: 520, x: 1150, y: -560, fade: 400, ends: [0.12, 0.05] },
];
const COLUMN: Place[] = [
  { shape: 'cliff', depth: 2, step: 3, w: 620, x: -200, y: 0.11, fade: 620 },
  { shape: 'table', depth: 3, step: 4, w: 560, x: -60, y: 0.37, fade: 480, ends: [0, 0.14] },
  { shape: 'tower', depth: 3, step: 4, w: 420, x: 150, y: 0.69, fade: 600, ends: [0.1, 0.08] },
];

// --- colour ------------------------------------------------------------------------------------------------------
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const toLab = ([l, c, h]: Lch | number[]): Lab => [l, c * Math.cos((h * Math.PI) / 180), c * Math.sin((h * Math.PI) / 180)];
function rgbToLab(c: RGB): Lab {
  const f = (v: number) => {
    const x = v / 255;
    return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
  };
  const [r, g, b] = [f(c[0]), f(c[1]), f(c[2])];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function labToRgb([L, a, b]: Lab): RGB {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  return lin.map((x) => {
    const v = x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(Math.max(0, x), 1 / 2.4) - 0.055;
    return clamp(v, 0, 1) * 255;
  }) as RGB;
}
const mix = (p: Lab, q: Lab, t: number): Lab => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
const css = (c: RGB) => `rgb(${c.map((v) => Math.round(v)).join(' ')})`;
/** The frames' blue the pillars are seen through: the nearest ridge of DSC_7805. A pillar's own colour in its frame
 *  is sunlit or shaded rock, seen from close by; through this much air it is that blue, greyed by its own. */
const NEAR_BLUE = toLab(SHAPES.slope.colour as number[]);
/** A silhouette's tone: its frame's colour under its skyline, stepped toward the haze's pale until it is as light
 *  as its depth asks. */
function tone(shape: Shape, step: number, pale: Lab): Lab {
  let own = shape.colour ? toLab(shape.colour) : NEAR_BLUE;
  if (shape.kind === 'pillar') own = [own[0], (own[1] + NEAR_BLUE[1]) / 2, (own[2] + NEAR_BLUE[2]) / 2];
  const want = Math.min(STEP_L[clamp(step, 0, STEP_L.length - 1)], pale[0] - 0.02);
  const t = clamp((want - own[0]) / Math.max(0.01, pale[0] - own[0]), 0, 1);
  return mix(own, pale, t);
}

// --- the handle --------------------------------------------------------------------------------------------------
export interface PillarsLayout {
  /** the host's width and the window's height, px */
  hostW: number;
  H: number;
  /** the root's top and height, px in the host: from where the bank has thinned to the ground's foot */
  top: number;
  height: number;
  /** the root's top in the document, px (for the drift's bookkeeping) */
  topDoc: number;
  /** the passage's foot, px below the root's top */
  stageFoot: number;
  /** the pale ground's top and height, px below the root's top */
  groundTop: number;
  groundH: number;
  /** the column's left edge, px from the host's left (0: no rail column, and nothing is laid for one) */
  colLeft: number;
  /** the field's pale and the haze's lit white, sRGB */
  pale: RGB;
  lit: RGB;
  /** the sun stood on the left of the picture */
  sunLeft: boolean;
  /** the farther depths ride the page slower (false: all four are in the page) */
  drift: boolean;
  /** the stage is laid (false where the haze is a still: its bank does not thin, it stands whole over the stage
   *  down to its foot, so nothing laid there would ever be seen) */
  stage: boolean;
}
export interface PillarsHandle {
  /** lay everything out again (when the page's layout changes; never on scroll) */
  layout(l: PillarsLayout): void;
  /** the darkest tone a silhouette is painted in, sRGB; null when there are none */
  floor(): RGB | null;
  state(): Record<string, number | string | boolean>;
  destroy(): void;
}

const STYLE_ID = 'hp-pillars-style';
const STYLE = `
[data-haze-pillars]{position:absolute;left:0;right:0;z-index:0;pointer-events:none;overflow:hidden;overflow:clip;contain:layout style;view-timeline:--hp-pillars block}
[data-haze-pillars] > div{position:absolute;left:0;top:0;width:100%;height:100%}
[data-haze-pillars] svg{position:absolute;display:block;overflow:hidden}
@keyframes hp-pillars-drift{from{transform:translate3d(0,0,0)}to{transform:translate3d(0,var(--hp-travel,0px),0)}}
@supports (animation-timeline: view()){
  @media (prefers-reduced-motion: no-preference){
    [data-haze-pillars][data-drift] > div[data-drifts]{will-change:transform;animation:hp-pillars-drift linear both;animation-timeline:--hp-pillars;animation-range:cover 0% cover 100%}
  }
}`;

/** Whether the farther depths can be moved by the compositor here. */
export function canDrift(): boolean {
  return typeof CSS !== 'undefined' && CSS.supports('animation-timeline: view()') && !matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Put the silhouettes' root in the page straight after `after` (the haze's pale field): above it, under all else. */
export function mount(after: HTMLElement): PillarsHandle {
  const off = new URLSearchParams(location.search).get('pillars') === '0';
  if (off) return { layout() {}, floor: () => null, state: () => ({ pillars: 'off' }), destroy() {} };
  if (!document.getElementById(STYLE_ID)) {
    const st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = STYLE;
    document.head.append(st);
  }
  const root = document.createElement('div');
  root.setAttribute('aria-hidden', 'true');
  root.dataset.hazePillars = '';
  const layers = RATES.map((r, i) => {
    const d = document.createElement('div');
    d.dataset.depth = String(i);
    if (r < 1) d.dataset.drifts = '';
    root.append(d);
    return d;
  });
  after.after(root);

  let darkest: RGB | null = null;
  let key = '';
  let info = { shapes: 0, points: 0, area: 0, drift: false, travel: '' };

  const layout = (l: PillarsLayout) => {
    const k = [l.hostW, l.H, l.top, l.height, l.stageFoot, l.groundTop, l.groundH, l.colLeft, l.pale.map(Math.round).join(), l.sunLeft, l.drift, l.stage].join('|');
    if (k === key) return;
    key = k;
    root.style.top = `${Math.round(l.top)}px`;
    root.style.height = `${Math.max(0, Math.round(l.height))}px`;
    root.toggleAttribute('data-drift', l.drift);
    const u = l.hostW / DW; // sizes and places across the page
    const v = l.H / DH; // places down the stage
    const pale = rgbToLab(l.pale);
    const lit = rgbToLab(l.lit);
    const html: string[][] = RATES.map(() => []);
    darkest = null;
    let darkL = 2;
    let points = 0;
    let area = 0;
    let n = 0;
    const put = (p: Place, home: number, composedAt: number) => {
      const s = SHAPES[p.shape];
      if (!s) return;
      const [bx0, by0, bx1] = s.box;
      const sc = (p.w * u) / (bx1 - bx0); // frame px to page px
      const w = p.w * u;
      const h = p.fade * u;
      const left = p.right ? l.hostW - p.w * u + p.x * u : p.x * u;
      // the drift at the moment it is composed for: laid that far above home, the layer brings it there
      const rate = l.drift ? RATES[p.depth] : 1;
      const e = composedAt - (l.topDoc - l.H);
      const top = home - (1 - rate) * e;
      // user space: the frame's own px
      const vb = [bx0, by0, w / sc, h / sc];
      const bottom = vb[1] + vb[3] + 4;
      let d = `M${(s.pts[0] / 2).toFixed(1)} ${bottom.toFixed(1)}`;
      for (let i = 0; i < s.pts.length; i += 2) d += `L${s.pts[i] / 2} ${s.pts[i + 1] / 2}`;
      d += `L${(s.pts[s.pts.length - 2] / 2).toFixed(1)} ${bottom.toFixed(1)}Z`;
      points += s.pts.length / 2;
      // its tone, paler toward the sun's side of the page (the gradient runs the host's width, in user space)
      const t = tone(s, p.step, pale);
      const tSun = mix(t, lit, SUN_PALE);
      if (t[0] < darkL) {
        darkL = t[0];
        darkest = labToRgb(t);
      }
      const gx = (pageX: number) => (vb[0] + (pageX - left) / sc).toFixed(1);
      const id = `hpp${n++}`;
      const [c0, c1] = l.sunLeft ? [tSun, t] : [t, tSun];
      const grad = `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${gx(0)}" x2="${gx(l.hostW)}" y1="0" y2="0"><stop offset="${l.sunLeft ? 0 : 0.4}" stop-color="${css(labToRgb(c0))}"/><stop offset="${l.sunLeft ? 0.6 : 1}" stop-color="${css(labToRgb(c1))}"/></linearGradient>`;
      // into the haze downward (by height), and sideways at an end that stops inside the page
      const down = 'linear-gradient(to bottom,#000 0,rgba(0,0,0,.94) 10%,rgba(0,0,0,.8) 24%,rgba(0,0,0,.58) 40%,rgba(0,0,0,.36) 56%,rgba(0,0,0,.18) 71%,rgba(0,0,0,.06) 86%,transparent 100%)';
      const [el, er] = p.ends ?? [0, 0];
      const side = el || er ? `,linear-gradient(to right,${el ? `transparent 0,rgba(0,0,0,.5) ${(el * 50).toFixed(1)}%,#000 ${(el * 100).toFixed(1)}%` : '#000 0'},${er ? `#000 ${(100 - er * 100).toFixed(1)}%,rgba(0,0,0,.5) ${(100 - er * 50).toFixed(1)}%,transparent 100%` : '#000 100%'})` : '';
      const mask = `-webkit-mask-image:${down}${side};mask-image:${down}${side};${side ? '-webkit-mask-composite:source-in;mask-composite:intersect;' : ''}`;
      html[p.depth].push(
        `<svg data-shape="${p.shape}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" viewBox="${vb.map((x) => x.toFixed(2)).join(' ')}" preserveAspectRatio="none" style="left:${left.toFixed(1)}px;top:${top.toFixed(1)}px;${mask}"><defs>${grad}</defs><path d="${d}" fill="url(#${id})"/></svg>`,
      );
      area += w * h;
    };
    // the stage: composed for the passage's foot at the foot of the window
    if (l.stage) for (const p of STAGE) put(p, l.stageFoot + p.y * v, l.topDoc + l.stageFoot - l.H);
    // the rail's column: each composed for itself in the middle of the window (only where there is a column)
    if (l.colLeft > 40)
      for (const p of COLUMN) {
        const home = l.groundTop + p.y * l.groundH;
        put(p, home, l.topDoc + home + p.fade * u * 0.3 - l.H / 2);
      }
    layers.forEach((d, i) => {
      d.innerHTML = html[i].join('');
      d.style.setProperty('--hp-travel', `${((1 - RATES[i]) * (l.height + l.H)).toFixed(1)}px`);
    });
    info = { shapes: n, points, area: Math.round(area), drift: l.drift, travel: RATES.map((r) => Math.round((1 - r) * (l.height + l.H))).join(' ') };
  };

  return {
    layout,
    floor: () => darkest,
    state: () => ({ pillars: 'on', top: root.style.top, height: root.style.height, ...info, darkest: darkest ? css(darkest) : '' }),
    destroy() {
      root.remove();
    },
  };
}
