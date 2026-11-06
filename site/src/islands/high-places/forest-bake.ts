// The forest's far trees, painted from the near ones (forest.ts): each grown tree (forest-grow.ts) is drawn from
// GRID x GRID directions over the upper half of the sky, laid out hemi-octahedrally (the square [-1, 1]^2 folded
// over the hemisphere: its centre straight down, its rim the horizon), into frames FRAME texels square. A far tree is
// one card turned to the eye that shows the four frames nearest its own direction, blended; so a tree seen from the
// side is its spire or its head, seen from above its star or its dome, and the change between them is the one the
// near tree makes. What a frame holds is what the near tree's cards carry, not a colour: `look` R the tone (a factor
// on the tree's leaf colour, over TONE_MAX), G bark (1) or leaf (0), B how high up the tree (0 foot, 1 top), A
// coverage; `facing` RGB the leaf mass's facing (or the bark's normal) in the tree's own frame, A how open it is. The
// light is put on at run time by the island's rule (light.ts foliage), as on the near trees.
// Drawn in software (a z-buffer, SS x SS samples a texel), so a worker paints them while the island loads, and no
// pipeline is made for them. Pure: no three.js.
import { LEAF_STRIDE, WOOD_STRIDE, type Grown } from './forest-grow';

export const GRID = 8;
export const TONE_MAX = 1.6;
const SS = 2;

/** a direction (unit, y up, y >= 0) to the hemi-octahedral square, [-1, 1]^2 */
export function hemiOct(x: number, y: number, z: number): [number, number] {
  const s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  const a = x / s, c = z / s;
  return [a + c, a - c];
}
/** the square's point back to the direction */
export function hemiOctDir(ex: number, ey: number): [number, number, number] {
  const tx = (ex + ey) / 2, tz = (ex - ey) / 2;
  const y = 1 - Math.abs(tx) - Math.abs(tz);
  const l = Math.hypot(tx, y, tz) || 1;
  return [tx / l, y / l, tz / l];
}
/** A frame's direction and its axes across (right) and up: the frame is the tree seen from `dir`. */
export function frameBasis(i: number, j: number): { dir: number[]; right: number[]; up: number[] } {
  const dir = hemiOctDir((i / (GRID - 1)) * 2 - 1, (j / (GRID - 1)) * 2 - 1);
  // right = Y x dir, up = dir x right (GRID is even: no frame looks straight down, where Y x dir is nothing)
  let rx = dir[2], rz = -dir[0];
  const rl = Math.hypot(rx, rz) || 1;
  rx /= rl; rz /= rl;
  const up = [dir[1] * rz, dir[2] * rx - dir[0] * rz, -dir[1] * rx];
  return { dir, right: [rx, 0, rz], up };
}

/** Where the frames are laid round the tree: the middle of its box and the half side of every frame (metres). */
export function frameFrame(box: number[]): { centre: [number, number, number]; half: number } {
  const cx = (box[0] + box[3]) / 2, cy = (box[1] + box[4]) / 2, cz = (box[2] + box[5]) / 2;
  const half = 0.5 * Math.hypot(box[3] - box[0], box[4] - box[1], box[5] - box[2]) * 1.01;
  return { centre: [cx, cy, cz], half };
}

/**
 * Paint one grown tree's frames. `atlas`: the near field's leaf atlas (RGBA, `atlasPx` square: R coverage, G light
 * and dark). `frame`: texels a frame. Returns two RGBA8 images GRID * frame square.
 */
export function bakeTree(g: Grown, atlas: Uint8Array, atlasPx: number, frame: number): { look: Uint8Array; facing: Uint8Array } {
  const F = frame * SS, side = GRID * frame;
  const { centre, half } = frameFrame(g.box);
  const look = new Uint8Array(side * side * 4), facing = new Uint8Array(side * side * 4);
  // per sample: depth, and what is there (tone, bark, high, nx, ny, nz, open)
  const depth = new Float32Array(F * F);
  const val = new Float32Array(F * F * 7);
  const height = g.box[4] - Math.min(0, g.box[1]);
  const L = g.leaf, LI = g.leafIndex, W = g.wood, WI = g.woodIndex;
  // a triangle's three corners in the frame: sample x, y, depth; and their seven values
  const sx = new Float32Array(3), sy = new Float32Array(3), sz = new Float32Array(3);
  const sv = new Float32Array(21), su = new Float32Array(6);

  for (let j = 0; j < GRID; j++) {
    for (let i = 0; i < GRID; i++) {
      const { dir, right, up } = frameBasis(i, j);
      depth.fill(-Infinity);
      const toFrame = (px: number, py: number, pz: number, k: number) => {
        const qx = px - centre[0], qy = py - centre[1], qz = pz - centre[2];
        sx[k] = ((qx * right[0] + qy * right[1] + qz * right[2]) / half * 0.5 + 0.5) * F;
        sy[k] = ((qx * up[0] + qy * up[1] + qz * up[2]) / half * 0.5 + 0.5) * F;
        sz[k] = qx * dir[0] + qy * dir[1] + qz * dir[2];
      };
      const raster = (leaf: boolean) => {
        const x0 = Math.max(0, Math.floor(Math.min(sx[0], sx[1], sx[2]))), x1 = Math.min(F - 1, Math.ceil(Math.max(sx[0], sx[1], sx[2])));
        const y0 = Math.max(0, Math.floor(Math.min(sy[0], sy[1], sy[2]))), y1 = Math.min(F - 1, Math.ceil(Math.max(sy[0], sy[1], sy[2])));
        if (x0 > x1 || y0 > y1) return;
        const area = (sx[1] - sx[0]) * (sy[2] - sy[0]) - (sx[2] - sx[0]) * (sy[1] - sy[0]);
        if (Math.abs(area) < 1e-9) return;
        const inv = 1 / area;
        for (let y = y0; y <= y1; y++) {
          const py = y + 0.5;
          for (let x = x0; x <= x1; x++) {
            const px = x + 0.5;
            const w0 = ((sx[1] - px) * (sy[2] - py) - (sx[2] - px) * (sy[1] - py)) * inv;
            const w1 = ((sx[2] - px) * (sy[0] - py) - (sx[0] - px) * (sy[2] - py)) * inv;
            const w2 = 1 - w0 - w1;
            if (w0 < 0 || w1 < 0 || w2 < 0) continue;
            const z = w0 * sz[0] + w1 * sz[1] + w2 * sz[2];
            const s = y * F + x;
            if (z <= depth[s]) continue;
            let shade = 1;
            if (leaf) {
              const u = w0 * su[0] + w1 * su[2] + w2 * su[4], v = w0 * su[1] + w1 * su[3] + w2 * su[5];
              const ax = Math.min(atlasPx - 1, Math.max(0, Math.floor(u * atlasPx))), ay = Math.min(atlasPx - 1, Math.max(0, Math.floor(v * atlasPx)));
              const q = (ay * atlasPx + ax) * 4;
              if (atlas[q] < 128) continue;
              shade = 0.6 + 0.6 * (atlas[q + 1] / 255);
            }
            depth[s] = z;
            const o = s * 7;
            for (let c = 0; c < 7; c++) val[o + c] = w0 * sv[c] + w1 * sv[7 + c] + w2 * sv[14 + c];
            val[o] *= shade;
          }
        }
      };
      // ---- the leaves
      for (let t = 0; t < LI.length; t += 3) {
        for (let k = 0; k < 3; k++) {
          const o = LI[t + k] * LEAF_STRIDE;
          toFrame(L[o], L[o + 1], L[o + 2], k);
          su[k * 2] = L[o + 4]; su[k * 2 + 1] = L[o + 5];
          const v = k * 7;
          sv[v] = L[o + 3]; sv[v + 1] = 0; sv[v + 2] = L[o + 1] / height;
          sv[v + 3] = L[o + 8]; sv[v + 4] = L[o + 9]; sv[v + 5] = L[o + 10]; sv[v + 6] = L[o + 7];
        }
        raster(true);
      }
      // ---- the wood
      for (let t = 0; t < WI.length; t += 3) {
        for (let k = 0; k < 3; k++) {
          const o = WI[t + k] * WOOD_STRIDE;
          toFrame(W[o], W[o + 1], W[o + 2], k);
          const v = k * 7;
          sv[v] = 1; sv[v + 1] = 1; sv[v + 2] = W[o + 1] / height;
          sv[v + 3] = W[o + 3]; sv[v + 4] = W[o + 4]; sv[v + 5] = W[o + 5]; sv[v + 6] = W[o + 11];
        }
        raster(false);
      }
      // ---- down to texels: coverage the share of samples hit, the rest their mean
      for (let ty = 0; ty < frame; ty++) {
        for (let tx = 0; tx < frame; tx++) {
          let hit = 0;
          const acc = [0, 0, 0, 0, 0, 0, 0];
          for (let b = 0; b < SS; b++) {
            for (let a = 0; a < SS; a++) {
              const s = (ty * SS + b) * F + tx * SS + a;
              if (depth[s] === -Infinity) continue;
              hit++;
              for (let c = 0; c < 7; c++) acc[c] += val[s * 7 + c];
            }
          }
          const p = ((j * frame + ty) * side + i * frame + tx) * 4;
          if (!hit) continue;
          for (let c = 0; c < 7; c++) acc[c] /= hit;
          const nl = Math.hypot(acc[3], acc[4], acc[5]) || 1;
          look[p] = Math.round(Math.min(1, acc[0] / TONE_MAX) * 255);
          look[p + 1] = Math.round(acc[1] * 255);
          look[p + 2] = Math.round(Math.min(1, Math.max(0, acc[2])) * 255);
          look[p + 3] = Math.round((hit / (SS * SS)) * 255);
          facing[p] = Math.round((acc[3] / nl * 0.5 + 0.5) * 255);
          facing[p + 1] = Math.round((acc[4] / nl * 0.5 + 0.5) * 255);
          facing[p + 2] = Math.round((acc[5] / nl * 0.5 + 0.5) * 255);
          facing[p + 3] = Math.round(Math.min(1, Math.max(0, acc[6])) * 255);
        }
      }
      dilate(look, facing, side, i * frame, j * frame, frame);
    }
  }
  return { look, facing };
}

/** Carry each frame's values past its edge into the uncovered texels (coverage stays 0), so a smaller mip of the
 *  frame does not average the tree's tone with nothing (near-atlas.ts does the same for the leaves). */
function dilate(look: Uint8Array, facing: Uint8Array, side: number, x0: number, y0: number, n: number) {
  let known = new Uint8Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (look[((y0 + y) * side + x0 + x) * 4 + 3] > 0) known[y * n + x] = 1;
  for (let pass = 0; pass < 12; pass++) {
    const next = known.slice();
    let any = false;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        if (known[y * n + x]) continue;
        const acc = [0, 0, 0, 0, 0, 0, 0];
        let c = 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const X = x + dx, Y = y + dy;
          if (X < 0 || Y < 0 || X >= n || Y >= n || !known[Y * n + X]) continue;
          const q = ((y0 + Y) * side + x0 + X) * 4;
          acc[0] += look[q]; acc[1] += look[q + 1]; acc[2] += look[q + 2];
          acc[3] += facing[q]; acc[4] += facing[q + 1]; acc[5] += facing[q + 2]; acc[6] += facing[q + 3];
          c++;
        }
        if (!c) continue;
        const p = ((y0 + y) * side + x0 + x) * 4;
        look[p] = acc[0] / c; look[p + 1] = acc[1] / c; look[p + 2] = acc[2] / c;
        facing[p] = acc[3] / c; facing[p + 1] = acc[4] / c; facing[p + 2] = acc[5] / c; facing[p + 3] = acc[6] / c;
        next[y * n + x] = 1;
        any = true;
      }
    }
    known = next;
    if (!any) break;
  }
}
