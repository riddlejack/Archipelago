// Sprig meshes (a tuft of leaf blades on its own shoot; a flowering stalk) and the per-sprig instance buffers.
// One sprig mesh per level of detail, drawn once per level for every bush at that level; a bush is unique because
// its sprigs are, not because it has a mesh of its own.
import * as THREE from 'three/webgpu';
import { mulberry32, range, gauss } from './rng';
import type { Placed, Sprigs } from './types';

class Build {
  pos: number[] = []; nrm: number[] = []; leaf: number[] = []; idx: number[] = [];
  vert(p: number[], n: number[], along: number, t: number, stem: number, rnd: number) {
    this.pos.push(p[0], p[1], p[2]); this.nrm.push(n[0], n[1], n[2]); this.leaf.push(along, t, stem, rnd);
    return this.pos.length / 3 - 1;
  }
  done(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('leaf', new THREE.Float32BufferAttribute(this.leaf, 4));
    g.setIndex(this.idx);
    return g;
  }
  /** a thin three-sided shoot along a bent axis from the origin to (bx, 1, bz) */
  shoot(bx: number, bz: number, r0: number, r1: number, segs: number, stem: number) {
    const rings: number[][] = [];
    for (let s = 0; s <= segs; s++) {
      const t = s / segs, rr = r0 + (r1 - r0) * t, ring: number[] = [];
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2;
        ring.push(this.vert([bx * t * t + Math.cos(a) * rr, t, bz * t * t + Math.sin(a) * rr], [Math.cos(a), 0, Math.sin(a)], t, t, stem, 0.5));
      }
      rings.push(ring);
    }
    for (let s = 0; s < segs; s++) for (let k = 0; k < 3; k++) {
      const a = rings[s][k], b = rings[s][(k + 1) % 3], c = rings[s + 1][k], d = rings[s + 1][(k + 1) % 3];
      this.idx.push(a, c, b, b, c, d);
    }
  }
  /** a wedge-shaped blade from p along u, len long, facing n */
  blade(p: number[], u: number[], side: number[], n: number[], len: number, wBase: number, wTip: number, t: number, rnd: number) {
    const tip = [p[0] + u[0] * len, p[1] + u[1] * len, p[2] + u[2] * len];
    const a = this.vert([p[0] - side[0] * wBase, p[1] - side[1] * wBase, p[2] - side[2] * wBase], n, 0, t, 0, rnd);
    const b = this.vert([p[0] + side[0] * wBase, p[1] + side[1] * wBase, p[2] + side[2] * wBase], n, 0, t, 0, rnd);
    const c = this.vert([tip[0] + side[0] * wTip, tip[1] + side[1] * wTip, tip[2] + side[2] * wTip], n, 1, t, 0, rnd);
    const d = this.vert([tip[0] - side[0] * wTip, tip[1] - side[1] * wTip, tip[2] - side[2] * wTip], n, 1, t, 0, rnd);
    this.idx.push(a, b, c, a, c, d);
  }
}

/** blades per tuft, their length and half-width at the tip (in tuft lengths) at each level: fewer, longer and wider */
const TUFT = [
  { blades: 40, len: 0.155, wide: 0.17, shoot: true },
  { blades: 18, len: 0.25, wide: 0.18, shoot: false },
  { blades: 8, len: 0.36, wide: 0.22, shoot: false },
  { blades: 4, len: 0.5, wide: 0.3, shoot: false },
  { blades: 3, len: 0.6, wide: 0.36, shoot: false },
];

/**
 * A leaf tuft, one unit long along +y (an instance scales it to the sprig's length): blades spiral up a bent shoot,
 * the lower ones spread wide, the top ones stand. Attribute `leaf` = (0 at a blade's foot to 1 at its tip, height
 * along the shoot 0..1, 1 on the shoot itself, a random per blade).
 */
export function tuftGeometry(lod: number, seed = 11): THREE.BufferGeometry {
  const r = mulberry32(seed + lod * 101);
  const spec = TUFT[lod];
  const b = new Build();
  const bx = range(r, -0.12, 0.12), bz = range(r, -0.12, 0.12);
  if (spec.shoot) b.shoot(bx, bz, 0.014, 0.006, 2, 1);
  for (let i = 0; i < spec.blades; i++) {
    const t = 0.2 + 0.8 * ((i + 0.5) / spec.blades) ** 0.8;
    const phi = i * 2.39996 + (r() - 0.5) * 1.5;
    const tilt = Math.max(0.12, 1.25 - 0.85 * t + gauss(r) * 0.28);
    const st = Math.sin(tilt), ct = Math.cos(tilt);
    const u = [st * Math.cos(phi), ct, st * Math.sin(phi)];
    const side = [-Math.sin(phi), 0, Math.cos(phi)];
    const n = [-ct * Math.cos(phi), st, -ct * Math.sin(phi)]; // the face that looks up and at the shoot
    const len = spec.len * range(r, 0.55, 1.3);
    b.blade([bx * t * t, t - len * ct * 0.35, bz * t * t], u, side, n, len, len * 0.06, len * spec.wide, t, r());
  }
  return b.done();
}

/** A flowering stalk, one unit long along +y: a thin shoot with small drooping heads up its length (a bare shoot at the far levels). */
export function stalkGeometry(lod: number, seed = 23): THREE.BufferGeometry {
  const r = mulberry32(seed + lod * 131);
  const b = new Build();
  const bx = range(r, -0.08, 0.08), bz = range(r, -0.08, 0.08);
  b.shoot(bx, bz, [0.014, 0.017, 0.03, 0.04, 0.05][lod], [0.007, 0.009, 0.018, 0.024, 0.03][lod], [3, 2, 1, 1, 1][lod], 1);
  const heads = [12, 5, 0, 0, 0][lod];
  for (let i = 0; i < heads; i++) {
    const t = 0.25 + 0.75 * ((i + 0.5) / heads);
    const phi = i * 2.39996 + r();
    const tilt = range(r, 1.0, 1.9);
    const st = Math.sin(tilt), ct = Math.cos(tilt);
    const u = [st * Math.cos(phi), ct, st * Math.sin(phi)];
    const side = [-Math.sin(phi), 0, Math.cos(phi)];
    const len = (lod === 0 ? 0.065 : 0.095) * range(r, 0.7, 1.2);
    b.blade([bx * t * t, t, bz * t * t], u, side, [-ct * Math.cos(phi), st, -ct * Math.sin(phi)], len, len * 0.12, len * 0.24, t, r());
  }
  return b.done();
}

export interface Take { frac: number; scale: number }

/**
 * Instance data for every chosen sprig of every chosen bush, on a copy of `sprig`:
 * iBase (xyz of the sprig's foot in the patch's frame, its length), iQuat (turns +y onto its direction), iCanopy (the
 * crown's outward normal there, depth into the crown), iBush (the bush's foot xyz, its height), iTint (kind, hue,
 * value, height in the bush 0..1), and iCell (four numbers of the caller's, if `extra` is given).
 * `take` returns null to leave a bush out, else the share of its sprigs and their scale.
 * All of it lives in one interleaved buffer: WebGPU allows eight vertex buffers to a pipeline, and a sprig mesh
 * already brings three of its own.
 */
export function sprigInstances(sprig: THREE.BufferGeometry, placed: Placed[], which: 'tufts' | 'stalks', take: (i: number) => Take | null, extra?: (bush: number, sprig: number) => [number, number, number, number]): THREE.InstancedBufferGeometry {
  let total = 0;
  const counts = placed.map((p, i) => { const t = take(i); const n = t ? Math.ceil(p.bush[which].count * t.frac) : 0; total += n; return n; });
  const stride = extra ? 24 : 20;
  const d = new Float32Array(Math.max(1, total) * stride);
  let w = 0;
  placed.forEach((p, bi) => {
    const n = counts[bi];
    if (!n) return;
    const s: Sprigs = p.bush[which], scale = take(bi)!.scale, H = p.bush.params.height;
    const cy = Math.cos(p.yaw), sy = Math.sin(p.yaw), ys = Math.sin(p.yaw / 2), yc = Math.cos(p.yaw / 2);
    for (let i = 0; i < n; i++, w += stride) {
      const bx = s.base[i * 3], by = s.base[i * 3 + 1], bz = s.base[i * 3 + 2];
      d[w] = p.x + bx * cy + bz * sy; d[w + 1] = p.y + by; d[w + 2] = p.z - bx * sy + bz * cy; d[w + 3] = s.size[i] * scale;
      // +y onto dir, after a roll about y; then the bush's own turn
      const dx = s.dir[i * 3], dy = s.dir[i * 3 + 1], dz = s.dir[i * 3 + 2];
      let ax = dz, az = -dx, aw = 1 + dy;
      if (aw < 1e-4) { ax = 1; az = 0; aw = 0; }
      const al = Math.hypot(ax, az, aw); ax /= al; az /= al; aw /= al;
      const rs = Math.sin(s.roll[i] / 2), rc = Math.cos(s.roll[i] / 2);
      // align * roll, with align = (ax, 0, az, aw) and roll = (0, rs, 0, rc)
      const qx = ax * rc - az * rs, qy = aw * rs, qz = az * rc + ax * rs, qw = aw * rc;
      // yaw * q, with yaw = (0, ys, 0, yc)
      d[w + 4] = yc * qx + ys * qz; d[w + 5] = yc * qy + ys * qw; d[w + 6] = yc * qz - ys * qx; d[w + 7] = yc * qw - ys * qy;
      const nx = s.normal[i * 3], ny = s.normal[i * 3 + 1], nz = s.normal[i * 3 + 2];
      d[w + 8] = nx * cy + nz * sy; d[w + 9] = ny; d[w + 10] = -nx * sy + nz * cy; d[w + 11] = s.depth[i];
      d[w + 12] = p.x; d[w + 13] = p.y; d[w + 14] = p.z; d[w + 15] = H;
      d[w + 16] = s.kind[i]; d[w + 17] = s.tint[i * 2]; d[w + 18] = s.tint[i * 2 + 1]; d[w + 19] = Math.min(1.2, by / H);
      if (extra) d.set(extra(bi, i), w + 20);
    }
  });
  const g = new THREE.InstancedBufferGeometry();
  g.index = sprig.index;
  for (const name of Object.keys(sprig.attributes)) g.setAttribute(name, sprig.attributes[name]);
  const buffer = new THREE.InstancedInterleavedBuffer(d, stride, 1);
  ['iBase', 'iQuat', 'iCanopy', 'iBush', 'iTint', ...(extra ? ['iCell'] : [])].forEach((name, k) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, 4, k * 4)));
  g.instanceCount = total;
  return g;
}
