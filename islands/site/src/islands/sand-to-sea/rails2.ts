// Sand to sea: the guard rails of his hairpins (round six, November 29, 2026; the default since November 30;
// `?trails2=0` the parapets as before).
// Jack's #348 boxes the light that sits "underneath the road almost": along the hairpins he photographs, the road carried
// parapets (solid stone, 0.6 m), and from his tripod their outer faces are flat dark slabs with square ends over the lit
// lane. His photograph 20250406-013 has guard rails there (a beam on posts about every 4 m, the light through under it)
// and, at the retaining wall below the right hairpin, only the wall's lip. So, in his frame and only there: the parapets'
// runs become rails, rails stand where his frame has them, and the retaining wall keeps a low lip (road.ts). They take
// the trail car's light as it passes (trails2.ts sets the uniforms), as his rails and posts do.
import * as THREE from 'three/webgpu';
import { attribute, float, smoothstep, uniform, vec3 } from 'three/tsl';
import type { IslandContext, TslNode } from '../types';
import { capeDaylight } from './cape-ground';

const q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
/** off under `?trails2=0` (`?t2rails=0`: the parapets as before) */
export const RAILS2_ON = q.get('trails2') !== '0' && q.get('t2rails') !== '0';
/** the trail car along the road (shares of the line) and its lamps' glow: trails2.ts writes them each frame */
export const railLight = { head: uniform(1), top: uniform(1), glow: uniform(0) };

/** road.json's points (road 0): the runs in his frame by side (1 left of the way, -1 right) */
const RAILS: [1 | -1, number, number][] = [[-1, 1150, 1244], [1, 1298, 1394], [-1, 1423, 1530]];
/** the parapets' runs given over (right of the way): between these points; the retaining wall's keeps a lip this high */
const GIVEN: [number, number] = [1099, 1579];
const LIP_RUN: [number, number] = [1245, 1275];
export const LIP_H = 0.14;
/** the retaining wall's parapet (the one that is a lip under `?trails2=1`) */
export const lipRun = (side: number, a: number, b: number): boolean => side <= 0 && a === LIP_RUN[0] && b === LIP_RUN[1];
/** what becomes of a parapet's run (road.json points, right side): drawn whole, as a lip, or not at all */
export const railRun = (side: number, a: number, b: number): 'wall' | 'lip' | 'none' =>
  !RAILS2_ON || side > 0 || a < GIVEN[0] || b > GIVEN[1] ? 'wall' : a === LIP_RUN[0] && b === LIP_RUN[1] ? 'lip' : 'none';

const OUT = 0.3, BEAM = [0.42, 0.74], THICK = 0.08, POST = 0.14, POST_EVERY = 4.1;

interface Line { x: number[]; z: number[]; w: number[]; y: number[]; s: number[] }

export function createRails2(o: { ctx: IslandContext; line: Line; camber: number; toWorld: (x: number, z: number) => [number, number] }): THREE.Mesh | null {
  const { line: l, toWorld } = o;
  const n = l.x.length, total = l.s[n - 1] || 1;
  const pos: number[] = [], run: number[] = [];
  const P = (x: number, y: number, z: number): [number, number, number] => { const [wx, wz] = toWorld(x, z); return [wx, y, wz]; };
  const quad = (a: number[], b: number[], c: number[], d: number[], u: number) => { pos.push(...a, ...b, ...c, ...a, ...c, ...d); for (let k = 0; k < 6; k++) run.push(u); };
  for (const [side, a0, b0] of RAILS) {
    const a = a0 * 2, b = Math.min(n - 2, b0 * 2);
    if (a >= n - 2) continue;
    let prev: [number, number, number][] | null = null, since = POST_EVERY;
    for (let i = a; i <= b; i += 2) {
      const tx0 = l.x[i + 1] - l.x[i - 1], tz0 = l.z[i + 1] - l.z[i - 1], m = Math.hypot(tx0, tz0) || 1;
      const tx = tx0 / m, tz = tz0 / m, nx = -tz * side, nz = tx * side;
      const h = l.w[i] / 2, e = l.y[i] - o.camber * h, u = l.s[i] / total;
      const at = (out: number, up: number, along = 0) => P(l.x[i] + nx * (h + out) + tx * along, e + up, l.z[i] + nz * (h + out) + tz * along);
      const sec = [at(OUT, BEAM[0]), at(OUT, BEAM[1]), at(OUT + THICK, BEAM[1]), at(OUT + THICK, BEAM[0])];
      if (prev) for (let f = 0; f < 4; f++) quad(prev[f], sec[f], sec[(f + 1) % 4], prev[(f + 1) % 4], u);
      prev = sec;
      since += l.s[i] - l.s[Math.max(0, i - 2)];
      if (since >= POST_EVERY) {
        since = 0;
        const g = (dx: number, dz: number, up: number) => at(OUT + THICK + 0.02 + dx, up, dz);
        const c: [number, number][] = [[0, -POST / 2], [POST, -POST / 2], [POST, POST / 2], [0, POST / 2]];
        for (let f = 0; f < 4; f++) { const [p, r] = [c[f], c[(f + 1) % 4]]; quad(g(p[0], p[1], -0.5), g(r[0], r[1], -0.5), g(r[0], r[1], BEAM[1] + 0.06), g(p[0], p[1], BEAM[1] + 0.06), u); }
        quad(g(c[0][0], c[0][1], BEAM[1] + 0.06), g(c[1][0], c[1][1], BEAM[1] + 0.06), g(c[2][0], c[2][1], BEAM[1] + 0.06), g(c[3][0], c[3][1], BEAM[1] + 0.06), u);
      }
    }
  }
  if (!pos.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('railRun', new THREE.Float32BufferAttribute(run, 1));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  const mat = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.55, metalness: 0 });
  const u: TslNode = attribute('railRun', 'float');
  const e = 3 / total;
  const lit: TslNode = smoothstep(railLight.head.sub(e), railLight.head.add(e), u).mul(float(1).sub(smoothstep(railLight.top.sub(e), railLight.top.add(e), u)));
  const STEEL = vec3(0.34, 0.33, 0.31);
  mat.colorNode = STEEL;
  mat.emissiveNode = STEEL.mul(vec3(0.1, 0.075, 0.04)).mul(capeDaylight).add(vec3(1.0, 0.66, 0.3).mul(lit).mul(railLight.glow).mul(Number(q.get('t2rail') ?? 0.34)));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'sand to sea guard rails';
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.renderOrder = o.ctx.order.ground;
  return mesh;
}
