// The ground map of DSC_5107 (Erg Chebbi, Morocco, April 3 2025, 17:43, 30 mm on APS-C, f/16).
//
// Traced by hand on October 3 2026 from an edge-magnitude map of the full 5568x3132 frame and checked as an
// overlay on the photograph. Coordinates are photo UV: u from the left edge, v from the top edge, 0..1.
// Each layer is the ground lying below its top line; a pixel belongs to the nearest layer whose top line is
// above it. Layers are ordered far to near (the far-left dune's flank overlaps the big dune's left tip, so it is nearer).
//
// Distances are ESTIMATES, in feet, from two things only: the lens (30 mm on a 23.5 mm-wide sensor, a focal
// length of about 7,100 px at full size, 42.8 degrees across) and the wind-ripple spacing (about 31 to 34 px
// between ripple crests at the bottom of the frame, about 30 px in the hollow; aeolian ripples are typically
// 0.1 to 0.2 m apart). Ripples at the frame bottom read as roughly 25 to 40 ft away; the ripples in the hollow
// below the foreground crest as 60 to 150 ft. The far dunes carry no ripples, only the veil, so their range is
// from their angular height (the big dune's crest is 3.4 degrees above the frame centre) and an Erg Chebbi
// dune height of 30 to 100 m: 1,300 to 2,500 ft. Treat every number here as plus or minus 50 percent.
// The two far dunes' near distances (October 4): their faces rise about 25 m (the big dune) and 9 m (the far-left
// dune) on screen between crest and the line that hides their feet; read as windward slopes of about 15 degrees,
// that is about 300 ft and 110 ft of depth, not the 850 ft first entered (which made the faces nearly flat).

export type Pt = readonly [u: number, v: number];

export interface GroundLayer {
  id: number;
  name: string;
  /** the layer's top edge (sky edge or crest), left to right */
  top: readonly Pt[];
  /** estimated distance at the top line and at the layer's lowest visible point, feet */
  farFt: number;
  nearFt: number;
  /** spans of the top line (u ranges) that are a fold in one slope, not an occluding crest */
  soft?: readonly (readonly [number, number])[];
}

export const PHOTO = {
  file: 'DSC_5107',
  w: 5568,
  h: 3132,
  /** focal length in full-size pixels (30 mm / 23.5 mm x 5568) */
  fPx: 7108,
} as const;

export const GROUND: readonly GroundLayer[] = [
  { id: 0, name: 'sky', top: [], farFt: Infinity, nearFt: Infinity },
  {
    id: 1,
    name: 'big far dune (the veil)',
    top: [[0.235, 0.454], [0.26, 0.444], [0.3, 0.427], [0.35, 0.409], [0.4, 0.397], [0.45, 0.387], [0.5, 0.379], [0.55, 0.372], [0.6, 0.368], [0.65, 0.367], [0.7, 0.371], [0.75, 0.378], [0.8, 0.389], [0.85, 0.404], [0.88, 0.415]],
    farFt: 2200,
    nearFt: 1900,
  },
  {
    id: 2,
    name: 'far-left dune',
    // its sky edge, then its lit right flank running down into the notch at u 0.345
    top: [[0, 0.447], [0.05, 0.44], [0.1, 0.438], [0.15, 0.438], [0.2, 0.443], [0.225, 0.452], [0.24, 0.457], [0.25, 0.459], [0.27, 0.465], [0.3, 0.473], [0.33, 0.481], [0.345, 0.484]],
    farFt: 1600,
    nearFt: 1490,
  },
  {
    id: 3,
    name: 'mid ridge',
    // left: the line hiding the far-left dune's foot; right: the lit crest rising to the sky edge at the right
    top: [[0, 0.478], [0.1, 0.474], [0.2, 0.475], [0.3, 0.479], [0.345, 0.484], [0.35, 0.479], [0.4, 0.472], [0.45, 0.468], [0.5, 0.464], [0.55, 0.46], [0.6, 0.456], [0.65, 0.452], [0.7, 0.444], [0.75, 0.436], [0.8, 0.425], [0.85, 0.413], [0.9, 0.403], [0.95, 0.393], [1, 0.382]],
    farFt: 950,
    nearFt: 380,
  },
  {
    id: 4,
    name: 'foreground slope',
    // left: a lit crest; centre (0.40 to 0.545): the slope folds up into the mid ridge with no edge; right: the
    // crest above the shadowed hollow
    top: [[0, 0.542], [0.1, 0.529], [0.2, 0.516], [0.25, 0.507], [0.3, 0.5], [0.35, 0.495], [0.4, 0.493], [0.45, 0.497], [0.5, 0.505], [0.53, 0.513], [0.545, 0.522], [0.56, 0.522], [0.6, 0.528], [0.65, 0.537], [0.7, 0.546], [0.75, 0.553], [0.8, 0.557], [0.85, 0.561], [0.9, 0.564], [0.95, 0.569], [1, 0.572]],
    farFt: 220,
    nearFt: 28,
    soft: [[0.4, 0.545]],
  },
];

/** v of a polyline at u, or NaN outside its span */
export function lineAt(top: readonly Pt[], u: number): number {
  if (!top.length || u < top[0][0] || u > top[top.length - 1][0]) return NaN;
  for (let i = 1; i < top.length; i++) {
    const [u0, v0] = top[i - 1], [u1, v1] = top[i];
    if (u <= u1) return u1 === u0 ? v1 : v0 + ((v1 - v0) * (u - u0)) / (u1 - u0);
  }
  return top[top.length - 1][1];
}

/** layer id and estimated distance (ft) of a photo UV point */
export function groundAt(u: number, v: number): { id: number; ft: number } {
  let id = 0;
  for (const L of GROUND) {
    if (!L.id) continue;
    const t = lineAt(L.top, u);
    if (Number.isFinite(t) && v >= t) id = L.id;
  }
  if (!id) return { id: 0, ft: Infinity };
  const L = GROUND[id];
  const top = lineAt(L.top, u);
  // the layer's lowest visible point: the top of the next nearer layer that covers this column, or the frame
  let bottom = 1;
  for (const N of GROUND) {
    if (N.id <= id) continue;
    const t = lineAt(N.top, u);
    if (Number.isFinite(t) && t > top) { bottom = Math.min(bottom, t); }
  }
  const k = Math.min(1, Math.max(0, (v - top) / Math.max(1e-4, bottom - top)));
  return { id, ft: L.farFt * Math.pow(L.nearFt / L.farFt, k) };
}

/** u spans of each layer's top line */
export const SPANS: readonly (readonly [number, number])[] = GROUND.map((L) => (L.top.length ? [L.top[0][0], L.top[L.top.length - 1][0]] as const : [0, 0] as const));

/**
 * The ground point under a photo UV point: on sand, that point; on the sky, straight down to the first sand below it
 * (a little below the skyline, so the point is on the face and not on its edge); below the frame, the frame's last row.
 */
export function groundPoint(u: number, v: number): { u: number; v: number; id: number; ft: number } {
  u = Math.min(1, Math.max(0, u));
  v = Math.min(0.999, Math.max(0, v));
  let g = groundAt(u, v);
  if (!g.id) {
    let top = 1;
    for (const L of GROUND) { if (!L.id) continue; const t = lineAt(L.top, u); if (Number.isFinite(t)) top = Math.min(top, t); }
    v = Math.min(0.999, top + 0.012);
    g = groundAt(u, v);
  }
  return { u, v, id: g.id, ft: g.ft };
}

/** distance (ft) stored in the baked map: log scale between these */
export const MAP_FT: readonly [number, number] = [10, 5000];

/**
 * Bake the map to RGBA8: R = layer id x 60, G = log-distance (0 at MAP_FT[0], 255 at MAP_FT[1], 255 for sky),
 * B = 255 where the pixel sits within a soft fold rather than below an occluding crest, A = 255.
 * Also four crest lines as a float row (the big dune's sky edge, the far-left dune's top, the mid ridge, the foreground
 * crest), NaN filled by the nearest span end, for the veil.
 */
export function bakeGround(w: number, h: number): { map: Uint8Array; dist: Float32Array; crests: Float32Array; cw: number } {
  const map = new Uint8Array(w * h * 4);
  // the distance again in metres as a float (for the ground coordinates of the toy: the 8-bit log steps would band)
  const dist = new Float32Array(w * h);
  const l0 = Math.log(MAP_FT[0]), l1 = Math.log(MAP_FT[1]);
  const tops = new Float64Array(GROUND.length);
  for (let x = 0; x < w; x++) {
    const u = (x + 0.5) / w;
    for (let i = 1; i < GROUND.length; i++) tops[i] = lineAt(GROUND[i].top, u);
    for (let y = 0; y < h; y++) {
      const v = (y + 0.5) / h;
      // the same rule as groundAt, with this column's lines looked up once
      let id = 0;
      for (let i = 1; i < GROUND.length; i++) if (Number.isFinite(tops[i]) && v >= tops[i]) id = i;
      const o = (y * w + x) * 4;
      map[o] = id * 60;
      if (id) {
        const L = GROUND[id], top = tops[id];
        let bottom = 1;
        for (let i = id + 1; i < GROUND.length; i++) if (Number.isFinite(tops[i]) && tops[i] > top) bottom = Math.min(bottom, tops[i]);
        const k = Math.min(1, Math.max(0, (v - top) / Math.max(1e-4, bottom - top)));
        const ft = L.farFt * Math.pow(L.nearFt / L.farFt, k);
        map[o + 1] = Math.round(255 * Math.min(1, Math.max(0, (Math.log(ft) - l0) / (l1 - l0))));
        dist[y * w + x] = ft * 0.3048;
      } else { map[o + 1] = 255; dist[y * w + x] = 60000; }
      map[o + 2] = GROUND[id]?.soft?.some(([a, b]) => u >= a && u <= b) ? 255 : 0;
      map[o + 3] = 255;
    }
  }
  const cw = 1024;
  const crests = new Float32Array(cw * 4);
  const fill = (top: readonly Pt[], u: number) => {
    const c = Math.min(top[top.length - 1][0], Math.max(top[0][0], u));
    return lineAt(top, c);
  };
  for (let x = 0; x < cw; x++) {
    const u = (x + 0.5) / cw;
    crests[x * 4] = fill(GROUND[1].top, u);
    crests[x * 4 + 1] = fill(GROUND[2].top, u);
    crests[x * 4 + 2] = fill(GROUND[3].top, u);
    crests[x * 4 + 3] = fill(GROUND[4].top, u);
  }
  return { map, dist, crests, cw };
}

/**
 * Jack's walk across the frame, left to right (photo UV; u runs past both edges so he enters and leaves out of sight).
 * On the foreground slope the whole way, along its contour below the shadowed hollow: the ground map puts it 105 to
 * 160 ft out, where a man of six feet stands 100 to 150 px tall in a 2000 px window, 11 to 13 of the photograph's
 * ripples high. (The lower mid ground beyond the fold is 380 ft out by the map: he would be 43 px there.)
 */
export const JACK_PATH: readonly Pt[] = [[-0.2, 0.61], [0, 0.615], [0.15, 0.628], [0.3, 0.652], [0.45, 0.675], [0.6, 0.69], [0.75, 0.7], [0.9, 0.705], [1, 0.708], [1.2, 0.712]];
/** v of a smooth curve through a polyline's points at u (Catmull-Rom on v over u; the ends held) */
export function curveAt(pts: readonly Pt[], u: number): number {
  const n = pts.length;
  if (u <= pts[0][0]) return pts[0][1];
  if (u >= pts[n - 1][0]) return pts[n - 1][1];
  let i = 1;
  while (i < n - 1 && u > pts[i][0]) i++;
  const p0 = pts[Math.max(0, i - 2)], p1 = pts[i - 1], p2 = pts[i], p3 = pts[Math.min(n - 1, i + 1)];
  const t = (u - p1[0]) / (p2[0] - p1[0]);
  // (tangents as slopes over u, so uneven spacing does not kink it)
  const m1 = (p2[1] - p0[1]) / (p2[0] - p0[0]) * (p2[0] - p1[0]), m2 = (p3[1] - p1[1]) / (p3[0] - p1[0]) * (p2[0] - p1[0]);
  const t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * p1[1] + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * p2[1] + (t3 - t2) * m2;
}
