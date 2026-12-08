// The marks at the pine's foot, as his cover photograph has them (site/public/photos/abisko-20250324-012):
//   the snow cone the wind piled against the trunk on its windward side (the photograph's right of the trunk, white
//   in his lamp), and the tree well round the foot: the ground's own hollow (pipeline/island_abisko.py) given a rim;
//   dry grass and heather stems standing through the snow, short, thin and dark, in loose clumps round the tree and
//   across the foreground between where he stood and the trunk, a few bent or snapped over.
//   the near drift across his foreground, a long low mound between where he stood and the tree, its crest in his lamp
//   (the photograph's bright bottom edge).
// The dead shrub of his lower right is the scrub's (scrub.ts, tree-stand.ts SHRUB).
//
// The cone, the rim and the drift are the ground lifted, as the bank's top is (bank.ts liftedGroundMaterial: the ground's own
// material where they stand, its normal tilted by their slope), so they meet the snow with no line and take his lamp
// as it does. The stems are one static mesh of thin three-sided tubes, drawn only within 45 m of the tree.
import * as THREE from 'three/webgpu';
import { cameraPosition, clamp, dot, float, mix, normalize, normalWorldGeometry, positionWorld, vec3 } from 'three/tsl';
import { liftedGroundMaterial, triHeight } from './bank';
import type { Env } from './env';
import type { SnowDetail } from './ground';
import { noise, rng } from './ground-tex';
import { windToward, type Terrain } from './terrain';
import { NEAR, RIGHT, pineAt } from './tree-trace';

export interface TreeFoot {
  object: THREE.Object3D;
  /** the stems are drawn only near the tree: the camera's place each frame */
  update(dt: number, t: number, eye: THREE.Vector3): void;
  dispose(): void;
}

/** the trunk's axis at its foot, from the pine's own origin (its two stems spring from about here; pine.ts) */
const AXIS: [number, number] = [-0.03, 0.02];
/** the patch the cone and the well's rim are drawn on, metres round the axis */
const PATCH_R = 1.7;
/** the stems are drawn within this many metres of the tree */
const STEMS_NEAR = 45;

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * The lift at a point near the trunk, metres over the ground: the cone on the windward side (about 0.36 m at the
 * bark, gone by 0.6 m out, spread some 45 degrees either side of the wind), a little snow piled all round the foot,
 * and the well's rim (a few centimetres, a metre out, highest to leeward where the wind dropped what it scoured).
 */
function lift(dx: number, dz: number, wind: [number, number]): number {
  const r = Math.hypot(dx, dz);
  // the bearing from the trunk toward where the wind comes from (the windward side)
  const up = [-wind[0], -wind[1]];
  const c = r > 1e-6 ? (dx * up[0] + dz * up[1]) / r : 1;
  const ang = Math.acos(Math.min(1, Math.max(-1, c)));
  const lumps = 1 + 0.12 * noise(dx * 9.1 + 3.3, dz * 9.1 + 1.7, 91) + 0.06 * noise(dx * 23 + 0.3, dz * 23 + 5.1, 92);
  const cone = 0.36 * Math.exp(-((ang / 0.8) ** 2)) * (1 - smooth(0.16, 0.62, r)) ** 1.3 * lumps;
  const collar = 0.045 * (1 - smooth(0.14, 0.42, r)) * lumps;
  // (the rim: to leeward more, a broken ring)
  const lee = 0.5 - 0.5 * c;
  const ring = Math.exp(-(((r - 1.0) / 0.22) ** 2)) * (0.025 + 0.035 * lee) * (0.7 + 0.5 * noise(Math.atan2(dz, dx) * 2.2, 0.7, 93));
  return Math.max(cone, collar) + Math.max(0, ring);
}

/** the cone and the rim: a polar patch on the ground, lifted, in the ground's material */
function footPatch(terrain: Terrain, cx: number, cz: number, wind: [number, number]): THREE.BufferGeometry {
  const gT = triHeight(terrain);
  const NR = 34;
  const NQ = 96;
  const pos: number[] = [];
  const attr: number[] = [];
  const e = 0.01;
  const L = (x: number, z: number) => lift(x - cx, z - cz, wind);
  // (rings finer near the trunk, where the cone is; the outermost is the patch's edge, lift nothing there)
  const rings: number[] = [];
  for (let i = 0; i <= NR; i++) rings.push(0.05 + (PATCH_R - 0.05) * (i / NR) ** 1.5);
  const centre = pos.length / 3;
  pos.push(cx, gT(cx, cz) + L(cx, cz), cz);
  attr.push(0, 0, 0, 0);
  for (const r of rings) {
    for (let q = 0; q < NQ; q++) {
      const a = (q / NQ) * Math.PI * 2;
      const x = cx + Math.cos(a) * r;
      const z = cz + Math.sin(a) * r;
      // (the lift falls to nothing at the patch's edge, so the edge lies on the ground)
      const fade = 1 - smooth(PATCH_R - 0.35, PATCH_R, r);
      const b = L(x, z) * fade;
      pos.push(x, gT(x, z) + b, z);
      const bx = (L(x + e, z) - L(x - e, z)) / (2 * e);
      const bz = (L(x, z + e) - L(x, z - e)) / (2 * e);
      attr.push(bx * fade, bz * fade, 0, 0);
    }
  }
  const idx: number[] = [];
  for (let q = 0; q < NQ; q++) idx.push(centre, centre + 1 + ((q + 1) % NQ), centre + 1 + q);
  for (let i = 0; i < NR; i++) {
    for (let q = 0; q < NQ; q++) {
      const a = centre + 1 + i * NQ + q;
      const b = centre + 1 + i * NQ + ((q + 1) % NQ);
      const c = a + NQ;
      const d = b + NQ;
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('bankA', new THREE.Float32BufferAttribute(attr, 4));
  g.setIndex(idx);
  // (wound to face up)
  const p = (i: number) => new THREE.Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
  if (p(idx[1]).sub(p(idx[0])).cross(p(idx[2]).sub(p(idx[0]))).y < 0) {
    for (let k = 0; k < idx.length; k += 3) [idx[k + 1], idx[k + 2]] = [idx[k + 2], idx[k + 1]];
    g.setIndex(idx);
  }
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

interface Stem {
  /** the line from the foot up, points [x, y, z], and the radius at the foot and at the tip */
  pts: number[][];
  r0: number;
  r1: number;
}

/**
 * The near drift of his foreground, in the pine's frame: its middle along the photograph's right and toward the
 * camera (tree-trace.ts RIGHT, NEAR), metres; its half-length across his view; its spread toward him and away (a
 * long gentle face toward him, a short fall behind the crest); its height. Fitted on his frame: the crest stands at
 * about y 1980 at x 1300 to 1500, falling to about y 2060 at x 1000 and y 2080 at x 2300.
 */
const DRIFT = { at: [-1.9, 3.6] as [number, number], half: 1.35, toward: 0.75, away: 0.38, height: 0.2 };

/** the drift's lift at a point of the pine's frame (x, z), metres */
function driftLift(x: number, z: number): number {
  const u = x * RIGHT[0] + z * RIGHT[2] - DRIFT.at[0];
  const v = x * NEAR[0] + z * NEAR[2] - DRIFT.at[1];
  const w = v > 0 ? DRIFT.toward : DRIFT.away;
  const lumps = 1 + 0.1 * noise(u * 1.7 + 2.1, v * 2.3, 94) + 0.05 * noise(u * 5.3, v * 6.1 + 1.3, 95);
  return DRIFT.height * Math.exp(-((u / DRIFT.half) ** 2) * (1 + 0.15 * Math.sin(u * 1.3 + 0.4))) * Math.exp(-((v / w) ** 2)) * lumps;
}

/** the drift: a patch of the ground over its extent, lifted, in the ground's material (as the cone is) */
function driftPatch(terrain: Terrain, vx: number, vz: number): THREE.BufferGeometry {
  const gT = triHeight(terrain);
  const NU = 72, NV = 30;
  const U = DRIFT.half * 2.6, V0 = -DRIFT.away * 2.8, V1 = DRIFT.toward * 2.8;
  const pos: number[] = [];
  const attr: number[] = [];
  const e = 0.01;
  for (let j = 0; j <= NV; j++) {
    for (let i = 0; i <= NU; i++) {
      const u = DRIFT.at[0] - U + (2 * U * i) / NU, v = DRIFT.at[1] + V0 + ((V1 - V0) * j) / NV;
      const px = u * RIGHT[0] + v * NEAR[0], pz = u * RIGHT[2] + v * NEAR[2];
      // (the lift falls to nothing at the patch's edge, so the edge lies on the ground)
      const fade = Math.min(1, Math.min(i, NU - i, j, NV - j) / 3);
      const L = (a: number, b: number) => driftLift(a, b) * fade;
      pos.push(vx + px, gT(vx + px, vz + pz) + L(px, pz), vz + pz);
      attr.push((L(px + e, pz) - L(px - e, pz)) / (2 * e), (L(px, pz + e) - L(px, pz - e)) / (2 * e), 0, 0);
    }
  }
  const idx: number[] = [];
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
    const a = j * (NU + 1) + i, b = a + 1, c = a + NU + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('bankA', new THREE.Float32BufferAttribute(attr, 4));
  // (wound to face up)
  const p = (k: number) => new THREE.Vector3(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]);
  if (p(idx[1]).sub(p(idx[0])).cross(p(idx[2]).sub(p(idx[0]))).y < 0) for (let k = 0; k < idx.length; k += 3) [idx[k + 1], idx[k + 2]] = [idx[k + 2], idx[k + 1]];
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

/** a stem's line: up from its foot, leaning, curving, and (a few) snapped over partway */
function stemLine(x: number, y: number, z: number, h: number, lean: number, azi: number, bend: number, snap: number): number[][] {
  const pts: number[][] = [];
  const n = 6;
  const dx = Math.cos(azi);
  const dz = Math.sin(azi);
  let px = x;
  let py = y - 0.02; // (from a little under the snow)
  let pz = z;
  let a = lean;
  pts.push([px, py, pz]);
  const seg = (h + 0.02) / n;
  for (let i = 1; i <= n; i++) {
    a += (bend / n) * (i / n) * 2;
    if (snap > 0 && i === Math.round(n * 0.55)) a += snap;
    px += dx * Math.sin(a) * seg;
    py += Math.cos(a) * seg;
    pz += dz * Math.sin(a) * seg;
    pts.push([px, py, pz]);
  }
  return pts;
}

/** the stems as thin three-sided tubes, one mesh */
function stemGeometry(stems: Stem[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const nrm: number[] = [];
  const idx: number[] = [];
  const v = new THREE.Vector3();
  const t = new THREE.Vector3();
  const u = new THREE.Vector3();
  const w = new THREE.Vector3();
  for (const s of stems) {
    const base = pos.length / 3;
    const m = s.pts.length;
    for (let i = 0; i < m; i++) {
      const a = s.pts[Math.max(0, i - 1)];
      const b = s.pts[Math.min(m - 1, i + 1)];
      t.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      u.set(0, 0, 1).cross(t);
      if (u.lengthSq() < 1e-6) u.set(1, 0, 0).cross(t);
      u.normalize();
      w.copy(t).cross(u).normalize();
      const r = s.r0 + (s.r1 - s.r0) * (i / (m - 1)) ** 0.8;
      for (let k = 0; k < 3; k++) {
        const ang = (k / 3) * Math.PI * 2;
        v.copy(u).multiplyScalar(Math.cos(ang)).addScaledVector(w, Math.sin(ang));
        pos.push(s.pts[i][0] + v.x * r, s.pts[i][1] + v.y * r, s.pts[i][2] + v.z * r);
        nrm.push(v.x, v.y, v.z);
      }
    }
    for (let i = 0; i < m - 1; i++) {
      for (let k = 0; k < 3; k++) {
        const a = base + i * 3 + k;
        const b = base + i * 3 + ((k + 1) % 3);
        idx.push(a, b, a + 3, b, b + 3, a + 3);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

/** where the stems stand: clumps round the tree and across his foreground, each clump a few stems a hand apart */
function layStems(terrain: Terrain, foot: [number, number], from: [number, number], wind: [number, number]): Stem[] {
  const r = rng(4711);
  const gT = triHeight(terrain);
  const stems: Stem[] = [];
  const clumps: number[][] = [];
  // round the tree: an annulus, more on his side of it
  const toHim = [from[0] - foot[0], from[1] - foot[1]];
  const dHim = Math.hypot(toHim[0], toHim[1]);
  const hx = toHim[0] / dHim;
  const hz = toHim[1] / dHim;
  for (let k = 0; k < 26; k++) {
    const a = r() * Math.PI * 2;
    const rr = 0.45 + 3.2 * r() ** 1.3;
    const x = foot[0] + Math.cos(a) * rr;
    const z = foot[1] + Math.sin(a) * rr;
    // (keep more of those on his side)
    if ((x - foot[0]) * hx + (z - foot[1]) * hz < -0.5 && r() < 0.5) continue;
    clumps.push([x, z, 0.7 + 0.6 * r()]);
  }
  // across his foreground: between 1.5 m in front of where he stood and the tree, 4 m either side of the line
  for (let k = 0; k < 34; k++) {
    const f = 0.12 + 0.88 * r();
    const side = (r() * 2 - 1) * (1.2 + 3.2 * f);
    const x = from[0] - hx * dHim * f - hz * side;
    const z = from[1] - hz * dHim * f + hx * side;
    clumps.push([x, z, 0.6 + 0.8 * r()]);
  }
  const half = terrain.size / 2 - 0.2;
  for (const [cx, cz, k] of clumps) {
    if (terrain.shoreAt(cx, cz) < 1.5 || Math.abs(cx) > half || Math.abs(cz) > half) continue;
    const n = Math.max(1, Math.round((3 + 9 * r()) * k));
    const heather = r() < 0.3;
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2;
      const d = 0.15 * Math.sqrt(r()) * (heather ? 0.6 : 1);
      const x = cx + Math.cos(a) * d;
      const z = cz + Math.sin(a) * d;
      // not inside the trunk, nor in the cone (it would bury them)
      if (Math.hypot(x - foot[0], z - foot[1]) < 0.4) continue;
      const y = gT(x, z) + lift(x - foot[0], z - foot[1], wind) * (Math.hypot(x - foot[0], z - foot[1]) < PATCH_R - 0.35 ? 1 : 0) + driftLift(x - foot[0] + AXIS[0], z - foot[1] + AXIS[1]);
      // most stand, leaning a little down the wind; a few bend far over; a few are snapped
      const downwind = Math.atan2(wind[1], wind[0]);
      const azi = r() < 0.6 ? downwind + (r() - 0.5) * 1.6 : r() * Math.PI * 2;
      const lean = 0.05 + 0.3 * r() ** 2;
      const bend = r() < 0.2 ? 0.6 + 0.9 * r() : 0.15 * r();
      const snap = r() < 0.1 ? 1.2 + 0.8 * r() : 0;
      if (heather) {
        // a heather sprig: a woody stem with short twigs up its side
        const h = 0.07 + 0.11 * r();
        const main = stemLine(x, y, z, h, lean * 0.7, azi, bend * 0.5, 0);
        stems.push({ pts: main, r0: 0.0019, r1: 0.0007 });
        const twigs = 3 + Math.floor(r() * 4);
        for (let j = 0; j < twigs; j++) {
          const at = main[2 + Math.floor(r() * (main.length - 3))];
          stems.push({ pts: stemLine(at[0], at[1] + 0.02, at[2], 0.015 + 0.025 * r(), 0.6 + 0.5 * r(), r() * Math.PI * 2, 0.2, 0), r0: 0.0008, r1: 0.0004 });
        }
      } else {
        // a dry grass stalk
        const h = 0.05 + 0.22 * r() ** 1.4;
        stems.push({ pts: stemLine(x, y, z, h, lean, azi, bend, snap), r0: 0.0011 + 0.0006 * r(), r1: 0.0003 });
      }
    }
  }
  return stems;
}

/** dry stems at night: near black, a little warm, lit only a little (they are thin: the sky reaches round them) */
function stemMaterial(): THREE.Material {
  const mat = new THREE.MeshStandardNodeMaterial();
  mat.colorNode = vec3(0.05, 0.038, 0.028);
  mat.roughnessNode = float(0.85);
  mat.metalnessNode = float(0);
  // (a thin stalk is lit through from behind as much as in front: its normal half turned to the eye)
  const view = normalize(cameraPosition.sub(positionWorld));
  const n = normalWorldGeometry;
  mat.normalNode = normalize(mix(n, view, clamp(float(0.35).sub(dot(n, view).mul(0.2)), 0, 1)));
  return mat;
}

export function createTreeFoot(terrain: Terrain, env: Env, look: 'a' | 'b', detail: SnowDetail): TreeFoot {
  const object = new THREE.Group();
  object.name = 'abisko tree foot';
  const { x: vx, z: vz } = pineAt(terrain.doc.vantage);
  const foot: [number, number] = [vx + AXIS[0], vz + AXIS[1]];
  const wind = windToward(terrain.doc);
  // where he stood (def.ts views.vantage: 3.4 m left of the pine and 9.2 m in front of it)
  const from: [number, number] = [vx - 3.4, vz + 9.2];

  const patchGeo = footPatch(terrain, foot[0], foot[1], wind);
  // (his lamp on the cone is the ground's own beam, ground.ts: aimed at the fork, its core reaches the foot, and the
  // cone's face turned toward him takes it squarely; no hot spot of its own)
  const patchMat = liftedGroundMaterial(terrain, env, look, detail);
  const patch = new THREE.Mesh(patchGeo, patchMat);
  patch.name = 'abisko tree foot snow';
  patch.receiveShadow = true;
  object.add(patch);
  const driftGeo = driftPatch(terrain, vx, vz);
  const drift = new THREE.Mesh(driftGeo, patchMat);
  drift.name = 'abisko near drift';
  drift.receiveShadow = true;
  object.add(drift);

  const stemGeo = stemGeometry(layStems(terrain, foot, from, wind));
  const stemMat = stemMaterial();
  const stems = new THREE.Mesh(stemGeo, stemMat);
  stems.name = 'abisko tree foot stems';
  stems.receiveShadow = true;
  object.add(stems);
  const tree = new THREE.Vector3(foot[0], terrain.heightAt(foot[0], foot[1]), foot[1]);
  if (env.max) env.lifted(`abisko stems at the pine's foot: drawn at every distance (was within ${STEMS_NEAR} m)`);

  return {
    object,
    update(_dt, _t, eye) {
      // MAX DETAIL (detail.ts): the stems at every distance
      stems.visible = env.max || eye.distanceTo(tree) < STEMS_NEAR;
    },
    dispose() {
      patchGeo.dispose();
      driftGeo.dispose();
      patchMat.dispose();
      stemGeo.dispose();
      stemMat.dispose();
    },
  };
}
