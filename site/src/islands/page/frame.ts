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
  // a start view he chose (a copied line: camera.start, ?eye=) stays where he put it
  if (view.free || !boxes.length || handle.ctx.rig.fromLine) return 1;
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

// ---------------------------------------------------------------------------------------------------------------
// The words on a coloured sky (an island with a sky dome; the void's islands keep the page's own inks).
//
// `ink` (the default): one pair of inks per island, chosen from the sky behind the words: dark where the sky is
// light (and where it is not light enough everywhere through the turn, the sky lifted softly toward the top
// edge behind them, ctx.frame.veil below 0: the least that holds). `veil` (?text=veil): the page's light inks, and the sky darkened softly toward the window's top edge by
// the engine (ctx.frame.veil, a full-width gradient in the dome itself: the island is not darkened, and there is
// no box behind any title). Either way every word is measured against the sky behind it as the screen shows it
// (ctx.sky.shown), at a grid of points over its box, through a whole turn of the orbit at its opening elevation,
// and the choice is the one whose worst ratio is highest, at least 4.5:1 where it can be had.

/** The page's inks (islands.astro :root), and the dark pair for a light sky. */
const LIGHT = { ink: '#ebe7e0', muted: '#a8a39a' };
const DARK = { ink: '#15181c', muted: '#3a3e44' };
/** What each piece of writing is drawn in: the full ink or the muted one. */
const WORDS: [string, 'ink' | 'muted'][] = [
  ['.wordmark__name', 'ink'], // his name, the wordmark (components/Wordmark.astro), in the full ink
  ['.room:not([hidden]) .room__name', 'ink'],
  ['.room:not([hidden]) .room__enter', 'ink'],
  ['.room:not([hidden]) .room__dates', 'muted'],
  ['.room:not([hidden]) .room__glance', 'ink'],
  ['.rooms a[aria-current]', 'ink'],
  ['.rooms a:not([aria-current])', 'muted'],
  ['.foot__standing', 'ink'],
  ['.foot__credit:not([hidden])', 'muted'],
  // (the toy's prompt is not here: since review 9 it sits on its own dark pill at the window's top, islands.astro)
];

export interface TextChoice {
  mode: 'ink' | 'veil' | 'none';
  ink: string;
  muted: string;
  veil: number;
  /** The lowest contrast ratio of any word against the sky behind it, through the turn. */
  worst: number;
  /** Which word that was. */
  at: string;
}

const hexRgb = (h: string): number[] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const relLum = (c: readonly number[]): number => {
  const l = c.map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2];
};
const ratio = (a: number, b: number): number => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
const mixHex = (a: string, b: string, t: number): string => {
  const x = hexRgb(a);
  const y = hexRgb(b);
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
};

/** The bottom of the band the words take along the top (CSS px): every piece of writing in the window's upper half. */
export function wordsBand(): number {
  let bottom = 0;
  for (const el of document.querySelectorAll<HTMLElement>('[data-clear]')) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && r.top < window.innerHeight * 0.35) bottom = Math.max(bottom, r.bottom);
  }
  return Math.round(bottom);
}

/** The sky's luminance behind each word, as the screen shows it, through a whole turn: one list per word. */
function skyBehind(handle: IslandHandle, veilAt: (y: number) => number): { name: string; role: 'ink' | 'muted'; lum: (veil: number) => number[] }[] {
  const shown = handle.ctx.sky.shown!;
  const cam = handle.ctx.camera;
  const w = window.innerWidth;
  const h = window.innerHeight;
  const words: { name: string; role: 'ink' | 'muted'; pts: [number, number][] }[] = [];
  for (const [sel, role] of WORDS) {
    for (const el of document.querySelectorAll<HTMLElement>(sel)) {
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;
      const pts: [number, number][] = [];
      for (let i = 0; i <= 6; i++) for (let j = 0; j <= 2; j++) pts.push([r.left + (r.width * i) / 6, r.top + (r.height * j) / 2]);
      words.push({ name: sel, role, pts });
    }
  }
  const view = handle.info().view;
  // per word, per point and azimuth: the direction behind it
  const dirs: number[][][] = words.map(() => []);
  for (let az = 0; az < 360; az += 15) {
    if (!view.free) handle.setView({ az });
    cam.updateMatrixWorld();
    const Pi = cam.projectionMatrixInverse.elements;
    const M = cam.matrixWorld.elements;
    words.forEach((wd, k) => {
      for (const [x, y] of wd.pts) {
        const nx = (x / w) * 2 - 1;
        const ny = 1 - (y / h) * 2;
        // a point on the far side of the near plane, in view space, then its direction in the world
        const v = apply(Pi, 0, nx, ny, 0.5);
        const cw = Pi[3] * nx + Pi[7] * ny + Pi[11] * 0.5 + Pi[15];
        const vx = v[0] / cw;
        const vy = v[1] / cw;
        const vz = v[2] / cw;
        dirs[k].push([M[0] * vx + M[4] * vy + M[8] * vz, M[1] * vx + M[5] * vy + M[9] * vz, M[2] * vx + M[6] * vy + M[10] * vz, y]);
      }
    });
  }
  if (!view.free) handle.setView({ az: view.az });
  return words.map((wd, k) => ({
    name: wd.name,
    role: wd.role,
    lum: (veil: number) => dirs[k].map((d) => relLum(shown(d, veil !== 0 ? veilAt(d[3]) : 1))),
  }));
}

/** Choose the inks (or the veil) for the island now mounted, and set them. */
export function inkTheWords(handle: IslandHandle, mode: 'ink' | 'veil'): TextChoice {
  const root = document.documentElement;
  const plain = (): TextChoice => {
    root.style.removeProperty('--ink');
    root.style.removeProperty('--ink-muted');
    handle.ctx.frame.veil = 0;
    return { mode: 'none', ink: LIGHT.ink, muted: LIGHT.muted, veil: 0, worst: NaN, at: '' };
  };
  if (!handle.ctx.sky.shown) return plain();
  const top = handle.ctx.frame.top;
  // the engine's veil (sky.ts, engine.ts): full to 0.3 of 2.4 times the band's depth, easing to none there
  let amount = 0;
  const veilAt = (y: number): number => {
    const B = Math.max(1, top * 2.4);
    const t = Math.min(1, Math.max(0, (y - 0.3 * B) / (0.7 * B)));
    return 1 - amount * (1 - t * t * (3 - 2 * t));
  };
  const behind = skyBehind(handle, veilAt);
  const worstFor = (inks: { ink: string; muted: string }, veil: number): { worst: number; at: string } => {
    let worst = Infinity;
    let at = '';
    for (const b of behind) {
      const L = relLum(hexRgb(inks[b.role]));
      for (const s of b.lum(veil)) {
        const r = ratio(L, s);
        if (r < worst) {
          worst = r;
          at = b.name;
        }
      }
    }
    return { worst, at };
  };
  let inks = LIGHT;
  let veil = 0;
  if (mode === 'ink') {
    const dark = worstFor(DARK, 0);
    const light = worstFor(LIGHT, 0);
    const scheme = dark.worst > light.worst ? DARK : LIGHT;
    inks = { ...scheme };
    if (scheme === DARK) {
      // dark words on a sky that is not light enough everywhere through the turn: the sky lifted softly toward
      // the top edge behind them (the veil's gradient the other way), the least that holds 4.5:1
      inks = { ink: DARK.ink, muted: mixHex(DARK.muted, DARK.ink, 0.5) };
      if (worstFor(inks, 0).worst < 4.5) {
        let lo = 0;
        let hi = 0.9;
        amount = -hi;
        if (worstFor(inks, 1).worst >= 4.5) {
          for (let i = 0; i < 12; i++) {
            amount = -(lo + hi) / 2;
            if (worstFor(inks, 1).worst >= 4.5) hi = -amount;
            else lo = -amount;
          }
          amount = -hi;
        }
        veil = amount;
      }
    }
    // the muted ink a little nearer the full one until it holds 4.5:1 too
    for (let t = 0.1; t <= 1.0001 && worstFor(inks, veil ? 1 : 0).worst < 4.5; t += 0.1) inks = { ink: inks.ink, muted: mixHex(scheme.muted, scheme.ink, Math.max(t, scheme === DARK ? 0.5 : 0)) };
  } else {
    // the muted words a step nearer the full ink (a veil dark enough for the page's muted grey would be a band),
    // then the least veil at which every light word holds 4.5:1
    inks = { ink: LIGHT.ink, muted: mixHex(LIGHT.muted, LIGHT.ink, 0.5) };
    let lo = 0;
    let hi = 0.95;
    amount = hi;
    if (worstFor(inks, 1).worst >= 4.5) {
      for (let i = 0; i < 12; i++) {
        amount = (lo + hi) / 2;
        if (worstFor(inks, 1).worst >= 4.5) hi = amount;
        else lo = amount;
      }
      amount = hi;
    }
    veil = amount;
  }
  root.style.setProperty('--ink', inks.ink);
  root.style.setProperty('--ink-muted', inks.muted);
  handle.ctx.frame.veil = veil;
  const w = worstFor(inks, veil);
  return { mode, ink: inks.ink, muted: inks.muted, veil, worst: Math.round(w.worst * 100) / 100, at: w.at };
}
