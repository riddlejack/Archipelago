// The wood of many bushes as one mesh: each branch path swept into a tapering tube, sides and which branch levels
// are kept chosen by the bush's level of detail. Positions are in the patch's frame (the bush's turn and place are
// baked in), so the whole flat's wood at one level is one draw.
import * as THREE from 'three/webgpu';
import type { Placed } from './types';

/** tube sides per branch level (stem, limb, twig, twiglet) at each level of detail; 0 leaves that level out */
const SIDES = [[7, 5, 4, 3], [5, 4, 3, 0], [4, 3, 0, 0], [3, 0, 0, 0], [3, 0, 0, 0]];
/** how much skylight reaches the wood, by branch level: stems below the crown see some sky, twigs inside it little */
const OPEN = [0.85, 0.62, 0.5, 0.5];

/**
 * Attributes: position, normal, `wood` = (metres along the branch, 0..1 around it, 1 if dead, openness to the sky),
 * `bush` = (the bush's foot xyz, its height) for the gust. Dead twig ends are kept one level longer than live
 * twiglets, since they are what a dead limb looks like.
 */
export function woodGeometry(placed: Placed[], lodOf: (i: number) => number): { geometry: THREE.BufferGeometry; triangles: number } {
  const pos: number[] = [], nrm: number[] = [], wood: number[] = [], bush: number[] = [], idx: number[] = [];
  const t = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3(), prev = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
  placed.forEach((p, bi) => {
    const lod = lodOf(bi);
    if (lod < 0) return;
    const cy = Math.cos(p.yaw), sy = Math.sin(p.yaw), H = p.bush.params.height;
    for (const br of p.bush.branches) {
      let sides = SIDES[lod][br.level];
      if (br.level === 3 && br.dead && lod === 1) sides = 3;
      if (!sides) continue;
      // far levels walk the path in longer steps (always keeping both ends)
      const full = br.pts.length / 3, step = full <= 3 ? 1 : lod >= 4 ? 6 : lod >= 2 ? (full > 8 ? 3 : 2) : lod === 1 && full > 8 ? 2 : 1;
      const pts: number[] = [];
      for (let i = 0; i < full; i += step) pts.push(br.pts[i * 3], br.pts[i * 3 + 1], br.pts[i * 3 + 2]);
      if ((full - 1) % step) pts.push(br.pts[full * 3 - 3], br.pts[full * 3 - 2], br.pts[full * 3 - 1]);
      const n = pts.length / 3;
      let along = 0;
      const first = pos.length / 3;
      for (let i = 0; i < n; i++) {
        a.set(pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]);
        const j = Math.min(n - 1, i + 1), k = Math.max(0, i - 1);
        t.set(pts[j * 3] - pts[k * 3], pts[j * 3 + 1] - pts[k * 3 + 1], pts[j * 3 + 2] - pts[k * 3 + 2]).normalize();
        if (i === 0) { u.set(0, 1, 0); if (Math.abs(t.y) > 0.9) u.set(1, 0, 0); u.cross(t).normalize(); }
        else { u.sub(b.copy(t).multiplyScalar(u.dot(t))).normalize(); along += a.distanceTo(prev); } // carry the frame along the path
        v.crossVectors(t, u);
        prev.copy(a);
        const f = n > 1 ? i / (n - 1) : 0, rad = br.r0 + (br.r1 - br.r0) * f;
        const open = Math.min(1, OPEN[br.level] + (br.dead ? 0.3 : 0));
        for (let s = 0; s < sides; s++) {
          const ang = (s / sides) * Math.PI * 2, c = Math.cos(ang), sn = Math.sin(ang);
          const nx = u.x * c + v.x * sn, ny = u.y * c + v.y * sn, nz = u.z * c + v.z * sn;
          const lx = a.x + nx * rad, ly = a.y + ny * rad, lz = a.z + nz * rad;
          pos.push(p.x + lx * cy + lz * sy, p.y + ly, p.z - lx * sy + lz * cy);
          nrm.push(nx * cy + nz * sy, ny, -nx * sy + nz * cy);
          wood.push(along, s / sides, br.dead ? 1 : 0, open);
          bush.push(p.x, p.y, p.z, H);
        }
      }
      for (let i = 0; i + 1 < n; i++) for (let s = 0; s < sides; s++) {
        const q0 = first + i * sides + s, q1 = first + i * sides + ((s + 1) % sides), q2 = q0 + sides, q3 = q1 + sides;
        idx.push(q0, q2, q1, q1, q2, q3);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('wood', new THREE.Float32BufferAttribute(wood, 4));
  g.setAttribute('bush', new THREE.Float32BufferAttribute(bush, 4));
  g.setIndex(idx);
  return { geometry: g, triangles: idx.length / 3 };
}
