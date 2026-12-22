// The reading room as a drafted plan: fine pale ink on the section's black, drawn by a hand (a slight wobble,
// lines crossing a little past their corners as a draughtsman's do), in a hierarchy of weights: the walls heavy
// and hatched, the desks and the dais medium, the panels, chairs and lamps hairline, the shelving hatched, the
// galleries above dashed, the centre lines dash-dot, one dimension string, a north point, a small title block. It
// draws itself each time it arrives (walls first, then the desks, the furniture, the lettering, and last, as part of
// the same drawing, where Jack stood and his two subjects: about 3 s), and is still after that. The lamps' light is
// drawn under it by _library-plan.ts, the only soft thing on the sheet.
//
// The geometry is the 1912 contract plan's, measured (_library-plan.ts: SOURCES, G, tables(), PLACES; the room's
// inner apothem is 1, 57 ft, y up). The sheet is shown as the architects drew it: east up, north to the left, the
// west door (from the Swanston Street stair) at the foot; the north point here points to true north, about 20° east
// of the sheet's north (the city grid's). On a wide screen the annulus's outer wall and its windows are drawn too,
// running off the top and bottom of the screen into a soft fade, and the dimension stands at the right; on a narrow
// screen only the room, the dimension above it.
import { G, PLACES, tables, type Lamp, type Station } from './_library-plan';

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

/** seconds: the whole drawing, the figures included, is down by then */
export const DRAW_S = 3.0;
const D2R = Math.PI / 180;
const WIDTH: Record<Weight, number> = { heavy: 1.55, medium: 1.0, light: 0.7, hair: 0.45 };
const ALPHA: Record<Weight, number> = { heavy: 0.92, medium: 0.82, light: 0.62, hair: 0.46 };
const INK = '236 228 210';
const TAN8 = Math.tan(22.5 * D2R);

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
  /** room for the whole building: the annulus's outer wall, the dimension at the right, the north point at the left */
  full: boolean;
}

export function makeInk(canvas: HTMLCanvasElement, lamps: Lamp[], taken: ReadonlySet<string> = new Set()) {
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
    // in a face's own frame: r out along its normal (f·45°), t along it
    const onFace = (f: number) => (r: number, t: number) => rot([r, t], f * 45 * D2R);
    // an octagon with faces at 0°, 45°, ... at apothem r: corners at 22.5° + k·45°
    const oct = (r: number): [number, number][] => {
      const rc = r / Math.cos(22.5 * D2R);
      return Array.from({ length: 8 }, (_, k) => [rc * Math.cos((22.5 + k * 45) * D2R), rc * Math.sin((22.5 + k * 45) * D2R)] as [number, number]);
    };
    const ring = (c: [number, number], r: number, w: Weight, t0: number, t1: number, n = 14) => {
      const pts: [number, number][] = [];
      for (let j = 0; j <= n; j++) pts.push([c[0] + r * Math.cos((j / n) * 2 * Math.PI), c[1] + r * Math.sin((j / n) * 2 * Math.PI)]);
      strokes.push({ pts, w, t0, t1, len: 2 * Math.PI * r * lay.apo });
    };
    // diagonal hatching between r0 and r1 over t in [ta, tb] of face f
    const hatch = (f: number, r0: number, r1: number, ta: number, tb: number, t0: number, step = 0.024) => {
      const P = onFace(f);
      for (let s = ta + step * 0.6; s < tb - step * 0.3; s += step) {
        const tt = t0 + R() * 0.12;
        seg(P(r0, s), P(r1, Math.min(tb, s + (r1 - r0))), 'hair', tt, tt + 0.12);
      }
    };

    // --- the room's wall (the 1912 plan): heavy on the four main faces, each with its door in the middle and a niche
    //     behind; heavy piers round the corners; a thin wall on the diagonal faces with a pier at its middle (on the
    //     annulus side) and a door at each end ---
    const W1 = G.wallOut;
    const NICHE: [number, number] = [0.161, 0.325];
    const NICHE_R = 1.025;
    const PIER_T = 0.32; // where a corner pier ends along a diagonal face
    const THIN_T = 0.273; // where a diagonal face's thin wall ends (a door between it and the pier)
    const THIN_R = 1.018;
    for (let f = 0; f < 8; f++) {
      const P = onFace(f);
      const t0 = (f / 8) * 0.55;
      if (f % 2 === 0) {
        for (const s of [-1, 1]) {
          seg(P(1, s * G.door), P(1, s * TAN8), 'heavy', t0, t0 + 0.35, 3);
          seg(P(W1, s * G.door), P(W1, s * NICHE[0]), 'heavy', t0 + 0.1, t0 + 0.2, 2);
          seg(P(NICHE_R, s * NICHE[0]), P(NICHE_R, s * NICHE[1]), 'heavy', t0 + 0.15, t0 + 0.3, 1);
          seg(P(NICHE_R, s * NICHE[0]), P(W1, s * NICHE[0]), 'medium', t0 + 0.2, t0 + 0.25);
          seg(P(NICHE_R, s * NICHE[1]), P(W1, s * NICHE[1]), 'medium', t0 + 0.22, t0 + 0.27);
          seg(P(W1, s * NICHE[1]), P(W1, s * W1 * TAN8), 'heavy', t0 + 0.2, t0 + 0.4, 3);
          // the door's jamb
          seg(P(1, s * G.door), P(W1, s * G.door), 'heavy', t0 + 0.3, t0 + 0.38, 1);
          if (s < 0) {
            hatch(f, 1, W1, -TAN8, -NICHE[1], 0.6 + f * 0.04);
            hatch(f, 1, NICHE_R, -NICHE[1], -NICHE[0], 0.6 + f * 0.04);
            hatch(f, 1, W1, -NICHE[0], -G.door, 0.6 + f * 0.04);
          } else {
            hatch(f, 1, W1, G.door, NICHE[0], 0.62 + f * 0.04);
            hatch(f, 1, NICHE_R, NICHE[0], NICHE[1], 0.62 + f * 0.04);
            hatch(f, 1, W1, NICHE[1], TAN8, 0.62 + f * 0.04);
          }
        }
      } else {
        for (const s of [-1, 1]) {
          // the corner pier's part of this face
          seg(P(1, s * PIER_T), P(1, s * TAN8), 'heavy', t0, t0 + 0.2, 3);
          seg(P(W1, s * PIER_T), P(W1, s * W1 * TAN8), 'heavy', t0 + 0.1, t0 + 0.25, 3);
          seg(P(1, s * PIER_T), P(W1, s * PIER_T), 'heavy', t0 + 0.2, t0 + 0.28, 1);
          hatch(f, 1, W1, s < 0 ? -TAN8 : PIER_T, s < 0 ? -PIER_T : TAN8, 0.65 + f * 0.04);
          // the thin wall's end
          seg(P(1, s * THIN_T), P(THIN_R, s * THIN_T), 'medium', t0 + 0.3, t0 + 0.35);
        }
        seg(P(1, -THIN_T), P(1, THIN_T), 'medium', t0 + 0.05, t0 + 0.4, 2);
        seg(P(THIN_R, -THIN_T), P(THIN_R, THIN_T), 'medium', t0 + 0.1, t0 + 0.45, 2);
        // the pier at its middle, on the annulus side
        const pt = 0.027;
        poly([P(THIN_R, -pt), P(1.055, -pt), P(1.055, pt), P(THIN_R, pt)], 'heavy', t0 + 0.3, t0 + 0.5, 1, undefined, false);
        hatch(f, THIN_R, 1.055, -pt, pt, 0.75 + f * 0.03, 0.018);
      }
    }

    // --- the annulus's outer wall and its windows (wide screens) ---
    if (lay.full) {
      const OI = G.outerIn;
      const OO = G.outerOut;
      for (let f = 0; f < 8; f++) {
        const P = onFace(f);
        const t0 = 0.15 + (f / 8) * 0.6;
        // openings along the face (t ranges): the main faces a window near each end and an opening in the middle (the
        // west's to the stair hall, the north's to the north annex), the diagonal faces six windows
        const open: [number, number, boolean][] =
          f % 2 === 0
            ? [
                [-0.423, -0.343, true],
                [-0.075, 0.075, false],
                [0.343, 0.423, true],
              ]
            : [-0.42, -0.252, -0.084, 0.084, 0.252, 0.42].map((c) => [c - 0.039, c + 0.039, true] as [number, number, boolean]);
        // the solid stretches between the openings, each line running to its own corner at the face's ends
        let prev: number | null = null;
        for (let i = 0; i <= open.length; i++) {
          const next = i < open.length ? open[i][0] : null;
          const inA = prev ?? -OI * TAN8;
          const inB = next ?? OI * TAN8;
          const outA = prev ?? -OO * TAN8;
          const outB = next ?? OO * TAN8;
          const corner = prev === null || next === null;
          const tt = t0 + i * 0.06;
          seg(P(OI, inA), P(OI, inB), 'heavy', tt, tt + 0.18, corner ? 3 : 0);
          seg(P(OO, outA), P(OO, outB), 'heavy', tt + 0.05, tt + 0.23, corner ? 3 : 0);
          hatch(f, OI, OO, inA, inB, 0.7 + f * 0.04, 0.03);
          if (i < open.length) {
            const [o0, o1, win] = open[i];
            // the jambs, and the glazing in a window
            seg(P(OI, o0), P(OO, o0), 'medium', tt + 0.15, tt + 0.2);
            seg(P(OI, o1), P(OO, o1), 'medium', tt + 0.17, tt + 0.22);
            if (win) for (const r of [OI + 0.022, OI + 0.05]) seg(P(r, o0), P(r, o1), 'hair', tt + 0.25, tt + 0.32);
            prev = o1;
          }
        }
      }
    }

    // --- shelving along the walls at the floor (a hatched band, bays) ---
    {
      const rIn = 0.972;
      const runs = (f: number): [number, number][] =>
        f % 2 === 0
          ? [
              [-TAN8 + 0.012, -G.door - 0.008],
              [G.door + 0.008, TAN8 - 0.012],
            ]
          : [
              [-TAN8 + 0.012, -PIER_T - 0.005],
              [-THIN_T + 0.008, THIN_T - 0.008],
              [PIER_T + 0.005, TAN8 - 0.012],
            ];
      for (let f = 0; f < 8; f++) {
        const P = onFace(f);
        const tt = 0.8 + f * 0.06;
        for (const [ta, tb] of runs(f)) {
          seg(P(rIn, ta), P(rIn, tb), 'light', tt, tt + 0.3, 1);
          for (let s = ta; s <= tb + 1e-6; s += Math.max(0.05, (tb - ta) / Math.max(1, Math.round((tb - ta) / 0.075)))) seg(P(rIn, s), P(1, s), 'light', tt + 0.15, tt + 0.3);
          for (let s = ta + 0.006; s < tb - 0.004; s += 0.011) seg(P(rIn + 0.005, s), P(0.995, s + 0.008), 'hair', tt + 0.25, tt + 0.45);
        }
      }
    }
    // --- the galleries above (dashed) ---
    poly(oct(0.905), 'hair', 1.0, 1.45, 0, [5, 4]);
    // --- centre lines, dash-dot, through the dais ---
    // (on a wide screen the dimension stands at the right, so the north-south centre line's mark goes to its left end)
    const cl = lay.full ? 1.45 : 1.2;
    seg([-cl, 0], [cl, 0], 'hair', 1.1, 1.5, 0, [16, 4, 2, 4]);
    // (the east-west line stops short of the lettering at the west door; its mark at the top on a wide screen)
    seg([0, -1.12], [0, 1.12], 'hair', 1.15, 1.55, 0, [16, 4, 2, 4]);
    labels.push({ text: '℄', x: lay.full ? -cl - 0.04 : cl + 0.04, y: 0, size: 11, align: lay.full ? 'right' : 'left', t0: 1.5, t1: 1.6 });
    if (lay.full) labels.push({ text: '℄', x: 0, y: 1.15, size: 11, align: 'center', t0: 1.5, t1: 1.6 });

    // --- the dais (1912): its rim, the counter round it (display cases now), the corners' divisions, the inner desk,
    //     and its two flights of steps, north and south ---
    {
      const dz = G.dais;
      poly(oct(dz), 'medium', 1.0, 1.4, 3);
      poly(oct(dz - 0.008), 'hair', 1.1, 1.45);
      const ci = dz - 0.034;
      const ST = 0.0227; // the steps' half-width
      // the counter's inner edge, open where the steps come in
      const inner = oct(ci);
      for (let k = 0; k < 8; k++) {
        const a = inner[k];
        const b = inner[(k + 1) % 8];
        // the edge between corners k and k+1 faces (k + 0.5)·45° + 22.5°: the faces at 0° and 180° carry the steps
        const faceDeg = 22.5 + k * 45 + 22.5;
        if (faceDeg % 180 === 0) {
          for (const s of [-1, 1]) {
            const m: [number, number] = [a[0], s * ST];
            seg(s < 0 ? a : b, m, 'light', 1.2, 1.4);
          }
        } else seg(a, b, 'light', 1.2 + k * 0.02, 1.38 + k * 0.02);
      }
      // the counter's divisions at the corners
      const outer = oct(dz - 0.008);
      for (let k = 0; k < 8; k++) seg(inner[k], outer[k], 'hair', 1.3 + k * 0.015, 1.38 + k * 0.015);
      // the inner desk: a long octagon across the steps' axis
      const dw = 0.082;
      const dh = 0.0625;
      const dc = 0.022;
      const dsk: [number, number][] = [
        [dw, -dc],
        [dw, dc],
        [0.04, dh],
        [-0.04, dh],
        [-dw, dc],
        [-dw, -dc],
        [-0.04, -dh],
        [0.04, -dh],
      ];
      poly(dsk, 'light', 1.35, 1.6, 1);
      // the steps: five treads each side, from the rim in to the desk
      for (const s of [-1, 1]) {
        seg([s * dz, -ST], [s * dw, -ST], 'light', 1.4, 1.5);
        seg([s * dz, ST], [s * dw, ST], 'light', 1.42, 1.52);
        for (let i = 0; i <= 4; i++) {
          const x = s * (dz - i * ((dz - dw) / 4));
          seg([x, -ST], [x, ST], 'hair', 1.45 + i * 0.03, 1.52 + i * 0.03);
        }
      }
    }

    // --- the long desks: eight, on the rays to the corners, each a double desk with its partition and a canted end ---
    function chair(c: [number, number], s: number, a: number, t: number) {
      const r = 0.0105;
      const pts: [number, number][] = [];
      for (let i = 0; i <= 10; i++) {
        const th = Math.PI * (i / 10);
        pts.push(rot([c[0] + r * Math.cos(th), c[1] + s * r * 0.15 + s * r * Math.sin(th)], a));
      }
      strokes.push({ pts, w: 'hair', t0: t, t1: t + 0.1, len: Math.PI * r * lay.apo });
      seg(rot([c[0] - r, c[1]], a), rot([c[0] + r, c[1]], a), 'hair', t + 0.05, t + 0.12);
    }
    for (let k = 0; k < 8; k++) {
      const a = (22.5 + k * 45) * D2R;
      const t = 1.2 + k * 0.07;
      const u0 = G.spokeIn;
      const u1 = G.spokeOut;
      const W = G.deskHalf;
      const outline: [number, number][] = [
        [u0, -W],
        [u1, -W],
        [G.spokeTip, -W * 0.38],
        [G.spokeTip, W * 0.38],
        [u1, W],
        [u0, W],
      ];
      poly(outline.map((p) => rot(p, a)), 'medium', t, t + 0.35, 3);
      seg(rot([u0, -G.spine], a), rot([u1, -G.spine], a), 'medium', t + 0.15, t + 0.45);
      seg(rot([u0, G.spine], a), rot([u1, G.spine], a), 'medium', t + 0.17, t + 0.47);
      // the seats' leather panels, hairline
      for (let i = 0; i <= G.seats; i++) {
        const u = G.seat0 + i * G.seat;
        for (const s of [-1, 1]) seg(rot([u, s * (G.spine + 0.004)], a), rot([u, s * (W - 0.004)], a), 'hair', t + 0.3 + i * 0.011, t + 0.38 + i * 0.011);
      }
      for (const s of [-1, 1]) seg(rot([G.seat0, s * 0.0305], a), rot([G.seat0 + G.seats * G.seat, s * 0.0305], a), 'hair', t + 0.32, t + 0.55);
      // chairs: a seat and a curved back, each side, a few pushed out
      for (let i = 0; i < G.seats; i++) {
        for (const s of [-1, 1]) {
          const h = R();
          // (a few chairs left out at random, but never one a reader sits in: _library-readers.ts)
          if (h < 0.06 && !taken.has(`d${k}${s > 0 ? '+' : '-'}${i}`)) continue;
          const c: [number, number] = [G.seat0 + (i + 0.5) * G.seat + (h - 0.5) * 0.008, s * (W + 0.018 + h * 0.008)];
          chair(c, s, a, t + 0.55 + i * 0.014);
        }
      }
    }

    // --- the tables: three in each wedge, all pointing at the dais, three seats a side ---
    for (const tb of tables()) {
      const a = tb.deg * D2R;
      const t = 1.45 + tb.k * 0.05 + tb.t * 0.04;
      const rc = Math.hypot(tb.x, tb.y);
      const TL = G.tableHalfLen;
      const TW = G.tableHalf;
      poly(
        ([
          [rc - TL, -TW],
          [rc + TL, -TW],
          [rc + TL, TW],
          [rc - TL, TW],
        ] as [number, number][]).map((p) => rot(p, a)),
        'medium',
        t,
        t + 0.3,
        2.5,
      );
      seg(rot([rc - TL, 0], a), rot([rc + TL, 0], a), 'hair', t + 0.2, t + 0.35);
      for (const du of [-TL / 3, TL / 3]) seg(rot([rc + du, -TW], a), rot([rc + du, TW], a), 'hair', t + 0.25, t + 0.35);
      for (let i = 0; i < 3; i++)
        for (const s of [-1, 1]) {
          if (R() < 0.12 && !taken.has(`t${tb.k}${tb.t}${s > 0 ? '+' : '-'}${i}`)) continue;
          chair([rc - TL + (i + 0.5) * ((2 * TL) / 3), s * (TW + 0.018)], s, a, t + 0.4 + i * 0.03);
        }
    }
    // --- the lamps, drafted as small circles (the light comes on over them) ---
    lamps.forEach((l, i) => {
      const t = 1.85 + (i % 26) * 0.01 + Math.floor(i / 26) * 0.02;
      ring([l.x, l.y], 0.0085, 'hair', t, t + 0.08, 12);
    });

    // --- a dimension string: the dome, across the flats (114 ft: the 1912 plan measures 113.8) ---
    const dimText = "114'-0\"  ACROSS THE DOME";
    if (lay.full) {
      // standing at the right, outside the building, between extension lines from the east and west faces
      const dx = 1.5;
      seg([dx, -1.0], [dx, 1.0], 'light', 2.05, 2.35, 6);
      for (const y of [-1.0, 1.0]) {
        seg([0.47, y], [dx + 0.04, y], 'hair', 2.0, 2.2);
        seg([dx - 0.022, y - 0.022], [dx + 0.022, y + 0.022], 'medium', 2.25, 2.32);
      }
      labels.push({ text: dimText, x: dx - 0.006, y: 0, size: lay.narrow ? 8.5 : 9.5, align: 'center', t0: 2.2, t1: 2.55, rot: -90 });
    } else {
      const dimY = 1.17;
      seg([-1.0, dimY], [1.0, dimY], 'light', 2.05, 2.35, 6);
      for (const x of [-1.0, 1.0]) {
        seg([x, 0.6], [x, dimY + 0.04], 'hair', 2.0, 2.2);
        seg([x - 0.022, dimY - 0.022], [x + 0.022, dimY + 0.022], 'medium', 2.25, 2.32);
      }
      labels.push({ text: dimText, x: 0, y: dimY + 0.035, size: lay.narrow ? 8.5 : 9.5, align: 'center', t0: 2.2, t1: 2.55 });
    }
    labels.push({ text: 'DAIS', x: 0, y: 0.072, size: 7.5, align: 'center', t0: 1.9, t1: 2.1, alpha: 0.7 });
    labels.push({ text: 'GALLERIES OVER', x: 0, y: 0.915, size: 7.5, align: 'center', t0: 2.0, t1: 2.25, alpha: 0.6 });
    // the way in: the west door, from the stair up from the Swanston Street foyer
    seg([0, -1.135], [0, -1.035], 'hair', 2.05, 2.2);
    seg([-0.014, -1.06], [0, -1.035], 'hair', 2.18, 2.24);
    seg([0.014, -1.06], [0, -1.035], 'hair', 2.18, 2.24);
    labels.push({ text: 'ENTRANCE · FROM SWANSTON STREET', x: 0, y: -1.185, size: 7.5, align: 'center', t0: 2.1, t1: 2.45, alpha: 0.7 });

    // --- a north point: a circle with a cross, its arrow to true north (the sheet's north turned 20° toward east) ---
    {
      // (at the left on a wide screen; on a narrower one up by the dimension's left end if there is room, else low right)
      const c: [number, number] = lay.full ? [-1.6, 1.0] : lay.cx / lay.apo >= 1.3 ? [-1.12, 0.92] : [0.97, -0.97];
      const r = 0.06;
      ring(c, r, 'light', 2.0, 2.2, 24);
      const nd = (180 - 20) * D2R;
      const u: [number, number] = [Math.cos(nd), Math.sin(nd)];
      const v: [number, number] = [-u[1], u[0]];
      seg([c[0] - u[0] * r * 1.25, c[1] - u[1] * r * 1.25], [c[0] + u[0] * r * 1.6, c[1] + u[1] * r * 1.6], 'light', 2.1, 2.3);
      seg([c[0] - v[0] * r * 1.15, c[1] - v[1] * r * 1.15], [c[0] + v[0] * r * 1.15, c[1] + v[1] * r * 1.15], 'hair', 2.12, 2.28);
      const tip: [number, number] = [c[0] + u[0] * r * 1.6, c[1] + u[1] * r * 1.6];
      for (const s of [-1, 1]) seg(tip, [tip[0] - u[0] * r * 0.45 + v[0] * s * r * 0.22, tip[1] - u[1] * r * 0.45 + v[1] * s * r * 0.22], 'light', 2.28, 2.34);
      labels.push({ text: 'N', x: c[0] + u[0] * r * 2.15, y: c[1] + u[1] * r * 2.15 - 0.012, size: 8.5, align: 'center', t0: 2.3, t1: 2.36, weight: 600 });
    }

    // --- part of the drawing, written last: where I stood (a ring on the gallery, a dot on the floor, the lens's edges
    //     dashed) and the two people in the photographs, marked where they sat ---
    const stand = (s: Station, t: number) => {
      const r = 0.011;
      ring([s.x, s.y], r, 'light', t, t + 0.18);
      if (s.level === 'floor') ring([s.x, s.y], r * 0.38, 'light', t + 0.1, t + 0.18, 8);
      const half = 21.5;
      for (const e of [-half, half]) {
        const a = (s.dir + e) * D2R;
        seg([s.x + Math.cos(a) * r * 1.5, s.y + Math.sin(a) * r * 1.5], [s.x + Math.cos(a) * 0.16, s.y + Math.sin(a) * 0.16], 'hair', t + 0.12, t + 0.32, 0, [3, 3]);
      }
    };
    stand(PLACES.gallery, 2.35);
    stand(PLACES.floor, 2.42);
    stand(PLACES.sleeperGallery, 2.49);
    const mark = (c: { x: number; y: number }, lx: number, ly: number, text: string, t: number) => {
      const r = 0.011;
      ring([c.x, c.y], r, 'light', t, t + 0.2);
      const dx = lx - c.x;
      const dy = ly - c.y;
      const d = Math.hypot(dx, dy);
      seg([c.x + (dx / d) * r * 1.4, c.y + (dy / d) * r * 1.4], [lx, ly], 'hair', t + 0.15, t + 0.35);
      labels.push({ text, x: lx, y: ly + 0.006, size: 7.5, align: 'center', t0: t + 0.3, t1: t + 0.55, alpha: 0.85 });
    };
    // labels in the open floor between each table and the dais, clear of the chairs
    mark(PLACES.reader, 0, -0.43, 'THE READER', 2.45);
    mark(PLACES.sleeper, -0.42, -0.045, 'THE SLEEPER', 2.55);
  };

  // the title block, in screen space (bottom right; left out on a narrow screen)
  const titleLines = ['LA TROBE READING ROOM', 'STATE LIBRARY VICTORIA · MELBOURNE', 'OPENED 1913', 'AFTER THE FITTINGS PLAN OF JUNE 1912', 'BATES PEEBLES & SMART, ARCHITECTS', 'WHERE I STOOD  ◦ GALLERY  • FLOOR'];

  const toS = (p: [number, number]): [number, number] => [L!.cx + p[0] * L!.apo, L!.cy - p[1] * L!.apo];

  /** the kit's labels' floor and weight, as the room sets them (0 and '' with ?kit=0 or ?labels=old) */
  let labelMin = 0;
  let labelWeight = '';
  const readLabels = () => {
    const cs = getComputedStyle(canvas);
    labelMin = parseFloat(cs.getPropertyValue('--room-label-min')) || 0;
    labelWeight = cs.getPropertyValue('--room-label-weight').trim();
  };
  readLabels();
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
    if (L.full) {
      // the sheet runs on past the top and bottom of the screen: its lines fade out there, no cut edge
      const f = Math.round(cssH * 0.07);
      ctx.globalCompositeOperation = 'destination-out';
      for (const [y0, y1] of [
        [0, f],
        [cssH, cssH - f],
      ]) {
        const g = ctx.createLinearGradient(0, y0, 0, y1);
        g.addColorStop(0, 'rgb(0 0 0 / 1)');
        g.addColorStop(1, 'rgb(0 0 0 / 0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, Math.min(y0, y1), cssW, f);
      }
      ctx.globalCompositeOperation = 'source-over';
    }
    // lettering: drafting capitals, written out a letter at a time. In the kit, at the kit's labels' floor and its one
    // weight (styles/photography-kit.css --room-label-min, --room-label-weight, read from the canvas); with ?kit=0 or
    // ?labels=old, the sizes and weights the sheet had. The drafting face is the drawing's own.
    const font = (size: number, weight = 500) => `${labelWeight || weight} ${Math.max(labelMin, size)}px "Avenir Next Condensed", "Avenir Next", "Helvetica Neue", ui-sans-serif, sans-serif`;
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
        // the title block: as wide as its longest line needs (236 px at the sheet's own sizes), its lines spaced by
        // their size
        (ctx as unknown as { letterSpacing: string }).letterSpacing = '0.14em';
        let w = 236;
        titleLines.forEach((line, i) => {
          ctx.font = font(i === 0 ? 10 : 8.5, i === 0 ? 600 : 500);
          w = Math.max(w, Math.ceil(ctx.measureText(line).width) + 22);
        });
        const lh = Math.max(13, Math.max(labelMin, 8.5) + 4.5);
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
