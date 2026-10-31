// The slab: the ground as one mesh at the heightfield's resolution, the four cut faces dropping from its border
// to a flat base, a thin dark plinth under it, and an unseen body inside it that casts its shadow on the plinth.
// The materials here are step 1's, kept for an island without `def.surface`: a matte clay on the ground, a
// darker earth with faint horizontal bands on the cut faces. The ground's real material is ground.ts.
import { BufferAttribute, BufferGeometry, Color, Mesh, MeshBasicNodeMaterial, MeshStandardNodeMaterial, Vector3, type Material } from 'three/webgpu';
import { float, floor, fract, fwidth, hash, max, mix, positionWorld, smoothstep, uniform, vec3 } from 'three/tsl';
import type { Heightfield } from './heightfield';

export const ORDER = { ground: 0, water: 100, afterWater: 200 } as const;
/** Objects on this layer are drawn into the shadow map and nowhere else. */
export const SHADOW_LAYER = 1;

/** Cells along the side of a block of the ground: the longest step its mesh takes. */
const BLOCK = 8;

/**
 * The ground's triangles where its material shades from a texture (ground.ts) and the mesh only has to be the
 * ground's shape: every sample where the ground turns, and a step of 2, 4 or 8 samples where that draws the
 * same ground. Why: a triangle a pixel or two across is shaded once for every triangle that touches a pixel
 * (and under 4x MSAA every one of them does), so a 0.5 m mesh seen from the orbit ran the ground's whole
 * material three times a pixel. Australia's near cut is 1.58 M triangles at every sample and about 0.4 M here;
 * the default view's frame went from 11.3 to 8 ms.
 *   - The slab is cut into blocks of BLOCK cells. A block takes the longest step at which every cell of that
 *     size is flat: all the samples it passes over lie within a fiftieth of a sample's spacing of the plane
 *     through its corners (1 cm on a 0.5 m ground), so does its own twist, and none of its edges climbs more
 *     than 0.6 (31 degrees: the ground's material takes a wall's lean from the triangle itself from 45, so a
 *     wall keeps the triangles it had).
 *   - Blocks on the slab's border keep every sample: the cut faces share each of their top vertices.
 *   - Where a block meets one with a shorter step, its cells along that side are fans from their middle
 *     sample to every vertex the neighbour has on the shared edge: no T-junction, so no pinhole.
 * A cell is split as before, along the diagonal whose ends are nearer in height. ?mesh=full draws every sample
 * (for measuring against this).
 */
function groundIndex(hf: Heightfield): Uint32Array {
  const { nx, nz, width, depth, y } = hf;
  const cx = nx - 1;
  const cz = nz - 1;
  const dx = width / cx;
  const dz = depth / cz;
  const idx = new Uint32Array(cx * cz * 6);
  let o = 0;
  const quad = (a: number, b: number, c: number, d: number): void => {
    if (Math.abs(y[a] - y[d]) <= Math.abs(y[b] - y[c])) {
      idx[o++] = a; idx[o++] = c; idx[o++] = d;
      idx[o++] = a; idx[o++] = d; idx[o++] = b;
    } else {
      idx[o++] = a; idx[o++] = c; idx[o++] = b;
      idx[o++] = b; idx[o++] = c; idx[o++] = d;
    }
  };
  const full = typeof location !== 'undefined' && new URLSearchParams(location.search).get('mesh') === 'full';
  const bx = Math.ceil(cx / BLOCK);
  const bz = Math.ceil(cz / BLOCK);
  const tol = 0.02 * Math.min(dx, dz);
  /** Whether the cell of side s at (i, j) is flat (above). */
  const flat = (i: number, j: number, s: number): boolean => {
    const a = y[j * nx + i];
    const b = y[j * nx + i + s];
    const c = y[(j + s) * nx + i];
    const d = y[(j + s) * nx + i + s];
    if (Math.abs(a + d - b - c) > tol * 4) return false;
    if (Math.max(Math.abs(a - b), Math.abs(c - d)) > 0.6 * s * dx || Math.max(Math.abs(a - c), Math.abs(b - d)) > 0.6 * s * dz) return false;
    for (let v = 0; v <= s; v++) {
      const fv = v / s;
      const p = a + (c - a) * fv;
      const q = b + (d - b) * fv;
      for (let u = 0; u <= s; u++) {
        if (Math.abs(y[(j + v) * nx + i + u] - (p + ((q - p) * u) / s)) > tol) return false;
      }
    }
    return true;
  };
  const step = new Uint8Array(bx * bz).fill(1);
  if (!full) {
    for (let q = 1; q < bz - 1; q++) {
      for (let p = 1; p < bx - 1; p++) {
        for (let s = BLOCK; s > 1; s >>= 1) {
          let ok = true;
          for (let v = 0; v < BLOCK && ok; v += s) for (let u = 0; u < BLOCK && ok; u += s) ok = flat(p * BLOCK + u, q * BLOCK + v, s);
          if (ok) {
            step[q * bx + p] = s;
            break;
          }
        }
      }
    }
  }
  const ring: number[] = [];
  for (let q = 0; q < bz; q++) {
    for (let p = 0; p < bx; p++) {
      const i0 = p * BLOCK;
      const j0 = q * BLOCK;
      const s = step[q * bx + p];
      if (s === 1) {
        const i1 = Math.min(cx, i0 + BLOCK);
        const j1 = Math.min(cz, j0 + BLOCK);
        for (let j = j0; j < j1; j++) {
          for (let i = i0; i < i1; i++) quad(j * nx + i, j * nx + i + 1, (j + 1) * nx + i, (j + 1) * nx + i + 1);
        }
        continue;
      }
      // (a block with a step is never on the border, so it has all four neighbours)
      const west = Math.min(s, step[q * bx + p - 1]);
      const east = Math.min(s, step[q * bx + p + 1]);
      const north = Math.min(s, step[(q - 1) * bx + p]);
      const south = Math.min(s, step[(q + 1) * bx + p]);
      for (let v = 0; v < BLOCK; v += s) {
        for (let u = 0; u < BLOCK; u += s) {
          const i = i0 + u;
          const j = j0 + v;
          const eW = u === 0 ? west : s;
          const eE = u + s === BLOCK ? east : s;
          const eN = v === 0 ? north : s;
          const eS = v + s === BLOCK ? south : s;
          if (eW === s && eE === s && eN === s && eS === s) {
            quad(j * nx + i, j * nx + i + s, (j + s) * nx + i, (j + s) * nx + i + s);
            continue;
          }
          // round the cell the way its two triangles go: down the west edge, along the south, up the east, back along the north
          ring.length = 0;
          for (let t = 0; t < s; t += eW) ring.push((j + t) * nx + i);
          for (let t = 0; t < s; t += eS) ring.push((j + s) * nx + i + t);
          for (let t = 0; t < s; t += eE) ring.push((j + s - t) * nx + i + s);
          for (let t = 0; t < s; t += eN) ring.push(j * nx + i + s - t);
          const middle = (j + s / 2) * nx + i + s / 2;
          for (let k = 0; k < ring.length; k++) {
            idx[o++] = middle; idx[o++] = ring[k]; idx[o++] = ring[(k + 1) % ring.length];
          }
        }
      }
    }
  }
  return idx.slice(0, o);
}

/**
 * The ground: positions, and with `shaded` smooth normals from central differences and uv (0..1 across x and
 * along z), a vertex and two triangles at every sample. The ground material of ground.ts reads its normals
 * from a texture and needs positions only: its mesh (`shaded` false) takes longer steps over flat ground
 * (groundIndex, above).
 */
export function groundGeometry(hf: Heightfield, shaded = true): BufferGeometry {
  const { nx, nz, width, depth, y } = hf;
  const pos = new Float32Array(nx * nz * 3);
  const nor = shaded ? new Float32Array(nx * nz * 3) : null;
  const uv = shaded ? new Float32Array(nx * nz * 2) : null;
  for (let j = 0; j < nz; j++) {
    const z = (j / (nz - 1) - 0.5) * depth;
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      pos[k * 3] = (i / (nx - 1) - 0.5) * width;
      pos[k * 3 + 1] = y[k];
      pos[k * 3 + 2] = z;
      if (nor && uv) {
        hf.normalAt(i, j, nor, k * 3);
        uv[k * 2] = i / (nx - 1);
        uv[k * 2 + 1] = j / (nz - 1);
      }
    }
  }
  // two triangles a cell, split along the diagonal whose ends are nearer in height, so a ridge or a cliff
  // running either way keeps a straight edge instead of a saw
  let idx: Uint32Array;
  if (shaded) {
    idx = new Uint32Array((nx - 1) * (nz - 1) * 6);
    let o = 0;
    for (let j = 0; j < nz - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const a = j * nx + i;
        const b = a + 1;
        const c = a + nx;
        const d = c + 1;
        if (Math.abs(y[a] - y[d]) <= Math.abs(y[b] - y[c])) {
          idx[o++] = a; idx[o++] = c; idx[o++] = d;
          idx[o++] = a; idx[o++] = d; idx[o++] = b;
        } else {
          idx[o++] = a; idx[o++] = c; idx[o++] = b;
          idx[o++] = b; idx[o++] = c; idx[o++] = d;
        }
      }
    }
  } else {
    idx = groundIndex(hf);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  if (nor && uv) {
    g.setAttribute('normal', new BufferAttribute(nor, 3));
    g.setAttribute('uv', new BufferAttribute(uv, 2));
  }
  g.setIndex(new BufferAttribute(idx, 1));
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

export interface SlabShape {
  width: number;
  depth: number;
  baseY: number;
  /** World y of the ground on the border. */
  borderHeight: (x: number, z: number) => number;
  /** World y of the ground anywhere on the slab. */
  heightAt: (x: number, z: number) => number;
  /** Border samples across x and along z (the heightfield's own, so skirt and ground share every vertex). */
  nx: number;
  nz: number;
}

/** Columns of the cut faces under one quad below the lean skirt's second row (the most; fewer where the edge is steep). */
const SKIRT_BLOCK = 16;
/** Metres the second row lies under the lowest of the edge it serves (more where the edge's slope asks). */
const SKIRT_UNDER = 0.25;

/**
 * The four cut faces as one geometry: from each border sample straight down to the base. Normals point out of
 * the face. Attributes beside position and normal, for the cut faces' material (the engine's or an island's):
 *   uv      (metres round the border, anticlockwise seen from above, from the near left corner; world y)
 *   along   metres along this face from its left end as seen from outside (it starts again on each face)
 *   top     world y of the ground above (the same on a column's two vertices)
 *   depth   metres below that ground: 0 on the top vertex, top - base on the bottom one
 * and, for the engine (cdlod.ts makes the top edge follow the ground as drawn):
 *   rim       which border a top vertex lies on (0 near, +z; 1 right, +x; 2 far, -z; 3 left, -x), -1 elsewhere
 *   rimFloor  on a top vertex, the world y it may not go under (the second row it is joined to, and a little)
 *
 * Lean (the default; Abisko's leanFaces, moved here for every island): one column of two vertices per border
 * sample used to drop the whole face's height, a sliver about two pixels wide, so a costly face material was
 * shaded two to four times a pixel (Abisko measured +2.35 ms at 1,024 columns). Now a second row of vertices
 * lies a little under the top every SKIRT_BLOCK columns: under it one quad per block; over it the edge's
 * vertices are fanned from the row's two. The outline and every vertex along the ground's edge are unchanged.
 * A row vertex lies under every edge it is fanned to (the line through each piece of the edge, carried to the
 * row's place, so no fan triangle turns over), and where that would sink it more than half the face's height
 * (a cliff cut across) the blocks there are halved until it does not. `lean` false gives the old columns.
 */
export function skirtGeometry(s: SlabShape, lean = true): BufferGeometry {
  const { width: W, depth: D, baseY, nx, nz } = s;
  // the border walked anticlockwise seen from above: near edge left to right, right edge near to far, far edge
  // right to left, left edge far to near; seen from outside, every face then runs left to right
  const faces: { n: [number, number, number]; count: number; at: (t: number) => [number, number] }[] = [
    { n: [0, 0, 1], count: nx, at: (t) => [(t - 0.5) * W, D / 2] },
    { n: [1, 0, 0], count: nz, at: (t) => [W / 2, (0.5 - t) * D] },
    { n: [0, 0, -1], count: nx, at: (t) => [(0.5 - t) * W, -D / 2] },
    { n: [-1, 0, 0], count: nz, at: (t) => [-W / 2, (t - 0.5) * D] },
  ];
  const columns = faces.reduce((a, f) => a + f.count, 0);
  // the rows: [column (index into the whole border), y]
  const rows: [number, number][] = [];
  const idx: number[] = [];
  const floors = new Float32Array(columns).fill(-Infinity);
  const tops = new Float32Array(columns);
  const alongs = new Float32Array(columns);
  {
    let c = 0;
    for (const f of faces) {
      const length = f.n[0] !== 0 ? D : W;
      for (let k = 0; k < f.count; k++, c++) {
        const t = k / (f.count - 1);
        const [x, z] = f.at(t);
        tops[c] = s.borderHeight(x, z);
        alongs[c] = t * length;
      }
    }
  }
  const rowAt = (column: number, y: number): number => {
    rows.push([column, y]);
    return columns * 2 + rows.length - 1;
  };
  let first = 0;
  for (const f of faces) {
    const a = first;
    const b = first + f.count - 1;
    first += f.count;
    const top = (c: number): number => c * 2;
    const foot = (c: number): number => c * 2 + 1;
    if (!lean) {
      for (let c = a; c < b; c++) idx.push(foot(c), foot(c + 1), top(c + 1), foot(c), top(c + 1), top(c));
      continue;
    }
    // the bounds of the blocks, halved where a row would sink too near the base
    const room = (c: number): number => tops[c] - baseY;
    /** The highest a row at column j may lie to be under the edge from column lo to hi (fanned from it). */
    const ceiling = (j: number, lo: number, hi: number): number => {
      let y = Infinity;
      for (let c = lo; c < hi; c++) {
        const s0 = alongs[c] - alongs[j];
        const s1 = alongs[c + 1] - alongs[j];
        // the piece of edge from c to c + 1, its line at the row's place
        const atRow = tops[c] - (s0 * (tops[c + 1] - tops[c])) / (s1 - s0);
        y = Math.min(y, tops[c], tops[c + 1], atRow);
      }
      return y - SKIRT_UNDER;
    };
    let bounds: number[] = [];
    for (let j = a; j < b; j += SKIRT_BLOCK) bounds.push(j);
    bounds.push(b);
    let ys: number[] = [];
    for (let pass = 0; pass < 6; pass++) {
      ys = bounds.map((j, q) => {
        const lo = q > 0 ? bounds[q - 1] + ((j - bounds[q - 1]) >> 1) : j;
        const hi = q < bounds.length - 1 ? j + ((bounds[q + 1] - j) >> 1) : j;
        return ceiling(j, lo, Math.max(hi, lo));
      });
      // a row too near the base: halve the blocks either side of it
      const next: number[] = [];
      let split = false;
      for (let q = 0; q < bounds.length; q++) {
        next.push(bounds[q]);
        if (q === bounds.length - 1) break;
        const wide = bounds[q + 1] - bounds[q];
        // (a row may sink at most half the face's height at its own column: lower, the fans are slivers again)
        const low = ys[q] - baseY < 0.5 * room(bounds[q]) || ys[q + 1] - baseY < 0.5 * room(bounds[q + 1]);
        if (low && wide > 1) {
          next.push(bounds[q] + (wide >> 1));
          split = true;
        }
      }
      bounds = next;
      if (!split) break;
    }
    const mid = bounds.map((j, q) => rowAt(j, Math.max(ys[q], baseY + Math.min(SKIRT_UNDER, room(j) * 0.25))));
    const rowY = (q: number): number => rows[mid[q] - columns * 2][1];
    for (let q = 0; q < bounds.length - 1; q++) {
      const j = bounds[q];
      const e = bounds[q + 1];
      const mj = mid[q];
      const me = mid[q + 1];
      const h = j + ((e - j) >> 1);
      // under the row: one quad
      idx.push(foot(j), foot(e), me, foot(j), me, mj);
      // over it: the edge's vertices fanned from the row's two, and the triangle between the fans
      idx.push(mj, me, top(h));
      for (let k = j; k < h; k++) idx.push(mj, top(k + 1), top(k));
      for (let k = h; k < e; k++) idx.push(me, top(k + 1), top(k));
      for (let k = j; k <= h; k++) floors[k] = Math.max(floors[k], rowY(q));
      for (let k = h; k <= e; k++) floors[k] = Math.max(floors[k], rowY(q + 1));
    }
  }

  const verts = columns * 2 + rows.length;
  const pos = new Float32Array(verts * 3);
  const nor = new Float32Array(verts * 3);
  const uv = new Float32Array(verts * 2);
  const topA = new Float32Array(verts);
  const alongA = new Float32Array(verts);
  const depthA = new Float32Array(verts);
  const edgeA = new Float32Array(verts).fill(-1);
  const floorA = new Float32Array(verts).fill(baseY);
  const runs = new Float32Array(columns);
  let v = 0;
  let run = 0;
  let c = 0;
  faces.forEach((f, fi) => {
    const length = f.n[0] !== 0 ? D : W;
    for (let k = 0; k < f.count; k++, c++) {
      const t = k / (f.count - 1);
      const [x, z] = f.at(t);
      const top = tops[c];
      runs[c] = run + t * length;
      for (const yy of [top, baseY]) {
        pos[v * 3] = x;
        pos[v * 3 + 1] = yy;
        pos[v * 3 + 2] = z;
        nor[v * 3] = f.n[0];
        nor[v * 3 + 1] = 0;
        nor[v * 3 + 2] = f.n[2];
        uv[v * 2] = runs[c];
        uv[v * 2 + 1] = yy;
        topA[v] = top;
        alongA[v] = t * length;
        depthA[v] = top - yy;
        if (yy === top && v % 2 === 0) {
          edgeA[v] = fi;
          floorA[v] = Number.isFinite(floors[c]) ? floors[c] + 0.02 : baseY;
        }
        v++;
      }
    }
    run += length;
  });
  for (const [col, y] of rows) {
    const t = pos[col * 6 + 1] - pos[col * 6 + 4] > 0 ? (pos[col * 6 + 1] - y) / (pos[col * 6 + 1] - pos[col * 6 + 4]) : 0;
    for (let i = 0; i < 3; i++) {
      pos[v * 3 + i] = pos[col * 6 + i] + (pos[col * 6 + 3 + i] - pos[col * 6 + i]) * t;
      nor[v * 3 + i] = nor[col * 6 + i];
    }
    pos[v * 3 + 1] = y;
    uv[v * 2] = runs[col];
    uv[v * 2 + 1] = y;
    topA[v] = tops[col];
    alongA[v] = alongs[col];
    depthA[v] = tops[col] - y;
    v++;
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('normal', new BufferAttribute(nor, 3));
  g.setAttribute('uv', new BufferAttribute(uv, 2));
  g.setAttribute('top', new BufferAttribute(topA, 1));
  g.setAttribute('along', new BufferAttribute(alongA, 1));
  g.setAttribute('depth', new BufferAttribute(depthA, 1));
  g.setAttribute('rim', new BufferAttribute(edgeA, 1));
  g.setAttribute('rimFloor', new BufferAttribute(floorA, 1));
  g.setIndex(new BufferAttribute(new Uint32Array(idx), 1));
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

/** A box from y0 down to y1, |x| <= hw, |z| <= hd, with flat outward normals. `faces` picks which sides. */
function boxGeometry(hw: number, hd: number, y0: number, y1: number, faces: ('top' | 'bottom' | 'sides')[]): BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  // corners given anticlockwise seen from outside
  const quad = (p: number[][], n: number[]): void => {
    const b = pos.length / 3;
    for (const q of p) {
      pos.push(q[0], q[1], q[2]);
      nor.push(n[0], n[1], n[2]);
    }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };
  if (faces.includes('top')) quad([[-hw, y0, hd], [hw, y0, hd], [hw, y0, -hd], [-hw, y0, -hd]], [0, 1, 0]);
  if (faces.includes('bottom')) quad([[-hw, y1, -hd], [hw, y1, -hd], [hw, y1, hd], [-hw, y1, hd]], [0, -1, 0]);
  if (faces.includes('sides')) {
    quad([[-hw, y1, hd], [hw, y1, hd], [hw, y0, hd], [-hw, y0, hd]], [0, 0, 1]);
    quad([[hw, y1, hd], [hw, y1, -hd], [hw, y0, -hd], [hw, y0, hd]], [1, 0, 0]);
    quad([[hw, y1, -hd], [-hw, y1, -hd], [-hw, y0, -hd], [hw, y0, -hd]], [0, 0, -1]);
    quad([[-hw, y1, -hd], [-hw, y1, hd], [-hw, y0, hd], [-hw, y0, -hd]], [-1, 0, 0]);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setIndex(idx);
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

/** Step 1's ground: a neutral matte clay. */
export function clayMaterial(): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial({ color: new Color(0xb8b1a5), roughness: 1, metalness: 0 });
  m.name = 'island clay';
  return m;
}

/**
 * Step 1's cut faces: a darker earth in faint horizontal beds. Two sets of beds (about 11 m and 2.6 m thick),
 * each bed one tone drawn from its index, the join between beds a pixel or so wide, so the bands neither
 * blur nor crawl as the camera turns.
 */
export function earthMaterial(): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial({ roughness: 1, metalness: 0 });
  m.name = 'island earth';
  const beds = (thickness: number, seed: number) => {
    const v = positionWorld.y.div(thickness).add(1000 + seed);
    const i = floor(v);
    const w = max(fwidth(v).mul(1.5), float(0.03));
    const k = smoothstep(float(1).sub(w), float(1), fract(v));
    return mix(hash(i), hash(i.add(1)), k);
  };
  const tone = float(0.86).add(beds(11, 0).mul(0.2)).add(beds(2.6, 37).mul(0.09));
  m.colorNode = vec3(0.38, 0.29, 0.21).mul(tone);
  return m;
}

/** What the plinth shows where no light reaches it, sRGB 0..255: a slate just lighter than the void beside it. */
export const PLINTH_FLOOR_SRGB = [25, 28, 33];

/**
 * The plinth and the cap: a dark slate that takes the sun a little and never falls below its own floor (the
 * tone curve's toe would otherwise turn its shaded sides blacker than the void, a hole under the island).
 * `least` is that floor before tone mapping, set by the engine for the exposure in force.
 */
export function plinthMaterial(least: Vector3): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial({ color: new Color(0x26292e), roughness: 0.9, metalness: 0 });
  m.name = 'island plinth';
  m.emissiveNode = uniform(least);
  return m;
}

export interface SlabParts {
  skirt: Mesh;
  /** The slab's shadow body (on the shadow layer). */
  body: Mesh[];
  plinth: Mesh | null;
  /** The plinth's floor before tone mapping; the engine writes it when the exposure changes. */
  floor: Vector3;
}

/**
 * The cut faces, the cap under the slab and the plinth, as meshes that cast and take the sun's shadow. `faces`
 * is the cut faces' material (the ground's, or an island's own); without it, step 1's earth.
 */
export function buildSlab(s: SlabShape, plinth: { margin: number; thickness: number } | null, faces: Material | null = null, lean = true): SlabParts {
  const least = new Vector3();
  const slate = plinthMaterial(least);
  // The cut faces take the sun's shadow but do not cast it: a face turned from the sun shares its top edge with
  // the ground, and a caster that close reads as a dark rim along the slab's two far borders.
  const skirt = new Mesh(skirtGeometry(s, lean), faces ?? earthMaterial());
  skirt.name = 'island skirt';
  skirt.castShadow = false;
  skirt.receiveShadow = true;
  skirt.renderOrder = ORDER.ground;

  // What casts the slab's shadow on the plinth instead: the same walls a little inside the slab and a little
  // under its ground, closed underneath. It is on the shadow layer, so the camera never draws it.
  const inset = Math.max(s.width, s.depth) * 0.0035;
  const body: SlabShape = {
    width: s.width - inset * 2,
    depth: s.depth - inset * 2,
    baseY: s.baseY,
    nx: s.nx,
    nz: s.nz,
    borderHeight: (x, z) => {
      const bx = (x * s.width) / (s.width - inset * 2);
      const bz = (z * s.depth) / (s.depth - inset * 2);
      return Math.max(s.baseY + 0.01, Math.min(s.borderHeight(bx, bz), s.heightAt(x, z)) - inset);
    },
    heightAt: s.heightAt,
  };
  const unseen = new MeshBasicNodeMaterial();
  unseen.name = 'island shadow body';
  const core = new Mesh(skirtGeometry(body), unseen);
  core.name = 'island shadow body';
  const cap = new Mesh(boxGeometry(body.width / 2, body.depth / 2, s.baseY, s.baseY, ['bottom']), unseen);
  cap.name = 'island shadow cap';
  for (const m of [core, cap]) {
    m.castShadow = true;
    m.layers.set(SHADOW_LAYER);
  }

  let p: Mesh | null = null;
  if (plinth) {
    const hw = s.width / 2 + plinth.margin;
    const hd = s.depth / 2 + plinth.margin;
    p = new Mesh(boxGeometry(hw, hd, s.baseY, s.baseY - plinth.thickness, ['top', 'bottom', 'sides']), slate);
    p.name = 'island plinth';
    p.castShadow = true;
    p.receiveShadow = true;
    p.renderOrder = ORDER.ground;
  }
  return { skirt, body: [core, cap], plinth: p, floor: least };
}
