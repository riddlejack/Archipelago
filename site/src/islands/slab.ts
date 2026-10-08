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

/**
 * The ground: positions, and with `shaded` smooth normals from central differences and uv (0..1 across x and
 * along z). The ground material of ground.ts reads its normals from a texture and needs positions only.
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
  const idx = new Uint32Array((nx - 1) * (nz - 1) * 6);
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

/**
 * The four cut faces as one geometry: from each border sample straight down to the base. Normals point out of
 * the face. Attributes beside position and normal, for the cut faces' material (the engine's or an island's):
 *   uv      (metres round the border, anticlockwise seen from above, from the near left corner; world y)
 *   along   metres along this face from its left end as seen from outside (it starts again on each face)
 *   top     world y of the ground above (the same on a column's two vertices)
 *   depth   metres below that ground: 0 on the top vertex, top - base on the bottom one
 */
export function skirtGeometry(s: SlabShape): BufferGeometry {
  const { width: W, depth: D, baseY, nx, nz } = s;
  // the border walked anticlockwise seen from above: near edge left to right, right edge near to far, far edge
  // right to left, left edge far to near; seen from outside, every face then runs left to right
  const faces: { n: [number, number, number]; count: number; at: (t: number) => [number, number] }[] = [
    { n: [0, 0, 1], count: nx, at: (t) => [(t - 0.5) * W, D / 2] },
    { n: [1, 0, 0], count: nz, at: (t) => [W / 2, (0.5 - t) * D] },
    { n: [0, 0, -1], count: nx, at: (t) => [(0.5 - t) * W, -D / 2] },
    { n: [-1, 0, 0], count: nz, at: (t) => [-W / 2, (t - 0.5) * D] },
  ];
  const verts = faces.reduce((a, f) => a + f.count * 2, 0);
  const pos = new Float32Array(verts * 3);
  const nor = new Float32Array(verts * 3);
  const uv = new Float32Array(verts * 2);
  const tops = new Float32Array(verts);
  const alongs = new Float32Array(verts);
  const depths = new Float32Array(verts);
  const idx = new Uint32Array(faces.reduce((a, f) => a + (f.count - 1) * 6, 0));
  let v = 0;
  let o = 0;
  let run = 0;
  for (const f of faces) {
    const first = v;
    const length = f.n[0] !== 0 ? D : W;
    for (let k = 0; k < f.count; k++) {
      const t = k / (f.count - 1);
      const [x, z] = f.at(t);
      const top = s.borderHeight(x, z);
      for (const yy of [top, baseY]) {
        pos[v * 3] = x;
        pos[v * 3 + 1] = yy;
        pos[v * 3 + 2] = z;
        nor[v * 3] = f.n[0];
        nor[v * 3 + 1] = 0;
        nor[v * 3 + 2] = f.n[2];
        uv[v * 2] = run + t * length;
        uv[v * 2 + 1] = yy;
        tops[v] = top;
        alongs[v] = t * length;
        depths[v] = top - yy;
        v++;
      }
    }
    run += length;
    for (let k = 0; k < f.count - 1; k++) {
      const tl = first + k * 2;
      const bl = tl + 1;
      const tr = tl + 2;
      const br = tl + 3;
      idx[o++] = bl; idx[o++] = br; idx[o++] = tr;
      idx[o++] = bl; idx[o++] = tr; idx[o++] = tl;
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('normal', new BufferAttribute(nor, 3));
  g.setAttribute('uv', new BufferAttribute(uv, 2));
  g.setAttribute('top', new BufferAttribute(tops, 1));
  g.setAttribute('along', new BufferAttribute(alongs, 1));
  g.setAttribute('depth', new BufferAttribute(depths, 1));
  g.setIndex(new BufferAttribute(idx, 1));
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
export function buildSlab(s: SlabShape, plinth: { margin: number; thickness: number } | null, faces: Material | null = null): SlabParts {
  const least = new Vector3();
  const slate = plinthMaterial(least);
  // The cut faces take the sun's shadow but do not cast it: a face turned from the sun shares its top edge with
  // the ground, and a caster that close reads as a dark rim along the slab's two far borders.
  const skirt = new Mesh(skirtGeometry(s), faces ?? earthMaterial());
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
