// One sagebrush (or rabbitbrush) grown from a seed: a crown made of a few overlapping lobes, sprigs spread over the
// lobes' outer surface and thinly inside it, and wood grown back from the sprigs to one foot by clustering (sprigs to
// twig ends, twig ends to limbs, limbs to stems), so every sprig sits on a branch and the wood is where the leaves
// need it. No three.js here; see wood.ts and sprigs.ts for the meshes.
import { gauss, mulberry32, range, type Rng } from './rng';
import { RABBIT_FLOWER, RABBIT_LEAF, SAGE_LEAF, SAGE_STALK, type Branch, type Bush, type BushParams, type Sprigs } from './types';

const TAU = Math.PI * 2;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));
/** metres between neighbouring sprigs on the crown's surface: about 400 to the square metre, as the plant has them */
const SPACING = 0.05;
const MAX_SPRIGS = 3600;
/** sprigs per twig end: each twig end carries one lump of the crown */
const LUMP = 11;
/** pipe-model exponent: a parent's radius^e is the sum of its children's radius^e */
const PIPE = 2.3;

interface Lobe { cx: number; cy: number; cz: number; rx: number; ry: number; rz: number }
type V3 = [number, number, number];

const norm = (v: V3): V3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

/** k-means over xyz triples; a few passes are enough for branch ends. Returns centroids and each point's cluster. */
function cluster(pts: ArrayLike<number>, n: number, k: number, r: Rng, passes = 5): { c: Float32Array; a: Int32Array } {
  const c = new Float32Array(k * 3);
  const a = new Int32Array(n);
  for (let j = 0; j < k; j++) {
    const i = Math.min(n - 1, Math.floor(((j + r()) / k) * n));
    c[j * 3] = pts[i * 3]; c[j * 3 + 1] = pts[i * 3 + 1]; c[j * 3 + 2] = pts[i * 3 + 2];
  }
  const sum = new Float64Array(k * 4);
  for (let p = 0; p < passes; p++) {
    sum.fill(0);
    for (let i = 0; i < n; i++) {
      const x = pts[i * 3], y = pts[i * 3 + 1], z = pts[i * 3 + 2];
      let best = 0, bd = Infinity;
      for (let j = 0; j < k; j++) {
        const dx = x - c[j * 3], dy = y - c[j * 3 + 1], dz = z - c[j * 3 + 2];
        const d = dx * dx + dy * dy + dz * dz;
        if (d < bd) { bd = d; best = j; }
      }
      a[i] = best;
      sum[best * 4] += x; sum[best * 4 + 1] += y; sum[best * 4 + 2] += z; sum[best * 4 + 3] += 1;
    }
    for (let j = 0; j < k; j++) {
      const m = sum[j * 4 + 3];
      if (m > 0) { c[j * 3] = sum[j * 4] / m; c[j * 3 + 1] = sum[j * 4 + 1] / m; c[j * 3 + 2] = sum[j * 4 + 2] / m; }
    }
  }
  return { c, a };
}

/** A gnarled path from a to b: a cubic that leaves along ta and arrives along tb, kicked sideways twice. */
function path(r: Rng, a: V3, b: V3, ta: V3, tb: V3, n: number, wobble: number): number[] {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const c1: V3 = [a[0] + ta[0] * len * 0.4, a[1] + ta[1] * len * 0.4, a[2] + ta[2] * len * 0.4];
  const c2: V3 = [b[0] - tb[0] * len * 0.3, b[1] - tb[1] * len * 0.3, b[2] - tb[2] * len * 0.3];
  const k1 = norm([gauss(r), gauss(r) * 0.6, gauss(r)]);
  const k2 = norm([gauss(r), gauss(r) * 0.6, gauss(r)]);
  const f1 = range(r, 0.7, 1.2), f2 = range(r, 1.3, 2.1), p2 = r() * TAU;
  const out: number[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    const w0 = u * u * u, w1 = 3 * u * u * t, w2 = 3 * u * t * t, w3 = t * t * t;
    const env = Math.sin(Math.PI * t) * wobble * len;
    const s1 = Math.sin(TAU * t * f1) * env, s2 = Math.sin(TAU * t * f2 + p2) * env * 0.6;
    for (let d = 0; d < 3; d++) out.push(w0 * a[d] + w1 * c1[d] + w2 * c2[d] + w3 * b[d] + k1[d] * s1 + k2[d] * s2);
  }
  return out;
}

class SprigList {
  base: number[] = []; dir: number[] = []; normal: number[] = []; size: number[] = []; depth: number[] = [];
  kind: number[] = []; tint: number[] = []; roll: number[] = []; group: number[] = [];
  /** the bush's own lean in hue and value; each sprig's jitter rides on it */
  hue = 0; value = 0;
  push(b: V3, d: V3, n: V3, size: number, depth: number, kind: number, group: number, r: Rng) {
    this.base.push(...b); this.dir.push(...d); this.normal.push(...n); this.size.push(size); this.depth.push(depth);
    this.kind.push(kind); this.tint.push(Math.max(-1, Math.min(1, this.hue + gauss(r) * 0.3)), Math.max(-1, Math.min(1, this.value + gauss(r) * 0.45)));
    this.roll.push(r() * TAU); this.group.push(group);
  }
  /**
   * Ordered so that the first n are spread over the whole crown (levels of detail take prefixes): one sprig from
   * each lump in turn, surface sprigs before deep ones, the lumps in a shuffled order.
   */
  pack(r: Rng): Sprigs {
    const n = this.size.length;
    const lumps = new Map<number, number[]>();
    for (let i = 0; i < n; i++) { const g = this.group[i]; if (!lumps.has(g)) lumps.set(g, []); lumps.get(g)!.push(i); }
    const lists = [...lumps.values()];
    for (const l of lists) l.sort((a, b) => this.depth[a] - this.depth[b] || this.kind[a] - this.kind[b]);
    for (let i = lists.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [lists[i], lists[j]] = [lists[j], lists[i]]; }
    const order: number[] = [];
    for (let round = 0; order.length < n; round++) for (const l of lists) if (round < l.length) order.push(l[round]);
    const s: Sprigs = {
      count: n, base: new Float32Array(n * 3), dir: new Float32Array(n * 3), normal: new Float32Array(n * 3), size: new Float32Array(n),
      depth: new Float32Array(n), kind: new Uint8Array(n), tint: new Float32Array(n * 2), roll: new Float32Array(n),
    };
    order.forEach((o, i) => {
      for (let d = 0; d < 3; d++) { s.base[i * 3 + d] = this.base[o * 3 + d]; s.dir[i * 3 + d] = this.dir[o * 3 + d]; s.normal[i * 3 + d] = this.normal[o * 3 + d]; }
      s.size[i] = this.size[o]; s.depth[i] = this.depth[o]; s.kind[i] = this.kind[o]; s.roll[i] = this.roll[o];
      s.tint[i * 2] = this.tint[o * 2]; s.tint[i * 2 + 1] = this.tint[o * 2 + 1];
    });
    return s;
  }
}

export function growBush(params: BushParams): Bush {
  const r = mulberry32((Math.imul(params.seed, 0x9e3779b1) ^ 0x51ed270b) >>> 0);
  const { height: H, width: W, habit } = params;
  const rabbit = params.species === 'rabbitbrush';
  const crownBase = H * (habit === 'cushion' ? 0.03 : habit === 'leggy' ? range(r, 0.3, 0.42) : range(r, 0.08, 0.18));

  // 1. the crown: one lobe near the middle, the others around it, each hung from its own top
  const nl = rabbit ? 1 + Math.floor(r() * 3) : habit === 'cushion' ? 2 + Math.floor(r() * 3) : 3 + Math.floor(r() * 3);
  const lobes: Lobe[] = [];
  const a0 = r() * TAU;
  for (let k = 0; k < nl; k++) {
    const ang = a0 + (k / Math.max(1, nl - 1)) * TAU + range(r, -0.5, 0.5);
    const off = k === 0 ? W * range(r, 0, 0.07) : W * range(r, 0.17, 0.3);
    const hr = Math.max(0.16, (W / 2 - off * range(r, 0.8, 1.05)) * range(r, 0.78, 1.1));
    const top = H * (k === 0 ? 1 : range(r, 0.6, 0.95));
    const ry = Math.max(0.1, ((top - crownBase) / 2) * range(r, 0.85, 1));
    lobes.push({ cx: Math.cos(ang) * off, cy: top - ry, cz: Math.sin(ang) * off, rx: hr * range(r, 0.85, 1.12), ry, rz: hr * range(r, 0.85, 1.12) });
  }

  // 2. sprig points on the lobes' outer surface (not where one lobe is inside another), and thinly inside
  const P: number[] = [], N: number[] = [], D: number[] = [];
  const under = habit === 'cushion' ? -0.1 : habit === 'leggy' ? -0.72 : -0.58;
  lobes.forEach((L, li) => {
    const pw = 1.6075;
    const area = 4 * Math.PI * (((L.rx * L.ry) ** pw + (L.rx * L.rz) ** pw + (L.ry * L.rz) ** pw) / 3) ** (1 / pw);
    const n = Math.ceil(area / (SPACING * SPACING));
    const phase = r() * TAU;
    for (let i = 0; i < n; i++) {
      const v = 1 - (2 * (i + 0.5)) / n, s = Math.sqrt(1 - v * v), th = i * GOLDEN + phase;
      const ux = s * Math.cos(th), uz = s * Math.sin(th);
      const nn = norm([ux / L.rx, v / L.ry, uz / L.rz]);
      if (nn[1] < under) continue;
      if (nn[1] < under + 0.3 && r() < 0.5) continue;
      const px = L.cx + ux * L.rx + gauss(r) * SPACING * 0.22;
      const py = L.cy + v * L.ry + gauss(r) * SPACING * 0.22;
      const pz = L.cz + uz * L.rz + gauss(r) * SPACING * 0.22;
      if (py < 0.04) continue;
      let buried = false;
      for (let m = 0; m < lobes.length && !buried; m++) {
        if (m === li) continue;
        const M = lobes[m];
        buried = ((px - M.cx) / M.rx) ** 2 + ((py - M.cy) / M.ry) ** 2 + ((pz - M.cz) / M.rz) ** 2 < 0.8;
      }
      if (buried) continue;
      P.push(px, py, pz); N.push(...nn); D.push(0);
      if (r() < 0.38) {
        const f = range(r, 0.6, 0.88);
        const qy = L.cy + (py - L.cy) * f;
        if (qy > 0.04) { P.push(L.cx + (px - L.cx) * f, qy, L.cz + (pz - L.cz) * f); N.push(...nn); D.push(Math.min(1, 0.15 + (1 - f) * 2.2)); }
      }
    }
  });
  let n = D.length;
  if (n > MAX_SPRIGS) { // thin evenly (the points are already in a spread order within each lobe)
    const keep = MAX_SPRIGS / n;
    let w = 0, acc = 0;
    for (let i = 0; i < n; i++) {
      acc += keep;
      if (acc >= 1) { acc -= 1; for (let d = 0; d < 3; d++) { P[w * 3 + d] = P[i * 3 + d]; N[w * 3 + d] = N[i * 3 + d]; } D[w] = D[i]; w++; }
    }
    n = w; P.length = n * 3; N.length = n * 3; D.length = n;
  }

  // 3. an uneven outline (the crown reaches further on some bearings than others), then fit it to the asked width
  // and height; the foot stays a little off the crown's middle
  const w2 = range(r, 0.05, 0.13), w3 = range(r, 0.04, 0.11), w5 = range(r, 0.02, 0.07), q2 = r() * TAU, q3 = r() * TAU, q5 = r() * TAU;
  for (let i = 0; i < n; i++) {
    const th = Math.atan2(P[i * 3 + 2], P[i * 3]);
    const f = 1 + w2 * Math.sin(2 * th + q2) + w3 * Math.sin(3 * th + q3) + w5 * Math.sin(5 * th + q5);
    P[i * 3] *= f; P[i * 3 + 2] *= f;
  }
  let minx = Infinity, maxx = -Infinity, minz = Infinity, maxz = -Infinity, maxy = 0;
  for (let i = 0; i < n; i++) {
    minx = Math.min(minx, P[i * 3]); maxx = Math.max(maxx, P[i * 3]); minz = Math.min(minz, P[i * 3 + 2]); maxz = Math.max(maxz, P[i * 3 + 2]);
    maxy = Math.max(maxy, P[i * 3 + 1]);
  }
  const sxz = W / Math.max(maxx - minx, maxz - minz, 0.2), sy = H / Math.max(maxy, 0.1);
  const ox = ((minx + maxx) / 2) * 0.75, oz = ((minz + maxz) / 2) * 0.75;
  for (let i = 0; i < n; i++) {
    P[i * 3] = (P[i * 3] - ox) * sxz; P[i * 3 + 1] *= sy; P[i * 3 + 2] = (P[i * 3 + 2] - oz) * sxz;
  }

  // 4. wood grown back from the sprigs: twig ends, limbs, stems
  const k2 = Math.max(3, Math.round(n / LUMP));
  const c2 = cluster(P, n, k2, r);
  // lumps: each twig end's sprigs draw together and the lump as a whole sits a little proud or shy of the crown,
  // which opens dark creases between lumps
  const proud = Float32Array.from({ length: k2 }, () => gauss(r) * 0.042);
  for (let i = 0; i < n; i++) {
    const j = c2.a[i];
    for (let d = 0; d < 3; d++) P[i * 3 + d] += (c2.c[j * 3 + d] - P[i * 3 + d]) * 0.25 + N[i * 3 + d] * proud[j];
    P[i * 3 + 1] = Math.max(0.04, P[i * 3 + 1]);
  }
  const node2 = new Float32Array(k2 * 3), cnt2 = new Float32Array(k2), nrm2 = new Float32Array(k2 * 3);
  for (let i = 0; i < n; i++) { const j = c2.a[i]; cnt2[j]++; for (let d = 0; d < 3; d++) nrm2[j * 3 + d] += N[i * 3 + d]; }
  for (let j = 0; j < k2; j++) {
    const m = norm([nrm2[j * 3], nrm2[j * 3 + 1], nrm2[j * 3 + 2]]);
    node2[j * 3] = c2.c[j * 3] - m[0] * 0.06;
    node2[j * 3 + 1] = Math.max(0.03, c2.c[j * 3 + 1] - m[1] * 0.06 - 0.02);
    node2[j * 3 + 2] = c2.c[j * 3 + 2] - m[2] * 0.06;
  }
  const k1 = Math.max(2, Math.min(k2, Math.round(k2 / 3.5)));
  const c1 = cluster(node2, k2, k1, r);
  const node1 = new Float32Array(k1 * 3);
  for (let j = 0; j < k1; j++) {
    const cx = c1.c[j * 3], cy = c1.c[j * 3 + 1], cz = c1.c[j * 3 + 2];
    const ty = Math.max(0.05, crownBase * 0.85 + (cy - crownBase) * 0.25);
    node1[j * 3] = cx + (cx * 0.4 - cx) * 0.45; node1[j * 3 + 1] = cy + (ty - cy) * 0.45; node1[j * 3 + 2] = cz + (cz * 0.4 - cz) * 0.45;
  }
  const want0 = rabbit ? 7 + Math.floor(r() * 5) : habit === 'cushion' ? 6 + Math.floor(r() * 4) : habit === 'leggy' ? 4 + Math.floor(r() * 4) : 5 + Math.floor(r() * 5);
  const k0 = Math.max(1, Math.min(k1, want0));
  const c0 = cluster(node1, k1, k0, r);
  const node0 = new Float32Array(k0 * 3);
  for (let j = 0; j < k0; j++) {
    node0[j * 3] = c0.c[j * 3] * 0.5; node0[j * 3 + 2] = c0.c[j * 3 + 2] * 0.5;
    node0[j * 3 + 1] = Math.max(0.04, Math.min(c0.c[j * 3 + 1] * 0.45, crownBase * 0.6 + 0.04));
  }

  // 5. which limbs are dead; radii by the pipe model, counted before the dead limbs lose their sprigs
  const dead1 = new Uint8Array(k1);
  for (let j = 0; j < k1; j++) dead1[j] = r() < params.dead ? 1 : 0;
  const bare2 = new Uint8Array(k2); // a lump in twelve has dropped its leaves: a hole in the crown that shows the wood
  const thin = range(r, 0.05, 0.2); // how open this crown is
  for (let j = 0; j < k2; j++) bare2[j] = !rabbit && r() < thin ? 1 : 0;
  const R3 = 0.0015, GIRTH = 1.35;
  const r2 = new Float32Array(k2), r1 = new Float32Array(k1), r0 = new Float32Array(k0);
  for (let j = 0; j < k2; j++) { r2[j] = R3 * Math.max(1, cnt2[j]) ** (1 / PIPE); r1[c1.a[j]] += r2[j] ** PIPE; }
  for (let j = 0; j < k1; j++) { r1[j] = Math.max(R3 * 1.5, r1[j] ** (1 / PIPE)); r0[c0.a[j]] += r1[j] ** PIPE; }
  for (let j = 0; j < k0; j++) r0[j] = Math.max(R3 * 2, r0[j] ** (1 / PIPE));
  // the pipe model gives the proportions; the thickest stem is then set against the crown (a metre of sage stands on
  // stems about as thick as a thumb to a wrist)
  const girth = Math.min(1, Math.max(0.009, Math.min(0.03, W * 0.019 * range(r, 0.8, 1.25))) / (Math.max(...r0) * GIRTH * 1.2));
  for (let j = 0; j < k0; j++) r0[j] *= girth;
  for (let j = 0; j < k1; j++) r1[j] = Math.max(R3 * 1.3, r1[j] * girth);
  for (let j = 0; j < k2; j++) r2[j] = Math.max(R3 * 1.1, r2[j] * girth);

  const branches: Branch[] = [];
  const at = (a: Float32Array, j: number): V3 => [a[j * 3], a[j * 3 + 1], a[j * 3 + 2]];
  const dead0 = new Uint8Array(k0).fill(1);
  for (let j = 0; j < k1; j++) if (!dead1[j]) dead0[c0.a[j]] = 0;
  for (let j = 0; j < k0; j++) { // stems splay from one foot, then turn up
    const b = at(node0, j);
    const a: V3 = [gauss(r) * 0.02, -0.05, gauss(r) * 0.02];
    const ta = norm([b[0], Math.hypot(b[0], b[2]) * 0.5 + 0.03, b[2]]);
    branches.push({ level: 0, dead: dead0[j] === 1, pts: path(r, a, b, ta, norm([b[0] * 0.3, 1, b[2] * 0.3]), 12, 0.085), r0: r0[j] * GIRTH * 1.2, r1: r0[j] * GIRTH * 0.85 });
  }
  for (let j = 0; j < k1; j++) {
    const a = at(node0, c0.a[j]), b = at(node1, j);
    const ta = norm([b[0] - a[0], (b[1] - a[1]) * 0.5, b[2] - a[2]]);
    branches.push({ level: 1, dead: dead1[j] === 1, pts: path(r, a, b, ta, norm([(b[0] - a[0]) * 0.4, 1, (b[2] - a[2]) * 0.4]), 7, 0.075), r0: r1[j] * GIRTH, r1: r1[j] * GIRTH * 0.75 });
  }
  for (let j = 0; j < k2; j++) {
    const a = at(node1, c1.a[j]), b = at(node2, j);
    const ta = norm([b[0] - a[0], (b[1] - a[1]) * 0.6, b[2] - a[2]]);
    const tb = norm([b[0] - a[0], Math.abs(b[1] - a[1]) + 0.1, b[2] - a[2]]);
    branches.push({ level: 2, dead: dead1[c1.a[j]] === 1, pts: path(r, a, b, ta, tb, 4, 0.08), r0: r2[j] * GIRTH, r1: r2[j] * GIRTH * 0.6 });
  }

  // 6. the sprigs themselves, each with a twiglet back to its twig end; dead limbs keep bare twig ends
  const tufts = new SprigList(), stalks = new SprigList();
  tufts.hue = stalks.hue = Math.max(-0.8, Math.min(0.8, gauss(r) * 0.55)); // some bushes greyer, some more olive
  tufts.value = stalks.value = gauss(r) * 0.3;
  let reach = 0;
  for (let i = 0; i < n; i++) {
    const j = c2.a[i];
    if ((dead1[c1.a[j]] && r() < 0.93) || (bare2[j] && r() < 0.85)) continue;
    const p: V3 = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], nn: V3 = [N[i * 3], N[i * 3 + 1], N[i * 3 + 2]];
    const node = at(node2, j);
    const out = norm([p[0] - node[0], p[1] - node[1], p[2] - node[2]]);
    const lift = rabbit ? 1.1 : 0.55;
    const dir = norm([out[0] * 0.5 + nn[0] * 0.3 + gauss(r) * 0.18, out[1] * 0.5 + nn[1] * 0.3 + lift + gauss(r) * 0.1, out[2] * 0.5 + nn[2] * 0.3 + gauss(r) * 0.18]);
    const size = rabbit ? range(r, 0.13, 0.2) : range(r, 0.1, 0.15);
    const base: V3 = [p[0] - dir[0] * size * 0.7, Math.max(0.02, p[1] - dir[1] * size * 0.7), p[2] - dir[2] * size * 0.7];
    tufts.push(base, dir, nn, size, D[i], rabbit ? RABBIT_LEAF : SAGE_LEAF, j, r);
    reach = Math.max(reach, Math.hypot(p[0], p[2]));
    branches.push({ level: 3, dead: false, pts: [...node, ...base], r0: R3 * 1.1, r1: R3 * 0.8 });
    if (rabbit) {
      if (D[i] === 0 && nn[1] > 0 && r() < 0.5 + 0.3 * nn[1]) {
        const fd = norm([dir[0] + nn[0] * 0.3, dir[1] + nn[1] * 0.3, dir[2] + nn[2] * 0.3]);
        tufts.push([p[0] + dir[0] * size * 0.2, p[1] + dir[1] * size * 0.2, p[2] + dir[2] * size * 0.2], fd, nn, range(r, 0.08, 0.13), 0, RABBIT_FLOWER, j, r);
      }
    } else if (D[i] === 0 && nn[1] > 0.2) {
      const many = r() < params.stalks * (0.25 + 0.75 * nn[1]) ? (r() < 0.3 ? 2 : 1) : 0;
      for (let s = 0; s < many; s++) {
        const sd = norm([nn[0] * 0.3 + gauss(r) * 0.2, 1, nn[2] * 0.3 + gauss(r) * 0.2]);
        stalks.push([p[0] - dir[0] * size * 0.25, p[1] - dir[1] * size * 0.25, p[2] - dir[2] * size * 0.25], sd, nn, range(r, 0.09, 0.27), 0, SAGE_STALK, j, r);
      }
    }
  }
  for (let j = 0; j < k2; j++) {
    if (!dead1[c1.a[j]]) continue;
    const node = at(node2, j), from = at(node1, c1.a[j]);
    const out = norm([node[0] - from[0], node[1] - from[1], node[2] - from[2]]);
    const ends = 2 + Math.floor(r() * 3);
    for (let e = 0; e < ends; e++) {
      const d = norm([out[0] + gauss(r) * 0.45, out[1] + gauss(r) * 0.45 + 0.15, out[2] + gauss(r) * 0.45]);
      const len = range(r, 0.07, 0.2);
      const mid: V3 = [node[0] + d[0] * len * 0.5 + gauss(r) * 0.012, node[1] + d[1] * len * 0.5 + gauss(r) * 0.012, node[2] + d[2] * len * 0.5 + gauss(r) * 0.012];
      branches.push({ level: 3, dead: true, pts: [...node, ...mid, node[0] + d[0] * len, Math.max(0.02, node[1] + d[1] * len), node[2] + d[2] * len], r0: r2[j] * 0.6, r1: R3 * 0.6 });
    }
  }
  return { params, crownBase, radius: Math.max(reach, W * 0.3), branches, tufts: tufts.pack(r), stalks: stalks.pack(r) };
}
