// Draws the things on the pavement: one mesh for each kind and level of detail, holding whichever of them are in reach.
// Beside them: the glow round every lamp, the wires, and what lies flat in the road.
import { flat } from './flat';
import * as THREE from 'three/webgpu';
import {
  Fn, If, abs, atan, attribute, cameraPosition, cameraWorldMatrix, clamp, cos, cross, dFdx, dFdy, dot, exp2, float, floor, fract, int, ivec2, length, max, min, mix, mod, normalize, oneMinus, positionGeometry, positionWorld, property, renderGroup, select, sin,
  smoothstep, sqrt, step, texture, textureLoad, transformNormalToView, uniform, varying, vec2, vec3, vec4,
} from './nodes';
import { PLATE, isPlate, numbered, readPlate } from './bike-plates';
import { adds, solid } from './casters';
import { lampLight, lampShape, thrownLight } from './lamplight';
import { noiseTexture } from './noise';
import { GLOW, type Prop } from './props';
import type { Floor } from './floor';
import type { Sky } from './sky';
import { pitSoil } from './tree-pits';
import { worn } from './worn';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
type V3 = [number, number, number];

/** What the lamps need to know each frame. */
export class Glow {
  /** a lamp that should look bright, whatever the eye is used to */
  readonly screen = uniform(1).setGroup(renderGroup) as N;
  /** metres a pixel covers, at one metre away */
  readonly pixel = uniform(0.001).setGroup(renderGroup) as N;
  /** one texel for each thing that changes: 0 go, 1 amber, 2 stop; or for people 0 wait, 1 walk, 3 dark, and then the bars lit of the two figures that count down */
  readonly states: THREE.DataTexture;
  constructor(readonly sky: Sky, clocks: number, readonly america: boolean) {
    this.states = new THREE.DataTexture(new Uint8Array(Math.max(1, clocks) * 4), Math.max(1, clocks), 1);
    this.states.needsUpdate = true;
  }
  /** Is the lamp of this sort, on this clock, lit? */
  lit(glow: N, clock: N): N {
    const t = floor(textureLoad(this.states, ivec2(int(clock.add(0.5)), 0), int(0)).mul(255).add(0.5)), s = t.r, bar = glow.sub(GLOW.count), bars = select(bar.lessThan(6.5), t.g, t.b), one = step(0.25, fract(floor(bars.div(exp2(floor(mod(bar.add(0.5), 7)))).add(0.001)).mul(0.5))), is = (a: N, b: number): N => step(abs(a.sub(b)), 0.5);
    return is(glow, GLOW.red).mul(is(s, 2)).add(is(glow, GLOW.amber).mul(is(s, 1))).add(is(glow, GLOW.green).mul(is(s, 0))).add(is(glow, GLOW.wait).mul(is(s, 0))).add(is(glow, GLOW.walk).mul(is(s, 1))).add(step(GLOW.count - 0.5, glow).mul(one));
  }
  hue(glow: N): N {
    const wait = this.america ? vec3(1, 0.30, 0.05) : vec3(1, 0.05, 0.02), walk = this.america ? vec3(0.9, 0.95, 1) : vec3(0.05, 1, 0.45);
    return select(glow.lessThan(2.5), vec3(1, 0.02, 0.006), select(glow.lessThan(3.5), vec3(1, 0.26, 0.004), select(glow.lessThan(4.5), vec3(0.01, 0.85, 0.26), select(glow.lessThan(5.5), wait, select(glow.lessThan(7.5), walk, wait)))));
  }
}

/** `?slim=off`: posts are as thin as they are */
const SLIM = !(typeof location !== 'undefined' && new URLSearchParams(location.search).get('slim') === 'off');

const unpack = (h: N): N => vec3(floor(h.div(65536)), floor(mod(h.div(256), 256)), mod(h, 256)).div(255);

export function propMaterial(g: Glow, glass = false, /** the number plates of what stands about on two wheels */ plates: THREE.DataTexture | null = null): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial(glass ? { transparent: true, depthWrite: false, side: THREE.DoubleSide } : {});
  // at: place and yaw. more: clock, stretch of an arm, a colour, how strong its lamp is
  const at = attribute('at', 'vec4') as N, more = attribute('more', 'vec4') as N, paint = varying(glass ? attribute('paint', 'vec3') : numbered(attribute('paint', 'vec3'), at.x.mul(1.7).add(at.z.mul(2.3)), plates)) as N, stuff = varying(attribute('stuff', 'vec3')) as N;
  const cs = cos(at.w), sn = sin(at.w), turn = (v: N): N => vec3(v.x.mul(cs).add(v.z.mul(sn)), v.y, v.z.mul(cs).sub(v.x.mul(sn)));
  const stands = (eye: boolean): N => Fn(() => {
    const p = vec3(positionGeometry).toVar();
    p.z.assign(select(p.z.greaterThan(0.4).and(more.y.greaterThan(0)), p.z.sub(0.4).mul(more.y).add(0.4), p.z));
    // feet go down into sloping ground
    p.y.assign(select(abs(p.y).lessThan(0.0005), float(-0.3), p.y));
    // a post made too tall is let down to its height: what is over 1.2 m sinks, and no further than that
    p.y.assign(select(p.y.greaterThan(1.2).and(more.y.lessThan(0)), max(p.y.add(more.y), 1.2), p.y));
    // what one lamp shows in several shapes, one over another: those that are out lie behind the panel
    if (g.america) { const c = attribute('stuff', 'vec3').z as N; p.z.subAssign(step(GLOW.wait - 0.5, c).mul(step(c, PLATE - 0.5)).mul(step(0.5, abs(c.sub(GLOW.tint)))).mul(oneMinus(clamp(g.lit(c, more.x), 0, 1))).mul(0.02)); }
    const w = turn(p).add(at.xyz).toVar();
    // A post thinner than a drawn pixel falls between them: drawn at 0.4 of the screen's sharpness, a bridge's lamps hung in the air with no middle to their
    // posts. The eye has it three quarters of a pixel wide at least, and never more than three times as thick as it is. (To the sides alone: made thicker toward the eye, it came through
    // the sign it carries. Its shade is as thick as the thing itself.)
    if (eye && !glass) { const r = fract(attribute('stuff', 'vec3').z as N), least = min(length(w.sub(cameraPosition)).mul(g.pixel).mul(0.375), r.mul(3)), n = turn(attribute('normal', 'vec3')), to = normalize(w.sub(cameraPosition)); w.addAssign(n.sub(to.mul(dot(n, to))).mul(max(least.sub(r), 0)).mul(step(0.002, r))); }
    return w;
  })();
  m.positionNode = stands(SLIM);
  if (SLIM && !glass) (m as N).castShadowPositionNode = stands(false);
  const nO = varying(attribute('normal', 'vec3')) as N, pO = varying(vec3(positionGeometry)) as N, skin = floor(stuff.y.add(0.02)).toVar(), metal = clamp(stuff.y.sub(skin), 0, 1);
  const tint = varying(unpack(more.z)) as N, glow = stuff.z;
  const own = property('vec3', 'propOwn') as N, rough = property('float', 'propRough') as N, nW = property('vec3', 'propLie') as N;
  const lot = varying(vec4(cs, sn, at.x.mul(0.31).add(at.z.mul(0.17)), at.y)) as N; // (one parcel: a card hands sixteen things on from corners to pixels, and no more)
  m.colorNode = Fn(() => { // (worked out first of all: the gloss and the lie of it are read from here)
    const n = normalize(nO).toVar();
    own.assign(mix(paint, tint.mul(tint), step(abs(glow.sub(GLOW.tint)), 0.5))); rough.assign(stuff.x);
    if (!glass) n.assign(worn(pO, n, lot.z, select(glow.greaterThan(0.5).and(abs(glow.sub(GLOW.tint)).greaterThan(0.5)), float(6), skin), positionWorld.sub(cameraPosition).length(), own, rough));
    if (plates) If(isPlate(glow), () => { own.assign(readPlate(plates, paint)); rough.assign(stuff.x); });
    nW.assign(normalize(vec3(n.x.mul(lot.x).add(n.z.mul(lot.y)), n.y, n.z.mul(lot.x).sub(n.x.mul(lot.y)))));
    return vec4(own, glass ? 0.22 : 1);
  })();
  m.normalNode = transformNormalToView(nW);
  if (!glass) solid(m);
  m.roughnessNode = rough;
  m.metalnessNode = metal;
  if (glass) return m;
  const code = attribute('stuff', 'vec3').z as N, lamp = step(abs(code.sub(GLOW.lamp)), 0.5), lens = step(1.5, code).mul(step(code, PLATE - 0.5)).mul(oneMinus(step(abs(code.sub(GLOW.tint)), 0.5)));
  const high = positionWorld.y.sub(lot.w), lampLight = unpack(more.z).mul(more.w).mul(g.sky.darkness).mul(5);
  m.emissiveNode = varying(lampLight.mul(lamp).add(g.hue(code).mul(g.lit(code, more.x)).mul(lens).mul(0.45))).mul(g.screen)
    .add(own.mul(oneMinus(metal.mul(0.5))).mul(lampShape(positionWorld, nW, high).add(thrownLight(positionWorld, nW, high)))); // and what falls on it from lamps, shops and sunlit walls
  return m;
}

/** Everything of one kind, wherever it stands. */
export class Stock {
  /** triangles drawn of it now */
  triangles = 0;
  readonly at: number[] = [];
  readonly more: number[] = [];
  private readonly meshes: THREE.Mesh[] = [];
  private readonly bufs: [THREE.InstancedBufferAttribute, THREE.InstancedBufferAttribute][] = [];
  constructor(readonly prop: Prop) {}

  add(x: number, y: number, z: number, yaw: number, more: { clock?: number; stretch?: number; tint?: number; power?: number } = {}): void {
    this.at.push(x, y, z, yaw);
    this.more.push(more.clock ?? 0, more.stretch ?? 1, more.tint ?? 0xffffff, more.power ?? 0);
  }

  build(mat: THREE.Material, into: THREE.Group): void {
    const n = this.at.length / 4;
    for (const shape of [this.prop.near, this.prop.far]) {
      const g = new THREE.InstancedBufferGeometry();
      for (const k of ['position', 'normal', 'paint', 'stuff']) g.setAttribute(k, shape.attributes[k]);
      g.setIndex(shape.index);
      const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4), b = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
      a.setUsage(THREE.DynamicDrawUsage); b.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('at', a); g.setAttribute('more', b);
      const mesh = new THREE.Mesh(g, mat);
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.castShadow = !this.meshes.length && !mat.transparent;
      mesh.receiveShadow = true;
      this.meshes.push(mesh);
      this.bufs.push([a, b]);
      into.add(mesh);
    }
  }

  /** Pick out what is in reach. */
  fill(e: THREE.Vector3, dir: THREE.Vector3, cosH: number, zoom: number): void {
    const r0 = this.prop.reach[0] * zoom, r1 = this.prop.reach[1] * zoom, n = [0, 0], A = this.at, M = this.more;
    for (let i = 0; i < A.length; i += 4) {
      const dx = A[i] - e.x, dy = A[i + 1] + this.prop.mid - e.y, dz = A[i + 2] - e.z;
      if (Math.abs(dx) > r1 || Math.abs(dz) > r1) continue;
      const L = Math.hypot(dx, dy, dz);
      if (L > r1 || (L > 60 && dx * dir.x + dy * dir.y + dz * dir.z < cosH * L)) continue;
      const l = L < r0 ? 0 : 1, k = n[l]++ * 4, a = this.bufs[l][0].array, b = this.bufs[l][1].array;
      for (let c = 0; c < 4; c++) { a[k + c] = A[i + c]; b[k + c] = M[i + c]; }
    }
    this.triangles = 0;
    for (const l of [0, 1]) {
      this.triangles += (n[l] * this.meshes[l].geometry.index!.count) / 3;
      this.meshes[l].visible = n[l] > 0;
      (this.meshes[l].geometry as THREE.InstancedBufferGeometry).instanceCount = n[l];
      if (!n[l]) continue;
      for (const b of this.bufs[l]) { b.clearUpdateRanges(); b.addUpdateRange(0, n[l] * 4); b.needsUpdate = true; }
    }
  }
}

/** A flat square, one for each of `n`. */
export const quad = (n: number, sets: Record<string, [number[], number]>): THREE.InstancedBufferGeometry => {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  for (const k in sets) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(sets[k][0]), sets[k][1]));
  g.instanceCount = n;
  return g;
};
export const still = (g: THREE.BufferGeometry, m: THREE.Material): THREE.Mesh => {
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  return mesh;
};

export interface Halo { x: number; y: number; z: number; r: number; power: number; tone: V3; /** where it shines, and how much of it shows from behind */ face: V3; back: number; glow: number; clock: number }

/** Light spread in the eye and the air round a lamp. Far off it is all that is left of one: never smaller than a pixel or two. `beyond`: none within so many metres of the eye, where no post stands under it. */
export function halos(list: Halo[], g: Glow, beyond = 0): THREE.Mesh {
  const geo = quad(list.length, {
    at: [list.flatMap((h) => [h.x, h.y, h.z, h.r]), 4], tone: [list.flatMap((h) => [...h.tone, h.power]), 4], face: [list.flatMap((h) => [...h.face, h.back]), 4], code: [list.flatMap((h) => [h.glow, h.clock]), 2],
  });
  const m = adds(new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false }));
  const at = attribute('at', 'vec4') as N, tone = attribute('tone', 'vec4') as N, face = attribute('face', 'vec4') as N, code = attribute('code', 'vec2') as N;
  const to = cameraPosition.sub(at.xyz), d = length(to).toVar(), u = to.div(max(d, 0.01)), least = g.pixel.mul(d).mul(1.7), size = max(at.w, least);
  const on = select(code.x.lessThan(1.5), beyond ? smoothstep(beyond, beyond * 2, d) : float(1), g.lit(code.x, code.y));
  m.positionNode = at.xyz.add(u.mul(min(0.45, d.mul(0.3)))).add(cameraWorldMatrix[0].xyz.mul(positionGeometry.x).add(cameraWorldMatrix[1].xyz.mul(positionGeometry.y)).mul(size).mul(on));
  const shown = mix(face.w, float(1), smoothstep(-0.12, 0.3, dot(face.xyz, u)));
  // what is smaller than its pixel is dimmer for it, but less than it ought to be: that is how lamps look down a long street
  // (ten thousand of them over a town at that rate are a carpet of white balls: there each is nearer to what it is, and the streets are strings of small warm lights)
  const own = clamp(at.w.div(size), 0, 1), thin = (beyond ? own.pow(1.2).mul(0.85) : sqrt(own)).mul(smoothstep(4500, 1500, d));
  const light = varying(select(code.x.lessThan(1.5), tone.rgb, g.hue(code.x)).mul(tone.w).mul(shown).mul(thin).mul(on)).mul(g.sky.darkness).mul(g.screen);
  const far = varying(smoothstep(1, 2.5, least.div(at.w))), r = length(varying(positionGeometry.xy)), v = clamp(oneMinus(r), 0, 1);
  m.colorNode = vec4(light.mul(mix(v.mul(v).mul(v).mul(0.9).add(v.pow(12).mul(9)), v.mul(5), far)), 1);
  const mesh = still(geo, m);
  mesh.renderOrder = 20;
  return mesh;
}

export interface Wire { a: V3; b: V3; /** how far it hangs below the straight line at its middle */ sag: number; r: number }

/** Wires as ribbons that face the eye. One thinner than a pixel is drawn a pixel wide and that much fainter, with soft edges. */
export function wires(list: Wire[], g: Glow): THREE.Mesh {
  const K = 14, geo = new THREE.InstancedBufferGeometry(), p: number[] = [], ix: number[] = [];
  for (let i = 0; i <= K; i++) p.push(i / K, -1, 0, i / K, 1, 0);
  for (let i = 0; i < K; i++) ix.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
  geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  geo.setIndex(ix);
  geo.setAttribute('wireA', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((w) => [...w.a, w.sag])), 4));
  geo.setAttribute('wireB', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((w) => [...w.b, w.r])), 4));
  geo.instanceCount = list.length;
  const m = flat(new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  const a = attribute('wireA', 'vec4') as N, b = attribute('wireB', 'vec4') as N, t = positionGeometry.x as N;
  const q = mix(a.xyz, b.xyz, t).sub(vec3(0, a.w.mul(4).mul(t).mul(oneMinus(t)), 0)).toVar();
  const run = b.xyz.sub(a.xyz).add(vec3(0, a.w.mul(-4).mul(oneMinus(t.mul(2))), 0)), to = cameraPosition.sub(q), d = length(to), px = d.mul(g.pixel), thick = max(b.w, px.mul(0.5)), w = thick.add(px.mul(0.6));
  const over = normalize(cross(run, to).add(vec3(1e-5, 0, 0))).toVar();
  m.positionNode = q.add(over.mul(w).mul(positionGeometry.y));
  const lit = g.sky.key.mul(0.005).add(g.sky.clear(vec3(0.01, 1, 0.01)).mul(0.012)), off = abs(varying(positionGeometry.y)).mul(varying(w));
  // close by it is round, light on top, and a thick one is a bundle: strands wound about each other
  const near = smoothstep(1.5, 5, varying(thick).div(varying(px))), up = varying(over.y).mul(varying(positionGeometry.y)), long = varying(t.mul(length(b.xyz.sub(a.xyz)))),
    strand = abs(fract(varying(positionGeometry.y).mul(1.4).add(long.mul(1.7))).sub(0.5)).mul(2), round = up.mul(0.5).add(0.5).pow(2).mul(3.2).add(0.35).mul(mix(float(1), strand.mul(0.9).add(0.45), smoothstep(0.012, 0.018, varying(b.w))));
  m.colorNode = vec4(lit.mul(mix(float(1), round, near)), clamp(varying(thick).sub(off).div(varying(px)).add(0.5), 0, 1).mul(varying(b.w.div(thick).mul(smoothstep(320, 200, d)))));
  const mesh = still(geo, m);
  mesh.renderOrder = 5;
  return mesh;
}

export interface Plate { x: number; y: number; z: number; yaw: number; nx: number; nz: number; kind: Lid; seed: number }
/** A round cover, a drain; and round a tree's trunk a square of soil, a longer bed of it, an iron grate. */
export const enum Lid { cover, drain, soil, bed, iron, valve, /** a drain as wide as an old street's line of flat stones */ sump }

const FILLED = new Set('DE AT CH NL PL CZ LU DK HU SK SI'.split(' ')), OBLONG = new Set('GB IE HK SG MY'.split(' ')), STUDS = new Set('US CA AU NZ PH'.split(' '));
/** How far the iron of a cover stands up at p, 0 to 1, by what each country casts on it. */
function casting(p: N, cc: string): N {
  const r = length(p) as N, a = atan(p.y, p.x) as N, on = (d: N, w: number): N => smoothstep(0.0016, -0.0016, abs(d).sub(w)), studs = (size: number, fill: number): N => { const c = abs(fract(p.div(size)).sub(0.5)); return smoothstep(fill / 2 + 0.05, fill / 2 - 0.05, max(c.x, c.y)); };
  const seam = oneMinus(on(r.sub(0.302), 0.0035)), hole = oneMinus(smoothstep(0.013, 0.010, length(vec2(abs(p.x).sub(0.24), p.y))));
  if (OBLONG.has(cc)) { // two halves meeting on a slant, chequered
    const edge = max(abs(p.x).sub(0.30), abs(p.y).sub(0.22)), lid = smoothstep(-0.014, -0.018, edge), c = abs(fract(vec2(p.x.add(p.y), p.x.sub(p.y)).div(0.055)).sub(0.5)), split = oneMinus(on(p.x.mul(0.22).sub(p.y.mul(0.30)).div(0.372), 0.003));
    return max(smoothstep(0.36, 0.30, max(c.x, c.y)).mul(lid).mul(split), step(-0.005, edge));
  }
  if (FILLED.has(cc)) { const cross = min(abs(p.x), abs(p.y)); return max(max(on(r.sub(0.28), 0.02), on(r.sub(0.33), 0.018)), on(r.sub(0.13), 0.012)).max(on(cross, 0.013).mul(step(r, 0.28))).mul(seam).mul(hole); }
  if (cc === 'JP') { // a flower in a ring of waves
    const petal = r.sub(cos(a.mul(5)).mul(0.055).add(0.135)), inner = r.sub(cos(a.mul(5).add(3.14)).mul(0.02).add(0.05)), wave = sin(a.mul(36)).mul(0.01).add(r).sub(0.25);
    return max(max(on(petal, 0.007), on(inner, 0.006)), max(on(wave, 0.005), max(on(r.sub(0.285), 0.005), studs(0.024, 0.6).mul(step(petal, -0.012)).mul(step(0.012, inner))))).max(on(r.sub(0.33), 0.018)).mul(seam);
  }
  if (STUDS.has(cc)) return max(studs(0.045, 0.62).mul(step(r, 0.262)).mul(step(0.062, r)), max(on(r.sub(0.28), 0.012), max(on(r.sub(0.326), 0.018), on(r.sub(0.048), 0.006)))).mul(seam).mul(hole);
  const spokes = abs(fract(a.div(6.2832).mul(24)).sub(0.5)).sub(0.5).negate().mul(r).mul(0.26);
  return max(max(on(spokes, 0.0055).mul(step(0.10, r)).mul(step(r, 0.262)), max(on(r.sub(0.092), 0.006), on(r.sub(0.18), 0.006))), max(max(on(r.sub(0.275), 0.012), on(r.sub(0.326), 0.018)), studs(0.03, 0.55).mul(step(r, 0.08)))).mul(seam).mul(hole);
}

/** What lies flat in the street: covers, drains, and the squares that trees stand in. */
export function plates(list: Plate[], cc: string, lying: Floor | null = null): THREE.Mesh {
  const geo = quad(list.length, { at: [list.flatMap((h) => [h.x, h.y, h.z, h.yaw]), 4], lie: [list.flatMap((h) => [h.nx, h.nz, h.kind, h.seed]), 4] });
  geo.setIndex([0, 2, 1, 0, 3, 2]); // face up
  const m = new THREE.MeshStandardNodeMaterial({ alphaTest: 0.5 }), grille = STUDS.has(cc) ? [0.46, 0.29] : [0.25, 0.25], oblong = OBLONG.has(cc), filled = FILLED.has(cc);
  m.userData.snow = 'paved'; m.userData.flat = true;
  const at = attribute('at', 'vec4') as N, told = attribute('lie', 'vec4') as N, small = step(4.5, told.z) as N, sump = step(5.5, told.z) as N, lie = vec4(told.xy, told.z.mul(oneMinus(small)).add(sump), told.w) as N, n = normalize(vec3(lie.x, 1, lie.y)), cs = cos(at.w), sn = sin(at.w);
  const flat = positionGeometry.xy.mul(select(lie.z.lessThan(0.5), vec2(0.60, 0.60), select(lie.z.lessThan(1.5), vec2(...grille), select(abs(lie.z.sub(3)).lessThan(0.5), vec2(1.05, 0.62), vec2(0.64, 0.64))))) as N, tree = step(1.5, lie.z) as N;
  const size = mix(float(1), mix(float(0.4), float(0.68), sump), small) as N, x = flat.x.mul(cs).add(flat.y.mul(sn)).mul(size), z = flat.y.mul(cs).sub(flat.x.mul(sn)).mul(size), w = at.xyz.add(vec3(x, x.mul(lie.x).add(z.mul(lie.y)).negate(), z)), d = cameraPosition.sub(w);
  // drawn a little toward the eye, so that ground a few millimetres off does not swallow it
  m.positionNode = select(length(d).lessThan(mix(float(70), float(180), tree)), w.add(n.mul(0.012)).add(d.mul(0.006)), vec3(0, -1e4, 0));
  const p = varying(flat) as N, kind = varying(lie.z) as N, grate = step(0.5, kind), pit = step(1.5, kind), iron = step(3.5, kind), seed = varying(lie.w), r = length(p);
  const lid = oblong ? step(max(abs(p.x).sub(0.30), abs(p.y).sub(0.22)), 0.02) as N : step(r, 0.345) as N;
  // cast iron: what stands up is polished by tyres and shoes, what lies low holds the dirt
  const slotAt = (q: N): N => smoothstep(0.30, 0.22, abs(fract(q.x.div(0.046)).sub(0.5))).mul(step(abs(q.x), grille[0] - 0.045)).mul(step(abs(q.y), grille[1] - 0.045)).mul(step(0.014, abs(abs(q.y).sub(grille[1] > 0.27 ? 0.085 : 0))));
  const close = smoothstep(16, 5, length(cameraPosition.sub(varying(w)))) as N, high = (q: N): N => mix(casting(q, cc), oneMinus(slotAt(q)), grate), e = 0.0022, up = high(p) as N;
  const lean = vec2(high(p.add(vec2(e, 0))).sub(high(p.sub(vec2(e, 0)))), high(p.add(vec2(0, e))).sub(high(p.sub(vec2(0, e))))).div(e * 2).mul(0.0035).mul(close).mul(oneMinus(pit)).mul(max(lid, grate)), c1 = varying(cs), s1 = varying(sn);
  // (worked out with the colour, which has the earth of a tree's square at hand)
  const pLean = property('vec2', 'plateLean') as N, pRough = property('float', 'plateRough') as N, pShade = property('vec3', 'plateShade') as N;
  m.normalNode = transformNormalToView(normalize(varying(n).sub(vec3(c1, 0, s1.negate()).mul(lean.x)).sub(vec3(s1, 0, c1).mul(lean.y)).add(vec3(pLean.x, 0, pLean.y))));
  const rust = texture(noiseTexture(), p.div(0.7).add(seed.mul(11))) as N, worn = mix(vec3(0.085, 0.080, 0.074), vec3(0.075, 0.052, 0.036), smoothstep(0.45, 0.75, rust.r).mul(0.7)), low = vec3(0.026, 0.023, 0.020).add(rust.g.mul(0.02));
  const poured = vec3(0.20, 0.19, 0.17).mul(rust.b.mul(0.4).add(0.75)), cover = mix(filled ? mix(poured, low, step(0.302, r)) : low, worn, up);
  const slot = slotAt(p);
  // trodden soil with leaves on it, edged with stone; or rings of iron bars with soil between them and round the trunk
  const hx = mix(float(0.64), float(1.05), pit.mul(oneMinus(step(0.5, abs(kind.sub(3)))))), hy = mix(float(0.64), float(0.62), pit.mul(oneMinus(step(0.5, abs(kind.sub(3)))))), edge = max(abs(p.x).sub(hx), abs(p.y).sub(hy)).negate(), fine = texture(noiseTexture(), p.div(0.9).add(seed.mul(7)));
  const setts = vec3(0.24, 0.235, 0.22).mul(fine.r.mul(0.5).add(0.7)).mul(mix(float(0.35), float(1), smoothstep(0.0, 0.012, min(edge, abs(edge.sub(0.095)))))), kerbed = step(edge, 0.095);
  const bars = step(0.42, fract(r.div(0.062))).mul(step(0.25, r)), spokes = step(abs(fract(atan(p.y, p.x).div(6.2832).mul(8)).sub(0.5)), float(0.035).div(r.max(0.1))).mul(step(0.23, r)), rimmed = max(step(edge, 0.05), step(abs(r.sub(0.24)), 0.018)), metal = clamp(max(max(bars, spokes), rimmed), 0, 1);
  // round it the tar that was cut to set it, filled again in a ring or a square, black at first
  // (one in three stands in the road's own tar, and has only a seam of dirt round it; what was broken out by hand is no circle)
  const luck = fract(seed.mul(7.31)) as N, sawn = step(fract(seed.mul(23.7)), 0.3) as N, spread = smoothstep(0.33, 1, luck).mul(0.26).add(0.335) as N;
  const far = mix(r.add(texture(noiseTexture(), p.div(1.7).add(seed.mul(5))).g.sub(0.5).mul(0.22).mul(smoothstep(0.35, 0.5, spread))), /* its corners never sharp */ abs(vec2(p.x, p.y.mul(luck.mul(0.5).add(0.85)))).pow(6).dot(vec2(1)).pow(1 / 6).add(0.03), sawn) as N;
  const ring = step(far, spread.add(rust.g.sub(0.5).mul(0.03))), rimmed_ = smoothstep(0.02, 0.004, spread.sub(far)).mul(0.6).add(smoothstep(0.375, 0.345, r).mul(0.5)).min(0.8), tar = mix(float(1), float(0.45), rimmed_).mul(mix(vec3(0.062), vec3(0.135, 0.132, 0.125), sqrt(fract(seed.mul(3.7)))).mul(texture(noiseTexture(), p.div(0.05)).b.mul(0.5).add(0.75)).mul(rust.b.mul(0.5).add(0.75))) as N;
  m.colorNode = Fn(() => {
    pLean.assign(vec2(0));
    const earth = oneMinus(mix(kerbed, metal, iron)).toVar(); // out here, since the metal of the grate is asked for once more below
    pRough.assign(mix(float(0.88), float(0.42), up.mul(max(lid, grate))));
    const col = mix(mix(tar, cover, lid), mix(worn, vec3(0.003), slot), grate).mul(seed.mul(0.4).add(0.8)).toVar();
    const w = positionWorld.toVar(), gx = dFdx(w).xz.toVar(), gy = dFdy(w).xz.toVar();
    If(pit.greaterThan(0.5), () => {
      const s = pitSoil(lying, p, w.xz, gx, gy, normalize(w.sub(cameraPosition)), seed);
      col.assign(mix(mix(setts, vec3(0.060, 0.056, 0.052), iron), s.col.mul(mix(float(1), float(0.45), iron)), earth));
      pLean.assign(s.lean.mul(earth).mul(mix(float(1), float(0.4), iron)));
      pRough.assign(mix(mix(float(0.95), float(0.6), iron), s.rough, earth));
    });
    pShade.assign(col);
    return vec4(col, select(grate.greaterThan(0.5), float(1), max(lid, ring)));
  })();
  m.emissiveNode = pShade.mul(lampLight(positionWorld).add(thrownLight(positionWorld, vec3(0, 1, 0), float(0))));
  m.roughnessNode = pRough;
  m.metalnessNode = mix(up.mul(0.5).mul(max(lid, grate)), metal.mul(iron).mul(0.35), pit);
  const mesh = still(geo, m);
  mesh.receiveShadow = true;
  return mesh;
}
