// The reading room as a drafted plan: fine pale ink on the section's black, drawn by a hand (a slight wobble,
// lines crossing a little past their corners as a draughtsman's do), in a hierarchy of weights: the walls heavy
// and hatched, the desks and the dais medium, the panels, chairs and lamps hairline, the bookcases hatched, the
// gallery and the dome above dashed, the centre lines dash-dot, one dimension string, a small title block. It
// draws itself once when it arrives (walls first, then the desks, the furniture, the lettering: about 2.5 s), and
// is still after that. The lamps' light is drawn under it by _library-plan.ts, the only soft thing on the sheet.
//
// The geometry is the passage's (_library-plan.ts G: the octagon's apothem is 1, about 57 ft, y up). No plan of
// the room with an open licence was found (the Bates, Peebles & Smart drawings are held by the University of
// Melbourne Archives, rights not stated), so this is drawn from Jack's photographs and the State Library's facts:
// an octagon, the central dais, the radiating desks, the dome 34.75 m (114 ft) across. Orientation is not known,
// so there is no north point.
import { G, type Lamp } from './_library-plan';

type Weight = 'heavy' | 'medium' | 'light' | 'hair';
interface Stroke {
  pts: [number, number][]; // plan units
  w: Weight;
  t0: number; // seconds into the draw-in
  t1: number;
  dash?: number[]; // css px
  len: number;
}
interface Label {
  text: string;
  x: number; // plan units
  y: number;
  size: number; // css px
  align: CanvasTextAlign;
  t0: number;
  t1: number;
  rot?: number;
  weight?: number;
  alpha?: number;
}

export const DRAW_S = 2.7;
/** seconds into the drawing at which the subjects' marks are written (once the room is lit) */
export const LATE_S = 24.5;
const D2R = Math.PI / 180;
const WIDTH: Record<Weight, number> = { heavy: 1.55, medium: 1.0, light: 0.7, hair: 0.45 };
const ALPHA: Record<Weight, number> = { heavy: 0.92, medium: 0.82, light: 0.62, hair: 0.46 };
const INK = '236 228 210';

// a small seeded random
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export interface InkLayout {
  cssW: number;
  cssH: number;
  cx: number; // css px, the plan's centre
  cy: number;
  apo: number; // css px per plan unit
  dpr: number;
  narrow: boolean;
}

export function makeInk(canvas: HTMLCanvasElement, lamps: Lamp[]) {
  const ctx = canvas.getContext('2d')!;
  let strokes: Stroke[] = [];
  let labels: Label[] = [];
  let L: InkLayout | null = null;
  let done = false;

  const build = (lay: InkLayout) => {
    const R = rng(1913);
    const px = 1 / lay.apo; // one css px in plan units
    strokes = [];
    labels = [];
    // a hand-drawn segment: subdivided, nudged sideways by a slow wobble, a little past each end
    const seg = (a: [number, number], b: [number, number], w: Weight, t0: number, t1: number, over = 0, dash?: number[]) => {
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const l = Math.hypot(dx, dy) || 1e-6;
      const ux = dx / l;
      const uy = dy / l;
      const ext = over * px;
      const A: [number, number] = [a[0] - ux * ext, a[1] - uy * ext];
      const B: [number, number] = [b[0] + ux * ext, b[1] + uy * ext];
      const L2 = l + 2 * ext;
      const n = Math.max(2, Math.ceil((L2 * lay.apo) / 10));
      const ph1 = R() * 6.28;
      const ph2 = R() * 6.28;
      const amp = (w === 'heavy' ? 0.45 : w === 'medium' ? 0.38 : 0.3) * px;
      const pts: [number, number][] = [];
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const wob = amp * (Math.sin(t * 3.1 + ph1) * 0.7 + Math.sin(t * 7.3 + ph2) * 0.3) * Math.sin(t * Math.PI) ** 0.3;
        pts.push([A[0] + (B[0] - A[0]) * t - uy * wob, A[1] + (B[1] - A[1]) * t + ux * wob]);
      }
      strokes.push({ pts, w, t0, t1, dash, len: L2 * lay.apo });
    };
    const poly = (ps: [number, number][], w: Weight, t0: number, t1: number, over = 0, dash?: number[], closed = true) => {
      const n = closed ? ps.length : ps.length - 1;
      for (let i = 0; i < n; i++) {
        const a = ps[i];
        const b = ps[(i + 1) % ps.length];
        const tt0 = t0 + ((t1 - t0) * i) / n;
        seg(a, b, w, tt0, tt0 + ((t1 - t0) / n) * 1.6, over, dash);
      }
    };
    const rot = (p: [number, number], a: number): [number, number] => [p[0] * Math.cos(a) - p[1] * Math.sin(a), p[0] * Math.sin(a) + p[1] * Math.cos(a)];
    // an octagon with faces at 0°, 45°, ... at apothem r: corners at 22.5° + k·45°
    const oct = (r: number): [number, number][] => {
      const rc = r / Math.cos(22.5 * D2R);
      return Array.from({ length: 8 }, (_, k) => [rc * Math.cos((22.5 + k * 45) * D2R), rc * Math.sin((22.5 + k * 45) * D2R)] as [number, number]);
    };
    const circle = (r: number, w: Weight, t0: number, t1: number, dash?: number[]) => {
      const n = 96;
      const pts: [number, number][] = [];
      for (let i = 0; i <= n; i++) pts.push([r * Math.cos((i / n) * 2 * Math.PI + 0.3), r * Math.sin((i / n) * 2 * Math.PI + 0.3)]);
      strokes.push({ pts, w, t0, t1, dash, len: 2 * Math.PI * r * lay.apo });
    };

    // --- walls: the octagon with its thickness, heavy, hatched ---
    const WALL_IN = 1.0;
    const WALL_OUT = 1.065;
    poly(oct(WALL_IN), 'heavy', 0.0, 0.75, 4);
    poly(oct(WALL_OUT), 'heavy', 0.1, 0.85, 4);
    for (let f = 0; f < 8; f++) {
      const a = f * 45 * D2R;
      const half = WALL_IN * Math.tan(22.5 * D2R);
      for (let s = -half + 0.03; s < half - 0.01; s += 0.024) {
        const p0 = rot([WALL_IN, s], a);
        const p1 = rot([WALL_OUT, s + (WALL_OUT - WALL_IN)], a);
        const tt = 0.55 + (f / 8) * 0.45 + R() * 0.05;
        seg(p0, p1, 'hair', tt, tt + 0.12);
      }
    }
    // --- bookcases along the walls: a hatched band, bays between pilasters ---
    for (let f = 0; f < 8; f++) {
      const a = f * 45 * D2R;
      const rIn = 0.945;
      const half = rIn * Math.tan(22.5 * D2R) - 0.03;
      const tt = 0.8 + f * 0.06;
      seg(rot([rIn, -half], a), rot([rIn, half], a), 'light', tt, tt + 0.35, 2);
      for (let s = -half; s <= half + 1e-6; s += 0.118) seg(rot([rIn, s], a), rot([WALL_IN, s], a), 'light', tt + 0.2, tt + 0.35);
      for (let s = -half + 0.01; s < half; s += 0.012) seg(rot([rIn + 0.006, s], a), rot([WALL_IN - 0.006, s + 0.01], a), 'hair', tt + 0.3, tt + 0.5);
    }
    // --- the gallery above (dashed) and the dome above it (dashed circle) ---
    poly(oct(0.905), 'hair', 1.0, 1.45, 0, [5, 4]);
    circle(1.0, 'hair', 1.15, 1.65, [14, 4, 2, 4]);
    // --- centre lines, dash-dot, through the dais ---
    seg([-1.2, 0], [1.2, 0], 'hair', 1.1, 1.5, 0, [16, 4, 2, 4]);
    seg([0, -1.2], [0, 1.2], 'hair', 1.15, 1.55, 0, [16, 4, 2, 4]);
    labels.push({ text: '℄', x: 1.24, y: 0, size: 11, align: 'left', t0: 1.5, t1: 1.6 });
    labels.push({ text: '℄', x: 0, y: -1.27, size: 11, align: 'center', t0: 1.5, t1: 1.6 });
    // --- the dais ---
    poly(oct(G.dais), 'medium', 1.0, 1.4, 3);
    poly(oct(G.dais - 0.016), 'hair', 1.15, 1.5);
    poly(oct(0.1), 'light', 1.2, 1.55, 2);
    // its steps, on the side toward the photographs' viewpoints
    for (let i = 0; i < 4; i++) {
      const r = G.dais + 0.012 + i * 0.012;
      seg(rot([r, -0.045], -90 * D2R), rot([r, 0.045], -90 * D2R), 'hair', 1.4 + i * 0.03, 1.55 + i * 0.03);
    }
    // --- the desks: eight, radiating to the corners, each a double desk with its partition ---
    for (let k = 0; k < 8; k++) {
      const a = (22.5 + k * 45) * D2R;
      const t = 1.2 + k * 0.07;
      const u0 = G.spokeIn;
      const u1 = G.spokeOut;
      const W = G.deskHalf;
      const box: [number, number][] = [
        [u0, -W],
        [u1, -W],
        [u1, W],
        [u0, W],
      ];
      poly(box.map((p) => rot(p, a)), 'medium', t, t + 0.35, 3);
      seg(rot([u0, -G.spine], a), rot([u1, -G.spine], a), 'medium', t + 0.15, t + 0.45);
      seg(rot([u0, G.spine], a), rot([u1, G.spine], a), 'medium', t + 0.17, t + 0.47);
      // the seats' leather panels, hairline
      for (let i = 0; i <= 12; i++) {
        const u = u0 + i * G.seat;
        for (const s of [-1, 1]) seg(rot([u, s * (G.spine + 0.004)], a), rot([u, s * (W - 0.004)], a), 'hair', t + 0.3 + i * 0.012, t + 0.38 + i * 0.012);
      }
      for (const s of [-1, 1]) seg(rot([u0, s * 0.037], a), rot([u1, s * 0.037], a), 'hair', t + 0.32, t + 0.55);
      // chairs: a seat and a curved back, each side, a few pushed out
      for (let i = 0; i < 12; i++) {
        for (const s of [-1, 1]) {
          const h = R();
          if (h < 0.06) continue;
          const c: [number, number] = [u0 + (i + 0.5) * G.seat + (h - 0.5) * 0.008, s * (W + 0.02 + h * 0.008)];
          chair(c, s, a, t + 0.55 + i * 0.015);
        }
      }
    }
    function chair(c: [number, number], s: number, a: number, t: number) {
      const r = 0.0115;
      const pts: [number, number][] = [];
      for (let i = 0; i <= 10; i++) {
        const th = Math.PI * (i / 10);
        pts.push(rot([c[0] + r * Math.cos(th), c[1] + s * r * 0.15 + s * r * Math.sin(th)], a));
      }
      strokes.push({ pts, w: 'hair', t0: t, t1: t + 0.1, len: Math.PI * r * lay.apo });
      seg(rot([c[0] - r, c[1]], a), rot([c[0] + r, c[1]], a), 'hair', t + 0.05, t + 0.12);
    }
    // --- the tables on the wedges' centre lines ---
    for (let k = 0; k < 8; k++) {
      const a = k * 45 * D2R;
      const t = 1.45 + k * 0.05;
      const c = G.tableR;
      const TL = G.tableHalfLen;
      const TW = G.tableHalf;
      poly(
        ([
          [c - TL, -TW],
          [c + TL, -TW],
          [c + TL, TW],
          [c - TL, TW],
        ] as [number, number][]).map((p) => rot(p, a)),
        'medium',
        t,
        t + 0.3,
        2.5,
      );
      seg(rot([c - TL, 0], a), rot([c + TL, 0], a), 'hair', t + 0.2, t + 0.35);
      for (const du of [-TL / 2, 0, TL / 2]) seg(rot([c + du, -TW], a), rot([c + du, TW], a), 'hair', t + 0.25, t + 0.35);
      for (let i = 0; i < 3; i++)
        for (const s of [-1, 1]) {
          if (R() < 0.12) continue;
          chair([c - TL + (i + 0.5) * ((2 * TL) / 3), s * (TW + 0.02)], s, a, t + 0.4 + i * 0.03);
        }
    }
    // --- the lamps, drafted as small circles (the light comes on over them) ---
    lamps.forEach((l, i) => {
      const r = 0.0085;
      const pts: [number, number][] = [];
      for (let j = 0; j <= 12; j++) pts.push([l.x + r * Math.cos((j / 12) * 2 * Math.PI), l.y + r * Math.sin((j / 12) * 2 * Math.PI)]);
      const t = 1.85 + (i % 18) * 0.012 + Math.floor(i / 18) * 0.02;
      strokes.push({ pts, w: 'hair', t0: t, t1: t + 0.08, len: 2 * Math.PI * r * lay.apo });
    });
    // --- a dimension string: the dome, across ---
    const dimY = 1.17;
    seg([-1.0, dimY], [1.0, dimY], 'light', 2.05, 2.35, 6);
    for (const x of [-1.0, 1.0]) {
      seg([x, 0.6], [x, dimY + 0.04], 'hair', 2.0, 2.2);
      // the architect's tick
      seg([x - 0.022, dimY - 0.022], [x + 0.022, dimY + 0.022], 'medium', 2.25, 2.32);
    }
    labels.push({ text: "114'-0\"  ACROSS THE DOME", x: 0, y: dimY + 0.035, size: lay.narrow ? 8.5 : 9.5, align: 'center', t0: 2.2, t1: 2.55 });
    labels.push({ text: 'DAIS', x: 0, y: 0.02, size: 8, align: 'center', t0: 1.9, t1: 2.1, alpha: 0.7 });
    labels.push({ text: 'GALLERY OVER', x: 0, y: 0.89, size: 7.5, align: 'center', t0: 2.0, t1: 2.25, alpha: 0.6 });
    // --- once the room is lit: the two people in Jack's photographs, marked where they sat ---
    const L0 = LATE_S;
    const mark = (cx: number, cy: number, lx: number, ly: number, text: string, rot: number, t: number) => {
      const r = 0.011;
      const pts: [number, number][] = [];
      for (let j = 0; j <= 14; j++) pts.push([cx + r * Math.cos((j / 14) * 2 * Math.PI), cy + r * Math.sin((j / 14) * 2 * Math.PI)]);
      strokes.push({ pts, w: 'light', t0: t, t1: t + 0.25, len: 2 * Math.PI * r * lay.apo });
      const dx = lx - cx;
      const dy = ly - cy;
      const d = Math.hypot(dx, dy);
      seg([cx + (dx / d) * r * 1.4, cy + (dy / d) * r * 1.4], [lx, ly], 'hair', t + 0.2, t + 0.5);
      labels.push({ text, x: lx + (dx / d) * 0.012, y: ly + (dy / d) * 0.012, size: 7.5, align: 'center', t0: t + 0.45, t1: t + 0.85, rot, alpha: 0.85 });
    };
    // the reader, at the table at 6 o'clock; the sleeper, at the table at 10:30
    mark(-0.028, -G.tableR - 0.06, -0.0, -0.84, 'THE READER', 0, L0);
    const sx = (G.tableR + 0.07) * Math.cos(135 * D2R);
    const sy = (G.tableR + 0.07) * Math.sin(135 * D2R);
    mark(sx + 0.02, sy + 0.02, -0.6, 0.6, 'THE SLEEPER', 45, L0 + 0.5);
    labels.push({ text: 'DOME OVER', x: 0.6, y: 0.6, size: 7.5, align: 'center', t0: 2.05, t1: 2.3, alpha: 0.6, rot: -45 });
  };

  // the title block, in screen space (bottom right; left out on a narrow screen)
  const titleLines = ['LA TROBE READING ROOM', 'STATE LIBRARY VICTORIA · MELBOURNE', 'OPENED 1913', 'PLAN · NOT TO SCALE', 'DRAWN FROM PHOTOGRAPHS, 16 MARCH 2026'];

  const toS = (p: [number, number]): [number, number] => [L!.cx + p[0] * L!.apo, L!.cy - p[1] * L!.apo];

  const draw = (t: number) => {
    if (!L) return;
    const { dpr, cssW, cssH } = L;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const s of strokes) {
      if (t <= s.t0) continue;
      const f = Math.min(1, (t - s.t0) / (s.t1 - s.t0));
      const e = f < 1 ? 1 - (1 - f) * (1 - f) : 1;
      ctx.strokeStyle = `rgb(${INK} / ${ALPHA[s.w]})`;
      ctx.lineWidth = WIDTH[s.w];
      ctx.setLineDash(s.dash ?? []);
      ctx.beginPath();
      const n = s.pts.length - 1;
      const upto = e * n;
      const k = Math.floor(upto);
      let p = toS(s.pts[0]);
      ctx.moveTo(p[0], p[1]);
      for (let i = 1; i <= k; i++) {
        p = toS(s.pts[i]);
        ctx.lineTo(p[0], p[1]);
      }
      if (k < n) {
        const a = toS(s.pts[k]);
        const b = toS(s.pts[k + 1]);
        const r = upto - k;
        ctx.lineTo(a[0] + (b[0] - a[0]) * r, a[1] + (b[1] - a[1]) * r);
      }
      ctx.stroke();
    }
    ctx.setLineDash([]);
    // lettering: drafting capitals, written out a letter at a time
    const font = (size: number, weight = 500) => `${weight} ${size}px "Avenir Next Condensed", "Avenir Next", "Helvetica Neue", ui-sans-serif, sans-serif`;
    ctx.textBaseline = 'alphabetic';
    for (const lb of labels) {
      if (t <= lb.t0) continue;
      const f = Math.min(1, (t - lb.t0) / (lb.t1 - lb.t0));
      const txt = lb.text.slice(0, Math.ceil(lb.text.length * f));
      const [x, y] = toS([lb.x, lb.y]);
      ctx.save();
      ctx.translate(x, y);
      if (lb.rot) ctx.rotate(lb.rot * D2R);
      ctx.font = font(lb.size, lb.weight ?? 500);
      (ctx as unknown as { letterSpacing: string }).letterSpacing = '0.16em';
      ctx.fillStyle = `rgb(${INK} / ${lb.alpha ?? 0.8})`;
      ctx.textAlign = lb.align;
      ctx.fillText(txt, 0, -3);
      ctx.restore();
    }
    if (!L.narrow) {
      const tb0 = 2.25;
      const f = Math.min(1, Math.max(0, (t - tb0) / 0.45));
      if (f > 0) {
        const w = 236;
        const lh = 13;
        const h = lh * titleLines.length + 14;
        const x0 = cssW - 24 - w;
        const y0 = cssH - 28 - h;
        ctx.strokeStyle = `rgb(${INK} / 0.7)`;
        ctx.lineWidth = 0.8;
        ctx.globalAlpha = f;
        ctx.strokeRect(x0 + 0.5, y0 + 0.5, w, h);
        ctx.beginPath();
        ctx.moveTo(x0, y0 + lh + 9.5);
        ctx.lineTo(x0 + w, y0 + lh + 9.5);
        ctx.lineWidth = 0.45;
        ctx.stroke();
        (ctx as unknown as { letterSpacing: string }).letterSpacing = '0.14em';
        titleLines.forEach((line, i) => {
          const g = Math.min(1, Math.max(0, f * 1.6 - i * 0.12));
          ctx.font = font(i === 0 ? 10 : 8.5, i === 0 ? 600 : 500);
          ctx.fillStyle = `rgb(${INK} / ${i === 0 ? 0.9 : 0.62})`;
          ctx.textAlign = 'left';
          ctx.fillText(line.slice(0, Math.ceil(line.length * g)), x0 + 10, y0 + 15 + i * lh + (i > 0 ? 6 : 0));
        });
        ctx.globalAlpha = 1;
      }
    }
    done = t >= DRAW_S + 0.4;
  };

  return {
    layout(lay: InkLayout) {
      L = lay;
      canvas.width = Math.round(lay.cssW * lay.dpr);
      canvas.height = Math.round(lay.cssH * lay.dpr);
      canvas.style.width = `${lay.cssW}px`;
      canvas.style.height = `${lay.cssH}px`;
      build(lay);
    },
    draw,
    get done() {
      return done;
    },
  };
}
