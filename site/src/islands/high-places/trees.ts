// The forest near the camera: one tree for every crown the laser survey shows (pipeline/island_high_places.py
// finds the tops of the surface model over the terrain model), at its surveyed height. Spruce and beech in April:
// which crown is which is drawn. Two instanced shapes; the colours are his, from the stack's hillside.
import * as THREE from 'three/webgpu';
import { attribute, float, mix, normalWorld, positionLocal, positionWorld, smoothstep } from 'three/tsl';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { BASE, type Cut } from './cut';
import { HIS, type Env } from './light';

const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** Parts merged, each keeping its own normals; `round` (per vertex, 0..1) says how far out in the crown it is. */
function merged(parts: { g: THREE.BufferGeometry; round?: (p: THREE.Vector3) => number }[]) {
  const out = parts.map(({ g, round }) => {
    const n = mergeVertices(strip(g), 1e-4);
    n.computeVertexNormals();
    const p = n.attributes.position as THREE.BufferAttribute;
    const r = new Float32Array(p.count);
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) r[i] = round ? round(v.fromBufferAttribute(p, i)) : 0.5;
    n.setAttribute('out', new THREE.BufferAttribute(r, 1));
    return n.toNonIndexed();
  });
  return mergeGeometries(out)!;
}
function strip(g: THREE.BufferGeometry) {
  const n = g.index ? g.toNonIndexed() : g.clone();
  n.deleteAttribute('uv');
  n.deleteAttribute('normal');
  return n;
}

/** A spruce, one unit tall, one unit at its widest: seven whorls of boughs, each drooping, each ragged at its rim. */
function spruce(tiers = 7, seg = 11, trunk = true) {
  const parts: { g: THREE.BufferGeometry; round?: (p: THREE.Vector3) => number }[] = [];
  for (let k = 0; k < tiers; k++) {
    const t = k / (tiers - 1);
    const y0 = 0.1 + 0.74 * t, r0 = 1.0 - 0.8 * t, hgt = 0.3 - 0.1 * t;
    const g = new THREE.ConeGeometry(r0, hgt * (7 / tiers), seg, tiers > 4 ? 2 : 1, true);
    const p = g.attributes.position as THREE.BufferAttribute;
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const a = Math.atan2(v.z, v.x);
      const rim = v.y < -hgt * 0.2 ? 1 : 0;
      const rag = 1 + rim * 0.22 * Math.sin(a * 5.5 + k * 1.9) * Math.sin(a * 2 + k);
      p.setXYZ(i, v.x * rag, v.y + hgt / 2 + y0 - rim * 0.03 * (1 + Math.sin(a * 7 + k)), v.z * rag);
    }
    g.rotateY(k * 0.7);
    parts.push({ g, round: (q) => Math.min(1, Math.hypot(q.x, q.z) / Math.max(0.05, r0)) });
  }
  if (trunk) parts.push({ g: new THREE.CylinderGeometry(0.035, 0.06, 0.2, 5, 1, true).translate(0, 0.1, 0), round: () => 0.2 });
  return merged(parts);
}

/** A beech, one unit tall, one unit at its widest: a crown of many lobes, as leaves mass on the ends of boughs. */
function beech(lobes = 9, fine = 1, trunk = true) {
  const parts: { g: THREE.BufferGeometry; round?: (p: THREE.Vector3) => number }[] = [];
  const centre = new THREE.Vector3(0, 0.63, 0);
  for (let k = 0; k < lobes; k++) {
    // lobes on a rough sphere about the crown's centre, fewer below; the first sits in the middle
    const u = k === 0 ? 0 : 0.62 + 0.3 * hash(k * 7.1);
    const th = k * 2.399963, ph = Math.acos(1 - 1.5 * ((k + 0.5) / lobes));
    const dir = new THREE.Vector3(Math.sin(ph) * Math.cos(th), Math.cos(ph) * 0.9, Math.sin(ph) * Math.sin(th));
    const c = lobes === 1 ? centre.clone() : centre.clone().add(new THREE.Vector3(dir.x * 0.62 * u, dir.y * 0.3 * u, dir.z * 0.62 * u));
    const r = lobes === 1 ? 1.0 : k === 0 ? 0.62 : 0.3 + 0.16 * hash(k * 3.3 + 1);
    const g = new THREE.IcosahedronGeometry(r, fine);
    const p = g.attributes.position as THREE.BufferAttribute;
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const lump = 1 + 0.14 * Math.sin(9 * v.x + k) * Math.sin(8 * v.z + 2 * k) + 0.08 * Math.sin(13 * v.y + k);
      // the plain tree is one dome, its crown from a third of the way up to the top
      p.setXYZ(i, c.x + v.x * lump, c.y + v.y * (lobes === 1 ? 0.36 : 0.74) * lump, c.z + v.z * lump);
    }
    parts.push({ g, round: (q) => Math.min(1, Math.hypot(q.x, (q.y - centre.y) / 0.6, q.z) / 0.95) });
  }
  if (trunk) parts.push({ g: new THREE.CylinderGeometry(0.04, 0.075, 0.36, 5, 1, true).translate(0, 0.18, 0), round: () => 0.15 });
  return merged(parts);
}

export async function createTrees(cut: Cut, env: Env): Promise<{ object: THREE.Object3D; count: number } | null> {
  const res = await fetch(`${BASE}/trees.bin`);
  if (!res.ok) return null;
  const t = new Float32Array(await res.arrayBuffer());
  const n = t.length / 7;
  // Six sets: spruce and beech, each in full round the town (where a visitor comes close), rounded on the slopes
  // the tripod looks at, and plain beyond (twenty triangles: a hundred thousand full trees were seventy million).
  const NEAR_M = 400, MID_M = 1700;
  const pick: number[][] = [[], [], [], [], [], []];
  for (let i = 0; i < n; i++) {
    const e = t[i * 7], nn = t[i * 7 + 1];
    const [x, z] = cut.fromMap(e, nn);
    if (Math.abs(x) > cut.W / 2 - 1 || Math.abs(z) > cut.D / 2 - 1) continue;
    const d = Math.hypot(e - 0, nn + 60);
    const ring = d < NEAR_M ? 0 : d < MID_M ? 2 : 4;
    pick[ring + (t[i * 7 + 5] > 0.5 ? 1 : 0)].push(i);
  }
  if (pick.every((p) => !p.length)) return null;
  const group = new THREE.Group();
  group.name = 'trees';
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  const leafA = new THREE.Color(HIS.litLeafDeep), leafB = new THREE.Color(HIS.litLeaf), leafC = new THREE.Color(0x6f9a2c);
  const nA = new THREE.Color(HIS.conifer), nB = new THREE.Color(0x2f6a48);
  const c = new THREE.Color();
  [spruce(6, 9), beech(7, 1), spruce(4, 7, false), beech(1, 1, false), spruce(2, 5, false), beech(1, 0, false)].forEach((geo, set) => {
    const kind = set % 2;
    const ids = pick[set];
    if (!ids.length) return;
    const tint = new Float32Array(ids.length * 3);
    const centre = new Float32Array(ids.length * 3);
    const mat = new THREE.MeshBasicNodeMaterial();
    const hgt = positionLocal.y; // 0 at the foot, 1 at the top of the unit tree
    const inside = mix(float(0.42), float(1.0), smoothstep(0.1, 0.95, hgt));
    // foliage: the crown's lobes carry the shape; across them leaves break the light finely, deep in the crown
    // is dark, and the whole takes the sun as one rounded mass (a lobe's own facing is only half of its normal)
    const outer = attribute('out', 'float');
    const f = kind === 1 ? 1.0 : 1.6;
    const at = positionWorld.xz.add(positionWorld.y.mul(0.71));
    const leafN = env.n(at.mul(f * 3.2));
    const fleck = leafN.r;
    const mass = env.n(at.mul(f * 0.7)).g;
    const albedo = attribute('tint', 'vec3').mul(mix(0.74, 1.16, fleck)).mul(mix(0.82, 1.08, mass));
    const whole = positionWorld.sub(attribute('centre', 'vec3')).normalize();
    const turn = leafN.gba.sub(0.5).mul(0.56);
    const n = mix(normalWorld, whole, set < 2 ? 0.5 : 0.8).add(turn.mul(set < 2 ? 1 : 0.5)).normalize();
    const deep = mix(float(0.36), float(1.0), smoothstep(0.35, 0.95, outer));
    mat.colorNode = env.shade(albedo, n, inside.mul(deep)).mul(mix(0.55, 1.0, inside.mul(deep)));
    const mesh = new THREE.InstancedMesh(geo, mat, ids.length);
    ids.forEach((i, k) => {
      const [x, z] = cut.fromMap(t[i * 7], t[i * 7 + 1]);
      const h = t[i * 7 + 3], r = t[i * 7 + 4], s = t[i * 7 + 6];
      q.setFromAxisAngle(up, s * Math.PI * 2);
      const gy = cut.heightAt(x, z) - 0.3, hh = h * (0.96 + 0.1 * hash(i));
      m.compose(new THREE.Vector3(x, gy, z), q, new THREE.Vector3(r, hh, r));
      mesh.setMatrixAt(k, m);
      centre[k * 3] = x; centre[k * 3 + 1] = gy + hh * (kind === 1 ? 0.6 : 0.4); centre[k * 3 + 2] = z;
      const u = hash(i * 3 + 1);
      if (kind === 1) c.copy(leafA).lerp(leafB, u).lerp(leafC, hash(i * 5 + 2) > 0.72 ? 0.7 : 0).multiplyScalar(0.6);
      else c.copy(nA).lerp(nB, u).multiplyScalar(1.15);
      tint[k * 3] = c.r; tint[k * 3 + 1] = c.g; tint[k * 3 + 2] = c.b;
    });
    geo.setAttribute('tint', new THREE.InstancedBufferAttribute(tint, 3));
    geo.setAttribute('centre', new THREE.InstancedBufferAttribute(centre, 3));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false;
    group.add(mesh);
  });
  return { object: group, count: pick.reduce((a, p) => a + p.length, 0) };
}
