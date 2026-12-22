// The ice's painter: draws the network (network.ts) as a transparent slab of lake ice seen from above,
// modelled on the room's ice-crack photograph (abisko_ice_crack_v2, Jack's regrade of 2 October 2026).
//
// Where it lives. One host, absolutely placed in the room over the ice's extent and behind the page
// (photographs and text lie on it, the fixed frost and spindrift over it), so it scrolls with the page on
// the compositor: scrolling costs nothing. Inside it, 256 px tiles of canvas at device resolution, made only
// where a crack has been drawn and dropped when the last fracture in them has healed, and one canvas per
// window of black ice. Nothing is redrawn whole: a growing crack is stamped onto its tiles a step at a
// time; healing frosts the stamped pixels away.
//
// What a crack is. A vertical sheet through the ice, seen a little obliquely (from the upper left, the
// lean VX, VY), so its plane shows as a ribbon beside the surface trace, as wide as the fracture is deep
// and the crack runs across the line of sight; the plane also tilts a little, varying along the crack.
// From the bottom up, per step: a soft band where the frost over the crack has gone and the dark ice shows
// (the halo), the plane as three nested translucent fills (bright at the trace, fading with depth), fine
// striations along it, the snow packed in the surface gap (white, wide at the node, hair-thin at the tips,
// blobs of slush near the node as in the photograph), a crisp dark edge on its shadow side, and bubbles
// strung along the plane. Later, hackle (feathering) across the planes. On the white ground the halo and
// the edge carry it; over black ice the plane, the snow and the bubbles do.
//
// Black ice. Where a click opens the ice (and where a long dwell clears it), a window: the frost lifts to
// show the deep ice as the photograph shows it: dark teal plates mottled through the shared noise, the clear
// ice beside the fracture's bigger cracks lifting to teal and cyan, the planes teal under their cyan-white
// sheets (BODY and GLOW below), with a second layer of cracks below the surface (softer, cyan, a
// parallax of 45%), a third deeper still with old, healed, milky cracks and dim bubble columns (100%
// parallax), bright snow flecks and bubbles near the surface, and a faint sheen. The parallax follows the
// pointer and the window's place on the screen, a few pixels at most. Its edge is a threshold through a
// noise field: irregular and granular, opening outward, frosting back from the edge inward.
//
// Tiers (governor.ts): 1 drops the deepest layer, 2 the middle one as well and draws tiles at CSS
// resolution; the surface stays.
//
// Text. Ice passes behind text. Under each line of text near ice a tight, soft veil of the ground's colour
// (over black ice 0.62 under dark ink, 0.86 under muted ink; 0.45 over cracks alone) keeps it at 4.5:1 or better.
//
// The ghost pointer's fractures (Group.ghost; components/room/ghost.ts) are drawn the same way on tiles of their own,
// in a layer at GHOST_OPACITY over the visitor's, and their windows of black ice at the same strength: a ghost of a
// crack, which heals in a few seconds (network.ts, GHOST_LINGER).
//
// Covers. Where no ice may be seen at all (the sled team's strip), the ground's own colour is laid over the
// tiles and the windows, feathered at its edge: a fracture that runs under it fades out there with no line,
// and the fixed frost and spindrift, which lie over this host, pass over it as over any ground.

import type { Crack, Group, Network } from './network';
import { rng, mix, noiseTex, grainCanvas, smooth, TEX_N } from './noise';

const T = 256;
/** the strength the ghost pointer's fractures are seen at (Jack, November 5, 2026: "maybe it's at like half opacity") */
const GHOST_OPACITY = 0.5;
/** a ghost's tile's key, above any visitor's (ty * 64 + tx) */
const GHOST_KEY = 1 << 20;
/** A cover's feathers (setCover), px: inside the rectangle at its top, and across its left edge and its foot
 * (from OUT px outside to IN px inside). */
const COVER_TOP = 40;
const COVER_LEFT_OUT = 8;
const COVER_LEFT_IN = 22;
const COVER_FOOT_OUT = 6;
const COVER_FOOT_IN = 6;
/** a mask's stops for an eased edge: clear at `a`, solid at `b` (CSS lengths along the gradient line) */
const feather = (a: string, b: string) =>
  [0, 0.1, 0.25, 0.4, 0.5, 0.6, 0.75, 0.9, 1].map((u) => `rgba(0,0,0,${(u * u * (3 - 2 * u)).toFixed(3)}) calc(${a} + (${b} - ${a}) * ${u})`).join(', ');
const VX = 0.36;
const VY = 0.93;
const PP = 12;

// colours: the photograph's dark ice, its planes and its snow. Re-sampled on 2 October 2026 from the regraded
// photograph's 2200 px rendition (the clear ice is now a deep teal, cyan nearer the cracks, the snow in the
// fractures white): every colour keeps the OKLab lightness it had (so every contrast is as it was) and
// takes the photograph's own hue and chroma at that lightness (the median of its pixels within 0.015 L;
// hue about 207 to 215). The window's own colours are BODY and GLOW below. The light tones
// keep their old chroma, turned from blue to the photograph's brightest cyan (hue 218), since its
// highlights are neutral snow; but the plane sheet is a cyan-white (chroma 0.04 at hue 212, the
// photograph's mid-tones): laid at 0.36 over black ice it makes the cyan beside the cracks (the most a
// sheet that light can carry; a fainter cyan along the cracks on the white ground). The snow stays white.
// Old values, for the record: window 10,14,17 / 14,19,23 / 21,28,33 / 31,39,45 / 44,53,60; DARK 17,23,28;
// PLANE 224,233,240; EDGE 34,48,60; STRIA 28,40,52; deep blues 130,160,190 and 122,152,184.
const DARK = '11,25,27';
const PLANE = '202,239,247';
const SNOW = '243,246,248';
const EDGE = '17,52,57';
const STRIA = '16,43,48';

// The black ice itself (October 2, second pass), from the photograph's own distribution: its 2200 px
// rendition at the size the page shows it. BODY is the open ice between the cracks, darkest plate to clear
// teal: the colours at the 10th, 25th, 40th, 50th, 60th and 70th percentiles of its ice pixels (snow left
// out), laid over the window through the shared noise, so the plates are mottled, never flat. GLOW is the
// clear ice beside a crack: the colour of the photograph's pixels at each distance (CSS px at the page's
// size) from its snow-filled cracks (the median pixel by lightness at that distance), from the dark plates
// about 60 px out to the cyan at the crack. It is drawn leaning to the plane's side (brighter and wider there,
// narrower on the other) and wider and narrower along the crack, as the photograph's is, and the deep
// layer's mottling and specks lie over it, so it is never a smooth tube.
const BODY: number[][] = [
  [4, 8, 9],
  [6, 14, 15],
  [10, 24, 26],
  [14, 35, 39],
  [18, 53, 59],
  [29, 75, 84],
];
const GLOW_AT: number[][] = [
  [62, 6, 15, 16],
  [49, 12, 45, 51],
  [35, 13, 60, 67],
  [25, 27, 85, 95],
  [18, 33, 96, 107],
  [13, 40, 105, 117],
  [9, 60, 120, 133],
  [6, 79, 135, 148],
  [4, 103, 149, 160],
  [2, 161, 179, 185],
];
/** GLOW_AT in finer steps (outermost first), so the bands drawn one over another do not show as rings */
const GLOW: { d: number; css: string }[] = (() => {
  const out: { d: number; css: string }[] = [];
  for (let k = 0; k < GLOW_AT.length - 1; k++) {
    const a = GLOW_AT[k];
    const b = GLOW_AT[k + 1];
    const m = a[0] - b[0] > 8 ? 4 : 2;
    for (let q = 0; q < m; q++) {
      const f = q / m;
      out.push({ d: a[0] + (b[0] - a[0]) * f, css: `rgb(${[1, 2, 3].map((i) => Math.round(a[i] + (b[i] - a[i]) * f)).join(',')})` });
    }
  }
  const z = GLOW_AT[GLOW_AT.length - 1];
  out.push({ d: z[0], css: `rgb(${z[1]},${z[2]},${z[3]})` });
  return out;
})();
/** the planes' teal under the cyan-white sheet the tiles draw (the photograph's crack planes), fading across the plane */
const PLANE_TEAL = ['rgba(106,149,159,1)', 'rgba(81,135,147,1)'];
const PLANE_TEAL_END = 'rgba(12,45,51,0)';

interface Tile {
  key: number;
  tx: number;
  ty: number;
  c: HTMLCanvasElement;
  g: CanvasRenderingContext2D;
  dpr: number;
  groups: Set<number>;
  grain: CanvasPattern | null;
  ghost: boolean;
}

interface CrackPaint {
  /** last vertex stamped */
  st: number;
  /** path length at vertex st */
  L: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  heal: Path2D;
  tiles: Set<number>;
  feather: number;
  erased: boolean;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
  /** the veil over black ice this line's ink needs for 4.5:1 (0.62 dark ink, 0.86 muted) */
  k?: number;
}

const P = (c: Crack) => c.paint as CrackPaint | undefined;

/** One window of black ice. */
class Win {
  readonly g: Group;
  readonly R: number;
  readonly S: number;
  readonly x0: number;
  readonly y0: number;
  readonly view: HTMLCanvasElement;
  private vg: CanvasRenderingContext2D;
  private n: number;
  private field: Uint8Array;
  private mask: HTMLCanvasElement;
  private mg: CanvasRenderingContext2D;
  private img: ImageData;
  deep: HTMLCanvasElement | null = null;
  mid: HTMLCanvasElement | null = null;
  /** the ice itself: plates and open ice from the photograph, mottled (half CSS resolution, made once) */
  private body: HTMLCanvasElement;
  /** the clear ice beside this fracture's bigger cracks and their planes' teal (CSS resolution, drawn as they grow) */
  private glow: HTMLCanvasElement;
  private gg: CanvasRenderingContext2D;
  private glowSt = new Map<number, number>();
  open = -1;
  par = { x: 0, y: 0 };
  dpr: number;
  private seed: number;
  constructor(g: Group, hostLeft: number, hostTop: number, dpr: number, layer: HTMLElement) {
    this.g = g;
    this.R = g.win!.R;
    this.S = Math.ceil(this.R * 2.9);
    this.dpr = dpr;
    this.x0 = Math.round(g.x - hostLeft - this.S / 2);
    this.y0 = Math.round(g.y - hostTop - this.S / 2);
    this.seed = mix(g.id, g.x, g.y, 77);
    const v = document.createElement('canvas');
    v.width = v.height = Math.ceil(this.S * dpr);
    Object.assign(v.style, { position: 'absolute', left: `${this.x0}px`, top: `${this.y0}px`, width: `${this.S}px`, height: `${this.S}px` });
    if (g.ghost) v.style.opacity = String(GHOST_OPACITY);
    layer.appendChild(v);
    this.view = v;
    this.vg = v.getContext('2d')!;
    // the frost edge: a field of radial falloff (an irregular outline) plus noise; the window is open where
    // the field passes a threshold
    const n = (this.n = Math.ceil(this.S / 2));
    this.field = new Uint8Array(n * n);
    const t = noiseTex();
    const r = rng(this.seed);
    const ox = Math.floor(r() * 256);
    const oy = Math.floor(r() * 256);
    const gx = Math.floor(r() * 256);
    const gy = Math.floor(r() * 256);
    const bx = Math.floor(r() * 256);
    const by = Math.floor(r() * 256);
    const a2 = r() * 6.28;
    const a3 = r() * 6.28;
    const c2 = Math.cos(a2) * 0.2;
    const s2 = Math.sin(a2) * 0.2;
    const c3 = Math.cos(a3) * 0.12;
    const s3 = Math.sin(a3) * 0.12;
    const half = this.S / 2;
    const R = this.R;
    // the body: the photograph's ice colours, chosen through a third sample of the noise (plates about 64 px
    // across, with finer mottling), lighter toward the frost at the rim, as the window was before
    const body = document.createElement('canvas');
    body.width = body.height = n;
    const bctx = body.getContext('2d')!;
    const bimg = bctx.createImageData(n, n);
    const bd = bimg.data;
    for (let j = 0; j < n; j++) {
      const y = j * 2 + 1 - half;
      for (let i = 0; i < n; i++) {
        const x = i * 2 + 1 - half;
        const d = Math.hypot(x, y) || 1;
        const co = x / d;
        const si = y / d;
        const cos2 = co * co - si * si;
        const sin2 = 2 * co * si;
        const cos3 = 4 * co * co * co - 3 * co;
        const sin3 = 3 * si - 4 * si * si * si;
        const rr = R * (1 + c2 * cos2 + s2 * sin2 + c3 * cos3 + s3 * sin3);
        const base = 1 - d / rr;
        const nz = t[(((j * 2 + oy) & 255) * TEX_N) + ((i * 2 + ox) & 255)];
        const grain = t[(((j * 2 + gy) & 255) * TEX_N) + ((i * 2 + gx) & 255)] * 0.15;
        const f = base + 0.27 * nz + grain;
        this.field[j * n + i] = Math.max(0, Math.min(255, Math.round(((f + 0.4) / 1.65) * 255)));
        const bv = t[(((j + by) & 255) * TEX_N) + ((i + bx) & 255)];
        const u = Math.min(1, Math.max(0, 0.36 + 1.25 * bv + 0.15 * smooth((d / R - 0.72) / 0.5))) * (BODY.length - 1);
        const k0 = Math.min(BODY.length - 2, Math.floor(u));
        const fu = u - k0;
        const o = (j * n + i) * 4;
        bd[o] = BODY[k0][0] + (BODY[k0 + 1][0] - BODY[k0][0]) * fu;
        bd[o + 1] = BODY[k0][1] + (BODY[k0 + 1][1] - BODY[k0][1]) * fu;
        bd[o + 2] = BODY[k0][2] + (BODY[k0 + 1][2] - BODY[k0][2]) * fu;
        bd[o + 3] = 255;
      }
    }
    bctx.putImageData(bimg, 0, 0);
    this.body = body;
    this.glow = document.createElement('canvas');
    this.glow.width = this.glow.height = this.S;
    this.gg = this.glow.getContext('2d')!;
    this.mask = document.createElement('canvas');
    this.mask.width = this.mask.height = n;
    this.mg = this.mask.getContext('2d')!;
    this.img = this.mg.createImageData(n, n);
    // little-endian RGBA: white, alpha in the top byte; pixels bucketed by field value
    this.px = new Uint32Array(this.img.data.buffer);
    this.px.fill(0x00ffffff);
    const f = this.field;
    const starts = new Uint32Array(257);
    for (let k = 0; k < f.length; k++) starts[f[k] + 1]++;
    for (let v = 0; v < 256; v++) starts[v + 1] += starts[v];
    const fill = starts.slice(0, 256);
    const order = new Uint32Array(f.length);
    for (let k = 0; k < f.length; k++) order[fill[f[k]]++] = k;
    this.starts = starts;
    this.order = order;
  }
  private px: Uint32Array;
  private starts: Uint32Array;
  private order: Uint32Array;
  private lut = new Uint8Array(256);

  /** The mask for an opening 0..1 (0 shut, 1 open to about R). */
  setOpen(o: number): boolean {
    const q = Math.round(o * 80) / 80;
    if (q === this.open) return false;
    this.open = q;
    const tf = 1.25 + (0.02 - 1.25) * q;
    const t8 = ((tf + 0.4) / 1.65) * 255;
    const lut = new Uint8Array(256);
    for (let v = 0; v < 256; v++) lut[v] = Math.round((0.3 * smooth((v - (t8 - 16)) / 12) + 0.7 * smooth((v - (t8 - 2)) / 12)) * 250);
    const px = this.px;
    const prev = this.lut;
    // only the field values whose alpha changed: the pixels near the threshold
    for (let v = 0; v < 256; v++) {
      if (lut[v] === prev[v]) continue;
      const a = (lut[v] << 24) | 0xffffff;
      for (let k = this.starts[v]; k < this.starts[v + 1]; k++) px[this.order[k]] = a;
    }
    this.lut = lut;
    this.mg.putImageData(this.img, 0, 0);
    return true;
  }

  /**
   * The clear ice either side of this fracture's primaries and secondaries, and their planes' teal, drawn
   * step by step as the cracks grow (only the new steps). Drawn with 'lighten', so wherever bands overlap the
   * brighter wins: each point takes the photograph's colour at its distance from the nearest crack, in any
   * order. At most `budget` steps a frame (a fast fracture's first burst is spread over a few frames).
   * Returns whether anything was drawn.
   */
  drawGlow(hostLeft: number, hostTop: number, budget = 12): boolean {
    const g = this.gg;
    const S = this.S;
    const ox = hostLeft + this.x0;
    const oy = hostTop + this.y0;
    let drew = false;
    g.globalCompositeOperation = 'lighten';
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (const c of this.g.cracks) {
      if (c.rank > 1) continue;
      const pts = c.pts;
      const n = pts.length / 2;
      if (budget <= 0) break;
      const st = this.glowSt.get(c.id) ?? 0;
      const last = Math.min(c.state === 0 ? n - 2 : n - 1, st + budget);
      if (last <= st) continue;
      budget -= last - st;
      const sc = c.rank === 0 ? 0.85 : 0.45;
      const reach = GLOW_AT[0][0] * sc * 1.8 + 4;
      const w0 = Math.max(0.5, c.w0);
      const t = noiseTex();
      const row = ((c.id * 37) & 255) * TEX_N;
      let L = 0;
      for (let i = 1; i <= st; i++) L += Math.hypot(pts[i * 2] - pts[i * 2 - 2], pts[i * 2 + 1] - pts[i * 2 - 1]);
      for (let a = st; a < last; a += 3) {
        const b = Math.min(last, a + 3);
        let x0 = Infinity;
        let y0 = Infinity;
        let x1 = -Infinity;
        let y1 = -Infinity;
        let dsum = 0;
        let lx = 0;
        let ly = 0;
        for (let i = a; i <= b; i++) {
          const x = pts[i * 2] - ox;
          const y = pts[i * 2 + 1] - oy;
          x0 = Math.min(x0, x);
          y0 = Math.min(y0, y);
          x1 = Math.max(x1, x);
          y1 = Math.max(y1, y);
          dsum += c.ds[i];
          if (i > a) L += Math.hypot(pts[i * 2] - pts[i * 2 - 2], pts[i * 2 + 1] - pts[i * 2 - 1]);
        }
        const m = b - a + 1;
        // the plane's lean here (as the tiles draw it), for the side the glow leans to
        {
          const i0 = Math.max(0, a - 1);
          const i1 = Math.min(n - 1, b + 1);
          let tx = pts[i1 * 2] - pts[i0 * 2];
          let ty = pts[i1 * 2 + 1] - pts[i0 * 2 + 1];
          const tl = Math.hypot(tx, ty) || 1;
          tx /= tl;
          ty /= tl;
          const tilt = c.ts[Math.round((a + b) / 2)];
          lx = VX - ty * tilt;
          ly = VY + tx * tilt;
          const ll = Math.hypot(lx, ly) || 1;
          lx /= ll;
          ly /= ll;
        }
        if (x1 < -reach || y1 < -reach || x0 > S + reach || y0 > S + reach) continue;
        // a step at a time: narrower toward a tip, as the crack is, and wider and narrower along it (the
        // shared noise), each band centred a little toward the plane's side (wider there, narrower opposite)
        let Ls = L;
        for (let i = b; i > a; i--) Ls -= Math.hypot(pts[i * 2] - pts[i * 2 - 2], pts[i * 2 + 1] - pts[i * 2 - 1]);
        for (let i = a; i < b; i++) {
          Ls += Math.hypot(pts[i * 2 + 2] - pts[i * 2], pts[i * 2 + 3] - pts[i * 2 + 1]);
          const taper = Math.max(0.08, Math.min(1, Math.pow((c.ws[i] + c.ws[i + 1]) / 2 / w0, 1.7)));
          const along = Math.max(0.4, Math.min(1.2, 0.88 + 0.6 * t[row + ((Math.round(Ls / 5) + 64) & 255)]));
          const k = sc * taper * along;
          const xa = pts[i * 2] - ox;
          const ya = pts[i * 2 + 1] - oy;
          const xb = pts[i * 2 + 2] - ox;
          const yb = pts[i * 2 + 3] - oy;
          for (const s of GLOW) {
            const sh = s.d * k * 0.45;
            g.strokeStyle = s.css;
            g.lineWidth = 2 * s.d * k;
            g.beginPath();
            g.moveTo(xa + lx * sh, ya + ly * sh);
            g.lineTo(xb + lx * sh, yb + ly * sh);
            g.stroke();
          }
        }
        // the plane's teal, from the trace across the plane, fading with depth
        const pl = new Path2D();
        pl.moveTo(pts[a * 2] - ox, pts[a * 2 + 1] - oy);
        for (let i = a + 1; i <= b; i++) pl.lineTo(pts[i * 2] - ox, pts[i * 2 + 1] - oy);
        for (let i = b; i >= a; i--) {
          const i0 = Math.max(0, i - 1);
          const i1 = Math.min(n - 1, i + 1);
          let tx = pts[i1 * 2] - pts[i0 * 2];
          let ty = pts[i1 * 2 + 1] - pts[i0 * 2 + 1];
          const tl = Math.hypot(tx, ty) || 1;
          tx /= tl;
          ty /= tl;
          const d = c.ds[i];
          pl.lineTo(pts[i * 2] - ox + VX * d - ty * c.ts[i] * d, pts[i * 2 + 1] - oy + VY * d + tx * c.ts[i] * d);
        }
        pl.closePath();
        const mx = (pts[a * 2] + pts[b * 2]) / 2 - ox;
        const my = (pts[a * 2 + 1] + pts[b * 2 + 1]) / 2 - oy;
        const dm = dsum / m;
        const gr = g.createLinearGradient(mx, my, mx + lx * dm * 1.15, my + ly * dm * 1.15);
        gr.addColorStop(0, PLANE_TEAL[c.rank]);
        gr.addColorStop(1, PLANE_TEAL_END);
        g.fillStyle = gr;
        g.fill(pl);
        drew = true;
      }
      this.glowSt.set(c.id, last);
    }
    g.globalCompositeOperation = 'source-over';
    return drew;
  }

  /** The deepest layer: mottling, old healed cracks, deep cracks, dim bubble columns (CSS resolution). */
  buildDeep() {
    const S = this.S + PP * 2;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d')!;
    const r = rng(this.seed + 1);
    const cx = S / 2;
    const cy = S / 2;
    const R = this.R;
    for (let i = 0; i < 9; i++) {
      const x = cx + (r() - 0.5) * R * 1.6;
      const y = cy + (r() - 0.5) * R * 1.6;
      const rad = R * (0.18 + 0.32 * r());
      const grd = g.createRadialGradient(x, y, 0, x, y, rad);
      const light = i % 2 === 0;
      grd.addColorStop(0, light ? 'rgba(29,76,84,0.26)' : 'rgba(2,5,7,0.3)');
      grd.addColorStop(1, light ? 'rgba(29,76,84,0)' : 'rgba(2,5,7,0)');
      g.fillStyle = grd;
      g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    g.lineCap = 'round';
    g.lineJoin = 'round';
    // healed cracks: wide, milky, soft
    const healed = 1 + Math.floor(r() * 2.6);
    for (let k = 0; k < healed; k++) {
      const pts = walk(r, cx + (r() - 0.5) * R * 0.6, cy + (r() - 0.5) * R * 0.6, R * (0.8 + 0.6 * r()), 0.4);
      for (const [w, a] of [
        [11, 0.025],
        [6, 0.035],
        [2.5, 0.05],
        [0.9, 0.07],
      ]) {
        g.strokeStyle = `rgba(202,221,226,${a})`;
        g.lineWidth = w;
        poly(g, pts);
        g.stroke();
      }
    }
    // the third set of cracks: cyan, soft, each with a faint plane
    const deep = 3 + Math.floor(r() * 4);
    for (let k = 0; k < deep; k++) {
      const pts = walk(r, cx + (r() - 0.5) * R, cy + (r() - 0.5) * R, R * (0.4 + 0.7 * r()), 0.55);
      g.fillStyle = 'rgba(131,163,171,0.035)';
      ribbon(g, pts, VX * 6, VY * 6);
      g.strokeStyle = `rgba(119,156,165,${(0.08 + 0.07 * r()).toFixed(3)})`;
      g.lineWidth = 0.8 + r() * 0.8;
      poly(g, pts);
      g.stroke();
    }
    // dim bubble columns, seen obliquely: short dotted streaks along the line of sight
    const cols = 12 + Math.floor(r() * 14);
    for (let k = 0; k < cols; k++) {
      const x = cx + (r() - 0.5) * R * 2;
      const y = cy + (r() - 0.5) * R * 2;
      const m = 2 + Math.floor(r() * 6);
      const gap = 1.4 + r() * 1.6;
      const a = 0.07 + 0.13 * r();
      g.fillStyle = `rgba(192,214,221,${a.toFixed(3)})`;
      for (let q = 0; q < m; q++) {
        g.beginPath();
        g.arc(x + VX * gap * q, y + VY * gap * q, 0.5 + r() * 0.8, 0, Math.PI * 2);
        g.fill();
      }
    }
    this.deep = c;
  }

  /** The middle layer: a second set of cracks, sharper bubbles, and snow flecks near the surface. */
  buildMid() {
    const S = this.S + PP * 2;
    const dpr = this.dpr;
    const c = document.createElement('canvas');
    c.width = c.height = Math.ceil(S * dpr);
    const g = c.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const r = rng(this.seed + 2);
    const cx = S / 2;
    const cy = S / 2;
    const R = this.R;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    const n = 2 + Math.floor(r() * 4);
    for (let k = 0; k < n; k++) {
      const pts = walk(r, cx + (r() - 0.5) * R, cy + (r() - 0.5) * R, R * (0.4 + 0.8 * r()), 0.45);
      for (const f of [1, 0.75, 0.5, 0.25]) {
        g.fillStyle = 'rgba(196,218,225,0.03)';
        ribbon(g, pts, VX * 9 * f, VY * 9 * f);
      }
      g.strokeStyle = `rgba(172,203,212,${(0.2 + 0.12 * r()).toFixed(3)})`;
      g.lineWidth = 0.6 + r() * 0.5;
      poly(g, pts);
      g.stroke();
    }
    // bubbles: clusters and singles, brighter than the deep ones
    const b = 60 + Math.floor(r() * 70);
    for (let k = 0; k < b; k++) {
      let x = cx + (r() - 0.5) * R * 2.1;
      let y = cy + (r() - 0.5) * R * 2.1;
      const m = r() < 0.3 ? 2 + Math.floor(r() * 4) : 1;
      for (let q = 0; q < m; q++) {
        const rad = 0.35 + r() * 1.15;
        g.fillStyle = `rgba(229,239,242,${(0.38 + 0.42 * r()).toFixed(3)})`;
        g.beginPath();
        g.ellipse(x, y, rad, rad * (0.6 + 0.4 * r()), r() * 3.14, 0, Math.PI * 2);
        g.fill();
        x += (r() - 0.5) * 4;
        y += (r() - 0.5) * 4;
      }
    }
    // snow flecks lying on the surface, as in the photograph
    const f = 22 + Math.floor(r() * 34);
    for (let k = 0; k < f; k++) {
      const x = cx + (r() - 0.5) * R * 2.1;
      const y = cy + (r() - 0.5) * R * 2.1;
      const rad = 0.9 + r() * 2.8;
      const rot = r() * 3.14;
      const sq = 0.45 + 0.45 * r();
      g.fillStyle = 'rgba(0,0,0,0.22)';
      g.beginPath();
      g.ellipse(x + 0.5, y + 0.7, rad, rad * sq, rot, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = `rgba(240,244,247,${(0.55 + 0.38 * r()).toFixed(3)})`;
      g.beginPath();
      g.ellipse(x, y, rad, rad * sq, rot, 0, Math.PI * 2);
      g.fill();
    }
    this.mid = c;
  }

  /** Composite: the dark ice, the layers at their parallax, the sheen, cut by the frost edge. */
  composite(tier: number, veil: Rect[]) {
    const g = this.vg;
    const S = this.S;
    const dpr = this.dpr;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.clearRect(0, 0, S, S);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(this.body, 0, 0, S, S);
    // the clear ice by the cracks, with the cracks the tiles draw (no parallax); the deep layer over both
    g.globalCompositeOperation = 'lighten';
    g.drawImage(this.glow, 0, 0, S, S);
    g.globalCompositeOperation = 'source-over';
    if (this.deep && tier < 1) g.drawImage(this.deep, -PP + this.par.x, -PP + this.par.y, S + PP * 2, S + PP * 2);
    if (this.mid && tier < 2) g.drawImage(this.mid, -PP + this.par.x * 0.45, -PP + this.par.y * 0.45, S + PP * 2, S + PP * 2);
    // a faint sheen on the surface, sliding the other way
    const sx = -this.par.x * 1.5;
    const sh = g.createLinearGradient(S * 0.15 + sx, 0, S * 0.85 + sx, S);
    sh.addColorStop(0, 'rgba(255,255,255,0)');
    sh.addColorStop(0.46, 'rgba(233,243,246,0.065)');
    sh.addColorStop(0.54, 'rgba(233,243,246,0.065)');
    sh.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = sh;
    g.fillRect(0, 0, S, S);
    g.globalCompositeOperation = 'destination-in';
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(this.mask, 0, 0, S, S);
    g.globalCompositeOperation = 'source-over';
  }

  free() {
    this.view.remove();
    this.view.width = this.view.height = 0;
    this.mask.width = this.mask.height = 0;
    this.body.width = this.body.height = 0;
    this.glow.width = this.glow.height = 0;
    if (this.deep) this.deep.width = this.deep.height = 0;
    if (this.mid) this.mid.width = this.mid.height = 0;
    this.deep = this.mid = null;
  }
  bytes() {
    let b = this.view.width * this.view.height * 4 + this.n * this.n * 9 + this.S * this.S * 4;
    if (this.deep) b += this.deep.width * this.deep.height * 4;
    if (this.mid) b += this.mid.width * this.mid.height * 4;
    return b;
  }
}

/** A gently wandering line across the window, for the deeper layers. */
function walk(r: () => number, x: number, y: number, len: number, wander: number): number[] {
  let a = r() * Math.PI * 2;
  const pts = [x - (Math.cos(a) * len) / 2, y - (Math.sin(a) * len) / 2];
  let s = 0;
  let px = pts[0];
  let py = pts[1];
  while (s < len) {
    const st = 10 + r() * 16;
    a += (r() - 0.5) * wander + (r() < 0.06 ? (r() - 0.5) * 0.7 : 0);
    px += Math.cos(a) * st;
    py += Math.sin(a) * st;
    pts.push(px, py);
    s += st;
  }
  return pts;
}
function poly(g: CanvasRenderingContext2D, pts: number[]) {
  g.beginPath();
  g.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
}
function ribbon(g: CanvasRenderingContext2D, pts: number[], ox: number, oy: number) {
  g.beginPath();
  g.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
  for (let i = pts.length - 2; i >= 0; i -= 2) g.lineTo(pts[i] + ox, pts[i + 1] + oy);
  g.closePath();
  g.fill();
}

// per-stamp scratch arrays
const MAXV = 512;
const VXs = new Float32Array(MAXV);
const VYs = new Float32Array(MAXV);
const NXs = new Float32Array(MAXV);
const NYs = new Float32Array(MAXV);
const OXs = new Float32Array(MAXV);
const OYs = new Float32Array(MAXV);
const ONs = new Float32Array(MAXV);
const Ws = new Float32Array(MAXV);
const Ls = new Float32Array(MAXV);

export class Painter {
  readonly host: HTMLDivElement;
  private winLayer: HTMLDivElement;
  private tileLayer: HTMLDivElement;
  private ghostLayer: HTMLDivElement;
  private coverLayer: HTMLDivElement;
  private veilLayer: HTMLDivElement;
  readonly railVeil: HTMLDivElement;
  private tiles = new Map<number, Tile>();
  private wins = new Map<number, Win>();
  hostLeft = 0;
  hostTop = 0;
  W = 0;
  H = 0;
  dpr = 1;
  tier = 0;
  S = 1;
  private occ = new Uint8Array(0);
  private ocols = 0;
  private orows = 0;
  private occDirty = false;
  private colText: { r: Rect; el: HTMLDivElement; on: number }[] = [];
  private railText: { r: Rect; el: HTMLDivElement; on: number }[] = [];
  private veilAt = 0;
  private veilScroll = -1;
  private featherQ: { c: Crack; level: number }[] = [];
  private roundRobin = 0;

  constructor(room: HTMLElement, before: Element | null) {
    const host = document.createElement('div');
    host.setAttribute('aria-hidden', 'true');
    host.dataset.ice = '';
    Object.assign(host.style, { position: 'absolute', left: '0', top: '0', width: '0', height: '0', overflow: 'hidden', pointerEvents: 'none', zIndex: '0', contain: 'strict' });
    const layer = () => {
      const d = document.createElement('div');
      Object.assign(d.style, { position: 'absolute', inset: '0' });
      host.appendChild(d);
      return d;
    };
    this.winLayer = layer();
    this.tileLayer = layer();
    this.ghostLayer = layer();
    this.ghostLayer.style.opacity = String(GHOST_OPACITY);
    this.coverLayer = layer();
    this.veilLayer = layer();
    const parent = before?.parentElement ?? room;
    parent.insertBefore(host, before && before.parentElement === parent ? before : null);
    this.host = host;
    const rv = document.createElement('div');
    rv.setAttribute('aria-hidden', 'true');
    rv.dataset.iceVeil = '';
    Object.assign(rv.style, { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: '0' });
    parent.insertBefore(rv, host.nextSibling);
    this.railVeil = rv;
  }

  /** Place the host over the ice (document px). Clears everything drawn. */
  layout(left: number, top: number, W: number, H: number, S: number) {
    this.clear();
    this.hostLeft = left;
    this.hostTop = top;
    this.W = W;
    this.H = H;
    this.S = S;
    const roomTop = (this.host.offsetParent as HTMLElement | null)?.getBoundingClientRect().top ?? 0;
    const roomDocTop = roomTop + window.scrollY;
    const roomLeft = (this.host.offsetParent as HTMLElement | null)?.getBoundingClientRect().left ?? 0;
    Object.assign(this.host.style, { left: `${left - roomLeft}px`, top: `${top - roomDocTop}px`, width: `${W}px`, height: `${H}px` });
    this.ocols = Math.ceil(W / 32) + 1;
    this.orows = Math.ceil(H / 32) + 1;
    this.occ = new Uint8Array(this.ocols * this.orows);
  }

  /**
   * Places where no ice is seen (document px): the ground's colour over the tiles and the windows, solid
   * within the rectangle and feathered at its edges (two masks, one across and one down, so the corner is
   * soft too). The feather lies inside the rectangle at its top (the sled team's strip is empty there) and
   * across its left edge and its foot (the team's ground line is a little above the foot), so the narrow
   * white above and below the strip keeps its ice. The rectangle runs to the window's right edge.
   */
  setCover(rects: Rect[]) {
    this.coverLayer.replaceChildren();
    for (const r of rects) {
      const across = document.createElement('div');
      const down = document.createElement('div');
      const top = Math.min(COVER_TOP, r.h * 0.3);
      const mx = `linear-gradient(to right, ${feather('0px', `${COVER_LEFT_OUT + COVER_LEFT_IN}px`)})`;
      const my = `linear-gradient(to bottom, ${feather('0px', `${top.toFixed(1)}px`)}, ${feather('100%', `100% - ${COVER_FOOT_OUT + COVER_FOOT_IN}px`).split(', ').reverse().join(', ')})`;
      Object.assign(across.style, {
        position: 'absolute',
        left: `${r.x - this.hostLeft - COVER_LEFT_OUT}px`,
        top: `${r.y - this.hostTop}px`,
        width: `${r.w + COVER_LEFT_OUT}px`,
        height: `${r.h + COVER_FOOT_OUT}px`,
        maskImage: mx,
        webkitMaskImage: mx,
      });
      Object.assign(down.style, { position: 'absolute', inset: '0', background: 'var(--ice-ground, var(--ambient))', maskImage: my, webkitMaskImage: my });
      across.appendChild(down);
      this.coverLayer.appendChild(across);
    }
  }

  /** Text lines over the ice: the column's (document px) and the pinned rail's (viewport px). */
  setText(col: Rect[], rail: Rect[]) {
    for (const t of this.colText) t.el.remove();
    for (const t of this.railText) t.el.remove();
    const mk = (r: Rect, parent: HTMLElement, x: number, y: number) => {
      const el = document.createElement('div');
      Object.assign(el.style, {
        position: 'absolute',
        left: `${x - 3}px`,
        top: `${y - 2}px`,
        width: `${r.w + 6}px`,
        height: `${r.h + 4}px`,
        borderRadius: '6px',
        // the day ground's colour: the ice is only ever on it (where the bank is still, on its white panel
        // before the room's own ground has turned, so not --ambient)
        background: 'var(--ice-ground, var(--day-ground, var(--ambient)))',
        boxShadow: '0 0 7px 4px var(--ice-ground, var(--day-ground, var(--ambient)))',
        opacity: '0',
        transition: 'opacity 500ms ease',
      });
      parent.appendChild(el);
      return el;
    };
    this.colText = col.map((r) => ({ r, el: mk(r, this.veilLayer, r.x - this.hostLeft, r.y - this.hostTop), on: 0 }));
    this.railText = rail.map((r) => ({ r, el: mk(r, this.railVeil, r.x, r.y), on: 0 }));
    this.occDirty = true;
  }

  // --- tiles ---
  private tile(tx: number, ty: number, ghost: boolean): Tile | null {
    if (tx < 0 || ty < 0 || tx * T >= this.W || ty * T >= this.H) return null;
    const key = ty * 64 + tx + (ghost ? GHOST_KEY : 0);
    let t = this.tiles.get(key);
    if (!t) {
      const c = document.createElement('canvas');
      c.width = c.height = Math.round(T * this.dpr);
      Object.assign(c.style, { position: 'absolute', left: `${tx * T}px`, top: `${ty * T}px`, width: `${T}px`, height: `${T}px` });
      (ghost ? this.ghostLayer : this.tileLayer).appendChild(c);
      const g = c.getContext('2d')!;
      t = { key, tx, ty, c, g, dpr: this.dpr, groups: new Set(), grain: null, ghost };
      this.tiles.set(key, t);
    }
    return t;
  }
  private freeTile(t: Tile) {
    t.c.remove();
    t.c.width = t.c.height = 0;
    this.tiles.delete(t.key);
  }
  private onTiles(x0: number, y0: number, x1: number, y1: number, ghost: boolean, fn: (t: Tile) => void) {
    const tx0 = Math.max(0, Math.floor(x0 / T));
    const ty0 = Math.max(0, Math.floor(y0 / T));
    const tx1 = Math.floor(x1 / T);
    const ty1 = Math.floor(y1 / T);
    for (let ty = ty0; ty <= ty1; ty++)
      for (let tx = tx0; tx <= tx1; tx++) {
        const t = this.tile(tx, ty, ghost);
        if (!t) continue;
        t.g.setTransform(t.dpr, 0, 0, t.dpr, -tx * T * t.dpr, -ty * T * t.dpr);
        fn(t);
      }
  }

  /** Stamp the new steps of a crack onto its tiles (all of them if final). */
  stamp(c: Crack, final: boolean) {
    let p = P(c);
    if (!p) {
      p = { st: 0, L: c.lenOff, x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, heal: new Path2D(), tiles: new Set(), feather: 0, erased: false };
      c.paint = p;
    }
    const n = c.pts.length / 2;
    const b = final ? n - 1 : n - 2;
    let a = p.st;
    if (b <= a || (!final && b - a < 3)) return;
    if (b - a + 1 > MAXV) {
      // very long jumps (debug runs): in pieces
      while (b - a + 1 > MAXV) {
        this.stampRange(c, p, a, a + MAXV - 1, n);
        a = p.st;
      }
    }
    this.stampRange(c, p, a, b, n);
  }

  private stampRange(c: Crack, p: CrackPaint, a: number, b: number, n: number) {
    const pts = c.pts;
    const hl = this.hostLeft;
    const ht = this.hostTop;
    const m = b - a + 1;
    let L = p.L;
    let bx0 = Infinity;
    let by0 = Infinity;
    let bx1 = -Infinity;
    let by1 = -Infinity;
    let dmax = 0;
    for (let k = 0; k < m; k++) {
      const i = a + k;
      const x = pts[i * 2] - hl;
      const y = pts[i * 2 + 1] - ht;
      const i0 = Math.max(0, i - 1);
      const i1 = Math.min(n - 1, i + 1);
      let tx = pts[i1 * 2] - pts[i0 * 2];
      let ty = pts[i1 * 2 + 1] - pts[i0 * 2 + 1];
      const tl = Math.hypot(tx, ty) || 1;
      tx /= tl;
      ty /= tl;
      const nx = -ty;
      const ny = tx;
      const d = c.ds[i];
      const tilt = c.ts[i];
      const ox = VX * d + nx * tilt * d;
      const oy = VY * d + ny * tilt * d;
      if (k > 0) L += Math.hypot(x - VXs[k - 1], y - VYs[k - 1]);
      VXs[k] = x;
      VYs[k] = y;
      NXs[k] = nx;
      NYs[k] = ny;
      OXs[k] = ox;
      OYs[k] = oy;
      ONs[k] = ox * nx + oy * ny;
      Ws[k] = c.ws[i];
      Ls[k] = L;
      dmax = Math.max(dmax, d);
      bx0 = Math.min(bx0, x);
      by0 = Math.min(by0, y);
      bx1 = Math.max(bx1, x);
      by1 = Math.max(by1, y);
    }
    const pad = dmax * 1.8 + 12;
    bx0 -= pad;
    by0 -= pad;
    bx1 += pad;
    by1 += pad;
    p.x0 = Math.min(p.x0, bx0);
    p.y0 = Math.min(p.y0, by0);
    p.x1 = Math.max(p.x1, bx1);
    p.y1 = Math.max(p.y1, by1);
    p.st = b;
    p.L = L;
    const rank = c.rank;
    const S = this.S;
    const r = rng(mix(c.id, a, 31));
    // bands across the crack, as polygons: lo/hi offsets along the normal at each vertex
    const band = (path: Path2D, lo: (k: number) => number, hi: (k: number) => number) => {
      path.moveTo(VXs[0] + NXs[0] * lo(0), VYs[0] + NYs[0] * lo(0));
      for (let k = 1; k < m; k++) path.lineTo(VXs[k] + NXs[k] * lo(k), VYs[k] + NYs[k] * lo(k));
      for (let k = m - 1; k >= 0; k--) path.lineTo(VXs[k] + NXs[k] * hi(k), VYs[k] + NYs[k] * hi(k));
      path.closePath();
    };
    const lo = (k: number) => Math.min(0, ONs[k]) - Ws[k] / 2 - 1.3;
    const hi = (k: number) => Math.max(0, ONs[k]) + Ws[k] / 2 + 1.3;
    // the heal footprint
    band(p.heal, (k) => lo(k) - 7, (k) => hi(k) + 7);
    // and the plane's far side (it leans along the line of sight, not only across the crack)
    for (let k = 0; k < m; k++) {
      const cx = VXs[k] + OXs[k] * 0.95;
      const cy = VYs[k] + OYs[k] * 0.95;
      const rad = Math.hypot(OXs[k], OYs[k]) * 0.95 + 7;
      p.heal.moveTo(cx + rad, cy);
      p.heal.arc(cx, cy, rad, 0, Math.PI * 2);
    }
    // the step's mean normal and plane offset: gradients across the crack run along them
    let mnx = 0;
    let mny = 0;
    let mox = 0;
    let moy = 0;
    let mx = 0;
    let my = 0;
    for (let k = 0; k < m; k++) {
      mnx += NXs[k];
      mny += NYs[k];
      mox += OXs[k];
      moy += OYs[k];
      mx += VXs[k];
      my += VYs[k];
    }
    const nl = Math.hypot(mnx, mny) || 1;
    mnx /= nl;
    mny /= nl;
    mox /= m;
    moy /= m;
    mx /= m;
    my /= m;
    const mon = mox * mnx + moy * mny;
    const Lm = (Ls[0] + Ls[m - 1]) / 2;
    const nodeK = Math.exp(-Lm / (70 * S));
    // 1. the halo: the dark ice showing where the frost over the crack is broken, soft on both sides,
    // reaching over the plane's side; strongest near the node
    let halo: Path2D | null = null;
    let haloG: [number, number, number, number, number, number] | null = null;
    let haloA = 0;
    if (rank < 2) {
      halo = new Path2D();
      const out = rank === 0 ? 7 : 4.5;
      band(halo, (k) => lo(k) - out, (k) => hi(k) + out);
      const a0 = Math.min(0, mon) - 1.5 - out;
      const a1 = Math.max(0, mon) + 1.5 + out;
      haloG = [mx + mnx * a0, my + mny * a0, mx + mnx * a1, my + mny * a1, (0 - a0) / (a1 - a0), (mon - a0) / (a1 - a0)];
      haloA = (rank === 0 ? 0.13 : 0.085) * (1 + 1.3 * nodeK);
    }
    // 2. the plane: one sheet from the trace to its far edge, bright at the trace and fading with depth;
    // under a primary a broader, fainter, milky sheet as well
    const rib = new Path2D();
    rib.moveTo(VXs[0], VYs[0]);
    for (let k = 1; k < m; k++) rib.lineTo(VXs[k], VYs[k]);
    for (let k = m - 1; k >= 0; k--) rib.lineTo(VXs[k] + OXs[k], VYs[k] + OYs[k]);
    rib.closePath();
    let milk: Path2D | null = null;
    if (rank === 0) {
      milk = new Path2D();
      milk.moveTo(VXs[0], VYs[0]);
      for (let k = 1; k < m; k++) milk.lineTo(VXs[k], VYs[k]);
      for (let k = m - 1; k >= 0; k--) milk.lineTo(VXs[k] + OXs[k] * 1.7, VYs[k] + OYs[k] * 1.7);
      milk.closePath();
    }
    const ribA = rank === 0 ? 0.36 : rank === 1 ? 0.28 : 0.2;
    // 3. striations along the plane
    let striL: Path2D | null = null;
    if (rank < 2) {
      striL = new Path2D();
      for (const f of [0.3, 0.55, 0.8]) {
        for (let k = 0; k < m; k++) {
          const j = 1 + (mix(c.id, a + k, f * 100) % 100) / 1400 - 0.035;
          const x = VXs[k] + OXs[k] * f * j;
          const y = VYs[k] + OYs[k] * f * j;
          if (k) striL.lineTo(x, y);
          else striL.moveTo(x, y);
        }
      }
    }
    // 4. the snow in the gap, and slush near the node: clusters of small, irregular flecks
    const snow = new Path2D();
    band(snow, (k) => -Ws[k] / 2, (k) => Ws[k] / 2);
    const blobs = new Path2D();
    let nb = 0;
    if (rank === 0) {
      for (let k = 0; k < m; k++) {
        const near = Math.exp(-Ls[k] / (50 * S));
        if (near < 0.1 || r() > 0.55 * near + 0.04) continue;
        const ang = Math.atan2(NYs[k], NXs[k]) + Math.PI / 2;
        const q = 1 + Math.floor(r() * 3);
        for (let z = 0; z < q; z++) {
          const rad = Ws[k] * (0.5 + 0.9 * r()) * (0.8 + 1.2 * near);
          const along = (r() - 0.5) * Ws[k] * 3.4;
          const across = (r() - 0.35) * Ws[k] * (1.2 + 2 * near);
          blobs.ellipse(VXs[k] + Math.cos(ang) * along + NXs[k] * across, VYs[k] + Math.sin(ang) * along + NYs[k] * across, rad * 1.5, rad * (0.35 + 0.35 * r()), ang + (r() - 0.5) * 0.5, 0, Math.PI * 2);
          nb++;
        }
      }
    }
    // 5. the crisp edge on the shadow side, and a much fainter one opposite
    const edgeD = new Path2D();
    const edgeL = new Path2D();
    for (let k = 0; k < m; k++) {
      const side = ONs[k] >= 0 ? -1 : 1;
      const o = Ws[k] / 2 + 0.3;
      const x = VXs[k] + NXs[k] * o * side;
      const y = VYs[k] + NYs[k] * o * side;
      const x2 = VXs[k] - NXs[k] * o * side;
      const y2 = VYs[k] - NYs[k] * o * side;
      if (k) {
        edgeD.lineTo(x, y);
        edgeL.lineTo(x2, y2);
      } else {
        edgeD.moveTo(x, y);
        edgeL.moveTo(x2, y2);
      }
    }
    const edgeA = rank === 0 ? 0.52 : rank === 1 ? 0.44 : 0.34;
    const edgeW = rank === 0 ? 0.6 : rank === 1 ? 0.5 : 0.4;
    // 6. bubbles strung along the plane
    const bub = new Path2D();
    let nbub = 0;
    if (rank === 0) {
      for (let k = 0; k < m; k++) {
        if (r() > 0.28) continue;
        const q = 1 + Math.floor(r() * 3);
        for (let z = 0; z < q; z++) {
          const f = 0.15 + 0.8 * r();
          const x = VXs[k] + OXs[k] * f + (r() - 0.5) * 3;
          const y = VYs[k] + OYs[k] * f + (r() - 0.5) * 3;
          const rad = 0.25 + 0.6 * r();
          bub.moveTo(x + rad, y);
          bub.arc(x, y, rad, 0, Math.PI * 2);
          nbub++;
        }
      }
    }
    this.onTiles(bx0, by0, bx1, by1, c.g.ghost, (t) => {
      const g = t.g;
      t.groups.add(c.g.id);
      p.tiles.add(t.key);
      if (halo && haloG) {
        const [x0, y0, x1, y1, f0, f1] = haloG;
        const gr = g.createLinearGradient(x0, y0, x1, y1);
                // peak at the trace (f0), fading across the plane (toward f1) and away from it
        const tr = f0;
        const far = f1;
        const toward = far >= tr ? 1 : 0;
        gr.addColorStop(toward ? 0 : 1, `rgba(${DARK},0)`);
        gr.addColorStop(Math.max(0, Math.min(1, toward ? tr * 0.5 : tr + (1 - tr) * 0.5)), `rgba(${DARK},${(haloA * 0.4).toFixed(3)})`);
        gr.addColorStop(tr, `rgba(${DARK},${haloA.toFixed(3)})`);
        gr.addColorStop(Math.max(0, Math.min(1, tr + (far - tr) * 0.5)), `rgba(${DARK},${(haloA * 0.5).toFixed(3)})`);
        gr.addColorStop(far, `rgba(${DARK},${(haloA * 0.18).toFixed(3)})`);
        gr.addColorStop(toward ? 1 : 0, `rgba(${DARK},0)`);
        g.fillStyle = gr;
        g.fill(halo);
      }
      {
        const gr = g.createLinearGradient(mx, my, mx + mox, my + moy);
        gr.addColorStop(0, `rgba(${PLANE},${ribA})`);
        gr.addColorStop(0.35, `rgba(${PLANE},${(ribA * 0.45).toFixed(3)})`);
        gr.addColorStop(1, `rgba(${PLANE},0)`);
        g.fillStyle = gr;
        g.fill(rib);
      }
      if (milk) {
        const gr = g.createLinearGradient(mx, my, mx + mox * 1.7, my + moy * 1.7);
        gr.addColorStop(0, `rgba(${PLANE},0.1)`);
        gr.addColorStop(1, `rgba(${PLANE},0)`);
        g.fillStyle = gr;
        g.fill(milk);
      }
      if (striL) {
        g.lineWidth = 0.4;
        g.strokeStyle = `rgba(255,255,255,0.13)`;
        g.stroke(striL);
      }
      g.fillStyle = `rgba(${SNOW},${rank === 2 ? 0.7 : 0.94})`;
      g.fill(snow);
      if (nb) {
        g.fillStyle = `rgba(${SNOW},0.82)`;
        g.fill(blobs);
      }
      g.lineJoin = 'round';
      g.lineWidth = edgeW;
      g.strokeStyle = `rgba(${EDGE},${edgeA})`;
      g.stroke(edgeD);
      g.lineWidth = edgeW * 0.7;
      g.strokeStyle = `rgba(${EDGE},${(edgeA * 0.28).toFixed(3)})`;
      g.stroke(edgeL);
      if (nbub) {
        g.fillStyle = 'rgba(231,241,244,0.6)';
        g.fill(bub);
      }
    });
    // where the ice now is, for the veils
    for (let k = 0; k < m; k++) this.mark(VXs[k], VYs[k]);
  }

  private mark(x: number, y: number) {
    const cx = Math.floor(x / 32);
    const cy = Math.floor(y / 32);
    if (cx < 0 || cy < 0 || cx >= this.ocols || cy >= this.orows) return;
    const i = cy * this.ocols + cx;
    if (!this.occ[i]) {
      this.occ[i] = 1;
      this.occDirty = true;
    }
  }

  /** Hackle: fine feathering across the planes of a fracture's bigger cracks (one level at a time). */
  private stampFeather(c: Crack, level: number) {
    const p = P(c);
    if (!p || p.st < 2 || c.rank > 1) return;
    const pts = c.pts;
    const hl = this.hostLeft;
    const ht = this.hostTop;
    const r = rng(mix(c.id, level, 5));
    const light = new Path2D();
    const dark = new Path2D();
    let s = 0;
    let next = (3 + 5 * r()) * this.S;
    const n = p.st + 1;
    const dir = level % 2 ? 1 : -1;
    for (let i = 1; i < n; i++) {
      const x0 = pts[i * 2 - 2];
      const y0 = pts[i * 2 - 1];
      const x1 = pts[i * 2];
      const y1 = pts[i * 2 + 1];
      const L = Math.hypot(x1 - x0, y1 - y0);
      s += L;
      if (s < next) continue;
      s = 0;
      next = (2.5 + 5.5 * r()) * this.S * (c.rank === 0 ? 1 : 1.5);
      const d = c.ds[i];
      const tx = (x1 - x0) / (L || 1);
      const ty = (y1 - y0) / (L || 1);
      const nx = -ty;
      const ny = tx;
      const ox = VX * d + nx * c.ts[i] * d;
      const oy = VY * d + ny * c.ts[i] * d;
      const ol = Math.hypot(ox, oy);
      if (ol < 2) continue;
      // from near the trace into the plane, swept toward the direction the crack ran (chevrons)
      const f0 = 0.05 + 0.3 * r();
      const sx = x1 - hl + ox * f0;
      const sy = y1 - ht + oy * f0;
      const len = ol * (0.14 + 0.3 * r());
      const ux = ox / ol;
      const uy = oy / ol;
      const sw = 0.35 + 0.45 * r();
      let ex = ux * Math.cos(sw) + tx * Math.sin(sw) * dir;
      let ey = uy * Math.cos(sw) + ty * Math.sin(sw) * dir;
      const el = Math.hypot(ex, ey) || 1;
      ex = sx + (ex / el) * len;
      ey = sy + (ey / el) * len;
      light.moveTo(sx, sy);
      light.lineTo(ex, ey);
      dark.moveTo(sx + 0.6, sy + 0.5);
      dark.lineTo(ex + 0.6, ey + 0.5);
    }
    const deep = level >= 2 && c.rank === 0;
    let deepP: Path2D | null = null;
    if (deep) {
      // a long dwell: the plane is seen deeper, a fainter sheet beyond the first
      deepP = new Path2D();
      const m = n;
      deepP.moveTo(pts[0] - hl, pts[1] - ht);
      for (let i = 1; i < m; i++) deepP.lineTo(pts[i * 2] - hl, pts[i * 2 + 1] - ht);
      for (let i = m - 1; i >= 0; i--) {
        const d = c.ds[i] * 1.75;
        deepP.lineTo(pts[i * 2] - hl + VX * d, pts[i * 2 + 1] - ht + VY * d);
      }
      deepP.closePath();
    }
    this.onTiles(p.x0, p.y0, p.x1 + (deep ? 20 : 0), p.y1 + (deep ? 20 : 0), c.g.ghost, (t) => {
      const g = t.g;
      t.groups.add(c.g.id);
      p.tiles.add(t.key);
      if (deepP) {
        g.fillStyle = `rgba(${PLANE},0.045)`;
        g.fill(deepP);
      }
      g.lineWidth = 0.42;
      g.strokeStyle = `rgba(255,255,255,${c.rank === 0 ? 0.2 : 0.14})`;
      g.stroke(light);
      g.lineWidth = 0.4;
      g.strokeStyle = `rgba(${STRIA},0.06)`;
      g.stroke(dark);
    });
    if (deep) {
      p.x1 += 20;
      p.y1 += 20;
      // the deeper sheet is part of the heal footprint
      for (let i = 0; i < n; i++) this.mark(pts[i * 2] - hl, pts[i * 2 + 1] - ht);
      const hp = new Path2D();
      hp.moveTo(pts[0] - hl, pts[1] - ht);
      for (let i = 1; i < n; i++) hp.lineTo(pts[i * 2] - hl, pts[i * 2 + 1] - ht);
      for (let i = n - 1; i >= 0; i--) hp.lineTo(pts[i * 2] - hl + VX * c.ds[i] * 1.8 + 2, pts[i * 2 + 1] - ht + VY * c.ds[i] * 1.8 + 2);
      hp.closePath();
      p.heal.addPath(hp);
    }
  }

  // --- the frame ---
  /**
   * Bring the picture up to the network: stamp new steps, feathering, windows, healing. `par` is the
   * pointer's share of the viewport (−0.5..0.5), `view` the viewport's top and height (document px).
   */
  sync(net: Network, dt: number, par: { x: number; y: number }, view: { top: number; h: number }) {
    let budget = 500;
    for (const g of net.groups) {
      const healing = g.healAt >= 0;
      for (const c of g.cracks) {
        const p = P(c);
        if (p && (p.erased || (c.state !== 0 && p.st >= c.pts.length / 2 - 1))) continue;
        this.stamp(c, healing || c.state !== 0);
      }
      // feathering, a level at a time, spread over frames
      if (!healing)
        for (const c of g.cracks) {
          const p = P(c);
          if (p && p.feather < g.feather && c.rank < 2 && c.state !== 0) {
            p.feather++;
            this.featherQ.push({ c, level: p.feather });
          }
        }
      // black ice
      if (g.win) {
        let w = this.wins.get(g.id);
        const shut = g.win.shutAt >= 0 ? 1 - smooth((net.t - g.win.shutAt) / 2.4) : 1;
        const open = g.win.open * (1 - smooth(g.heal / 0.75)) * shut;
        if (!w && open > 0.001 && !healing && g.win.shutAt < 0) {
          w = new Win(g, this.hostLeft, this.hostTop, this.dpr, this.winLayer);
          this.wins.set(g.id, w);
          this.occDirty = true;
        }
        if (w) {
          // the window opens outward: fast for an impact, with the dwell's energy otherwise
          const want = g.kind === 'click' ? smooth((net.t - g.born) / 0.55) * open : open;
          const prev = w.open;
          let changed = w.setOpen(Math.max(0, want));
          if (!w.deep && this.tier < 1 && budget > 0) {
            w.buildDeep();
            budget -= 300;
            changed = true;
          } else if (!w.mid && this.tier < 2 && budget > 0 && (w.deep || this.tier >= 1)) {
            w.buildMid();
            budget -= 300;
            changed = true;
          }
          if (w.drawGlow(this.hostLeft, this.hostTop)) changed = true;
          const vy = (w.y0 + w.S / 2 + this.hostTop - view.top) / Math.max(1, view.h) - 0.5;
          const px = par.x * 7;
          const py = par.y * 5 + Math.max(-0.8, Math.min(0.8, vy)) * 9;
          if (Math.abs(px - w.par.x) > 0.2 || Math.abs(py - w.par.y) > 0.2) {
            w.par.x = px;
            w.par.y = py;
            changed = true;
          }
          if (changed && w.open > 0) w.composite(this.tier, []);
          if (prev > 0 && w.open <= 0 && (healing || g.win.shutAt >= 0)) {
            w.free();
            this.wins.delete(g.id);
            this.occDirty = true;
          }
        }
      }
    }
    // feathering queue, a bounded share per frame
    while (this.featherQ.length && budget > 0) {
      const { c, level } = this.featherQ.shift()!;
      if (c.g.healAt < 0) this.stampFeather(c, level);
      budget -= Math.max(20, c.pts.length / 2);
    }
    this.heal(net, dt);
    // the veils, a few times a second (and when the rail's ice has scrolled under it)
    const now = performance.now();
    if ((this.occDirty || Math.abs(view.top - this.veilScroll) > 24) && now - this.veilAt > 160) {
      this.veilAt = now;
      this.veilScroll = view.top;
      this.occDirty = false;
      this.updateVeils(view.top);
    }
  }

  private heal(net: Network, dt: number) {
    const k = Math.min(3, dt * 60);
    this.roundRobin = (this.roundRobin + 1) % 3;
    for (const g of [...net.groups]) {
      if (g.healAt < 0) continue;
      const h = g.heal;
      let i = 0;
      for (const c of g.cracks) {
        i++;
        const p = P(c);
        if (!p || p.erased) continue;
        // hairlines first, then secondaries, the long primaries (and the snow at the node) last
        const s0 = c.rank === 2 ? 0 : c.rank === 1 ? 0.12 : 0.25 + 0.3 * Math.min(1, c.len / (350 * this.S));
        const q = (h - s0) / Math.max(0.05, 0.92 - s0);
        if (q <= 0) continue;
        if (q >= 1 || h >= 1) {
          this.erase(p, 1, true);
          p.erased = true;
          continue;
        }
        if (i % 3 !== this.roundRobin && !g.healFast) continue;
        // granular: the grain's strong pixels go first
        const step = 1 - Math.pow(1 - (g.healFast ? 0.3 : 0.075 + 0.12 * q), k * (g.healFast ? 1 : 3));
        this.erase(p, step, false);
      }
      if (h >= 1) {
        const w = this.wins.get(g.id);
        if (w) {
          w.free();
          this.wins.delete(g.id);
        }
        for (const t of [...this.tiles.values()]) {
          t.groups.delete(g.id);
          if (!t.groups.size) this.freeTile(t);
        }
        net.drop(g);
        this.rebuildOcc(net);
      }
    }
  }

  private erase(p: CrackPaint, a: number, solid: boolean) {
    for (const key of p.tiles) {
      const t = this.tiles.get(key);
      if (!t) continue;
      const g = t.g;
      g.setTransform(t.dpr, 0, 0, t.dpr, -t.tx * T * t.dpr, -t.ty * T * t.dpr);
      g.globalCompositeOperation = 'destination-out';
      g.globalAlpha = a;
      if (solid) g.fillStyle = '#000';
      else {
        if (!t.grain) t.grain = g.createPattern(grainCanvas(), 'repeat');
        g.fillStyle = t.grain ?? '#000';
      }
      g.fill(p.heal);
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
    }
  }

  private rebuildOcc(net: Network) {
    this.occ.fill(0);
    for (const g of net.groups) {
      if (g.heal >= 1) continue;
      for (const c of g.cracks) {
        const p = P(c);
        if (!p || p.erased) continue;
        for (let i = 0; i <= p.st; i++) this.mark(c.pts[i * 2] - this.hostLeft, c.pts[i * 2 + 1] - this.hostTop);
      }
    }
    this.occDirty = true;
  }

  private occAt(r: Rect): boolean {
    const x0 = Math.max(0, Math.floor((r.x - 8) / 32));
    const x1 = Math.min(this.ocols - 1, Math.floor((r.x + r.w + 8) / 32));
    const y0 = Math.max(0, Math.floor((r.y - 8) / 32));
    const y1 = Math.min(this.orows - 1, Math.floor((r.y + r.h + 8) / 32));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (this.occ[y * this.ocols + x]) return true;
    return false;
  }
  private winAt(r: Rect): boolean {
    for (const w of this.wins.values()) {
      if (w.open <= 0) continue;
      const m = w.S * 0.08;
      if (r.x < w.x0 + w.S - m && r.x + r.w > w.x0 + m && r.y < w.y0 + w.S - m && r.y + r.h > w.y0 + m) return true;
    }
    return false;
  }
  private updateVeils(scrollTop: number) {
    const set = (t: { r: Rect; el: HTMLDivElement; on: number }, hr: Rect) => {
      const on = this.winAt(hr) ? (t.r.k ?? 0.8) : this.occAt(hr) ? 0.45 : 0;
      if (on !== t.on) {
        t.on = on;
        t.el.style.opacity = String(on);
      }
    };
    for (const t of this.colText) set(t, { x: t.r.x - this.hostLeft, y: t.r.y - this.hostTop, w: t.r.w, h: t.r.h });
    for (const t of this.railText) set(t, { x: t.r.x - this.hostLeft, y: t.r.y + scrollTop - this.hostTop, w: t.r.w, h: t.r.h });
  }

  /** Recomposite every window (a tier change). */
  recomposite() {
    for (const w of this.wins.values()) {
      if (this.tier >= 1 && w.deep) {
        w.deep.width = w.deep.height = 0;
        w.deep = null;
      }
      if (this.tier >= 2 && w.mid) {
        w.mid.width = w.mid.height = 0;
        w.mid = null;
      }
      if (w.open > 0) w.composite(this.tier, []);
    }
  }

  get empty() {
    return !this.tiles.size && !this.wins.size;
  }

  clear() {
    for (const t of [...this.tiles.values()]) this.freeTile(t);
    for (const w of this.wins.values()) w.free();
    this.wins.clear();
    this.featherQ.length = 0;
    this.occ.fill(0);
    for (const t of this.colText) if (t.on) (t.el.style.opacity = '0'), (t.on = 0);
    for (const t of this.railText) if (t.on) (t.el.style.opacity = '0'), (t.on = 0);
  }

  bytes() {
    let b = 0;
    for (const t of this.tiles.values()) b += t.c.width * t.c.height * 4;
    for (const w of this.wins.values()) b += w.bytes();
    return { bytes: b, tiles: this.tiles.size, windows: this.wins.size };
  }
}
