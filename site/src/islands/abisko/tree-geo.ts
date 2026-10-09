// Grown numbers (tree-grow.ts) into geometry: swept, tapered, lumpy tubes with the bark's own coordinates;
// the snow that lies along a limb's back; the needle shoot that is instanced into tufts; and the instancing.
import * as THREE from 'three/webgpu';
import type { Twig } from './tree-birch';
import type { Tube, Tuft } from './tree-grow';

const TAU = Math.PI * 2;

/** How a tube's section departs from a circle, by kind: flutes and swellings on the trunk, grooves on dead wood. */
function lump(kind: number, th: number, s: number, f: number[]): number {
  if (kind === 0) return 1 + 0.075 * Math.sin(2 * th + 0.7 * s + f[0]) + 0.05 * Math.sin(3 * th - 1.3 * s + f[1]) + 0.035 * Math.sin(5 * th + 2.1 * s + f[2]) + 0.03 * Math.sin(7.3 * s + f[3]) * Math.sin(th + f[0]);
  // dead wood: grooves, and knots that swell one side of the limb
  if (kind === 2) return 1 + 0.08 * Math.sin(3 * th + 1.6 * s + f[0]) + 0.05 * Math.sin(5 * th - 2.2 * s + f[1]) + 0.05 * Math.sin(17 * s + f[2]) * Math.sin(2 * th + f[3]) + 0.2 * Math.max(0, Math.sin(5.3 * s + f[1])) ** 4 * (0.55 + 0.45 * Math.sin(th + f[2]));
  if (kind === 1) return 1 + 0.05 * Math.sin(2 * th + 1.1 * s + f[0]) + 0.04 * Math.sin(4 * th - 0.9 * s + f[1]);
  return 1;
}
/** a tube's end is closed with a fan unless it is too thin for the hole to be seen */
export const capped = (t: Tube) => t.p[t.p.length - 1] > 0.006;
/** radians of spiral grain per metre */
export const TWIST = [0.55, 0.8, 1.5, 0, 0];

/**
 * Tubes as one indexed geometry. Attributes: position, normal; `aBark` the point in the limb's own cylinder
 * (x, y across in metres with the spiral grain wound in, z metres along), `aAxis` the limb's direction,
 * `aSway` how much of the wind's stir the vertex takes.
 */
export function tubeGeometry(tubes: Tube[]): THREE.BufferGeometry {
  let nv = 0;
  let ni = 0;
  for (const t of tubes) {
    const n = t.p.length / 4;
    nv += n * t.radial + 1;
    ni += (n - 1) * t.radial * 6 + (capped(t) ? t.radial * 3 : 0);
  }
  const pos = new Float32Array(nv * 3);
  const nor = new Float32Array(nv * 3);
  const bark = new Float32Array(nv * 3);
  const axis = new Float32Array(nv * 3);
  const sway = new Float32Array(nv);
  const idx = new Uint32Array(ni);
  let v = 0;
  let k = 0;
  const T = new THREE.Vector3(), U = new THREE.Vector3(), V = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  tubes.forEach((t, ti) => {
    const p = t.p;
    const n = p.length / 4;
    const m = t.radial;
    const base = v;
    const f = [ti * 1.31, ti * 2.17 + 1, ti * 0.73 + 2, ti * 3.1 + 3];
    const off = (ti * 7.31) % 50;
    let s = 0;
    for (let i = 0; i < n; i++) {
      const i0 = Math.max(0, i - 1), i1 = Math.min(n - 1, i + 1);
      T.set(p[i1 * 4] - p[i0 * 4], p[i1 * 4 + 1] - p[i0 * 4 + 1], p[i1 * 4 + 2] - p[i0 * 4 + 2]).normalize();
      if (i === 0) {
        U.set(Math.abs(T.y) < 0.9 ? 0 : 1, Math.abs(T.y) < 0.9 ? 1 : 0, 0);
      } else {
        s += Math.hypot(p[i * 4] - p[i * 4 - 4], p[i * 4 + 1] - p[i * 4 - 3], p[i * 4 + 2] - p[i * 4 - 2]);
      }
      U.addScaledVector(T, -U.dot(T)).normalize();
      V.crossVectors(T, U);
      const r = p[i * 4 + 3];
      const w = t.sway[0] + (t.sway[1] - t.sway[0]) * (i / (n - 1));
      for (let j = 0; j < m; j++) {
        const th = (j / m) * TAU;
        const rr = r * lump(t.kind, th, s, f);
        const cx = Math.cos(th), sx = Math.sin(th);
        pos[v * 3] = p[i * 4] + (U.x * cx + V.x * sx) * rr;
        pos[v * 3 + 1] = p[i * 4 + 1] + (U.y * cx + V.y * sx) * rr;
        pos[v * 3 + 2] = p[i * 4 + 2] + (U.z * cx + V.z * sx) * rr;
        const tw = th + TWIST[t.kind] * s + f[0];
        bark[v * 3] = Math.cos(tw) * rr;
        bark[v * 3 + 1] = Math.sin(tw) * rr;
        bark[v * 3 + 2] = s + off;
        axis[v * 3] = T.x; axis[v * 3 + 1] = T.y; axis[v * 3 + 2] = T.z;
        sway[v] = w;
        v++;
      }
    }
    // the tip, closed
    const e = (n - 1) * 4;
    pos[v * 3] = p[e] + T.x * p[e + 3] * 0.7;
    pos[v * 3 + 1] = p[e + 1] + T.y * p[e + 3] * 0.7;
    pos[v * 3 + 2] = p[e + 2] + T.z * p[e + 3] * 0.7;
    bark[v * 3 + 2] = s + off;
    axis[v * 3] = T.x; axis[v * 3 + 1] = T.y; axis[v * 3 + 2] = T.z;
    nor[v * 3] = T.x; nor[v * 3 + 1] = T.y; nor[v * 3 + 2] = T.z;
    sway[v] = t.sway[1];
    const tip = v++;
    // normals from the surface itself, so the lumps are lit
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < m; j++) {
        const at = (ii: number, jj: number, o: THREE.Vector3) => { const q = (base + Math.min(n - 1, Math.max(0, ii)) * m + ((jj + m) % m)) * 3; return o.set(pos[q], pos[q + 1], pos[q + 2]); };
        at(i, j + 1, a).sub(at(i, j - 1, b));
        at(i + 1, j, c).sub(at(i - 1, j, b));
        a.cross(c).normalize();
        const q = (base + i * m + j) * 3;
        nor[q] = a.x; nor[q + 1] = a.y; nor[q + 2] = a.z;
      }
    }
    for (let i = 0; i < n - 1; i++) {
      for (let j = 0; j < m; j++) {
        const q0 = base + i * m + j, q1 = base + i * m + ((j + 1) % m), q2 = q0 + m, q3 = q1 + m;
        idx[k++] = q0; idx[k++] = q1; idx[k++] = q2;
        idx[k++] = q1; idx[k++] = q3; idx[k++] = q2;
      }
    }
    if (capped(t)) for (let j = 0; j < m; j++) {
      idx[k++] = base + (n - 1) * m + j; idx[k++] = base + (n - 1) * m + ((j + 1) % m); idx[k++] = tip;
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('aBark', new THREE.BufferAttribute(bark, 3));
  g.setAttribute('aAxis', new THREE.BufferAttribute(axis, 3));
  g.setAttribute('aSway', new THREE.BufferAttribute(sway, 1));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

/**
 * Snow along the backs of the tubes flagged for it: a shell that hugs the top of the limb where it runs near
 * level, thick in patches, its rim and its ends tucked into the wood.
 */
export function snowGeometry(tubes: Tube[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  const sw: number[] = [];
  const T = new THREE.Vector3(), up = new THREE.Vector3(), sd = new THREE.Vector3();
  const ACROSS = 7;
  tubes.forEach((t, ti) => {
    if (!t.snow) return;
    const p = t.p;
    const n = p.length / 4;
    // how thick the snow lies at each ring: only where the limb runs near level, and in patches
    const th: number[] = [];
    const rings: { T: THREE.Vector3; s: number }[] = [];
    let s = 0;
    for (let i = 0; i < n; i++) {
      const i0 = Math.max(0, i - 1), i1 = Math.min(n - 1, i + 1);
      T.set(p[i1 * 4] - p[i0 * 4], p[i1 * 4 + 1] - p[i0 * 4 + 1], p[i1 * 4 + 2] - p[i0 * 4 + 2]).normalize();
      if (i > 0) s += Math.hypot(p[i * 4] - p[i * 4 - 4], p[i * 4 + 1] - p[i * 4 - 3], p[i * 4 + 2] - p[i * 4 - 2]);
      const r = p[i * 4 + 3];
      const level = 1 - Math.min(1, Math.abs(T.y) / 0.62);
      const patch = Math.max(0, Math.sin(s * 5.1 + ti * 1.7) * 0.6 + Math.sin(s * 13.7 + ti) * 0.3 + 0.5 * level - 0.05);
      const v = level > 0 && r > 0.02 ? Math.min(0.028, r * 0.34) * Math.min(1, patch * 1.6) * level : 0;
      th.push(v > 0.005 ? v : 0);
      rings.push({ T: T.clone(), s });
    }
    let run = -1;
    for (let i = 0; i < n; i++) {
      const on = th[i] > 0;
      if (!on && !(th[i - 1] > 0) && !(th[i + 1] > 0)) { run = -1; continue; }
      T.copy(rings[i].T);
      const r = p[i * 4 + 3];
      up.set(0, 1, 0).addScaledVector(T, -T.y).normalize();
      sd.crossVectors(T, up);
      const base = pos.length / 3;
      for (let j = 0; j < ACROSS; j++) {
        const a = ((j / (ACROSS - 1)) * 2 - 1) * 1.2;
        // the shell's rim, and its ends along the limb, are tucked inside the wood
        const inside = !on || j === 0 || j === ACROSS - 1;
        const rr = inside ? r * 0.8 : r * 1.11 + th[i] * Math.pow(Math.max(0, Math.cos(a * 1.25)), 0.7);
        pos.push(p[i * 4] + (up.x * Math.cos(a) + sd.x * Math.sin(a)) * rr, p[i * 4 + 1] + (up.y * Math.cos(a) + sd.y * Math.sin(a)) * rr, p[i * 4 + 2] + (up.z * Math.cos(a) + sd.z * Math.sin(a)) * rr);
        sw.push(t.sway[0] + (t.sway[1] - t.sway[0]) * (i / (n - 1)));
      }
      if (run >= 0) for (let j = 0; j < ACROSS - 1; j++) { const q = run + j, q2 = base + j; idx.push(q, q + 1, q2, q + 1, q2 + 1, q2); }
      run = base;
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aSway', new THREE.Float32BufferAttribute(sw, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * Fine twigs as ribbons: two vertices at every point of a twig's line, both on the line itself. The look
 * (tree-look.ts) sets them apart across the view, by the twig's breadth or a pixel, whichever is more.
 * Attributes: position, normal (up), `aAxis` the twig's direction, `aRib` which side (-1 or 1) and the
 * radius, `aSway` how much of the wind's stir the point takes.
 */
export function ribbonGeometry(twigs: Twig[]): THREE.BufferGeometry {
  let nv = 0;
  let ni = 0;
  for (const t of twigs) { const n = t.p.length / 4; nv += n * 2; ni += (n - 1) * 6; }
  const pos = new Float32Array(nv * 3);
  const nor = new Float32Array(nv * 3);
  const axis = new Float32Array(nv * 3);
  const rib = new Float32Array(nv * 2);
  const sway = new Float32Array(nv);
  const idx = new Uint32Array(ni);
  let v = 0;
  let k = 0;
  for (const t of twigs) {
    const p = t.p;
    const n = p.length / 4;
    for (let i = 0; i < n; i++) {
      const i0 = Math.max(0, i - 1), i1 = Math.min(n - 1, i + 1);
      let ax = p[i1 * 4] - p[i0 * 4], ay = p[i1 * 4 + 1] - p[i0 * 4 + 1], az = p[i1 * 4 + 2] - p[i0 * 4 + 2];
      const l = Math.hypot(ax, ay, az) || 1;
      ax /= l; ay /= l; az /= l;
      const w = t.sway[0] + (t.sway[1] - t.sway[0]) * (i / (n - 1));
      for (let sd = -1; sd <= 1; sd += 2) {
        pos[v * 3] = p[i * 4]; pos[v * 3 + 1] = p[i * 4 + 1]; pos[v * 3 + 2] = p[i * 4 + 2];
        nor[v * 3 + 1] = 1;
        axis[v * 3] = ax; axis[v * 3 + 1] = ay; axis[v * 3 + 2] = az;
        rib[v * 2] = sd; rib[v * 2 + 1] = p[i * 4 + 3];
        sway[v] = w;
        v++;
      }
      if (i < n - 1) { const q = v - 2; idx[k++] = q; idx[k++] = q + 1; idx[k++] = q + 2; idx[k++] = q + 1; idx[k++] = q + 3; idx[k++] = q + 2; }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('aAxis', new THREE.BufferAttribute(axis, 3));
  g.setAttribute('aRib', new THREE.BufferAttribute(rib, 2));
  g.setAttribute('aSway', new THREE.BufferAttribute(sway, 1));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

/**
 * One needle shoot, base at the origin, pointing along +y, one unit long: two cards crossed about its axis
 * and one across it (what a shoot shows end on). uv picks cells of the needle atlas (tree-look.ts):
 * `aCard` is the card's own cell, 0 or 2 for the side views, 6 for the end view.
 */
export function shootGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const card: number[] = [];
  const idx: number[] = [];
  const W = 0.36;
  for (let q = 0; q < 2; q++) {
    const a = (q / 2) * Math.PI + 0.3;
    const cx = Math.cos(a) * W, cz = Math.sin(a) * W;
    const b = pos.length / 3;
    pos.push(-cx, -0.04, -cz, cx, -0.04, cz, cx, 1.02, cz, -cx, 1.02, -cz);
    uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    card.push(q * 2, q * 2, q * 2, q * 2);
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const b = pos.length / 3;
  const E = 0.4;
  pos.push(-E, 0.5, -E, E, 0.5, -E, E, 0.5, E, -E, 0.5, E);
  uv.push(0, 0, 1, 0, 1, 1, 0, 1);
  card.push(6, 6, 6, 6);
  idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aCard', new THREE.Float32BufferAttribute(card, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * Tufts as instances of the shoot. Per instance: the matrix; `aBase` its foot and the wind's stir on it;
 * `aPuff` the normal it is lit by and how open it is to the sky; `aSeed` a random, the lamp's reach, the snow
 * lying in it, a random; `aDir` the shoot's axis.
 * `place` moves every tuft (a scrub pine's place on the slab).
 */
export function tuftMesh(shoot: THREE.BufferGeometry, material: THREE.Material, sets: { tufts: Tuft[]; at?: THREE.Matrix4 }[]): THREE.InstancedMesh {
  const count = sets.reduce((n, s) => n + s.tufts.length, 0);
  const g = shoot.clone();
  // one interleaved buffer for everything per instance (WebGPU allows eight vertex buffers a draw)
  const S = 16;
  const pack = new Float32Array(count * S);
  const mesh = new THREE.InstancedMesh(g, material, count);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), y = new THREE.Vector3(0, 1, 0), d = new THREE.Vector3(), p = new THREE.Vector3(), s = new THREE.Vector3(), roll = new THREE.Quaternion(), n = new THREE.Vector3();
  const nm = new THREE.Matrix3();
  let i = 0;
  let h = 1234567;
  const rnd = () => { h = (Math.imul(h, 1664525) + 1013904223) >>> 0; return h / 4294967296; };
  for (const set of sets) {
    if (set.at) nm.getNormalMatrix(set.at);
    for (const t of set.tufts) {
      d.set(t.dir[0], t.dir[1], t.dir[2]);
      p.set(t.p[0], t.p[1], t.p[2]);
      n.set(t.n[0], t.n[1], t.n[2]);
      if (set.at) { p.applyMatrix4(set.at); d.transformDirection(set.at); n.applyMatrix3(nm).normalize(); }
      q.setFromUnitVectors(y, d);
      roll.setFromAxisAngle(y, rnd() * TAU);
      q.multiply(roll);
      const len = t.len * (set.at ? set.at.getMaxScaleOnAxis() : 1);
      m.compose(p, q, s.set(len, len, len));
      mesh.setMatrixAt(i, m);
      pack.set([p.x, p.y, p.z, t.sway, n.x, n.y, n.z, t.sky, rnd(), t.lamp, t.snow ?? 0, rnd(), d.x, d.y, d.z, 0], i * S);
      i++;
    }
  }
  const ib = new THREE.InstancedInterleavedBuffer(pack, S);
  g.setAttribute('aBase', new THREE.InterleavedBufferAttribute(ib, 4, 0));
  g.setAttribute('aPuff', new THREE.InterleavedBufferAttribute(ib, 4, 4));
  g.setAttribute('aSeed', new THREE.InterleavedBufferAttribute(ib, 4, 8));
  g.setAttribute('aDir', new THREE.InterleavedBufferAttribute(ib, 3, 12));
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  mesh.computeBoundingBox();
  return mesh;
}
