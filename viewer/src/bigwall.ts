// A wall that was scanned from the ground, a kilometre of it (photocopy/bigwall.py): a sheet hung along a line, with a picture of its rock and another of
// how it is turned. Its corners are drawn as many as the distance asks for; what lies between two of them is in the pictures, and what is finer
// than their pixels is the grain of such rock (grain.ts).
import * as THREE from 'three/webgpu';
import { RockLight, keeps } from './rock-light';
import { reuse } from './reuse';
import { solid } from './casters';
import { Fn, attribute, cameraPosition, dFdx, dFdy, dot, float, length, max, normalize, positionWorld, property, smoothstep, texture, transformNormalToView, varying, vec3, vec4 } from './nodes';
import type { Source } from './load';
import type { Afar } from './afar';
import type { Grain } from './grain';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

export interface BigWallDoc {
  /** metres between two corners, and how many there are along it and up it */
  step: number; columns: number; rows: number;
  /** the height of its lowest row */
  foot: number;
  /** metres before the line of what is stored as 1, and of each step from there; 0 is no wall */
  out: [number, number];
  side: number; lid: number;
  /** the finest its pictures show, metres */
  px: number;
  width: number; height: number;
  /** x, z and the way it faces, for every column */
  line: string;
  /** for every corner, how much of what is finer than a house was never measured there, of 255 */
  made?: string | null;
  off: string; colour: string; turn: string;
}

const LEVELS = 5;
const EDGE = 3.5; // pixels between two corners

interface Tile { mesh: THREE.Mesh; geo: THREE.BufferGeometry; at: THREE.Vector3; r: number; parts: { start: number; count: number }[]; level: number }

export class BigWall {
  readonly group = new THREE.Group();
  private readonly tiles: Tile[] = [];

  static async load(src: Source, d: BigWallDoc, grain: Grain | null, sun: N | null, afar: Afar | null): Promise<BigWall> {
    const w = new BigWall(), [line, off, made, colour, turn] = await Promise.all([src.bin(d.line), src.bin(d.off), d.made ? src.bin(d.made) : null, src.texture(d.colour, true), src.texture(d.turn, false)]);
    for (const t of [colour, turn]) {
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      t.anisotropy = 8;
      t.flipY = false;
      t.needsUpdate = true;
    }
    const px = Math.max(0.25, Math.max(d.width, d.height) / 4096);
    w.size = [Math.round(d.width / px), Math.round(d.height / px)];
    w.hang(d, new Float32Array(line), new Uint16Array(off), made ? new Uint8Array(made) : null, rock(d, colour, turn, grain, sun, made ? afar : null));
    return w;
  }

  private hang(d: BigWallDoc, L: Float32Array, O: Uint16Array, made: Uint8Array | null, mat: THREE.Material): void {
    const { columns: C, rows: R, side } = d, out = (i: number, j: number) => d.out[0] + (O[i * C + j] - 1) * d.out[1];
    for (let i0 = 0; i0 < R - 1; i0 += side) for (let j0 = 0; j0 < C - 1; j0 += side) {
      const h = Math.min(side, R - 1 - i0), k = Math.min(side, C - 1 - j0), W = k + 1, P: number[] = [], A: number[] = [], F: number[] = [], at = new Int32Array(W * (h + 1)).fill(-1), back = new Int32Array(W * (h + 1)).fill(-1);
      const put = (i: number, j: number, behind: number) => {
        const f = out(i, j) - behind;
        P.push(L[j] + L[2 * C + j] * f, d.foot + i * d.step, L[C + j] + L[3 * C + j] * f);
        A.push((j * d.step) / d.width, 1 - (i * d.step) / d.height);
        F.push(L[2 * C + j], L[3 * C + j], made ? made[i * C + j] / 255 : 0);
        return P.length / 3 - 1;
      };
      for (let i = 0; i <= h; i++) for (let j = 0; j < W; j++) if (O[(i0 + i) * C + j0 + j]) at[i * W + j] = put(i0 + i, j0 + j, 0);
      if (!P.length) continue;
      const idx: number[] = [], parts: Tile['parts'] = [];
      for (let l = 0; l < LEVELS; l++) {
        const s = 1 << l, start = idx.length;
        const ok = (i: number, j: number) => i >= 0 && j >= 0 && i + s <= h && j + s <= k && at[i * W + j] >= 0 && at[i * W + j + s] >= 0 && at[(i + s) * W + j] >= 0 && at[(i + s) * W + j + s] >= 0;
        // its rim runs back into the land where the wall ends, and a little way behind the next tile where it goes on
        const rim = (i: number, j: number) => {
          const q = i * W + j;
          if (back[q] < 0) {
            const edge = i === 0 || j === 0 || i === h || j === k;
            back[q] = put(i0 + i, j0 + j, edge && inner(i0 + i, j0 + j) ? 5 : d.lid);
          }
          return back[q];
        };
        const inner = (i: number, j: number) => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (i + a < 0 || j + b < 0 || i + a >= R || j + b >= C || !O[(i + a) * C + j + b]) return false; return true; };
        for (let i = 0; i + s <= h; i += s) for (let j = 0; j + s <= k; j += s) {
          if (!ok(i, j)) continue;
          const a = at[i * W + j], b = at[i * W + j + s], c = at[(i + s) * W + j + s], e = at[(i + s) * W + j];
          const far = (p: number, q: number) => (P[p * 3] - P[q * 3]) ** 2 + (P[p * 3 + 1] - P[q * 3 + 1]) ** 2 + (P[p * 3 + 2] - P[q * 3 + 2]) ** 2;
          if (far(a, c) <= far(b, e)) idx.push(a, b, c, a, c, e); else idx.push(a, b, e, b, c, e);
          const lid = (i1: number, j1: number, i2: number, j2: number) => { const p = at[i1 * W + j1], q = at[i2 * W + j2], r = rim(i2, j2), t = rim(i1, j1); idx.push(p, r, q, p, t, r); };
          if (!ok(i - s, j)) lid(i, j, i, j + s);
          if (!ok(i + s, j)) lid(i + s, j + s, i + s, j);
          if (!ok(i, j - s)) lid(i + s, j, i, j);
          if (!ok(i, j + s)) lid(i, j + s, i + s, j + s);
        }
        parts.push({ start, count: idx.length - start });
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3));
      g.setAttribute('onWall', new THREE.BufferAttribute(new Float32Array(A), 2));
      g.setAttribute('looks', new THREE.BufferAttribute(new Float32Array(F), 3));
      g.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1));
      g.computeBoundingSphere();
      g.computeBoundingBox();
      g.setDrawRange(parts[0].start, parts[0].count);
      const m = new THREE.Mesh(g, mat);
      m.castShadow = m.receiveShadow = true;
      m.matrixAutoUpdate = false;
      this.group.add(m);
      this.tiles.push({ mesh: m, geo: g, at: g.boundingSphere!.center, r: g.boundingSphere!.radius, parts, level: 0 });
    }
    this.step = d.step;
  }
  private step = 1;

  /** All of it at its finest, for painting it flat (take.ts), and how many pixels that takes: what was never measured is finer there than its own picture. */
  whole(): { meshes: THREE.Mesh[]; size: [number, number] } {
    const meshes = this.tiles.map((t) => {
      const g = new THREE.BufferGeometry();
      for (const [k, a] of Object.entries(t.geo.attributes)) g.setAttribute(k, a);
      g.setIndex(t.geo.index);
      g.setDrawRange(t.parts[0].start, t.parts[0].count);
      return new THREE.Mesh(g, t.mesh.material);
    });
    return { meshes, size: this.size };
  }
  private size: [number, number] = [1, 1];

  /** Every tile as fine as shows from where the camera is. */
  update(camera: THREE.PerspectiveCamera, tall: number): void {
    const pixel = (2 * Math.tan((camera.fov * Math.PI) / 360)) / camera.zoom / tall;
    for (const t of this.tiles) {
      const away = Math.max(camera.position.distanceTo(t.at) - t.r, 1), want = Math.log2((away * pixel * EDGE) / this.step);
      let l = Math.min(LEVELS - 1, Math.max(0, Math.floor(want)));
      if (l === t.level + 1 && want < l + 0.15) l = t.level; // so that it doesn't swing between two of them
      while (l > 0 && !t.parts[l].count) l--;
      if (l !== t.level) { t.level = l; t.geo.setDrawRange(t.parts[l].start, t.parts[l].count); }
    }
  }
}

function rock(d: BigWallDoc, colour: THREE.Texture, turn: THREE.Texture, G: Grain | null, sun: N | null, far: Afar | null): THREE.MeshStandardNodeMaterial {
  const mat = solid(new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide }));
  const uv = varying(attribute('onWall', 'vec2')) as N, looks = varying(attribute('looks', 'vec3')) as N;
  const pN = property('vec3', 'wN'), pR = property('float', 'wR'), pA = property('float', 'wA'), pL = property('float', 'wL'), pW = property('vec3', 'wW'), pC = property('vec3', 'wC'), pO = property('vec3', 'wO'), pS = property('float', 'wS');
  mat.colorNode = Fn(() => {
    const p = vec3(positionWorld).toVar(), dx = dFdx(p).toVar(), dy = dFdy(p).toVar(), foot = max(length(dx), length(dy)).mul(0.5).add(length(dx).min(length(dy)).mul(0.5)).toVar();
    const t = texture(turn, uv).toVar(), F = normalize(vec3(looks.x, 0, looks.y)).toVar(), T = vec3(F.z, 0, F.x.negate()), q = t.rg.mul(2).sub(1).toVar();
    const n = normalize(T.mul(q.x).add(vec3(0, q.y, 0)).add(F.mul(max(float(1).sub(dot(q, q)), 0.02).sqrt()))).toVar();
    const col = texture(colour, uv).rgb.toVar();
    if (far) {
      const a = far.read(p, n, float(0), dx, dy, float(1), looks.z, true, true); // (a cleft as wide as a room was seen by whoever scanned it: none is made up)
      n.assign(normalize(n.sub(a.grad)));
      t.b.mulAssign(a.open);
      col.mulAssign(a.tint);
    }
    pR.assign(0.86);
    pL.assign(1);
    pA.assign(t.b);
    pN.assign(n);
    pC.assign(col);
    pW.assign(F);
    pS.assign(1);
    if (G) {
      const g = G.lay({ p, n }, dx, dy, foot, float(d.px), sun), on = smoothstep(d.px * 1.6, d.px * 0.5, foot).toVar();
      col.mulAssign(g.tint.sub(1).mul(on).add(1));
      pN.assign(normalize(n.sub(g.grad.sub(n.mul(dot(g.grad, n))).mul(on))));
      pR.assign(g.rough);
      pL.assign(g.lit.sub(1).mul(on).add(1));
      pA.mulAssign(g.open.sub(1).mul(on).add(1));
    }
    pO.assign(col);
    return vec4(col, 1);
  })();
  mat.receivedShadowPositionNode = positionWorld.add(vec3(looks.x, 0, looks.y).mul(length(positionWorld.sub(cameraPosition)).mul(0.004).add(0.3))) as never;
  mat.normalNode = transformNormalToView(pN);
  mat.roughnessNode = pR;
  mat.aoNode = pA;
  mat.metalnessNode = float(0);
  keeps(mat, pS, () => new RockLight({ wall: pW, rock: pC, own: pO, open: pA, shade: pS, lit: pL }));
  reuse(mat, { colour: pO, facing: pN, rough: pR, open: pA, light: pL }, null, () => { pS.assign(1); pW.assign(normalize(vec3(looks.x, 0, looks.y))); pC.assign(texture(colour, uv).rgb); });
  return mat;
}
