// The forest as trees: one for every crown the laser survey shows (pipeline/island_high_places.py finds the tops
// of the surface model over the terrain model), at its surveyed place and height. From the tripod the slope
// behind the town is a kilometre off and a tree on it is 40 to 130 pixels tall: what reads there is its outline
// (a spruce's spire with its boughs' ragged rim, a beech's rounded head), its lit flank and its shaded one, and
// the dark between it and its neighbours. So each tree is one upright card turned to the camera, cut out of a
// drawn sheet of eight trees (four spruce, four beech) that carries each tree's own relief: which way every leaf
// mass faces, and how deep in the crown it lies. Two triangles a tree; the 3D shapes these replace were 20 to 80.
// Which crown is a spruce and which a beech is told from the survey's own height and shape: a spruce's top falls
// away fast (metres within three metres of the tip), a beech's is a dome; the tallest lean spruce, and the higher
// ground. Still a stand-in for the species, which nobody surveyed. Each crown has one leaf colour, by species,
// season and height, measured on his photographs (light.ts, LEAF); its sun side and its shade are the light's.
import * as THREE from 'three/webgpu';
import { attribute, cameraNear, cameraPosition, clamp, float, floor as nodeFloor, fwidth, hash as nodeHash, length, log2, max, mix, positionGeometry, smoothstep, step, texture, uniform, uv, vec2, vec3 } from 'three/tsl';
import { BASE, type Cut } from './cut';
import { leafCoverage, leafOf, type Env } from './light';
import { inNearField } from './near-field';

/** 0: the forest is the canopy surface, seen from above; 1: its trees stand, seen from the side. The canopy
 *  (ground.ts) reads the same number: as the trees rise it sinks to the dark between them. */
export const forestRise = uniform(0);

const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const rng = (seed: number) => {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
};
const sat = (v: number) => Math.min(1, Math.max(0, v));
const ramp = (a: number, b: number, v: number) => { const t = sat((v - a) / (b - a)); return t * t * (3 - 2 * t); };

const CELL_W = 256, CELL_H = 512, VARIANTS = 8, SS = 2;

/** One tree, drawn as the surface a camera sees: leaf masses (boughs for a spruce) as overlapping rounded lumps,
 *  nearest wins. Returns a CELL_W x CELL_H cell, row 0 the foot: R, G the surface's facing across and up the card
 *  (* 0.5 + 0.5), B how open it is to the light (dark deep between the masses and on their undersides), A cover. */
function paintTree(conifer: boolean, seed: number) {
  const w = CELL_W * SS, h = CELL_H * SS, n = w * h;
  const Z = new Float32Array(n).fill(-1e9), NX = new Float32Array(n), NY = new Float32Array(n), AO = new Float32Array(n);
  const hit = new Uint8Array(n);
  const r = rng(seed);
  const cx = w / 2;
  const blob = (bx: number, by: number, bz: number, rx: number, ry: number, open = 1) => {
    bx = Math.min(w - rx - 2, Math.max(rx + 2, bx));
    const x0 = Math.max(0, Math.floor(bx - rx)), x1 = Math.min(w - 1, Math.ceil(bx + rx));
    const y0 = Math.max(0, Math.floor(by - ry)), y1 = Math.min(h - 1, Math.ceil(by + ry));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = (x + 0.5 - bx) / rx, dy = (y + 0.5 - by) / ry, d2 = dx * dx + dy * dy;
        if (d2 >= 1) continue;
        const z = bz + Math.sqrt(1 - d2) * rx, o = y * w + x;
        if (z <= Z[o]) continue;
        Z[o] = z; NX[o] = dx; NY[o] = dy; AO[o] = open; hit[o] = 1;
      }
    }
  };
  /** the crown as one smooth body at a pixel: how far it stands toward the camera there, and its facing */
  let body: (x: number, y: number) => [number, number, number, number];
  if (conifer) {
    const v0 = 0.06 + r() * 0.07, tip = 0.985, base = (0.135 + r() * 0.035) * h, lean = (r() - 0.5) * 0.035 * h;
    const prof = (v: number) => base * Math.pow(sat(1 - (v - v0) / (tip - v0)), 0.88) + 1.4 * SS;
    const axis = (v: number) => cx + lean * v;
    for (let y = 0; y < (v0 + 0.05) * h; y += 2 * SS) blob(cx, y, 0, 0.011 * h, 2.5 * SS, 0.12);
    const tiers = 15 + Math.floor(r() * 5);
    const gap = ((tip - v0) / tiers) * h;
    for (let k = 0; k < tiers; k++) {
      const v = v0 + (tip - 0.025 - v0) * Math.pow(k / (tiers - 1), 0.94);
      const R = prof(v);
      // the stem's own mass, so no sky shows through the middle of the tree
      blob(axis(v), v * h, -R * 0.25, Math.max(2 * SS, R * 0.52), gap * 1.15, 0.72);
      const boughs = 6 + Math.floor(r() * 4), a0 = r() * 6.283;
      for (let i = 0; i < boughs; i++) {
        const a = a0 + (i / boughs) * 6.283 + (r() - 0.5) * 0.5;
        const reach = R * (0.7 + r() * 0.46); // a ragged rim: no two boughs the same length
        const droop = reach * (0.22 + 0.12 * r());
        // a bough droops toward its tip, and is three masses of needles from the stem out, the last the smallest
        for (const [along, size] of [[0.36, 0.4], [0.64, 0.34], [0.88, 0.2]]) {
          const rx = Math.max(1.6 * SS, reach * size * (0.85 + 0.3 * r())), ry = Math.max(1.5 * SS, gap * (0.42 + 0.34 * r()) * (1.25 - along * 0.6));
          blob(axis(v) + Math.cos(a) * reach * along, v * h - droop * along * along - ry * 0.3, Math.sin(a) * reach * along, rx, ry);
        }
      }
    }
    blob(axis(tip), (tip - 0.014) * h, 0, 1.5 * SS, 0.02 * h);
    body = (x, y) => {
      const v = y / h, R = prof(v), u = (x - axis(v)) / R, zc = Math.sqrt(Math.max(0, 1 - u * u));
      return [zc * R, u, 0.32, R];
    };
  } else {
    const vb = 0.24 + r() * 0.13; // where the head begins
    const cy = ((vb + 1) / 2 + 0.015) * h, Ry = ((1 - vb) / 2) * h * 0.95;
    const Rx = (0.14 + r() * 0.03) * h, lean = (r() - 0.5) * 0.05 * h, skew = (r() - 0.5) * 0.3;
    for (let y = 0; y < (vb + 0.12) * h; y += 2 * SS) blob(cx + lean * (y / h) * 0.3, y, -Rx * 0.5, (0.009 - (0.004 * y) / h) * h, 2.5 * SS, 0.12);
    const hx = cx + lean * 0.5;
    blob(hx, cy, -Rx * 0.55, Rx * 0.82, Ry * 0.84, 0.66);
    // the head is a few great limbs' worth of foliage, each a cluster of leaf masses: ragged at the rim, with the
    // dark of the head's inside between them
    const limbs = 34 + Math.floor(r() * 14);
    for (let i = 0; i < limbs; i++) {
      // a point on the head's outside, the camera's side and the rim
      const zc = -0.35 + 1.35 * r(), th = r() * 6.283, s = Math.sqrt(Math.max(0, 1 - zc * zc));
      const dx = s * Math.cos(th), dy = s * Math.sin(th);
      const egg = 1 - 0.16 * dy; // broadest below its middle
      const out = 0.62 + 0.38 * r(), lr = (0.04 + 0.035 * r()) * h;
      const lx = hx + (dx * Rx * egg + skew * dy * Rx * 0.3) * out, ly = cy + dy * Ry * out, lz = zc * Rx * out;
      const leaves = 9 + Math.floor(r() * 7);
      for (let j = 0; j < leaves; j++) {
        const a = r() * 6.283, d = Math.sqrt(r()) * lr, br = (0.011 + 0.014 * r()) * h;
        blob(lx + Math.cos(a) * d, ly + Math.sin(a) * d * 0.8, lz + (r() - 0.5) * lr, br, br * (0.7 + 0.25 * r()));
      }
    }
    body = (x, y) => {
      const vv = (y - cy) / (Ry + 0.04 * h), u = (x - hx) / (Rx * (1 - 0.16 * vv) + 0.05 * h);
      const zc = Math.sqrt(Math.max(0, 1 - u * u - vv * vv));
      return [zc * Rx, u, vv * 0.8 + 0.2, Rx];
    };
  }
  // each pixel's facing: half the lump's own, half the whole crown's (the tree still has a lit side and a shaded one)
  const out = new Float32Array(CELL_W * CELL_H * 4);
  for (let y = 0; y < CELL_H; y++) {
    for (let x = 0; x < CELL_W; x++) {
      let a = 0, nx = 0, ny = 0, ao = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const X = x * SS + sx, Y = y * SS + sy, o = Y * w + X;
          if (!hit[o]) continue;
          const [zb, bu, bv, R] = body(X + 0.5, Y + 0.5);
          const lz = Math.sqrt(Math.max(0, 1 - NX[o] * NX[o] - NY[o] * NY[o]));
          const bz = Math.sqrt(Math.max(0, 1 - Math.min(1, bu * bu + bv * bv)));
          let ex = NX[o] * 0.4 + bu * 0.6, ey = NY[o] * 0.4 + bv * 0.6;
          const ez = lz * 0.4 + bz * 0.6, k = 1 / Math.max(1e-4, Math.hypot(ex, ey, ez));
          ex *= k; ey *= k;
          const deep = sat((zb - Z[o]) / (0.7 * R));
          a++; nx += ex; ny += ey;
          ao += AO[o] * (1 - 0.6 * deep) * (0.76 + 0.24 * ramp(-0.75, 0.15, NY[o]));
        }
      }
      const o = (y * CELL_W + x) * 4;
      if (a) {
        // (leaves, not lumps: a grain at the texel's size)
        const grain = 0.88 + 0.24 * hash(seed * 0.013 + x * 12.9898 + y * 78.233);
        out[o] = nx / a; out[o + 1] = ny / a; out[o + 2] = sat((ao / a) * grain); out[o + 3] = a / (SS * SS);
      }
    }
  }
  // carry the facing out past the edge, so smaller mips do not fade the rim toward flat grey
  for (let pass = 0; pass < 6; pass++) {
    const src = out.slice();
    for (let y = 0; y < CELL_H; y++) {
      for (let x = 0; x < CELL_W; x++) {
        const o = (y * CELL_W + x) * 4;
        if (src[o + 3] > 0 || out[o + 2] > 0) continue;
        let nx = 0, ny = 0, ao = 0, k = 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const X = x + dx, Y = y + dy;
          if (X < 0 || Y < 0 || X >= CELL_W || Y >= CELL_H) continue;
          const q = (Y * CELL_W + X) * 4;
          if (src[q + 3] > 0 || src[q + 2] > 0) { nx += src[q]; ny += src[q + 1]; ao += src[q + 2]; k++; }
        }
        if (k) { out[o] = nx / k; out[o + 1] = ny / k; out[o + 2] = Math.max(1e-3, ao / k); }
      }
    }
  }
  // and on out to the cell's edges, from the nearest of what is drawn (two sweeps of a nearest-point transform): six
  // texels are gone by the fourth mip, and past them the openness was 0, so a far crown's rim was averaged toward
  // black and every crown wore a dark outline that crawled as the cards turned
  const n0 = CELL_W * CELL_H, from = new Int32Array(n0).fill(-1), d2 = new Float32Array(n0).fill(1e18);
  for (let i = 0; i < n0; i++) if (out[i * 4 + 3] > 0 || out[i * 4 + 2] > 0) { from[i] = i; d2[i] = 0; }
  const sweep = (dir: 1 | -1) => {
    const near = dir > 0 ? [[-1, 0], [0, -1], [-1, -1], [1, -1]] : [[1, 0], [0, 1], [1, 1], [-1, 1]];
    for (let y = dir > 0 ? 0 : CELL_H - 1; y >= 0 && y < CELL_H; y += dir) {
      for (let x = dir > 0 ? 0 : CELL_W - 1; x >= 0 && x < CELL_W; x += dir) {
        const i = y * CELL_W + x;
        for (const [dx, dy] of near) {
          const X = x + dx, Y = y + dy;
          if (X < 0 || Y < 0 || X >= CELL_W || Y >= CELL_H) continue;
          const f = from[Y * CELL_W + X];
          if (f < 0) continue;
          const fx = (f % CELL_W) - x, fy = Math.floor(f / CELL_W) - y, d = fx * fx + fy * fy;
          if (d < d2[i]) { d2[i] = d; from[i] = f; }
        }
      }
    }
  };
  sweep(1);
  sweep(-1);
  for (let i = 0; i < n0; i++) {
    const f = from[i];
    if (f < 0 || f === i) continue;
    out[i * 4] = out[f * 4]; out[i * 4 + 1] = out[f * 4 + 1]; out[i * 4 + 2] = out[f * 4 + 2];
  }
  return out;
}

let ATLAS: THREE.DataTexture | null = null;
/** Eight trees side by side: spruce 0 to 3, beech 4 to 7. */
function treeAtlas() {
  if (ATLAS) return ATLAS;
  const W = CELL_W * VARIANTS, px = new Uint8Array(W * CELL_H * 4);
  for (let v = 0; v < VARIANTS; v++) {
    const cell = paintTree(v < VARIANTS / 2, 4801 + v * 977);
    for (let y = 0; y < CELL_H; y++) {
      for (let x = 0; x < CELL_W; x++) {
        const s = (y * CELL_W + x) * 4, d = (y * W + v * CELL_W + x) * 4;
        px[d] = Math.round((cell[s] * 0.5 + 0.5) * 255);
        px[d + 1] = Math.round((cell[s + 1] * 0.5 + 0.5) * 255);
        px[d + 2] = Math.round(cell[s + 2] * 255);
        px[d + 3] = Math.round(cell[s + 3] * 255);
      }
    }
  }
  const t = new THREE.DataTexture(px, W, CELL_H, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.colorSpace = THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return (ATLAS = t);
}

/** The canopy's own sheet of crowns (crown-kind, baked: R beech or spruce, drawn stand by stand) written again from
 *  the kinds settled here, crown by crown, the taller winning where two overlap: the forest seen from overhead and
 *  the trees that stand out of it under a lower camera are then the same trees. Must run before the canopy's
 *  material is made (def.ts makes the trees first). */
function restampKinds(cut: Cut, tops: { x: number; z: number; hgt: number; conifer: boolean; id: number }[], bin: Float32Array) {
  stampKinds(cut, -cut.W / 2, -cut.D / 2, cut.W, tops, bin);
  // and the village's own sheet where it is inlaid (cut.ts, Inlay), so its crowns agree with the same trees
  if (cut.inlay) stampKinds(cut.inlay, cut.inlay.rect[0], cut.inlay.rect[1], cut.inlay.W, tops, bin);
}
/** restampKinds on one sheet of crowns laid from (x0, z0) on the slab, W metres across. */
function stampKinds(holder: { crown?: { kind: THREE.Texture } }, x0: number, z0: number, W: number, tops: { x: number; z: number; hgt: number; conifer: boolean; id: number }[], bin: Float32Array) {
  const sheet = holder.crown?.kind;
  const img = sheet?.image as (CanvasImageSource & { width: number; height: number }) | undefined;
  // (a remount reuses the cut: its kinds sheet is then the DataTexture stamped below, already right, and not
  // something a canvas can draw: without this the second mount threw; core thread, October 8)
  if (!sheet || !img || !img.width || (sheet as THREE.DataTexture).isDataTexture) return;
  const nx = img.width, nz = img.height;
  const cv = new OffscreenCanvas(nx, nz);
  const g = cv.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' });
  if (!g) return;
  g.drawImage(img, 0, 0);
  const px = g.getImageData(0, 0, nx, nz).data;
  const cell = W / nx;
  const best = new Float32Array(nx * nz);
  for (const q of tops) {
    const rad = bin[q.id * 7 + 4] / cell;
    const cx = (q.x - x0) / cell - 0.5, cz = (q.z - z0) / cell - 0.5;
    if (cx < -rad || cz < -rad || cx > nx + rad || cz > nz + rad) continue;
    const R = Math.ceil(rad);
    for (let dz = -R; dz <= R; dz++) {
      for (let dx = -R; dx <= R; dx++) {
        const i = Math.round(cx) + dx, j = Math.round(cz) + dz;
        if (i < 0 || j < 0 || i >= nx || j >= nz) continue;
        const d = Math.hypot(i - cx, j - cz) / rad;
        if (d >= 1) continue;
        const hh = q.hgt * (1 - 0.6 * d);
        if (hh <= best[j * nx + i]) continue;
        best[j * nx + i] = hh;
        px[(j * nx + i) * 4] = q.conifer ? 0 : 255;
      }
    }
  }
  const out = new THREE.DataTexture(new Uint8Array(px.buffer.slice(0)), nx, nz, THREE.RGBAFormat, THREE.UnsignedByteType);
  out.colorSpace = THREE.NoColorSpace;
  out.wrapS = out.wrapT = THREE.ClampToEdgeWrapping;
  out.minFilter = THREE.LinearMipmapLinearFilter;
  out.magFilter = THREE.LinearFilter;
  out.generateMipmaps = true;
  out.anisotropy = 8;
  out.needsUpdate = true;
  sheet.dispose();
  holder.crown!.kind = out;
}

/** How far a point of the slab is planed off by the cut's cap, 0..1 (cut.planed read bilinearly; 0 without a cap). */
export function planedReader(cut: Cut): (x: number, z: number) => number {
  const px = cut.planed ? (cut.planed.image.data as Uint8Array) : null;
  if (!px) return () => 0;
  const { w, h, W, D } = cut;
  return (x, z) => {
    const fi = Math.min(w - 1.001, Math.max(0, (x / W + 0.5) * (w - 1))), fj = Math.min(h - 1.001, Math.max(0, (z / D + 0.5) * (h - 1)));
    const i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j, q = (j * w + i) * 4;
    return ((px[q] * (1 - a) + px[q + 4] * a) * (1 - b) + (px[q + w * 4] * (1 - a) + px[q + w * 4 + 4] * a) * b) / 255;
  };
}

export interface Trees {
  object: THREE.Object3D;
  count: number;
  /** stand the trees up (1) or fold them into the canopy (0), by where the camera looks from */
  follow(camera: THREE.Camera): void;
  /** a floor under that, 0..1: the arrival stands the trees up before the camera comes down among them */
  stand(k: number): void;
}

/** The forest's trees, standing. From high above the forest is the canopy surface with every crown in its
 *  shading (ground.ts) and these are folded into it; from the orbit's usual height down to the water's edge they
 *  stand, each at its surveyed place and height, and the canopy sinks to the dark between them. */
export async function createTrees(cut: Cut, env: Env, o: { skipNear?: boolean } = {}): Promise<Trees | null> {
  const res = await fetch(`${BASE}/trees.bin`);
  if (!res.ok) return null;
  const t = new Float32Array(await res.arrayBuffer());
  const n = t.length / 7;
  // no tree stands where a cap planed the ground off (cut.planed, read bilinearly: not one whose foot is on the
  // planed face, nor on its edge)
  const planedAt = planedReader(cut);
  const ids: number[] = [];
  for (let i = 0; i < n; i++) {
    const e = t[i * 7], nn = t[i * 7 + 1];
    const [x, z] = cut.fromMap(e, nn);
    if (Math.abs(x) > cut.W / 2 - 1 || Math.abs(z) > cut.D / 2 - 1) continue;
    if (planedAt(x, z) > 0.2) continue;
    if (o.skipNear && inNearField(e, nn)) continue;
    ids.push(i);
  }
  if (!ids.length) return null;

  // the survey's canopy at a point of the slab, metres over the ground
  const { w, h, W, D } = cut;
  const canopyAt = (x: number, z: number) => {
    const fi = Math.min(w - 1.001, Math.max(0, (x / W + 0.5) * (w - 1))), fj = Math.min(h - 1.001, Math.max(0, (z / D + 0.5) * (h - 1)));
    const i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j, q = j * w + i;
    return (cut.canopy[q] * (1 - a) + cut.canopy[q + 1] * a) * (1 - b) + (cut.canopy[q + w] * (1 - a) + cut.canopy[q + w + 1] * a) * b;
  };
  // when the sun reaches a tree: the baked raster is the surveyed surface at 2 m, where at a low sun every crown
  // throws its shadow on the next and one cell says little about a whole tree. A tree's top is lit when its own
  // cell is; the rest of it once a fair part of the ground round it is (the third earliest of nine cells within
  // six metres). Between the two the light stands part of the way down the crown, as it does at dawn.
  const lightPx = cut.light.image.data as Uint8Array;
  const dawnAt = (x: number, z: number) => {
    const i = Math.min(w - 1, Math.max(0, Math.round((x / W + 0.5) * (w - 1)))), j = Math.min(h - 1, Math.max(0, Math.round((z / D + 0.5) * (h - 1))));
    return lightPx[(j * w + i) * 4];
  };
  const nine = new Float32Array(9);
  const minute = (v: number) => (v >= 254.5 ? 1e6 : (v * 150) / 254);
  /** [the minute the sun reaches the tree's top, the minute it has reached a fair part of the tree] */
  const dawnOf = (x: number, z: number): [number, number] => {
    const top = dawnAt(x, z);
    nine[0] = top;
    for (let a = 0; a < 8; a++) nine[a + 1] = dawnAt(x + 6 * Math.cos(a * 0.7854), z + 6 * Math.sin(a * 0.7854));
    nine.sort();
    return [minute(Math.min(top, nine[2])), minute(nine[2])];
  };

  // Between the surveyed tops the survey still shows canopy: the shoulders of those crowns and the trees under
  // them. A tree is stood there too, as tall as the survey's canopy at that point, of its nearest top's kind, so
  // that a slope of forest is foliage from end to end and not single trees on a dark ground.
  const CELL = 4;
  const gx = Math.ceil(W / CELL), gz = Math.ceil(D / CELL);
  const near = new Int32Array(gx * gz).fill(-1);
  const cellOf = (x: number, z: number) => Math.min(gz - 1, Math.max(0, Math.floor((z + D / 2) / CELL))) * gx + Math.min(gx - 1, Math.max(0, Math.floor((x + W / 2) / CELL)));
  type Tree = { x: number; z: number; hgt: number; conifer: boolean; id: number; fill: boolean; seed: number; rad: number };
  const all: Tree[] = [];
  for (const i of ids) {
    const [x, z] = cut.fromMap(t[i * 7], t[i * 7 + 1]);
    const hgt = t[i * 7 + 3], gy = cut.heightAt(x, z), s2 = hash(i * 3 + 1);
    // how fast the crown falls away from its top: the survey's canopy on a ring three metres out
    let ring = 0;
    for (let a = 0; a < 8; a++) ring += canopyAt(x + 3 * Math.cos(a * 0.7854), z + 3 * Math.sin(a * 0.7854));
    const pointed = (hgt - ring / 8) / Math.min(5, Math.max(1.6, 0.4 * hgt));
    const conifer = (pointed - 1) * 1.6 + Math.max(0, hgt - 27) / 8 + (gy - 450) / 1100 + (s2 - 0.5) * 0.6 > 0.2;
    near[cellOf(x, z)] = all.length;
    // (the seed as the canopy's sheet of crowns carries it, eight bits: a crown keeps its colour through the fold)
    all.push({ x, z, hgt, conifer, id: i, fill: false, seed: Math.round(t[i * 7 + 6] * 255) / 255, rad: t[i * 7 + 4] });
  }
  restampKinds(cut, all, t);
  const STEP = 6;
  for (let jz = 0; jz * STEP < D - 2; jz++) {
    for (let ix = 0; ix * STEP < W - 2; ix++) {
      const id = 1e6 + jz * 4099 + ix;
      const x = -W / 2 + 1 + (ix + 0.15 + 0.7 * hash(id * 1.7)) * STEP, z = -D / 2 + 1 + (jz + 0.15 + 0.7 * hash(id * 2.3 + 9)) * STEP;
      const hgt = canopyAt(x, z);
      if (hgt < 5 || planedAt(x, z) > 0.2) continue;
      // not where a surveyed top already stands, and of the nearest top's kind
      const ci = Math.floor((x + W / 2) / CELL), cj = Math.floor((z + D / 2) / CELL);
      let best = -1, bd = 1e9;
      for (let dj = -2; dj <= 2; dj++) {
        for (let di = -2; di <= 2; di++) {
          const a = ci + di, b = cj + dj;
          if (a < 0 || b < 0 || a >= gx || b >= gz) continue;
          const k = near[b * gx + a];
          if (k < 0) continue;
          const d = Math.hypot(all[k].x - x, all[k].z - z);
          if (d < bd) { bd = d; best = k; }
        }
      }
      if (bd < 3.0) continue;
      if (o.skipNear && inNearField(...cut.toMap(x, z))) continue;
      all.push({ x, z, hgt, conifer: best >= 0 ? all[best].conifer : hgt > 24, id, fill: true, seed: hash(id * 0.77 + 0.13), rad: 3 });
    }
  }
  // Nearest the tripod first: from there the slope is many trees deep, and what is drawn first hides what is
  // drawn after it before it is shaded. (From the orbit the order does not matter.)
  const v = cut.doc.places.vantage;
  all.sort((p, q) => Math.hypot(p.x - v.x, p.z - v.z) - Math.hypot(q.x - v.x, q.z - v.z));
  /** one kind's trees as instances of its card */
  const stand = (list: Tree[], geo: THREE.BufferGeometry) => {
    const count = list.length;
    // (a pipeline takes eight vertex buffers: the card's two, the instance's matrix, and these four)
    const foot = new Float32Array(count * 4), dims = new Float32Array(count * 4);
    const leaf = new Float32Array(count * 4), gnd = new Float32Array(count * 4);
    list.forEach(({ x, z, hgt, conifer, id: i, fill, seed, rad }, k) => {
      const s = hash(i * 1.37 + 0.5), s3 = hash(i * 7 + 5);
      const gy = cut.heightAt(x, z);
      // a spruce is a third as wide as it is tall, a forest beech two fifths; young trees are stockier
      const wide = (conifer ? 2.6 + 0.24 * hgt : 3.2 + 0.3 * hgt) * (0.85 + 0.3 * s) * (fill ? 1.15 : 1);
      const drawn = (conifer ? 0.34 : 0.44) * hgt; // the crown's width in the sheet, for a card half as wide as tall
      const wk = Math.min(conifer ? 1.3 : 1.6, Math.max(0.7, wide / drawn));
      const [dawnTop, dawnAll] = dawnOf(x, z);
      foot[k * 4] = x; foot[k * 4 + 1] = gy - 0.3; foot[k * 4 + 2] = z; foot[k * 4 + 3] = dawnAll;
      dims[k * 4] = hgt * 0.5 * wk; dims[k * 4 + 1] = hgt * 1.03;
      dims[k * 4 + 2] = (conifer ? 0 : 4) + Math.floor(s3 * 4) + (s > 0.5 ? 8 : 0); // which drawn tree; +8: mirrored
      dims[k * 4 + 3] = dawnTop;
      // its leaf colour (by kind, seed and the height of its crown), and how far it stands above its neighbours
      const gx = (cut.heightAt(x + 3, z) - cut.heightAt(x - 3, z)) / 6, gz = (cut.heightAt(x, z + 3) - cut.heightAt(x, z - 3)) / 6;
      const [r, g, b] = leafOf(conifer, seed, gy + 0.6 * hgt, 1 / Math.hypot(gx, 1, gz));
      let ring = 0;
      for (let a = 0; a < 8; a++) ring += canopyAt(x + 5 * Math.cos(a * 0.7854), z + 5 * Math.sin(a * 0.7854));
      leaf[k * 4] = r; leaf[k * 4 + 1] = g; leaf[k * 4 + 2] = b; leaf[k * 4 + 3] = Math.max(-8, Math.min(12, hgt - ring / 8));
      // the ground's rise per metre under it, and the stand's spacing (a crown's breadth)
      gnd[k * 4] = gx;
      gnd[k * 4 + 1] = gz;
      gnd[k * 4 + 2] = Math.min(10, Math.max(4, 2 * rad));
    });
    geo.setAttribute('foot', new THREE.InstancedBufferAttribute(foot, 4));
    geo.setAttribute('dims', new THREE.InstancedBufferAttribute(dims, 4));
    geo.setAttribute('leaf', new THREE.InstancedBufferAttribute(leaf, 4));
    geo.setAttribute('gnd', new THREE.InstancedBufferAttribute(gnd, 4));
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    mesh.frustumCulled = false;
    return mesh;
  };
  // a beech's card is the whole cell; a spruce's is cut to its spire (less of the window shaded for nothing)
  const whole = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  whole.deleteAttribute('normal');
  const spire = new THREE.BufferGeometry();
  spire.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.13, 1, 0, -0.13, 1, 0], 3));
  spire.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.63, 1, 0.37, 1], 2));
  spire.setIndex([0, 1, 2, 0, 2, 3]);

  const atlas = treeAtlas();
  const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
  const aFoot4 = attribute('foot', 'vec4'), aFoot = aFoot4.xyz, aDims = attribute('dims', 'vec4');
  // the card stands upright and turns about its own stem to face the camera
  const to = cameraPosition.xz.sub(aFoot.xz).normalize();
  const right = vec3(to.y, 0, to.x.negate());
  const corner = positionGeometry; // x -0.5..0.5, y 0 at the foot to 1 at the top
  const stood = aFoot.add(right.mul(corner.x.mul(aDims.x))).add(vec3(0, 1, 0).mul(corner.y.mul(aDims.y).mul(forestRise)));
  // The depth cannot tell apart surfaces closer than a step of it (z^2 / near / 2^24: half a metre at 1.4 km under
  // the few-decimetre near plane the orbit had, a centimetre under its 20 m now): two trees side by side at one
  // distance stand on nearly one plane, each card square to
  // the camera, and a card's foot stands nearly in the steep bank it grows from, and both fought from frame to frame
  // in stripes. So each card is drawn a little nearer along the line of sight: one to six steps of three times the
  // depth's own (the projection's rounding is about as large again), set by its place, so it clears the ground it
  // stands on and five in six of its neighbours are ordered (a larger orbit near plane would shrink all of it). Along
  // each corner's own ray, so nothing moves on screen. Only while the trees stand full height: half folded, under a
  // steeper camera, the canopy's surface is drawn among them and a card drawn nearer pokes its foot through it.
  const toEye = cameraPosition.sub(stood);
  const far = length(toEye);
  const stepOfDepth = far.mul(far).div(cameraNear).mul(3 / 16777216).mul(smoothstep(0.9, 1.0, forestRise));
  const level = nodeFloor(nodeHash(aFoot.x.mul(0.7313).add(aFoot.z.mul(1.3717))).mul(6)).add(1);
  mat.positionNode = stood.add(toEye.div(far).mul(level.mul(stepOfDepth)));
  const flip = step(7.5, aDims.z), variant = aDims.z.sub(flip.mul(8));
  const side = float(1).sub(flip.mul(2));
  const u = clamp(mix(uv().x, uv().x.oneMinus(), flip), 0.012, 0.988);
  const at = vec2(variant.add(u).div(VARIANTS), uv().y);
  // its rim cut out crisp while the leaf masses are a few pixels across, and as they shrink under that the share
  // of the pixel they cover (light.ts, leafCoverage: no rim flipping from frame to frame in orbit); far off a card
  // is a few pixels across and its tree is kept from thinning to nothing
  const lod = max(log2(length(fwidth(at.mul(vec2(CELL_W * VARIANTS, CELL_H))))), 0);
  // and once the boughs are a pixel or two apart the sheet is read a mip blurrier: a spruce's tiers, two pixels
  // apart, crawled in diagonal stripes as the card turned
  const tex = texture(atlas, at).bias(smoothstep(2.0, 4.0, lod));
  mat.opacityNode = leafCoverage(tex.a, lod, { gain: 0.35, lo: 1.0, hi: 2.5 });
  mat.alphaToCoverage = true;
  const nx = tex.r.mul(2).sub(1).mul(side), ny = tex.g.mul(2).sub(1);
  const nz = max(float(1).sub(nx.mul(nx)).sub(ny.mul(ny)), 0.0).sqrt();
  const facing = right.mul(nx).add(vec3(0, 1, 0).mul(ny)).add(vec3(to.x, 0, to.y).mul(nz)).normalize();
  const open = tex.b;
  // whatever lies deep between a crown's own leaf masses is in their shade (and new leaves let the light through:
  // it comes most of the way round a crown); the stem is drawn nearly closed: bark takes none of the leaves' colour
  const leafy = smoothstep(0.1, 0.3, open);
  const aLeaf = attribute('leaf', 'vec4'), aGnd = attribute('gnd', 'vec4');
  // The stand's own shade at a low sun: a crown's neighbours toward the sun shade all of it but its top, down to
  // where the sun gets between them (env.sunDepth: little on level ground, a third of the tree on a slope that
  // faces the sun, none on one that faces away), and further down on a tree that stands above its neighbours.
  // Soft, because no stand is regular; and a little light gets down through the gaps whatever the sun.
  const below = uv().y.oneMinus().mul(aDims.y);
  const sunReach = env.sunDepth(aGnd.xy, aGnd.z).add(aLeaf.w);
  const soft = aDims.y.mul(0.08).add(2.5);
  const shadeOfStand = max(smoothstep(below.sub(soft), below.add(soft), sunReach), 0.12);
  const sun = shadeOfStand.mul(mix(0.8, 1.0, open)).mul(leafy);
  // the minute the sun reaches this tree's top (dims.w), and the whole of it (foot.w)
  const has = (at: any) => smoothstep(at.sub(1.5), at.add(3.0), env.uMinute as any);
  const reached = mix(has(aFoot4.w), has(aDims.w), smoothstep(0.3, 0.8, uv().y));
  mat.colorNode = env.foliage(aLeaf.xyz, facing, { ao: mix(0.55, 1.0, open).mul(mix(0.3, 1.0, leafy)), sun: reached.mul(sun), wrap: 0.6 });
  const group = new THREE.Group();
  group.name = 'trees';
  const spruces = all.filter((q) => q.conifer), beeches = all.filter((q) => !q.conifer);
  if (spruces.length) group.add(stand(spruces, spire));
  if (beeches.length) group.add(stand(beeches, whole));

  const gaze = new THREE.Vector3();
  // (measured from the village: the slab's centre on the village's own cuts, the inlay's middle where the village is
  // inlaid in the bowl, so that over the village the trees stand and fold as they did on its own cut)
  const inl = cut.inlay;
  const reach = inl ? Math.max(inl.W, inl.D) : Math.max(cut.W, cut.D);
  const mid = new THREE.Vector3(inl ? (inl.rect[0] + inl.rect[2]) / 2 : 0, 0, inl ? (inl.rect[1] + inl.rect[3]) / 2 : 0);
  let floor = 0;
  group.visible = false;
  return {
    object: group,
    count: all.length,
    follow(camera) {
      // An upright card seen from 40 degrees up is still three quarters of its height; steeper than that the
      // crowns are better told by the canopy's own shading, and by 65 degrees the trees are folded into it.
      camera.getWorldDirection(gaze);
      const down = Math.asin(Math.min(1, Math.max(-1, -gaze.y))) * (180 / Math.PI);
      const byTilt = 1 - THREE.MathUtils.smoothstep(down, 40, 65);
      // That holds from the orbit's distance only. Nearer than the orbit lets a hand come (the arrival, a named
      // view over the roofs) the canopy is a blurred sheet whatever the angle, and the trees stand.
      const near = 1 - THREE.MathUtils.smoothstep(camera.position.distanceTo(mid), reach * 0.55, reach * 0.85);
      const rise = Math.max(byTilt, near, floor);
      forestRise.value = rise;
      group.visible = rise > 0.01;
    },
    stand(k) { floor = Math.min(1, Math.max(0, k)); },
  };
}
