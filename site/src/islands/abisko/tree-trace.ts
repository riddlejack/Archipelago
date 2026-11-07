// The lone pine as Jack's cover photograph shows it (abisko-20250324-012, "Aurora over a lone tree"), traced.
// Every number below that is a pair of pixels was read off the 3200 x 2129 rendition of the photograph; the
// third number is a depth I chose (the photograph cannot give it), the fourth a radius measured across the
// limb. `unproject` carries a pixel out along its ray from where he stood to a point in the pine's own frame
// (origin at the trunk's foot on the snow, y up, metres), so from the island's `vantage` view the modelled
// tree lies over the photographed one. Pure numbers: no three, no DOM (but the address's ?pine=, THE LENS below).

export type V3 = [number, number, number];

/** The trunk's foot in the photograph. */
const FOOT: [number, number] = [1962, 1876];

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/**
 * THE LENS (?pine=; Jack's review of November 7, M12: "the tree is massive relative to the camera. And it's very, very
 * close ... the tree should either be further away and maybe should be made a little bit smaller"). The photograph
 * fixes only the rays from where he stood; how far the pine stands and how tall it is follow from the lens and the
 * height of the camera over the trunk's foot. Three lenses, each laying the pine under the photograph at the door:
 *
 * - model (?pine=model, as before November 7): the camera of October: 87 degrees across (K chosen so the tree stands
 *   6.5 m), the pine 9.8 m from the door's eye.
 * - far: his ask, NOT YET FINISHED (the abisko worker's notes, November 7). The pine 12.5 m from the door's eye and
 *   some 5 m tall: a lens of about 61 degrees across the photograph (31 mm full frame), pitched to keep its horizon on
 *   its row. Not the photograph's own lens (below): at its horizon and foot, further and smaller needs a narrower lens.
 *   Open: the cut's wind hollow and lee drift stay at the cut's vantage, so the moved foot stands on the drift and the
 *   door's eye rises 0.38 m.
 * - photo (the default since Jack's answer of November 7, evening: "let's go with your pick for the ... photograph's
 *   lens"): the photograph's own lens, solved from its stars (November 7: 102 of its 150 brightest sky stars matched
 *   to HYG at 0.6 px, on the 6048 x 4024 file): 102.5 degrees across, a 14 mm on a full-frame body, its axis through
 *   the picture's centre, pitched 21.75 degrees up with the horizon level (the far tree line on row 1570). With the
 *   door's eye kept where it was (PHOTO_H, 1.42 m over the pine's foot) the pine stands 7.7 m off and about 6.5 m
 *   tall: nearer than the model's 9.8 m, the same height.
 *
 * The pine moves, not he (def.ts): the door's eye stays where he stood, the pine's foot is laid at the eye less EYE,
 * and the wind's hollow at its foot goes with it (def.ts moveWell).
 */
export type PineLens = 'model' | 'far' | 'photo';
export const LENS: PineLens = (() => {
  const v = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('pine');
  return v === 'model' || v === 'far' ? v : 'photo';
})();
/** The camera of October in the pine's frame: the eye, a point on its axis, pixels per unit of tangent. */
export const MODEL_EYE: V3 = [-3.4, 1.32, 9.2];
const MODEL_AIM: V3 = [-1.2, 4.6, 0];
const MODEL_K = 1700;
/** The photograph's own lens from its stars (on the 3200 rendition): K, its axis's pixel, and its horizon's row. */
const STARS = { k: 1283.8, centre: [1596.3, 1057.7] as [number, number], horizon: 1569.8 };
/** photo: the lens's height over the pine's foot. The photograph fixes only the angles; this keeps the door's eye where
 *  October's was (1.928 m on the shore cuts, the lens of his figure at his tripod exactly on it), the pine's foot in
 *  its own hollow where the lens lays it (def.ts moveWell): at the model's 1.32 the eye fell 0.106 m below his lens.
 *  Solved on the ground of November 7 (shore100; the ground round the pine is the 60 m frame's in every cut): the
 *  pine's foot 7.7 m from the eye, the tree about 6.5 m tall. */
const PHOTO_H = 1.424;
/** far: the pine's distance from the door's eye, metres */
const FAR_M = 12.5;
/** A camera through which the photograph's foot pixel falls on the pine's foot `h` m below the eye, the eye lying from
 *  the foot on the model's bearing, its axis through `centre`, pitched so the photograph's horizon row is level. */
function camera(k: number, h: number): { eye: V3; aim: V3 } {
  const [cx, cy] = STARS.centre;
  const pitch = Math.atan((STARS.horizon - cy) / k);
  const F0: V3 = [0, Math.sin(pitch), -Math.cos(pitch)];
  const R0 = norm(cross(F0, [0, 1, 0]));
  const U0 = cross(R0, F0);
  const tx = (FOOT[0] - cx) / k, ty = -(FOOT[1] - cy) / k;
  const d: V3 = [F0[0] + tx * R0[0] + ty * U0[0], F0[1] + tx * R0[1] + ty * U0[1], F0[2] + tx * R0[2] + ty * U0[2]];
  const t = h / -d[1];
  // the eye from the foot, turned about the vertical onto the model's bearing
  const ex = -t * d[0], ez = -t * d[2];
  const yaw = Math.atan2(MODEL_EYE[0], MODEL_EYE[2]) - Math.atan2(ex, ez);
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const turn = (v: V3): V3 => [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c];
  const eye = turn([ex, h, ez]);
  const f = turn(F0);
  return { eye, aim: [eye[0] + f[0] * 10, eye[1] + f[1] * 10, eye[2] + f[2] * 10] };
}
/** far's K: the one whose eye stands FAR_M from the foot (bisection: the narrower, the further) */
const farK = (): number => {
  let lo = STARS.k, hi = 6000;
  for (let i = 0; i < 60; i++) {
    const m = (lo + hi) / 2, e = camera(m, MODEL_EYE[1]).eye;
    if (Math.hypot(e[0], e[2]) < FAR_M) lo = m; else hi = m;
  }
  return (lo + hi) / 2;
};
const CAM = LENS === 'model' ? { eye: MODEL_EYE, aim: MODEL_AIM, k: MODEL_K }
  : LENS === 'photo' ? { ...camera(STARS.k, PHOTO_H), k: STARS.k }
  : (() => { const k = farK(); return { ...camera(k, MODEL_EYE[1]), k }; })();
/** The photograph's camera in the pine's frame: the island's `vantage` view (island.ts) on the shore cut. */
const EYE: V3 = CAM.eye;
/** Where the pine's foot stands on a cut whose `vantage` (data/*.json) is the foot as cut: moved along the line to the
 *  door's eye, which stays where the model of October had it (the cut's vantage plus MODEL_EYE), so that the eye less
 *  EYE is the foot. What is baked from the cut by the pine's place (the wind's hollow at its foot, the snow's carving
 *  of its lee and his trail: pipeline/island_abisko.py, snow-sastrugi.ts) stays at the cut's vantage. */
export function pineAt(vantage: { x: number; z: number }): { x: number; z: number } {
  return { x: vantage.x + MODEL_EYE[0] - CAM.eye[0], z: vantage.z + MODEL_EYE[2] - CAM.eye[2] };
}
const AIM: V3 = CAM.aim;
/** Photograph pixels per unit of tangent. */
const K = CAM.k;

const F = norm(sub(AIM, EYE));
/** the photograph's right, level */
export const RIGHT = norm(cross(F, [0, 1, 0]));
const UP = cross(RIGHT, F);
/** level, from the tree toward the camera */
export const NEAR: V3 = norm([-F[0], 0, -F[2]]);
const toFoot = sub([0, 0, 0], EYE);
const FOOT_TAN: [number, number] = [dot(toFoot, RIGHT) / dot(toFoot, F), dot(toFoot, UP) / dot(toFoot, F)];
/** The headlamp: where he stood, and what its beam was on (the fork and the crown's underside). */
export const LAMP: V3 = [EYE[0] - 0.2, EYE[1] + 0.18, EYE[2]];
export const LAMP_AIM: V3 = [0.5, 3.4, 0.2];

/** The photograph's camera as the descent ends on it (def.ts): the eye and the unit axis (the principal ray) in the
 *  pine's frame, K, and the pixel the axis passes through, on the 3200 x 2129 rendition. That pixel is not the
 *  picture's centre (it lies 136 px right of it and 49 px above), so the engine fits the photograph to the window with
 *  a lens shift, not by turning the camera. */
export const PHOTO = {
  id: 'abisko-20250324-012',
  size: [3200, 2129] as [number, number],
  k: K,
  centre: [FOOT[0] - FOOT_TAN[0] * K, FOOT[1] + FOOT_TAN[1] * K] as [number, number],
  eye: EYE,
  axis: F,
};

/** A pixel of the photograph, `d` metres nearer the camera than the trunk's foot, as a point in the pine's frame. */
export function unproject(px: number, py: number, d = 0): V3 {
  const tx = FOOT_TAN[0] + (px - FOOT[0]) / K;
  const ty = FOOT_TAN[1] - (py - FOOT[1]) / K;
  const dir: V3 = [F[0] + tx * RIGHT[0] + ty * UP[0], F[1] + tx * RIGHT[1] + ty * UP[1], F[2] + tx * RIGHT[2] + ty * UP[2]];
  // the level plane of constant depth: p . NEAR = d
  const t = (d - dot(EYE, NEAR)) / dot(dir, NEAR);
  return [EYE[0] + t * dir[0], EYE[1] + t * dir[1], EYE[2] + t * dir[2]];
}

/** A pixel's ray from the camera: the camera's place and a unit direction, in the pine's frame. */
export function ray(px: number, py: number): { from: V3; dir: V3 } {
  const tx = FOOT_TAN[0] + (px - FOOT[0]) / K;
  const ty = FOOT_TAN[1] - (py - FOOT[1]) / K;
  return { from: EYE, dir: norm([F[0] + tx * RIGHT[0] + ty * UP[0], F[1] + tx * RIGHT[1] + ty * UP[1], F[2] + tx * RIGHT[2] + ty * UP[2]]) };
}

/** A point of the pine's frame as a pixel of the photograph. */
export function project(p: V3): [number, number] {
  const q = sub(p, EYE);
  const z = dot(q, F);
  return [FOOT[0] + (dot(q, RIGHT) / z - FOOT_TAN[0]) * K, FOOT[1] - (dot(q, UP) / z - FOOT_TAN[1]) * K];
}

/** [px, py, depth m, radius m] */
export type Knot = [number, number, number, number];

/** Where the photograph's crown is open, bare limbs and sky with a few pads: [px, py, radius x, radius y, share of pads kept]. */
export const OPEN: [number, number, number, number, number][] = [
  [2270, 1300, 125, 95, 0.4], [2010, 1250, 150, 60, 0.35], [1760, 1410, 110, 80, 0.8], [1500, 1290, 300, 50, 0.7],
];

export interface LimbTrace {
  id: string;
  /** 0 the plated trunk bark, 1 thinner live limbs, 2 dead silver wood */
  kind: 0 | 1 | 2;
  knots: Knot[];
  /** how much of the wind's stir its far end takes (the trunk takes none) */
  sway?: number;
}

/** The stems and limbs that can be seen in the photograph, foot to tip. */
export const LIMBS: LimbTrace[] = [
  // the left stem: up from the foot, the burl bulging left, then leaning left to its fork under the crown,
  // and on as the limb that runs out under the left wing
  { id: 'L', kind: 0, knots: [
    [1950, 1935, 0.10, 0.165], [1948, 1876, 0.10, 0.150], [1938, 1840, 0.11, 0.165], [1930, 1800, 0.12, 0.180],
    [1917, 1750, 0.13, 0.180], [1905, 1700, 0.14, 0.175], [1890, 1650, 0.15, 0.175], [1873, 1605, 0.16, 0.195],
    [1858, 1560, 0.17, 0.228], [1856, 1525, 0.17, 0.210], [1858, 1490, 0.16, 0.178], [1866, 1450, 0.15, 0.160],
    [1880, 1410, 0.13, 0.168], [1872, 1380, 0.11, 0.175], [1848, 1352, 0.09, 0.180], [1824, 1326, 0.07, 0.165],
    [1798, 1304, 0.05, 0.140], [1768, 1296, 0.02, 0.115], [1738, 1298, -0.02, 0.098], [1700, 1300, -0.06, 0.084],
    [1650, 1294, -0.10, 0.070], [1590, 1284, -0.12, 0.058], [1530, 1274, -0.10, 0.048], [1470, 1270, -0.06, 0.038],
    [1400, 1280, 0.0, 0.029], [1340, 1300, 0.05, 0.021], [1290, 1322, 0.10, 0.013],
  ] },
  // the left stem's upright fork, into the middle of the crown
  { id: 'LU', kind: 0, sway: 0.25, knots: [
    [1812, 1312, 0.06, 0.105], [1811, 1278, 0.04, 0.090], [1813, 1245, 0.02, 0.080], [1819, 1205, -0.03, 0.072],
    [1827, 1160, -0.12, 0.062], [1836, 1115, -0.22, 0.052], [1843, 1070, -0.32, 0.042], [1850, 1030, -0.42, 0.028],
  ] },
  // the buttress that climbs between the two stems and closes the V
  { id: 'M', kind: 0, knots: [
    [1940, 1535, 0.04, 0.050], [1934, 1490, 0.08, 0.048], [1927, 1450, 0.10, 0.042], [1918, 1415, 0.12, 0.040],
    [1905, 1390, 0.12, 0.036], [1888, 1372, 0.11, 0.030],
  ] },
  // the right stem: straighter, orange where the lamp finds it, bending up and right to the crown's peak
  { id: 'R', kind: 0, knots: [
    [1984, 1935, -0.06, 0.165], [1980, 1876, -0.06, 0.150], [1972, 1840, -0.06, 0.160], [1966, 1800, -0.07, 0.165],
    [1955, 1750, -0.07, 0.165], [1947, 1700, -0.08, 0.160], [1941, 1650, -0.08, 0.155], [1939, 1600, -0.08, 0.155],
    [1943, 1550, -0.07, 0.150], [1953, 1500, -0.06, 0.150], [1977, 1450, -0.05, 0.145], [2012, 1400, -0.03, 0.138],
    [2034, 1352, -0.02, 0.124], [2036, 1310, -0.02, 0.114], [2042, 1272, -0.03, 0.100], [2062, 1245, -0.05, 0.090],
    [2088, 1220, -0.08, 0.080], [2112, 1195, -0.10, 0.070], [2135, 1168, -0.15, 0.062], [2152, 1139, -0.20, 0.055],
    [2175, 1100, -0.30, 0.050], [2210, 1050, -0.40, 0.045], [2255, 990, -0.50, 0.040], [2300, 930, -0.60, 0.033],
    [2340, 880, -0.65, 0.025], [2372, 838, -0.70, 0.017],
  ] },
  // the long dead limb: out to the right nearly level, snow on its back, then up to its spike
  { id: 'D', kind: 2, sway: 0.18, knots: [
    [1946, 1541, 0.14, 0.105], [2000, 1546, 0.25, 0.100], [2060, 1552, 0.33, 0.094], [2114, 1558, 0.40, 0.090],
    [2170, 1565, 0.47, 0.086], [2215, 1566, 0.52, 0.084], [2257, 1553, 0.56, 0.078], [2300, 1518, 0.60, 0.070],
    [2343, 1495, 0.64, 0.064], [2400, 1484, 0.68, 0.058], [2430, 1458, 0.70, 0.048], [2445, 1420, 0.70, 0.038],
    [2452, 1378, 0.68, 0.026], [2470, 1353, 0.66, 0.013],
  ] },
  // its lower arm, down and right to a blunt end
  { id: 'D2', kind: 2, sway: 0.3, knots: [
    [2212, 1570, 0.52, 0.060], [2300, 1558, 0.60, 0.050], [2357, 1566, 0.66, 0.045], [2393, 1594, 0.70, 0.040],
    [2421, 1630, 0.72, 0.032], [2443, 1650, 0.74, 0.026],
  ] },
  // dead hooks hanging from it
  { id: 'D3', kind: 2, sway: 0.5, knots: [[2206, 1572, 0.50, 0.026], [2222, 1612, 0.55, 0.020], [2238, 1660, 0.62, 0.015], [2258, 1694, 0.66, 0.008]] },
  { id: 'D4', kind: 2, sway: 0.5, knots: [[2270, 1535, 0.58, 0.020], [2280, 1565, 0.64, 0.016], [2288, 1596, 0.70, 0.011], [2284, 1622, 0.74, 0.006]] },
  { id: 'D5', kind: 2, sway: 0.6, knots: [[2243, 1612, 0.58, 0.014], [2300, 1640, 0.66, 0.011], [2360, 1660, 0.74, 0.008], [2414, 1673, 0.80, 0.004]] },
  { id: 'D6', kind: 2, sway: 0.5, knots: [[2352, 1572, 0.66, 0.018], [2350, 1612, 0.70, 0.013], [2346, 1652, 0.72, 0.007]] },
  { id: 'D7', kind: 2, sway: 0.5, knots: [[2155, 1572, 0.45, 0.016], [2140, 1592, 0.52, 0.011], [2108, 1588, 0.58, 0.006]] },
  // a thin dead branch arcing from the right stem down toward the dead limb
  { id: 'R5', kind: 2, sway: 0.5, knots: [[2026, 1404, 0.06, 0.030], [2054, 1416, 0.15, 0.026], [2114, 1394, 0.30, 0.022], [2186, 1387, 0.42, 0.018], [2218, 1423, 0.47, 0.014], [2271, 1473, 0.52, 0.008]] },
  // limbs of the right stem
  { id: 'R1', kind: 1, sway: 0.3, knots: [[2040, 1300, 0.0, 0.075], [2066, 1266, 0.30, 0.062], [2084, 1220, 0.60, 0.052], [2082, 1170, 0.88, 0.043], [2070, 1125, 1.08, 0.035], [2052, 1088, 1.20, 0.024]] },
  { id: 'R2', kind: 1, sway: 0.4, knots: [[2146, 1152, -0.18, 0.052], [2200, 1185, 0.10, 0.045], [2275, 1212, 0.40, 0.040], [2338, 1262, 0.60, 0.032], [2400, 1300, 0.75, 0.024], [2450, 1325, 0.85, 0.014]] },
  { id: 'R3', kind: 1, sway: 0.3, knots: [[2036, 1338, 0.0, 0.070], [2070, 1318, 0.15, 0.060], [2102, 1287, 0.25, 0.055], [2140, 1277, 0.30, 0.050], [2160, 1303, 0.35, 0.040], [2202, 1316, 0.40, 0.034], [2228, 1340, 0.45, 0.027], [2262, 1362, 0.50, 0.018]] },
  { id: 'R4', kind: 1, sway: 0.5, knots: [[2190, 1258, -0.50, 0.030], [2260, 1310, -0.80, 0.025], [2338, 1371, -1.00, 0.018], [2395, 1400, -1.10, 0.009]] },
  { id: 'RF', kind: 1, sway: 0.4, knots: [[2206, 1056, -0.40, 0.042], [2270, 1052, -0.10, 0.036], [2340, 1046, 0.20, 0.030], [2400, 1040, 0.40, 0.018]] },
  { id: 'RH', kind: 1, sway: 0.4, knots: [[2132, 1172, -0.15, 0.052], [2120, 1125, -0.80, 0.045], [2100, 1085, -1.40, 0.036], [2082, 1052, -1.90, 0.024]] },
  // limbs of the left stem
  { id: 'LC', kind: 1, sway: 0.4, knots: [[1824, 1176, -0.10, 0.055], [1780, 1142, -0.30, 0.048], [1720, 1112, -0.50, 0.040], [1650, 1092, -0.60, 0.030], [1590, 1086, -0.60, 0.018]] },
  { id: 'LB', kind: 1, sway: 0.4, knots: [[1842, 1344, 0.05, 0.080], [1822, 1348, -0.50, 0.068], [1792, 1362, -1.10, 0.054], [1762, 1386, -1.70, 0.040], [1742, 1410, -2.20, 0.026]] },
];

/** The crown's outline in the photograph, clockwise from its left tip: needle tufts stay inside it. */
export const CROWN: [number, number][] = [
  [1225, 1335], [1250, 1275], [1297, 1218], [1337, 1177], [1375, 1142], [1418, 1133], [1463, 1086], [1530, 1056],
  [1568, 1040], [1618, 1025], [1680, 1013], [1733, 992], [1755, 996], [1782, 1012], [1830, 990], [1868, 978],
  [1925, 963], [1985, 956], [2008, 932], [2032, 902], [2070, 887], [2130, 874], [2210, 865], [2233, 845],
  [2250, 800], [2295, 795], [2345, 790], [2365, 780], [2411, 768], [2450, 790], [2446, 822], [2432, 852],
  [2455, 884], [2480, 921], [2500, 946], [2468, 960], [2505, 990], [2475, 1010], [2437, 1035], [2430, 1052],
  [2400, 1077], [2411, 1110], [2382, 1128], [2350, 1150], [2390, 1165], [2424, 1177], [2470, 1195], [2505, 1215],
  [2480, 1240], [2452, 1255], [2500, 1290], [2524, 1309], [2505, 1322], [2467, 1365], [2440, 1392], [2390, 1400],
  [2330, 1392], [2290, 1385], [2255, 1362], [2210, 1357], [2190, 1340], [2172, 1300], [2150, 1240], [2100, 1215],
  [2060, 1222], [2030, 1252], [1990, 1265], [1950, 1252], [1912, 1280], [1912, 1346], [1870, 1350], [1851, 1342],
  [1840, 1420], [1800, 1470], [1740, 1477], [1680, 1460], [1658, 1400], [1665, 1340], [1680, 1290], [1623, 1266],
  [1551, 1258], [1480, 1272], [1416, 1300], [1360, 1320], [1287, 1350],
];

/** Where the sky shows through the crown in the photograph: [px, py, radius x, radius y]. */
export const SKY: [number, number, number, number][] = [
  [1915, 1130, 22, 28], [2120, 1255, 26, 26], [2205, 1318, 28, 48], [1760, 1160, 20, 14], [2400, 1262, 26, 14],
  [1985, 1225, 30, 22], [2290, 1150, 30, 16], [1530, 1215, 34, 12], [2330, 1005, 26, 10],
];

/**
 * The crown as the photograph cannot show it: its depth. Needles lie in level layers half a metre apart, each
 * layer broken into separate pads with gaps between them, inside an oval plan that narrows toward the top;
 * the photograph's outline then cuts every layer where his camera saw the crown end.
 */
export const CROWN_PLAN = {
  /** oval's centre and half-extents in metres: along the photograph's right, and in depth (toward the camera positive) */
  centre: [-0.35, -0.35] as [number, number],
  half: [4.4, 2.55] as [number, number],
  /** the lowest layer's height at the trunk, the step between layers, how many */
  y0: 2.75,
  step: 0.52,
  layers: 8,
  /** the layers rise toward the right, as the wind has set the crown: metres per metre */
  slope: 0.11,
  /** a pad's cell and the clear gap between pads, metres */
  cell: 1.3,
  gap: 0.28,
};
