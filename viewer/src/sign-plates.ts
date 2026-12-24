// Boards on posts: thin metal with a face from the atlas or words in any two colours, a rolled edge, and a back with its
// clamps. Every board of an outline is one mesh near and one far, whatever is on it.
import * as THREE from 'three/webgpu';
import { Fn, abs, attribute, cameraPosition, clamp, cos, dot, float, floor, fract, length, max, min, mix, mod, normalize, oneMinus, positionGeometry, positionWorld, select, sin, smoothstep, sqrt, step, texture, transformNormalToView, varying, vec2, vec3, vec4 } from './nodes';
import { lampShape, thrownLight } from './lamplight';
import { noiseTexture } from './noise';
import type { Glow } from './instances';
import { CAP, REACH, type Board, type SignAtlas, type Word } from './sign-atlas';
import type { Outline } from './sign-faces';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** boards with words can point to the right or the left */
type Shape = Outline | 'point' | 'left';
/** how round the corners of each outline are, metres */
const ROUND: Record<Shape, number> = { octagon: 0.012, up: 0.035, down: 0.035, disc: 0, diamond: 0.035, rect: 0.022, house: 0.03, point: 0.012, left: 0.012 };
const UNIT: Record<Shape, [number, number][]> = {
  octagon: Array.from({ length: 8 }, (_, i): [number, number] => { const a = ((i + 0.5) * Math.PI) / 4, r = 0.5 / Math.cos(Math.PI / 8); return [Math.cos(a) * r, Math.sin(a) * r]; }),
  up: [[0.5, -0.5], [0, 0.5], [-0.5, -0.5]], down: [[0.5, 0.5], [-0.5, 0.5], [0, -0.5]], diamond: [[0.5, 0], [0, 0.5], [-0.5, 0], [0, -0.5]], rect: [[0.5, -0.5], [0.5, 0.5], [-0.5, 0.5], [-0.5, -0.5]],
  house: [[0.5, -0.5], [0.5, 0.06], [0, 0.5], [-0.5, 0.06], [-0.5, -0.5]], disc: [], point: [[0.5, 0], [0.42, 0.5], [-0.5, 0.5], [-0.5, -0.5], [0.42, -0.5]], left: [[-0.5, 0], [-0.42, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.42, 0.5]],
};
const enum Part { front, rim, back, clamp }

/** One outline at the origin, facing +z: `position` is scaled by the board's size, `nudge` is metres on top of that. */
function shape(kind: Shape, near: boolean): THREE.BufferGeometry {
  const pos: number[] = [], add: number[] = [], nor: number[] = [], ix: number[] = [], ring: [number, number, number, number][] = [];
  if (kind === 'disc') { const n = near ? 40 : 14; for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; ring.push([Math.cos(a) / 2, Math.sin(a) / 2, 0, 0]); } }
  else {
    const P = UNIT[kind], n = P.length, R = ROUND[kind];
    P.forEach(([x, y], i) => {
      const [ax, ay] = P[(i + n - 1) % n], [bx, by] = P[(i + 1) % n], la = Math.hypot(x - ax, y - ay), lb = Math.hypot(bx - x, by - y);
      const na = Math.atan2(-(x - ax) / la, (y - ay) / la), nb0 = Math.atan2(-(bx - x) / lb, (by - y) / lb), nb = nb0 < na ? nb0 + Math.PI * 2 : nb0, half = (nb - na) / 2, back = R / Math.cos(half), mid = na + half;
      if (!near) { ring.push([x, y, 0, 0]); return; }
      for (let k = 0; k <= 4; k++) { const a = na + ((nb - na) * k) / 4; ring.push([x, y, Math.cos(a) * R - Math.cos(mid) * back, Math.sin(a) * R - Math.sin(mid) * back]); }
    });
  }
  const put = (x: number, y: number, z: number, u: number, v: number, part: Part, n: [number, number, number]): number => { pos.push(x, y, z); add.push(u, v, part); nor.push(...n); return pos.length / 3 - 1; };
  const T = near ? 0.0016 : 0.001, n = ring.length;
  for (const f of [1, -1]) {
    const c = put(0, 0, T * f, 0, 0, f > 0 ? Part.front : Part.back, [0, 0, f]), q = ring.map(([x, y, u, v]) => put(x, y, T * f, u, v, f > 0 ? Part.front : Part.back, [0, 0, f]));
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; if (f > 0) ix.push(c, q[i], q[j]); else ix.push(c, q[j], q[i]); }
  }
  if (near) {
    for (let i = 0; i < n; i++) {
      const p = ring[i], q = ring[(i + 1) % n], ex = q[0] + q[2] - p[0] - p[2], ey = q[1] + q[3] - p[1] - p[3], l = Math.hypot(ex, ey) || 1, m: [number, number, number] = [ey / l, -ex / l, 0];
      const a = put(p[0], p[1], T, p[2], p[3], Part.rim, m), b = put(q[0], q[1], T, q[2], q[3], Part.rim, m), c = put(q[0], q[1], -T, q[2], q[3], Part.rim, m), d = put(p[0], p[1], -T, p[2], p[3], Part.rim, m);
      ix.push(a, d, b, b, d, c);
    }
    // two clamps round the post behind, each a strip and two bolt heads
    const block = (y: number, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): void => {
      for (const [axis, s] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, -1]] as const) {
        const m: [number, number, number] = [axis === 0 ? s : 0, axis === 1 ? s : 0, axis === 2 ? s : 0], X = [x0, x1], Y = [y0, y1], Z = [z0, z1];
        const c = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([i, j]) => axis === 0 ? [s > 0 ? x1 : x0, Y[i], Z[j]] : axis === 1 ? [X[j], s > 0 ? y1 : y0, Z[i]] : [X[j], Y[i], s > 0 ? z1 : z0]);
        const v = c.map(([x, h, z]) => put(0, y, z, x, h, Part.clamp, m));
        if (s > 0) ix.push(v[0], v[1], v[2], v[0], v[2], v[3]); else ix.push(v[0], v[2], v[1], v[0], v[3], v[2]);
      }
    };
    for (const y of kind === 'up' ? [-0.34, 0.02] : kind === 'down' ? [0.34, -0.02] : [0.27, -0.27]) {
      block(y, -0.075, 0.075, -0.016, 0.016, -0.02, -T);
      for (const x of [-0.052, 0.052]) block(y, x - 0.009, x + 0.009, -0.009, 0.009, -0.029, -0.02);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('nudge', new THREE.Float32BufferAttribute(add, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(ix);
  return g;
}

export interface Plate { x: number; y: number; z: number; yaw: number; seed: number; /** how far it has been knocked round */ roll?: number }
/** how a lettered board is edged: not at all, a thin line in the ink's colour inside the edge, or a green band as in France */
export const enum Edge { none, line, green }

interface Row { at: number[]; rect: number[]; size: number[]; hue: number[]; near: THREE.Mesh; far: THREE.Mesh; bufs: THREE.InstancedBufferAttribute[][] }
const KEYS = ['at', 'rect', 'size', 'hue'] as const;
/** how far a board is drawn with its edge and clamps, and at all: metres */
const NEAR = 22, FAR = 240;

export class Plates {
  readonly group = new THREE.Group();
  private readonly rows = new Map<Shape, Row>();
  count = 0;
  triangles = 0;
  constructor(private readonly atlas: SignAtlas) {}

  private row(k: Shape): Row {
    let r = this.rows.get(k);
    if (!r) this.rows.set(k, (r = { at: [], rect: [], size: [], hue: [], near: null!, far: null!, bufs: [] }));
    return r;
  }
  private readonly due: (() => void)[] = [];

  /** A board with a face of its own, `scale` times its usual size. */
  face(b: Board, p: Plate, scale = 1): void {
    const r = this.row(b.out);
    this.due.push(() => r.rect.push(b.spot.x, b.spot.y, b.spot.w, b.spot.h));
    r.at.push(p.x, p.y, p.z, p.yaw); r.size.push(b.w * scale, b.h * scale, p.seed, p.roll ?? 0); r.hue.push(0xffffff, 0, 0, 0);
    this.count++;
  }
  /** A line of words on a board of one colour, capitals `cap` metres tall. */
  words(t: Word, p: Plate, w: number, h: number, cap: number, ground: number, ink: number, edge: Edge = Edge.none, out: 'rect' | 'point' | 'left' = 'rect', clamps = true): void {
    const r = this.row(out);
    this.due.push(() => r.rect.push(t.spot.x, t.spot.y, t.spot.w, t.spot.h));
    r.at.push(p.x, p.y, p.z, p.yaw); r.size.push(w, h, p.seed, p.roll ?? 0); r.hue.push(ground, ink, cap / CAP, edge + (clamps ? 0 : 4));
    this.count++;
  }

  build(g: Glow, back: number): void {
    for (const f of this.due) f();
    if (!this.count) return;
    const m = plateMaterial(this.atlas, g, back);
    for (const [k, r] of this.rows) for (const near of [true, false]) {
      const s = shape(k, near), i = new THREE.InstancedBufferGeometry();
      for (const a of ['position', 'nudge', 'normal']) i.setAttribute(a, s.attributes[a]);
      i.setIndex(s.index);
      const bufs = KEYS.map((a) => { const b = new THREE.InstancedBufferAttribute(new Float32Array(r[a].length), 4); b.setUsage(THREE.DynamicDrawUsage); i.setAttribute(a, b); return b; });
      const mesh = new THREE.Mesh(i, m);
      mesh.frustumCulled = false; mesh.visible = false; mesh.receiveShadow = true; mesh.castShadow = near;
      r[near ? 'near' : 'far'] = mesh; r.bufs.push(bufs);
      this.group.add(mesh);
    }
  }

  fill(e: THREE.Vector3, dir: THREE.Vector3, cosH: number, zoom: number): void {
    this.triangles = 0;
    for (const r of this.rows.values()) {
      const n = [0, 0];
      for (let i = 0; i < r.at.length; i += 4) {
        const dx = r.at[i] - e.x, dy = r.at[i + 1] - e.y, dz = r.at[i + 2] - e.z, L = Math.hypot(dx, dy, dz), big = Math.max(r.size[i], r.size[i + 1]);
        if (L > FAR * zoom * Math.min(1.4, 0.35 + big) || (L > 12 && dx * dir.x + dy * dir.y + dz * dir.z < cosH * L)) continue;
        const l = L < NEAR * zoom ? 0 : 1, k = n[l]++ * 4;
        KEYS.forEach((a, j) => { const out = r.bufs[l][j].array; for (let c = 0; c < 4; c++) out[k + c] = r[a][i + c]; });
      }
      [r.near, r.far].forEach((mesh, l) => {
        const g = mesh.geometry as THREE.InstancedBufferGeometry;
        mesh.visible = n[l] > 0;
        g.instanceCount = n[l];
        this.triangles += (n[l] * g.index!.count) / 3;
        if (n[l]) for (const b of r.bufs[l]) { b.clearUpdateRanges(); b.addUpdateRange(0, n[l] * 4); b.needsUpdate = true; }
      });
    }
  }
}

const unpack = (h: N): N => { const c = vec3(floor(h.div(65536)), floor(mod(h.div(256), 256)), mod(h, 256)).div(255); return c.mul(c).mul(c.mul(0.305).add(0.682)).add(c.mul(0.0125)); };

function plateMaterial(atlas: SignAtlas, g: Glow, backColour: number): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial();
  const at = attribute('at', 'vec4') as N, size = attribute('size', 'vec4') as N, nudge = attribute('nudge', 'vec3') as N, hue = attribute('hue', 'vec4') as N, seed = size.z, luck = (k: number): N => fract(seed.mul(k));
  // boards back to back have no clamps, which would come out through each other's faces
  const kept = select(nudge.z.greaterThan(2.5).and(hue.w.greaterThan(3.5)), float(0), float(1)) as N;
  const flat = positionGeometry.xy.mul(size.xy).add(nudge.xy).mul(kept) as N, cs = cos(at.w), sn = sin(at.w), cr = cos(size.w), sr = sin(size.w);
  const turn = (v: N): N => { const x = v.x.mul(cr).sub(v.y.mul(sr)), y = v.x.mul(sr).add(v.y.mul(cr)); return vec3(x.mul(cs).add(v.z.mul(sn)), y, v.z.mul(cs).sub(x.mul(sn))); };
  // one in nine has a corner bent by something that backed into it, the rest are only not quite flat
  const curl = smoothstep(0.88, 1, luck(37.7)).mul(0.5).add(0.03), far = max(flat.x.mul(select(luck(5.3).lessThan(0.5), float(1), float(-1))).add(flat.y.mul(luck(9.1).sub(0.5))), 0);
  m.positionNode = Fn(() => turn(vec3(flat, positionGeometry.z.mul(kept).add(far.mul(far).mul(curl).mul(step(hue.w, 3.5))))).add(at.xyz))();
  const nW = normalize(varying(turn(attribute('normal', 'vec3')))) as N;
  m.normalNode = transformNormalToView(nW);

  const p = varying(flat) as N, half = varying(size.xy.mul(0.5)) as N, part = varying(nudge.z) as N, front = oneMinus(step(0.5, part)), rect = varying(attribute('rect', 'vec4')) as N, h = varying(vec4(hue.xyz, mod(hue.w, 4))) as N, luck0 = varying(seed) as N;
  // the picture's face
  const page = vec2(...atlas.size.faces), u = p.div(half).mul(0.5).add(0.5), uv = rect.xy.add(vec2(u.x, oneMinus(u.y)).mul(rect.zw)).div(page), pic = texture(atlas.faces, uv).rgb as N;
  // or words: so many metres to a pixel of theirs
  const lp = vec2(...atlas.size.letters), per = max(h.z, 1e-6), q = vec2(p.x, p.y.negate()).div(per).add(vec2(rect.z.mul(0.5), float(27))), inside = step(0, q.x).mul(step(q.x, rect.z)).mul(step(0, q.y)).mul(step(q.y, rect.w));
  const d = texture(atlas.letters, rect.xy.add(clamp(q, vec2(0.5), rect.zw.sub(0.5))).div(lp)).r.sub(0.5).mul(2 * REACH), fuzz = max(length(vec2(q.x.dFdx(), q.y.dFdx())), length(vec2(q.x.dFdy(), q.y.dFdy()))) as N;
  const ink = clamp(d.div(max(fuzz, 0.35)).add(0.5), 0, 1).mul(inside), ground = varying(unpack(hue.x)) as N, letter = varying(unpack(hue.y)) as N;
  const edge = min(half.x.sub(abs(p.x)), half.y.sub(abs(p.y))) as N, soft = fuzz.mul(per).max(0.0006), lineAt = smoothstep(soft.negate(), soft, edge.sub(0.007)).mul(smoothstep(soft, soft.negate(), edge.sub(0.012)));
  const band = smoothstep(soft, soft.negate(), edge.sub(0.022)), word = mix(mix(mix(ground, vec3(0.012, 0.17, 0.075), band.mul(step(1.5, h.w))), letter, lineAt.mul(step(0.5, h.w)).mul(step(h.w, 1.5))), letter, ink);
  const face = mix(word, pic, step(h.z, 1e-7)) as N;
  // years of sun take the red and the ink out, rain leaves streaks under the top edge and grime along the foot
  const n1 = texture(noiseTexture(), p.div(0.9).add(luck0.mul(13))).rgb as N, n2 = texture(noiseTexture(), p.mul(vec2(3.4, 0.35)).add(luck0.mul(29))).rgb as N, old = fract(luck0.mul(17.3)) as N;
  const grey = dot(face, vec3(0.3, 0.55, 0.15)), pale = mix(face, mix(vec3(grey), vec3(0.5, 0.49, 0.45), 0.55), old.mul(old).mul(0.2));
  const dirt = smoothstep(0.45, 0.85, n2.r.add(old.mul(0.25))).mul(0.22).add(smoothstep(0.55, 0.8, n1.g).mul(0.10)).add(smoothstep(0.35, 0, u.y).mul(0.10).mul(n1.r)).mul(old.mul(0.8).add(0.25));
  // what the sheeting is made of shows from a step away: cells a few millimetres across
  const near = smoothstep(2.2, 0.7, length(cameraPosition.sub(positionWorld))) as N, cell = abs(fract(vec2(p.x.add(p.y.mul(0.577)), p.x.sub(p.y.mul(0.577))).div(0.0044)).sub(0.5)), weave = mix(float(1), float(0.93).add(smoothstep(0.42, 0.5, max(cell.x, cell.y)).mul(0.12)), near);
  // a sticker or two behind, now and then one in front
  const stick = (centre: N, k: number, share: number, on: N): N => {
    const s = floor(fract(luck0.mul(k)).mul(4)), c = p.sub(centre).div(0.082).add(0.5), cellAt = vec2(mod(s, 2), floor(s.div(2))), sheet = sheetOf(atlas), v = sheet.xy.add(cellAt.add(vec2(c.x, oneMinus(c.y))).mul(sheet.zw).mul(0.5)).div(page);
    return vec4(texture(atlas.faces, v).rgb, on.mul(step(0, c.x)).mul(step(c.x, 1)).mul(step(0, c.y)).mul(step(c.y, 1)).mul(step(fract(luck0.mul(k * 1.7)), share)));
  };
  const back = part.sub(2).abs().lessThan(0.5).select(float(1), float(0)) as N, s1 = stick(vec2(fract(luck0.mul(51)).sub(0.5).mul(half.x), half.y.mul(-0.4)), 71.3, 0.3, back), s2 = stick(vec2(half.x.mul(0.45), half.y.mul(-0.55)), 43.9, 0.045, front.mul(step(0.2, half.y)));
  const metal = vec3(...lin(backColour)).mul(n1.r.mul(0.35).add(0.8)).mul(oneMinus(n2.g.mul(0.2)));
  const plain = mix(pale.mul(oneMinus(dirt)).mul(weave), s2.rgb, s2.a) as N, shown = select(front.greaterThan(0.5), plain, mix(metal, s1.rgb, s1.a));
  m.colorNode = vec4(shown, 1);
  const bare = backColour < 0x303030 ? 0 : 0.5; // painted black, or left as metal
  m.roughnessNode = mix(float(0.5), float(0.36).add(dirt), front);
  m.metalnessNode = oneMinus(front).mul(oneMinus(s1.a)).mul(bare);
  // sheeting sends light back where it came from: at night boards stand out a little from what is round them
  const eye = normalize(cameraPosition.sub(positionWorld)), sees = max(dot(eye, varying(turn(vec3(0, 0, 1)))), 0);
  m.emissiveNode = plain.mul(front).mul(sqrt(sees)).mul(g.sky.darkness).mul(g.screen).mul(0.055).add(shown.mul(lampShape(positionWorld, nW, float(2.4)).add(thrownLight(positionWorld, nW, float(2.4)))));
  return m;
}
const sheetOf = (a: SignAtlas): N => { const s = a.board('stickers').spot; return vec4(s.x, s.y, s.w, s.h); };
const lin = (h: number): [number, number, number] => { const c = new THREE.Color().setHex(h); return [c.r, c.g, c.b]; };
