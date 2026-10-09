// What stands round the lone pine in the cover photograph, at true scale, and where the photograph has it: an
// open snow field with a few dead twigs in it; bare mountain birch at the field's far edge, in a few clumps and
// a thin broken line; the stand of small dark Scots pines along the back right, each where the photograph has
// it; and the fallen branch of the photograph's lower right corner. Where each thing stands is tree-stand.ts; every plant is grown by
// itself (no two alike) and all of it is baked into a few meshes. Seeded: the same slab every time.
import * as THREE from 'three/webgpu';
import type { Env } from './env';
import type { Terrain } from './terrain';
import { growBirch, type Twig } from './tree-birch';
import { ribbonGeometry, shootGeometry, snowGeometry, tubeGeometry, tuftMesh } from './tree-geo';
import { growFallen, growSprig, type Tube, type Tuft } from './tree-grow';
import { createLooks } from './tree-look';
import { growScots } from './tree-scots';
import { layOut } from './tree-stand';

export interface Scrub {
  object: THREE.Object3D;
  update(dt: number, t: number): void;
}

export function createScrub(terrain: Terrain, env: Env): Scrub {
  const object = new THREE.Group();
  object.name = 'abisko-scrub';
  const looks = createLooks(env, { lamp: false });
  const thin = env.tier >= 3 ? 0.5 : 1;
  const half = terrain.size / 2;
  const stand = layOut(terrain, thin);
  // the wind blows one way across the cut (def.ts gives env.uWind the same bearing after the island is built)
  const wl = THREE.MathUtils.degToRad(terrain.doc.wind_local_deg);
  const wind: [number, number] = [Math.cos(wl), Math.sin(wl)];

  const place = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), pos = new THREE.Vector3(), scl = new THREE.Vector3(), v = new THREE.Vector3();
  const matrixAt = (x: number, z: number, turn: number, s: number) => place.compose(pos.set(x, terrain.heightAt(x, z), z), q.setFromAxisAngle(up, turn), scl.set(s, s, s)).clone();
  /** lines with a radius (tubes, twigs) carried to their place on the slab */
  const turned = <T extends { p: number[] }>(lines: T[], m: THREE.Matrix4): T[] => {
    const s = m.getMaxScaleOnAxis();
    return lines.map((t) => {
      const p = t.p.slice();
      for (let i = 0; i < p.length; i += 4) { v.set(p[i], p[i + 1], p[i + 2]).applyMatrix4(m); p[i] = v.x; p[i + 1] = v.y; p[i + 2] = v.z; p[i + 3] *= s; }
      return { ...t, p };
    });
  };

  /** Where a plant grown at the origin stands: at (x, z), or as near it as keeps every part of it inside the slab's faces. */
  const inside = (x: number, z: number, turn: number, points: number[][], stride: number, margin: number): THREE.Matrix4 => {
    const c = Math.cos(turn), s = Math.sin(turn);
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const p of points) for (let i = 0; i < p.length; i += stride) {
      const px = p[i] * c + p[i + 2] * s, pz = p[i + 2] * c - p[i] * s;
      x0 = Math.min(x0, px); x1 = Math.max(x1, px); z0 = Math.min(z0, pz); z1 = Math.max(z1, pz);
    }
    const edge = half - margin;
    return matrixAt(x + Math.min(0, edge - (x + x1)) + Math.max(0, -edge - (x + x0)), z + Math.min(0, edge - (z + z1)) + Math.max(0, -edge - (z + z0)), turn, 1);
  };

  // ---- the pines: each grown from its own seed, set by the wind ----
  const pineTubes: Tube[] = [];
  const pineTufts: { tufts: Tuft[]; at: THREE.Matrix4 }[] = [];
  for (const p of stand.pines) {
    const g = growScots(p.seed, { H: p.H, wind, thin, scrub: p.scrub });
    const m = inside(p.x, p.z, 0, [...g.tubes.map((t) => t.p), g.tufts.flatMap((t) => [t.p[0], t.p[1], t.p[2], 0])], 4, 0.65);
    pineTubes.push(...turned(g.tubes, m));
    pineTufts.push({ tufts: g.tufts, at: m });
  }
  if (pineTubes.length) {
    for (const [kinds, mat] of [[[0, 1], looks.bark], [[2], looks.dead], [[3], looks.twig]] as const) {
      const tubes = pineTubes.filter((t) => (kinds as readonly number[]).includes(t.kind));
      if (!tubes.length) continue;
      const mesh = new THREE.Mesh(tubeGeometry(tubes), mat);
      mesh.name = 'abisko stand wood';
      mesh.castShadow = mesh.receiveShadow = true;
      object.add(mesh);
    }
    const tufts = tuftMesh(shootGeometry(), looks.needle, pineTufts);
    tufts.name = 'abisko stand needles';
    tufts.castShadow = true;
    object.add(tufts);
  }

  // ---- the birch, and the dead twigs through the snow: one mesh of stems and branches, one of fine twigs ----
  const wood: Tube[] = [];
  const twigs: Twig[] = [];
  for (const b of stand.birches) {
    const g = growBirch(b.seed, b.H, thin);
    const m = inside(b.x, b.z, b.turn, [...g.tubes.map((t) => t.p), ...g.twigs.map((t) => t.p)], 4, 0.3);
    wood.push(...turned(g.tubes, m));
    twigs.push(...turned(g.twigs, m));
  }
  const sprigs = [0.3, 0.2, 0.13].map((H, i) => growSprig(40 + i * 7, H).tubes);
  for (const s of stand.sprigs) wood.push(...turned(sprigs[s.kind], matrixAt(s.x, s.z, s.turn, s.size)));
  if (wood.length) {
    const mesh = new THREE.Mesh(tubeGeometry(wood), looks.birch);
    mesh.castShadow = mesh.receiveShadow = true;
    object.add(mesh);
  }
  if (twigs.length) {
    // too fine to throw a shadow the map could hold. Blended, and drawn after the aurora (the engine's order
    // for it is 200), so a twig against the sky darkens the sky's light
    const mesh = new THREE.Mesh(ribbonGeometry(twigs), looks.fine);
    mesh.receiveShadow = true;
    mesh.renderOrder = 250;
    object.add(mesh);
  }

  // ---- the fallen branch ----
  if (stand.fallen) {
    const tubes = turned(growFallen(77, 2.3).tubes, matrixAt(stand.fallen.x, stand.fallen.z, 2.5, 1));
    const dead = new THREE.Mesh(tubeGeometry(tubes), looks.dead);
    dead.castShadow = dead.receiveShadow = true;
    const snow = new THREE.Mesh(snowGeometry(tubes), looks.snow);
    snow.receiveShadow = true;
    object.add(dead, snow);
  }

  return { object, update() {} };
}
