// Sand to sea island: the cape's pines and the maquis' shrubs as objects, near the camera.
// Where they stand, how tall and how wide, and their colour from above are the real place's (cape-trees.json,
// pipeline/island_sand_to_sea_cape.py ground): the trees are the 2024 survey's crowns over 3.5 m (Aleppo pines on the
// cape); the shrubs are the maquis' clumps as the 2024 orthophoto shows them, packed as circles into its cover (the
// survey's canopy misses most of the low maquis), each as tall as the survey sees it or, where it sees nothing, 0.45 of
// its width. The ground's own surface (cape-ground.ts) carries the same maquis from the orbit; these stand on it as the
// camera comes within a few hundred metres, rising out of it over the last quarter of that reach, so nothing pops.
// They lean in the record's wind at Formentor (6 April, 19:00: from 283 degrees, 18.9 mph, gusting 25.7).
// Geometry is drawn here (no third-party model): a shrub is a lumpy dome, a pine an irregular, open umbrella of three
// to four clumps on a leaning trunk.
import * as THREE from 'three/webgpu';
import {
  attribute, cameraPosition, float, hash, max, mix, normalWorld, normalize, positionLocal, positionWorld, sin, smoothstep,
  transformNormalToView, uniform, vec3,
} from 'three/tsl';
import { noiseTaps } from './sand';

export interface CapeTreesOptions {
  crowns: number[][];
  toWorld: (xs: number, zs: number) => [number, number];
  heightAt: (x: number, z: number) => number;
  noise: THREE.Texture;
  /** unit vector (world x, z) the wind blows toward, and its speed, m/s */
  windTo: [number, number];
  windMs: number;
  /** how far from the camera they stand (metres); beyond it the ground's surface carries them */
  reach?: number;
}

/** A lumpy dome of unit radius and height (base at y = 0): an icosphere's upper part, pushed in and out. */
function domeGeometry(seed: number) {
  const g = new THREE.IcosahedronGeometry(1, 1);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const lump = 1 + 0.16 * Math.sin(v.x * 5.1 + seed) * Math.cos(v.z * 4.3 - seed * 0.7) + 0.1 * Math.sin(v.y * 7.7 + v.x * 3.1 + seed * 2.3);
    v.multiplyScalar(lump);
    // the dome: the lower half flattened to the ground, the top a little flat
    const y = v.y < -0.15 ? -0.15 + (v.y + 0.15) * 0.15 : v.y;
    pos.setXYZ(i, v.x, (y + 0.17) / 1.17, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/** An Aleppo pine of unit height: a leaning trunk and an open crown of four clumps over its upper half. */
function pineGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  const trunk = new THREE.CylinderGeometry(0.016, 0.03, 0.72, 6, 1, true);
  trunk.translate(0, 0.36, 0);
  trunk.rotateZ(0.08);
  parts.push(trunk);
  const clumps: [number, number, number, number, number][] = [
    [0.02, 0.84, 0.0, 0.34, 0.16], [0.17, 0.74, 0.1, 0.24, 0.13], [-0.14, 0.7, -0.08, 0.22, 0.12], [0.05, 0.66, -0.17, 0.2, 0.11],
  ];
  for (const [x, y, z, r, h] of clumps) {
    const c = new THREE.IcosahedronGeometry(1, 1);
    const pos = c.getAttribute('position') as THREE.BufferAttribute;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const lump = 1 + 0.18 * Math.sin(v.x * 6.3 + x * 40) * Math.cos(v.z * 5.1 + z * 30);
      pos.setXYZ(i, x + v.x * r * lump, y + v.y * h * lump * (v.y < 0 ? 0.6 : 1), z + v.z * r * lump);
    }
    parts.push(c);
  }
  // one buffer: every part made non-indexed, so the trunk and the clumps share a draw
  const flat = parts.map((p) => (p.index ? p.toNonIndexed() : p));
  const n = flat.reduce((a, p) => a + p.getAttribute('position').count, 0);
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), K = new Float32Array(n);
  let o = 0;
  flat.forEach((p, k) => {
    p.computeVertexNormals();
    P.set(p.getAttribute('position').array as Float32Array, o * 3);
    N.set(p.getAttribute('normal').array as Float32Array, o * 3);
    K.fill(k === 0 ? 1 : 0, o, o + p.getAttribute('position').count);
    o += p.getAttribute('position').count;
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  g.setAttribute('bark', new THREE.BufferAttribute(K, 1));
  return g;
}

export function createCapeTrees(o: CapeTreesOptions) {
  const group = new THREE.Group();
  group.name = 'cape trees and maquis';
  const reach = o.reach ?? 650;
  const U = { time: uniform(0), reach: uniform(reach) };
  const noise = noiseTaps(o.noise);
  const [wx, wz] = o.windTo;

  /** The vertex: risen out of the ground with distance (`base` is the instance's foot, `size` its height), leaning in
   * the wind by the square of the height up it. Instancing has placed the vertex already. */
  const place = (stiff: number) => {
    const base = attribute('base', 'vec3'), size = attribute('size', 'float');
    const d = cameraPosition.sub(base).length();
    const k = smoothstep(U.reach, U.reach.mul(0.72), d);
    const up = positionLocal.y.sub(base.y).div(max(size, 0.3)).clamp(0, 1.2);
    const phase = hash(base.x.mul(0.37).add(base.z.mul(1.91))).mul(6.283);
    const gust = sin(U.time.mul(1.7).add(phase)).mul(0.6).add(sin(U.time.mul(0.63).add(phase.mul(1.7))).mul(0.4)).add(0.8);
    const lean = up.mul(up).mul(size).mul(gust).mul(o.windMs * 0.0016 / stiff);
    return base.add(positionLocal.sub(base).mul(k)).add(vec3(wx, 0, wz).mul(lean));
  };

  // the leaves: the crown's own colour from above, in clumps lit on their crowns and dark in their hollows and at
  // their foot; the colour from the orthophoto is the canopy's top as the flight saw it at noon, so the sides and the
  // foot go darker than it
  const leafMaterial = (pine: boolean) => {
    const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0 });
    const tint = attribute('tint', 'vec3');
    const base = attribute('base', 'vec3'), size = attribute('size', 'float');
    const p = positionWorld;
    const c1 = noise.solid(p, 0.45, 0.4, 0.13, 0.57), c2 = noise.solid(p, 1.3, 1.1, 0.71, 0.21);
    const up = p.y.sub(base.y).div(max(size, 0.3)).clamp(0, 1);
    const clump = c1.mul(0.6).add(c2.mul(0.4)).mul(0.5).add(0.5);
    const shade = mix(float(0.35), float(1.08), smoothstep(0.0, 0.8, up)).mul(mix(float(0.55), float(1.15), clump));
    m.colorNode = tint.mul(shade);
    // the clumps in the normal, so the light breaks on them
    const bump = vec3(c1.sub(c2), c2.mul(0.3), c2.sub(c1.mul(0.7))).mul(pine ? 0.55 : 0.45);
    m.normalNode = transformNormalToView(normalize(normalWorld.add(bump)));
    m.positionNode = place(pine ? 1.0 : 1.6);
    return m;
  };
  const shrubMat = leafMaterial(false);
  const pineMat = leafMaterial(true);
  // the pine's trunk: a grey-brown bark under the leaves' colour (one material, chosen by the vertex's `bark`)
  {
    const bark = attribute('bark', 'float');
    pineMat.colorNode = mix(pineMat.colorNode as any, vec3(0.085, 0.07, 0.055), bark);
  }

  // (chunks of about 120 m: the order the shapes are dealt in)
  const CH = 120;
  const chunks = new Map<string, { shrubs: number[][]; pines: number[][] }>();
  for (const c of o.crowns) {
    const [wxp, wzp] = o.toWorld(c[0], c[1]);
    const key = `${Math.floor(wxp / CH)},${Math.floor(wzp / CH)}`;
    const ch = chunks.get(key) ?? { shrubs: [], pines: [] };
    (c[4] === 1 ? ch.pines : ch.shrubs).push([wxp, wzp, ...c.slice(2)]);
    chunks.set(key, ch);
  }
  const shrubGeos = [0.3, 1.7, 3.1].map((s) => domeGeometry(s));
  const pineGeo = pineGeometry();
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), tp = new THREE.Vector3(), yAxis = new THREE.Vector3(0, 1, 0);
  const meshes: { mesh: THREE.InstancedMesh; centre: THREE.Vector3; radius: number }[] = [];
  const srgb = new THREE.Color();
  const build = (list: number[][], geo: THREE.BufferGeometry, mat: THREE.Material, pine: boolean) => {
    if (!list.length) return;
    const inst = new THREE.InstancedMesh(geo, mat, list.length);
    const base = new Float32Array(list.length * 3), size = new Float32Array(list.length), tint = new Float32Array(list.length * 3);
    const centre = new THREE.Vector3();
    list.forEach((c, i) => {
      const [x, z, h, r] = c;
      // the foot a little into the ground: the mesh is 2 m, the plant stands on the half-metre ground under it
      const y = o.heightAt(x, z) - (pine ? 0.4 : 0.25);
      const yaw = (Math.sin(x * 12.9898 + z * 78.233) * 43758.5453 % 1) * Math.PI * 2;
      q.setFromAxisAngle(yAxis, yaw);
      if (pine) sc.set(h, h, h);
      else sc.set(r, Math.max(0.4, h), r * (0.85 + 0.3 * Math.abs(Math.sin(x * 3.7 + z))));
      // a pine's crown is about as wide as the survey says; its model is 0.34 of its height in radius
      if (pine) sc.set(Math.max(h * 0.75, r / 0.34 * 0.8), h, Math.max(h * 0.75, r / 0.34 * 0.8));
      m4.compose(tp.set(x, y, z), q, sc);
      inst.setMatrixAt(i, m4);
      base.set([x, y, z], i * 3);
      size[i] = h;
      srgb.setRGB((c[5] ?? 40) / 255, (c[6] ?? 48) / 255, (c[7] ?? 34) / 255, THREE.SRGBColorSpace);
      // (the orthophoto's crown is its sunlit top through a midday haze; held within what a leaf can be)
      tint.set([Math.min(srgb.r, 0.09), Math.min(srgb.g, 0.105), Math.min(srgb.b, 0.07)], i * 3);
      centre.x += x; centre.y += y; centre.z += z;
    });
    centre.divideScalar(list.length);
    inst.geometry = geo.clone();
    inst.geometry.setAttribute('base', new THREE.InstancedBufferAttribute(base, 3));
    inst.geometry.setAttribute('size', new THREE.InstancedBufferAttribute(size, 1));
    inst.geometry.setAttribute('tint', new THREE.InstancedBufferAttribute(tint, 3));
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    inst.castShadow = true;
    inst.receiveShadow = true;
    inst.name = pine ? 'cape pines' : 'cape shrubs';
    group.add(inst);
    meshes.push({ mesh: inst, centre: inst.boundingSphere ? inst.boundingSphere.center.clone() : centre, radius: inst.boundingSphere?.radius ?? CH });
  };
  // One instanced mesh for each shape over the whole cape (four draws). It was one for each shape in each chunk, 93
  // meshes: each its own pipelines, 197 of them and 0.7 s of shader building at the reveal. Each plant still rises out
  // of the ground by its own distance (the vertex stage), so nothing beyond the reach is drawn bigger than a point.
  const byShape: number[][][] = shrubGeos.map(() => []);
  const pines: number[][] = [];
  let n = 0;
  for (const ch of chunks.values()) {
    // three dome shapes, dealt round each chunk's list so neighbours differ (as when each chunk had its own)
    ch.shrubs.forEach((c, i) => byShape[i % shrubGeos.length].push(c));
    pines.push(...ch.pines);
    n += ch.shrubs.length + ch.pines.length;
  }
  for (let s = 0; s < shrubGeos.length; s++) build(byShape[s], shrubGeos[s], shrubMat, false);
  build(pines, pineGeo, pineMat, true);
  shrubGeos.forEach((g) => g.dispose());
  pineGeo.dispose();

  /** Draw them only while the reach takes in some of them (each frame, before the draw). */
  const update = (camera: THREE.Camera, t: number) => {
    U.time.value = t;
    for (const m of meshes) m.mesh.visible = camera.position.distanceTo(m.centre) < U.reach.value + m.radius;
  };
  return Object.assign(group, { update, uniforms: U, count: n });
}
