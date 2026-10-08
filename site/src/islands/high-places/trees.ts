// The forest near the camera: one tree for every crown the laser survey shows (pipeline/island_high_places.py
// finds the tops of the surface model over the terrain model), at its surveyed height. Spruce and beech in April:
// which crown is which is drawn. Two instanced shapes; the colours are his, from the stack's hillside.
import * as THREE from 'three/webgpu';
import { attribute, float, mix, mx_noise_float, normalWorld, positionLocal, positionWorld, smoothstep } from 'three/tsl';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { BASE, type Cut } from './cut';
import { HIS, type Env } from './light';

const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** One geometry with shared vertices, so its normals are a round surface's and not a facet's. */
function smooth(parts: THREE.BufferGeometry[]) {
  const bare = parts.map((g) => {
    const n = g.toNonIndexed();
    n.deleteAttribute('uv');
    n.deleteAttribute('normal');
    return n;
  });
  const g = mergeVertices(mergeGeometries(bare)!, 1e-4);
  g.computeVertexNormals();
  return g;
}

/** A spruce, one unit tall, one unit at its widest: tiers of drooping boughs. */
function spruce() {
  const pts = [
    [0.0, 0.07], [0.92, 0.1], [1.0, 0.13], [0.5, 0.33], [0.74, 0.36], [0.3, 0.57], [0.5, 0.6], [0.14, 0.8], [0.26, 0.82], [0.0, 1.0],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const crown = new THREE.LatheGeometry(pts, 9);
  const trunk = new THREE.CylinderGeometry(0.05, 0.07, 0.12, 5, 1, true).translate(0, 0.06, 0);
  return smooth([crown, trunk]);
}

/** A beech, one unit tall, one unit at its widest: a domed crown in lobes on a short trunk. */
function beech(detail: number) {
  const crown = new THREE.IcosahedronGeometry(1, detail);
  const p = crown.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const lobe = 1 + 0.16 * Math.sin(3.3 * v.x + 1.7 * v.y) * Math.sin(2.9 * v.z + 0.9 * v.x) + 0.1 * Math.sin(6.1 * v.y + 2.3 * v.z + 4.0 * v.x);
    // wide below the middle, drawn in at the foot
    const girth = lobe * (v.y < 0 ? 1 - 0.38 * v.y * v.y : 1);
    p.setXYZ(i, v.x * girth, 0.64 + v.y * 0.36 * lobe, v.z * girth);
  }
  const trunk = new THREE.CylinderGeometry(0.05, 0.08, 0.34, 5, 1, true).translate(0, 0.17, 0);
  return smooth([crown, trunk]);
}

export async function createTrees(cut: Cut, env: Env): Promise<{ object: THREE.Object3D; count: number } | null> {
  const res = await fetch(`${BASE}/trees.bin`);
  if (!res.ok) return null;
  const t = new Float32Array(await res.arrayBuffer());
  const n = t.length / 7;
  const pick: number[][] = [[], []];
  for (let i = 0; i < n; i++) {
    const [x, z] = cut.fromMap(t[i * 7], t[i * 7 + 1]);
    if (Math.abs(x) > cut.W / 2 - 1 || Math.abs(z) > cut.D / 2 - 1) continue;
    pick[t[i * 7 + 5] > 0.5 ? 1 : 0].push(i);
  }
  if (pick[0].length + pick[1].length === 0) return null;
  const group = new THREE.Group();
  group.name = 'trees';
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  const leafA = new THREE.Color(HIS.litLeafDeep), leafB = new THREE.Color(HIS.litLeaf), leafC = new THREE.Color(0x6f9a2c);
  const nA = new THREE.Color(HIS.conifer), nB = new THREE.Color(0x2f6a48);
  const c = new THREE.Color();
  // the wider cut holds four times the trees at a third of the size on screen
  [spruce(), beech(cut.name === 'town' ? 3 : 2)].forEach((geo, kind) => {
    const ids = pick[kind];
    if (!ids.length) return;
    const tint = new Float32Array(ids.length * 3);
    const mat = new THREE.MeshBasicNodeMaterial();
    const hgt = positionLocal.y; // 0 at the foot, 1 at the top of the unit tree
    const inside = mix(float(0.42), float(1.0), smoothstep(0.1, 0.95, hgt));
    // leaves in clumps: lighter where a clump faces out, darker in the pockets between
    const clump = mx_noise_float(positionWorld.mul(kind === 1 ? 0.75 : 1.3)).mul(0.5).add(0.5);
    const albedo = attribute('tint', 'vec3').mul(mix(0.66, 1.12, clump));
    mat.colorNode = env.shade(albedo, normalWorld, inside).mul(mix(0.6, 1.0, inside));
    const mesh = new THREE.InstancedMesh(geo, mat, ids.length);
    ids.forEach((i, k) => {
      const [x, z] = cut.fromMap(t[i * 7], t[i * 7 + 1]);
      const h = t[i * 7 + 3], r = t[i * 7 + 4], s = t[i * 7 + 6];
      q.setFromAxisAngle(up, s * Math.PI * 2);
      m.compose(new THREE.Vector3(x, cut.heightAt(x, z) - 0.3, z), q, new THREE.Vector3(r, h * (0.96 + 0.1 * hash(i)), r));
      mesh.setMatrixAt(k, m);
      const u = hash(i * 3 + 1);
      if (kind === 1) c.copy(leafA).lerp(leafB, u).lerp(leafC, hash(i * 5 + 2) > 0.72 ? 0.7 : 0).multiplyScalar(0.6);
      else c.copy(nA).lerp(nB, u).multiplyScalar(1.15);
      tint[k * 3] = c.r; tint[k * 3 + 1] = c.g; tint[k * 3 + 2] = c.b;
    });
    geo.setAttribute('tint', new THREE.InstancedBufferAttribute(tint, 3));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false;
    group.add(mesh);
  });
  return { object: group, count: pick[0].length + pick[1].length };
}
