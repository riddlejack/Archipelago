// The islands page: keeping the island out from under the words.
//
// The engine fits an island to the whole window, and through a turn of its drift a slab's corners pass through the
// window's edges and its lower corners (measured: every island crosses a corner block of text for a third to a half
// of a turn). The engine has no way yet to be told the frame the page leaves it, so the page does the one thing the
// handle allows: after the mount, and before the picture comes up, it moves the orbit back (handle.setView, the
// distance only) by the least share at which the island's outline, through a whole turn at its opening elevation,
// clears every piece of text. The outline is the ground (ctx.heightAt on a grid), the base and plinth, and what
// stands on the slab (the vertices of the world's shadow-casting meshes that lie over the slab: buildings, trees);
// skies, cloud and light are not the island and are left out. A visitor's own zoom is theirs.
// `?frame=off` leaves each island as its thread framed it.
import type { IslandHandle } from '../types';

type P3 = [number, number, number];
/** left, top, right, bottom in CSS px */
export type Box = [number, number, number, number];

/** The farthest the page will move an orbit back, as a share of the island's own opening distance. */
const MOST = 1.6;
const STEP = 0.03;
/** CSS px kept between the outline and a piece of text. */
const CLEAR = 18;

const apply = (e: ArrayLike<number>, o: number, x: number, y: number, z: number): P3 => [
  e[o] * x + e[o + 4] * y + e[o + 8] * z + e[o + 12],
  e[o + 1] * x + e[o + 5] * y + e[o + 9] * z + e[o + 13],
  e[o + 2] * x + e[o + 6] * y + e[o + 10] * z + e[o + 14],
];

interface MeshLike {
  isMesh?: boolean;
  isInstancedMesh?: boolean;
  visible: boolean;
  castShadow: boolean;
  count?: number;
  instanceMatrix?: { array: ArrayLike<number> };
  matrixWorld: { elements: number[] };
  geometry?: {
    boundingBox: { min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } } | null;
    computeBoundingBox: () => void;
    attributes: { position?: { count: number; getX: (i: number) => number; getY: (i: number) => number; getZ: (i: number) => number } };
  };
}

/** The points an island's silhouette is made of from any side: at most one for each of a few hundred directions. */
function outline(handle: IslandHandle): P3[] {
  const { ctx } = handle;
  const s = ctx.slab;
  const hw = s.width / 2;
  const hd = s.depth / 2;
  const size = Math.max(s.width, s.depth);
  const pts: P3[] = [];
  const N = 20;
  for (let i = 0; i <= N; i++) {
    for (let j = 0; j <= N; j++) {
      const x = -hw + (2 * hw * i) / N;
      const z = -hd + (2 * hd * j) / N;
      pts.push([x, ctx.heightAt(x, z), z]);
    }
  }
  for (const x of [-hw * 1.05, hw * 1.05]) for (const z of [-hd * 1.05, hd * 1.05]) pts.push([x, s.baseY - 0.03 * size, z]);
  const over = (p: P3): boolean => Math.abs(p[0]) <= hw * 1.1 && Math.abs(p[2]) <= hd * 1.1 && p[1] > s.baseY && p[1] < s.maxY + size;
  ctx.world.updateMatrixWorld(true);
  ctx.world.traverse((o) => {
    const m = o as unknown as MeshLike;
    const pos = m.geometry?.attributes?.position;
    if (!m.isMesh || !m.visible || !m.castShadow || !m.geometry || !pos) return;
    const e = m.matrixWorld.elements;
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    const b = m.geometry.boundingBox;
    if (!b) return;
    const corners: P3[] = [];
    for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) corners.push([x, y, z]);
    if (m.isInstancedMesh && m.instanceMatrix) {
      // each instance's box (trees, columns), a few hundred of them at most
      const a = m.instanceMatrix.array;
      const count = m.count ?? 0;
      const stride = Math.max(1, Math.ceil(count / 600));
      for (let i = 0; i < count; i += stride) {
        for (const c of corners) {
          const q = apply(a, i * 16, c[0], c[1], c[2]);
          const p = apply(e, 0, q[0], q[1], q[2]);
          if (over(p)) pts.push(p);
        }
      }
      return;
    }
    // a mesh that reaches far past the slab is a sky or a far ring, not the island
    const world = corners.map((c) => apply(e, 0, c[0], c[1], c[2]));
    if (world.some((p) => Math.abs(p[0]) > hw * 1.6 || Math.abs(p[2]) > hd * 1.6)) return;
    const stride = Math.max(1, Math.ceil(pos.count / 4000));
    for (let i = 0; i < pos.count; i += stride) {
      const p = apply(e, 0, pos.getX(i), pos.getY(i), pos.getZ(i));
      if (over(p)) pts.push(p);
    }
  });
  // the farthest point in each of 320 directions (a Fibonacci sphere)
  const keep = new Set<number>();
  const K = 320;
  for (let k = 0; k < K; k++) {
    const y = 1 - (2 * (k + 0.5)) / K;
    const r = Math.sqrt(1 - y * y);
    const a = k * 2.399963229728653;
    const dx = Math.cos(a) * r;
    const dz = Math.sin(a) * r;
    let best = -Infinity;
    let at = 0;
    for (let i = 0; i < pts.length; i++) {
      const d = pts[i][0] * dx + pts[i][1] * y + pts[i][2] * dz;
      if (d > best) {
        best = d;
        at = i;
      }
    }
    keep.add(at);
  }
  return [...keep].map((i) => pts[i]);
}

type P2 = [number, number];
const cross = (o: P2, a: P2, b: P2): number => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
function hull(points: P2[]): P2[] {
  const p = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const lo: P2[] = [];
  for (const q of p) {
    while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop();
    lo.push(q);
  }
  const up: P2[] = [];
  for (const q of p.reverse()) {
    while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop();
    up.push(q);
  }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}
function inside(poly: P2[], p: P2): boolean {
  let sign = 0;
  for (let i = 0; i < poly.length; i++) {
    const c = cross(poly[i], poly[(i + 1) % poly.length], p);
    if (c === 0) continue;
    if (sign && Math.sign(c) !== sign) return false;
    sign = Math.sign(c);
  }
  return true;
}
const meets = (poly: P2[], [l, t, r, b]: Box): boolean => {
  for (const p of poly) if (p[0] >= l && p[0] <= r && p[1] >= t && p[1] <= b) return true;
  for (let i = 0; i <= 10; i++) for (let j = 0; j <= 4; j++) if (inside(poly, [l + ((r - l) * i) / 10, t + ((b - t) * j) / 4])) return true;
  return false;
};

/** The boxes of everything written on the page, as laid out now. */
export function textBoxes(): Box[] {
  return [...document.querySelectorAll<HTMLElement>('[data-clear]')]
    .map((el) => el.getBoundingClientRect())
    .filter((r) => r.width > 0 && r.height > 0)
    .map((r) => [r.left - CLEAR, r.top - CLEAR, r.right + CLEAR, r.bottom + CLEAR]);
}

/**
 * Move the orbit back until the island clears the words through a whole turn. Returns the share it was moved by
 * (1: it already cleared them; MOST: it was moved as far as the page goes and may still pass under a word).
 */
export function clearTheWords(handle: IslandHandle, boxes: Box[] = textBoxes()): number {
  const view = handle.info().view;
  if (view.free || !boxes.length) return 1;
  const pts = outline(handle);
  const cam = handle.ctx.camera;
  const w = window.innerWidth;
  const h = window.innerHeight;
  const clears = (dist: number): boolean => {
    handle.setView({ dist });
    for (let az = 0; az < 360; az += 10) {
      handle.setView({ az });
      cam.updateMatrixWorld();
      const V = cam.matrixWorldInverse.elements;
      const P = cam.projectionMatrix.elements;
      const flat: P2[] = [];
      for (const p of pts) {
        const v = apply(V, 0, p[0], p[1], p[2]);
        const cw = P[3] * v[0] + P[7] * v[1] + P[11] * v[2] + P[15];
        if (cw <= 0) continue;
        const c = apply(P, 0, v[0], v[1], v[2]);
        flat.push([(c[0] / cw / 2 + 0.5) * w, (0.5 - c[1] / cw / 2) * h]);
      }
      const poly = hull(flat);
      for (const b of boxes) if (meets(poly, b)) return false;
    }
    return true;
  };
  let share = 1;
  while (share < MOST && !clears(view.dist * share)) share = Math.min(MOST, share + STEP);
  handle.setView({ az: view.az, dist: view.dist * share });
  return share;
}
