// Ordinary railways where they run on the ground (`railways` in world.json): two rails on sleepers in the ballast that the ground is laid with
// there already. Where a street crosses, the sleepers lie under its tar and the heads of the rails are level with it.
import * as THREE from 'three/webgpu';
import { attribute, mix, varying, vec3 } from './nodes';
import { solid } from './casters';
import { hash, pathOf, along, type At } from './roads';

export interface RailwayDoc {
  /** between the rails, metres */ gauge: number;
  /** what the sleepers are of */ ties: 'wood' | 'concrete';
  /** each track, x and z by turns */ lines: number[][];
}
const GRAVEL = 7, STEP = 1.5, APART = 0.62, NEAR = 460, CHUNK = 360;

interface Land { height(x: number, z: number): number; classAt(x: number, z: number): number }

export class Railway {
  readonly group = new THREE.Group();
  readonly km: number;

  constructor(doc: RailwayDoc, land: Land, /** how high what is laid stands over the ground */ lift: (x: number, z: number) => number) {
    const P: number[] = [], N: number[] = [], C: number[] = [], I: number[] = [], p: At = { x: 0, z: 0, dx: 0, dz: 0 }, half = doc.gauge / 2, wood = doc.ties === 'wood';
    const ties = solid(new THREE.MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0 }));
    const box = new THREE.BoxGeometry(doc.gauge + (wood ? 1.1 : 1.05), 0.2, wood ? 0.23 : 0.26), set: THREE.Matrix4[] = [], hues: THREE.Color[] = [];
    // a rail's head, its flanks and its foot: metres from the rail's middle and up from the sleeper, how bright, how rough, how much of a metal
    const RAIL: [x0: number, y0: number, x1: number, y1: number, shine: 0 | 1][] = [[-0.036, 0.155, 0.036, 0.155, 1], [-0.036, 0.155, -0.036, 0.118, 0], [0.036, 0.118, 0.036, 0.155, 0], [-0.011, 0.118, -0.011, 0.02, 0], [0.011, 0.02, 0.011, 0.118, 0], [-0.07, 0.02, 0.07, 0.02, 0]];
    let km = 0;
    for (const [k, line] of doc.lines.entries()) {
      if (line.length < 4) continue;
      const path = pathOf(line), n = Math.max(2, Math.ceil(path.len / STEP) + 1), at: { x: number; z: number; dx: number; dz: number; g: number; up: number; loose: boolean; out: boolean }[] = [];
      km += path.len / 1000;
      for (let i = 0; i < n; i++) { along(path, (i / (n - 1)) * path.len, p); at.push({ x: p.x, z: p.z, dx: p.dx, dz: p.dz, g: land.height(p.x, p.z), up: lift(p.x, p.z), loose: land.classAt(p.x, p.z) === GRAVEL, out: false }); }
      // (where streets or squares lie over it for longer than any crossing is broad, it runs below them or was taken up long ago)
      for (let i = 0; i < n; i++) if (!at[i].loose) { let j = i; while (j < n && !at[j].loose) j++; if ((j - i) * STEP > 18) for (let c = i; c < j; c++) at[c].out = true; i = j; }
      // (no railway follows every dip of the ground: the line is that of ten metres either way)
      const even = at.map((_, i) => { let a = 0, b = 0; for (let j = Math.max(0, i - 7); j <= Math.min(n - 1, i + 7); j++) { const w = 8 - Math.abs(i - j); a += at[j].g * w; b += w; } return a / b; });
      const y = at.map((q, i) => (q.loose ? Math.max(q.g + 0.03, Math.min(q.g + 0.16, even[i] + 0.07)) : q.g + q.up - 0.14)); // the top of the sleepers
      for (let i = 0; i < n; i++) {
        const q = at[i], rx = -q.dz, rz = q.dx;
        for (const side of [half + 0.036, -half - 0.036]) for (const [x0, y0, x1, y1, shine] of RAIL) {
          const v = P.length / 3, l = Math.hypot(x1 - x0, y1 - y0), nx = -(y1 - y0) / l, ny = (x1 - x0) / l;
          P.push(q.x + rx * (side + x0), y[i] + y0, q.z + rz * (side + x0), q.x + rx * (side + x1), y[i] + y1, q.z + rz * (side + x1));
          N.push(rx * nx, ny, rz * nx, rx * nx, ny, rz * nx);
          C.push(shine, shine);
          if (i && !q.out && !at[i - 1].out) { const w = v - RAIL.length * 4; I.push(w, v, w + 1, w + 1, v, v + 1); }
        }
      }
      const m = Math.floor(path.len / APART), up = new THREE.Vector3(0, 1, 0), ahead = new THREE.Vector3(), right = new THREE.Vector3(), top = new THREE.Vector3();
      for (let i = 0; i < m; i++) {
        const s = (i + 0.5) * APART, t = (s / path.len) * (n - 1), a = Math.min(n - 2, Math.floor(t)), q = at[a], r = at[a + 1];
        if (!q.loose || !r.loose) continue;
        along(path, s, p);
        if (Math.max(Math.abs(p.x), Math.abs(p.z)) > NEAR) continue;
        const id = k * 7919 + i;
        ahead.set(p.dx, (y[a + 1] - y[a]) / Math.max(0.1, path.len / (n - 1)), p.dz).normalize(); right.crossVectors(up, ahead).normalize(); top.crossVectors(ahead, right);
        set.push(new THREE.Matrix4().makeBasis(right, top, ahead).setPosition(p.x + (hash(id, 3) - 0.5) * 0.05, y[a] + (y[a + 1] - y[a]) * (t - a) - 0.1 + (hash(id, 1) - 0.5) * 0.012, p.z + (hash(id, 2) - 0.5) * 0.05));
        const c = 0.8 + 0.4 * hash(id, 4);
        hues.push(wood ? new THREE.Color(0.075 * c, 0.055 * c, 0.042 * c) : new THREE.Color(0.31 * c, 0.29 * c, 0.255 * c));
      }
    }
    this.km = km;
    if (!I.length) return;
    const g = new THREE.BufferGeometry(), mat = solid(new THREE.MeshStandardNodeMaterial());
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('shine', new THREE.Float32BufferAttribute(C, 1)); g.setIndex(I);
    // (the head is worn bright by the wheels; all the rest of it is brown with rust and brake dust)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const shine = varying(attribute('shine', 'float')) as any;
    mat.colorNode = mix(vec3(0.115, 0.066, 0.042), vec3(0.5, 0.49, 0.47), shine); mat.roughnessNode = shine.mul(-0.6).add(0.88); mat.metalnessNode = shine.mul(0.8).add(0.1);
    mat.side = THREE.DoubleSide;
    const rails = new THREE.Mesh(g, mat);
    rails.name = 'rails'; rails.receiveShadow = true;
    this.group.add(rails);
    for (let i = 0; i < set.length; i += CHUNK) {
      const some = set.slice(i, i + CHUNK), im = new THREE.InstancedMesh(box, ties, some.length);
      some.forEach((q, j) => { im.setMatrixAt(j, q); im.setColorAt(j, hues[i + j]); });
      im.computeBoundingSphere(); im.receiveShadow = true; im.name = 'sleepers';
      this.group.add(im);
    }
  }
}
