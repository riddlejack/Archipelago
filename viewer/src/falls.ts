// Falling water: the sheets the builder let go over each brink (photocopy/falls.py), with the seconds since the lip at every
// point. Whatever is drawn at (across, seconds) moves with the water; what is drawn there, ropes, clumps and spray, comes from
// falls-weave.ts by the water's age. Two sheets of it hang one before another, so it has depth. Where it lands it throws up
// a cloud, marched through as the sky's clouds are, which the wind takes, and which bends the sun into a bow when the sun is behind you.
import * as THREE from 'three/webgpu';
import {
  Break, Discard, Fn, If, Loop, attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, cross, dFdx, dFdy, dot, exp, float, fract, instanceIndex, int, interleavedGradientNoise, length, max, min, mix, normalize,
  oneMinus, positionWorld, renderGroup, screenCoordinate, screenUV, select, smoothstep, sqrt, texture, texture3D, uniform, varying, vec2, vec3, vec4,
} from './nodes';
import { Source } from './load';
import { bubbleTexture, noiseTexture } from './noise';
import type { Sky } from './sky';
import { Weave } from './falls-weave';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** How much light the whitest of a fresh fall throws back of what reaches it: nothing on Earth but snow is whiter. */
const WHITE = 0.95;
/** and its spray, which is seldom so thick */
const SPRAY = 0.78;
/** and how much more reaches it than would a wall there, from its own spray */
const ALL = 1.5;
/** sheets one behind another */
const SHEETS = 2;
/** metres out from the rock at which the light on it is asked for */
const OUT = 45;

export interface FallsDoc { verts: string; index: string; each: { name: string | null; foot: number[]; way: number[]; high: number; wide: number; flow?: number }[] }

export class Falls {
  readonly group = new THREE.Group();
  private readonly clock = uniform(0).setGroup(renderGroup);
  /** turns the grain of the cloud from frame to frame, where frames are gathered (temporal.ts) */
  readonly phase = uniform(0).setGroup(renderGroup);
  /** 1 while the water's mirror is drawn, where the depth that can be read is the frame's own and says nothing of what stands before the spray */
  private readonly mirrored = uniform(0).setGroup(renderGroup);
  private cloudy: THREE.Material | null = null;
  private damp: THREE.Object3D | null = null;

  constructor(private readonly sky: Sky, private readonly viewZ: (at: N) => N, private readonly weave: Weave) {}

  static async load(src: Source, d: FallsDoc, sky: Sky, viewZ: (at: N) => N): Promise<Falls> {
    const [v, i, w] = await Promise.all([src.bin(d.verts), src.bin(d.index), Weave.load(new Source(''))]), f = new Falls(sky, viewZ, w);
    const g = new THREE.InstancedBufferGeometry(), b = new THREE.InterleavedBuffer(new Float32Array(v), 8);
    g.setAttribute('position', new THREE.InterleavedBufferAttribute(b, 3, 0));
    g.setAttribute('sheet', new THREE.InterleavedBufferAttribute(b, 4, 3)); // metres across, seconds, in the air, in from the side
    g.setAttribute('along', new THREE.InterleavedBufferAttribute(b, 1, 7));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(i), 1));
    g.computeVertexNormals();
    g.instanceCount = SHEETS;
    const water = new THREE.Mesh(g, f.water());
    water.renderOrder = 6;
    f.group.frustumCulled = water.frustumCulled = false; // whoever looks among the water's own meshes for a surface to float on passes this by
    f.group.add(water, f.cloud(d));
    return f;
  }

  update(t: number): void { this.clock.value = t; }

  /** What a cloud of drops sends back of the sky and the ground about it. Light goes from drop to drop, to the rocks and back before it comes out,
   *  which takes the blue off it, and lets hardly less of it out below than above. `y` is how far the place looks up. */
  private round(y: N): N {
    const all = this.sky.around(y.mul(0.4).add(0.45)).toVar();
    return mix(all, vec3(dot(all, vec3(0.2126, 0.7152, 0.0722))).mul(vec3(1.01, 1, 0.985)), 0.7);
  }

  /** White water looks white in the last of the sun too, or nearly: what the low sun's own color is taken down by. */
  private pale(): N { return mix(vec3(1), vec3(this.sky.key.y).div(vec3(this.sky.key).max(1e-4)).clamp(0.6, 1.6), 0.6); }

  /** Before and after the water's mirror is drawn. In it the cloud is as deep as its foot, and what stands nearer hides it. */
  mirror(on: boolean): void {
    this.mirrored.value = on ? 1 : 0;
    if (this.cloudy) this.cloudy.depthTest = on;
    if (this.damp) this.damp.visible = !on;
  }

  private water(): THREE.Material {
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }), sky = this.sky;
    const S = varying(attribute('sheet', 'vec4')) as N, down = varying(attribute('along', 'float')) as N, nor = varying(attribute('normal', 'vec3')) as N, sheet = varying(float(instanceIndex)) as N, zv = varying(float(0), 'vFallZ') as N;
    m.vertexNode = Fn(() => {
      const p = (attribute('position', 'vec3') as N).toVar(), s = attribute('sheet', 'vec4') as N, to = cameraPosition.sub(p).toVar(), d = length(to).toVar(), n = (attribute('normal', 'vec3') as N).toVar();
      // the rock behind is craggier than the survey the sheet was let down over, so from far it is seen a little nearer; and the sheets stand apart, more the longer it has fallen
      n.y.assign(0);
      p.addAssign(n.mul(n.dot(to).sign()).mul(float(instanceIndex).mul(min(s.y, 2.5).mul(0.42).add(0.06))));
      p.addAssign(to.div(d).mul(min(d.mul(0.045), 3)));
      const v = cameraViewMatrix.mul(vec4(p, 1)).toVar();
      zv.assign(v.z.negate());
      return cameraProjectionMatrix.mul(v);
    })();
    m.colorNode = Fn(() => {
      const u = S.x.add(sheet.mul(0.9)).toVar(), t = S.y.toVar(), when = this.clock.sub(t).add(sheet.mul(0.53)).toVar(), young = smoothstep(2.0, 0.6, t).toVar(), fore = sheet.greaterThan(0.5).toVar();
      const noise = (m: number, k: number, at: N, v: N = float(0)) => texture(noiseTexture(), vec2(at.div(m).add(k), v)).r;
      // The lip lets more over in some places than in others, and always the same ones: ropes that hold together most of the way down, broad ones and
      // narrow, widening and fraying as they go. How far they sway goes with the water, and comes with its age.
      const sway = noise(70, 0.3, u, when.mul(0.31)).sub(0.5).mul(clamp(t.sub(0.5), 0, 3)).mul(0.2).toVar(), q = u.add(sway).toVar();
      const broad = noise(14, 0.13, q, t.mul(0.004).add(0.44)).sub(0.5).toVar(), rope = noise(8, 0.31, q, t.mul(0.008).add(0.17)).sub(0.5).toVar(), thread = noise(3.6, 0.53, q, t.mul(0.02).add(when.mul(0.05))).sub(0.5).mul(mix(float(0.5), float(1), young)).toVar();
      const strand = noise(1.7, 0.71, u, when.mul(0.11)).sub(0.5).mul(smoothstep(1.3, 0.35, t)).mul(1.2);
      const ropes = strand.add(broad.mul(1.6)).add(rope.mul(1.8)).add(thread.mul(1.6)).toVar(); // about -1 to 1
      // what falls in them: plumes, each a dense front with a veil behind it, of two sizes, and to whoever stands near a third
      const a = this.weave.at(q, when, t, 0.9, 1).toVar(), b = this.weave.at(q.mul(1.07).add(9.1), when.add(1.7), t, 2.1, 1).toVar();
      const wide = max(length(dFdx(positionWorld)), length(dFdy(positionWorld))).toVar(), close = smoothstep(0.05, 0.012, wide).toVar(), d = vec4(0.5, 0.5, 0.5, 0).toVar();
      If(close.greaterThan(0), () => { d.assign(this.weave.at(q.add(1.9), when.add(2.1), t, 0.31, 1)); });
      const late = smoothstep(1.2, 3.4, t).toVar();
      const lump = a.x.sub(0.62).mul(mix(float(0.75), float(0.45), late)).add(b.x.sub(0.62).mul(mix(float(0.45), float(0.95), late))).add(d.x.sub(0.62).mul(close).mul(0.35)).toVar(); // -0.7 to 0.45
      // where the lip is dry the rock shows, until the ropes beside it have spread that far: a third of the way down it is all one curtain, thin there
      const shut = smoothstep(0.0, 0.34, down).toVar();
      const much = ropes.mul(mix(float(1.5), float(0.9), shut)).add(lump.mul(mix(float(1.2), float(2.2), shut))).add(mix(float(0.6), float(0.6), shut)).toVar();
      much.assign(mix(much, max(much, lump.mul(1.2).add(0.35)), shut));
      much.assign(mix(min(much, float(-0.65)), much, smoothstep(0, 1, S.w.mul(mix(float(4.5), float(2.2), smoothstep(0, 0.6, down))).add(lump.mul(1.1).add(thread.mul(0.8)).add(rope.mul(0.8)).mul(mix(float(1), float(2.0), smoothstep(0, 0.5, down)))).add(0.1)))); // frayed at its sides, the strong ropes too
      // and thinner there, more in some places than in others, which fall with the water: no line runs down a side
      much.subAssign(smoothstep(0.28, 0, S.w).mul(smoothstep(0.02, 0.4, down)).mul(noise(60, 0.61, u, when.mul(0.23)).mul(1.4).add(0.35)).mul(float(1.6)));
      // out at its sides it is torn: strands and shreds of white with rock between them, and no even film
      const side = smoothstep(0.45, 0.12, S.w).mul(smoothstep(0.02, 0.15, down)).toVar(), hem = smoothstep(0, 0.1, S.w.add(lump.add(thread.mul(0.5)).mul(0.25)).sub(0.05)).mul(smoothstep(0, 0.03, S.w)).toVar();
      const fine = noise(0.9, 0.37, q, when.mul(0.35).add(t.mul(0.12))).add(noise(2.3, 0.83, q, when.mul(0.2).add(t.mul(0.07)))).sub(1).toVar();
      much.addAssign(side.mul(fine.mul(1.4).add(lump.mul(1.7).add(thread.mul(0.8)).add(0.05))));
      const body = smoothstep(mix(float(-0.4), float(-0.15), side), mix(float(0.95), float(1.1), side), much).mul(hem).mul(fore.select(float(1), side.oneMinus().mul(0.6))).toVar();
      body.assign(body.max(smoothstep(0.6, 0.1, t).mul(smoothstep(0, 0.12, S.w)).mul(0.98))); // whole where it bends over: no sky shows through a river
      const mist = fore.select(smoothstep(0.4, 3.6, t).mul(smoothstep(-1.2, 0.8, much)).mul(a.y.mul(0.6).add(0.4)).mul(0.10), float(0)).mul(smoothstep(0.02, 0.4, S.w.add(lump.mul(0.25)))).toVar();
      // what is torn off there goes to drops, and hangs about the shreds as a thin streaked veil
      const drift = fore.select(side, float(0)).mul(smoothstep(-1.1, 1.0, much.add(fine.mul(0.6)))).mul(fine.mul(0.9).add(0.75).clamp(0, 1.3)).mul(smoothstep(0, 0.18, S.w)).mul(smoothstep(0.3, 1.8, t)).mul(0.75);
      mist.assign(oneMinus(oneMinus(mist).mul(oneMinus(drift))));
      const front = smoothstep(0, mix(float(0.9), float(0.1), smoothstep(0.93, 0.98, down)), this.viewZ(screenUV).sub(zv)).max(this.mirrored), near = smoothstep(0.3, 2.5, zv); // it wraps whatever stands in it, and has no S.w there
      const there = front.mul(near).mul(smoothstep(0, 0.07, t)).mul(smoothstep(1.0, 0.997, down)).toVar();
      // from below, the water still running level toward the brink lies behind what bends over it, and is not seen through it
      const top = normalize(nor).mul(nor.y.sign()).toVar();
      there.mulAssign(mix(float(1), smoothstep(0.03, 0.22, dot(top, normalize(cameraPosition.sub(positionWorld)))), smoothstep(0.35, 0.6, top.y)));
      const thick = oneMinus(oneMinus(body).mul(oneMinus(mist))).mul(there).toVar();
      // rock behind a fall is wet and in its shade, whatever grows beside it
      const wet = fore.not().select(smoothstep(0.02, 0.5, S.w).mul(0.85).mul(there), float(0)), alpha = oneMinus(oneMinus(thick).mul(oneMinus(wet))).toVar();
      If(alpha.lessThan(0.008), () => { Discard(); });
      // how the clumps stand out of the sheet, and so which way each side of them looks
      const P = positionWorld, N0 = normalize(vec3(nor.x, nor.y.abs().mul(0.3).add(0.12), nor.z)).toVar();
      N0.assign(N0.mul(vec3(N0.x, 0, N0.z).dot(cameraPosition.sub(P)).sign()));
      N0.y.assign(N0.y.abs());
      const A = normalize(cross(vec3(0, 1, 0), N0)), n = normalize(N0.sub(A.mul(a.w.mul(1.5).add(b.w).add(d.w.mul(close).mul(0.5)))).add(vec3(0, lump.mul(0.3), 0))).toVar();
      // (the map of shade is coarse, and takes the foot of a wall for the inside of the hill: ask well out from it)
      const sunny = sky.shade ? sky.shade.at(P.add(normalize(vec3(N0.x, 0, N0.z)).mul(OUT))) : float(1), nl = dot(normalize(n.add(vec3(0, 0.5, 0))), sky.sunDir).toVar() /* its drops are lit from above as well as from in front */, back = clamp(dot(N0, sky.sunDir).negate(), 0, 1);
      // light goes in and is thrown about: the lit side is soft, thin water glows from behind, the fullest columns are whitest, and what lies between or behind the lumps is dim
      const own = clamp(ropes.mul(0.34).add(lump.mul(1.6)).add(0.60), 0.08, 1.12).max(side.mul(2.5).min(1).mul(fine.mul(0.5).add(0.85))).mul(fore.select(float(1), mix(float(0.72), float(1), side)));
      const hollow = mix(float(0.40), own, body.div(body.add(mist).max(0.01))).toVar();
      const sun = sky.key.mul(sunny).mul(max(nl.mul(oneMinus(float(0.45))).add(0.45), 0).mul(0.8).add(back.mul(oneMinus(body).mul(0.5).add(0.12)))).mul(smoothstep(-0.02, 0.06, sky.sunDir.y));
      const white = sun.mul(this.pale()).div(Math.PI).add(this.round(n.y).mul(ALL)).mul(hollow).mul(WHITE).toVar();
      // whole water at the brink is dark and green, and shows the sky
      const glass = sky.clear(vec3(0.01, 1, 0)).mul(vec3(0.10, 0.17, 0.17));
      return vec4(mix(glass, white, smoothstep(-0.5, -0.1, t.add(ropes.mul(0.25)))).mul(thick.div(alpha)), alpha);
    })();
    return m;
  }

  /** The cloud at the foot. How high and how far it stands follows the power that lands there, and it is marched through in a box round it. */
  private cloud(d: FallsDoc): THREE.Object3D {
    const g = new THREE.InstancedBufferGeometry(), box = new THREE.BoxGeometry(1, 1, 1), n = d.each.length, at = new Float32Array(n * 4), how = new Float32Array(n * 4);
    d.each.forEach((f, i) => {
      // the water's height and its breadth both feed it, the height more: a tall thin fall is all spray, a low broad one little
      const size = Math.min(1, 0.35 + f.high / 60) * Math.min(1.15, 0.55 + f.wide / 40), flow = f.flow ?? 1;
      // and no thread of water, from however high, keeps a hill of it standing
      at.set([f.foot[0], f.foot[1], f.foot[2], Math.max(4, Math.min(f.high * size, 5 * Math.sqrt(f.wide * flow * Math.sqrt(f.high))))], i * 4);
      how.set([f.way[0], f.way[1], f.wide / 2, Math.min(1, 0.35 + (Math.sqrt(f.high) * Math.sqrt(f.wide)) / 34) * flow], i * 4);
    });
    g.setAttribute('position', box.getAttribute('position'));
    g.setIndex(box.getIndex());
    g.setAttribute('at', new THREE.InstancedBufferAttribute(at, 4));
    g.setAttribute('how', new THREE.InstancedBufferAttribute(how, 4));
    g.instanceCount = n;
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, side: THREE.FrontSide /* `place` below mirrors the box, so these are its far sides, which are there also for who stands in the cloud */ }), sky = this.sky;
    const A = varying(attribute('at', 'vec4')) as N, B = varying(attribute('how', 'vec4')) as N, bubbles = bubbleTexture();
    // the box: x along the lip, y up, z out from the rock, in metres from the foot
    const half = (a: N, b: N) => vec3(b.z.add(a.w.mul(0.75)), a.w.mul(0.52), a.w.mul(0.72)), middle = (a: N) => vec3(0, a.w.mul(0.27), a.w.mul(0.52));
    m.vertexNode = Fn(() => {
      const a = attribute('at', 'vec4') as N, b = attribute('how', 'vec4') as N, q = (attribute('position', 'vec3') as N).mul(2).mul(half(a, b)).add(middle(a)).toVar();
      const place = (x: N, y: N, z: N) => vec3(a.x.sub(b.y.mul(x)).add(b.x.mul(z)), a.y.add(y), a.z.add(b.x.mul(x)).add(b.y.mul(z))), see = (p: N) => cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(p, 1)).toVar();
      const P = place(q.x, q.y, q.z).toVar(), at = see(P), mid = see(place(float(0), a.w.mul(0.15), a.w.mul(0.4))).w;
      // the mirror's depth slopes with the water, so each corner is asked for the depth its own ray has where the foot is
      const flat = see(mix(cameraPosition, P, mid.div(at.w.max(0.1))));
      return vec4(at.xy, select(this.mirrored.greaterThan(0.5).and(mid.greaterThan(0.1)).and(at.w.greaterThan(0.1)), flat.z.div(flat.w.max(0.1)).mul(at.w), at.z), at.w);
    })();
    const STEPS = 14;
    m.colorNode = Fn(() => {
      const a = A.toVar(), b = B.toVar(), H = a.w.toVar(), E = half(a, b).toVar(), C = middle(a).toVar();
      const local = (p: N) => vec3(p.z.mul(b.x).sub(p.x.mul(b.y)), p.y, p.x.mul(b.x).add(p.z.mul(b.y)));
      const ray = looking().toVar(), o = local(cameraPosition.sub(a.xyz)).toVar(), r = local(ray).toVar();
      // in and out of the box, and no further than what stands there
      const inv = vec3(1).div(select(r.abs().lessThan(1e-5), vec3(1e-5), r)).toVar(), t0 = C.sub(E).sub(o).mul(inv).toVar(), t1 = C.add(E).sub(o).mul(inv).toVar(), lo = min(t0, t1), hi = max(t0, t1);
      const z = this.viewZ(screenUV).add(this.mirrored.mul(1e6)).toVar(), ahead = cameraViewMatrix.mul(vec4(ray, 0)).z.negate().toVar();
      // nor into the pool: what can be read is how far the bed is, and a boulder under water would stand in the cloud as a dome
      const pool = select(r.y.lessThan(-1e-4).and(o.y.greaterThan(0)), o.y.add(0.3).div(r.y.negate()), float(1e6));
      const from = max(max(lo.x, lo.y), max(lo.z, 0)).toVar(), till = min(min(hi.x, hi.y), min(min(hi.z, pool), z.div(ahead))).toVar();
      If(till.lessThanEqual(from), () => { Discard(); });
      const step = till.sub(from).div(STEPS).toVar(), j = fract(interleavedGradientNoise(screenCoordinate.xy).add(this.phase)).toVar();
      const wind = local(vec3(sky.wind.x, 0, sky.wind.y)).toVar(), left = float(1).toVar(), sunny = float(1).toVar(), glow = vec3(0).toVar();
      const sunIn = local(sky.sunDir).toVar(), toLight = normalize(vec3(0, 1, 0).add(sunIn.mul(oneMinus(sky.cover)))).mul(0.09).toVar();
      Loop({ start: int(0), end: int(STEPS), type: 'int' }, ({ i }: N) => {
        const s = from.add(step.mul(float(i).add(j))).toVar(), p = o.add(r.mul(s)).toVar();
        // what has been up longer has been blown further
        const up = max(p.y, 0).div(H).toVar(), out = p.z.sub(wind.z.mul(up).mul(2.2)).div(H).toVar(), off = max(p.x.sub(wind.x.mul(up.add(out.max(0).mul(0.6))).mul(2.2)).abs().sub(b.z.mul(0.82)), 0).div(H).toVar();
        const wall = smoothstep(-0.14, 0.02, p.z.div(H)); // nothing in the rock
        // what drifts off it is thin, a veil with the rock behind it
        const plume = exp(up.mul(-3.5)).mul(exp(off.mul(-3.2))).mul(exp(max(out, 0).mul(-4))).mul(0.35);
        const creep = exp(up.mul(-26)).mul(exp(off.mul(-3.2))).mul(exp(max(out, 0).mul(-2.3))).mul(0.3);
        const shape = plume.add(creep).mul(wall).toVar();
        // it boils up and rolls out: each size of billow goes at its own pace
        const big = p.div(H.mul(0.62).max(3)).sub(vec3(wind.x.mul(0.004), 0.085, 0.05).mul(this.clock).mul(sqrt(float(40).div(H.max(4))))).toVar(), sm = p.div(H.mul(0.21).max(1.2)).sub(vec3(wind.x.mul(0.01), 0.21, 0.13).mul(this.clock).mul(sqrt(float(40).div(H.max(4))))).toVar();
        const n = texture3D(bubbles, fract(big)).level(0).toVar(), f = texture3D(bubbles, fract(sm.add(n.a.mul(0.35)))).level(0).toVar();
        // (thin between its billows and never quite clear in its midst, or a gap reads as a hole cut in it)
        const billow = n.a.mul(5.2).add(n.r.mul(1.1)).add(f.g.mul(1.0)).add(f.a.mul(2.6)).add(f.b.sub(0.5).mul(1.9)).sub(4.75).add(shape.min(1.6).mul(0.5)).max(smoothstep(0.08, 0.7, shape).mul(0.07).add(smoothstep(0.5, 1.8, shape).mul(0.4))).toVar();
        // each billow is light on the side the light comes from and dim on the other
        const turned = clamp(n.a.sub(texture3D(bubbles, fract(big.add(toLight))).level(0).a).mul(3.2).add(f.a.sub(0.5).mul(0.5)).add(0.92), 0.5, 1.35).toVar();
        const edge = smoothstep(1, 0.6, p.x.sub(C.x).abs().div(E.x)).mul(smoothstep(1, 0.66, p.y.sub(C.y).div(E.y))).mul(smoothstep(1, 0.6, p.z.sub(C.z).div(E.z)));
        // it thins away in the last metres over the pool, higher here and lower there, or its foot is a ruled line on the water
        const lies = smoothstep(-0.2, 1, p.y.div(f.a.mul(3).add(0.3).mul(oneMinus(smoothstep(0.2, 0.9, shape))).add(0.05)));
        const dens = shape.mul(billow).mul(lies).mul(edge).mul(b.w).mul(4.2).div(H.max(6)).mul(smoothstep(2, 30, s)).toVar(), cut = exp(dens.mul(step).negate()).toVar(), got = left.mul(oneMinus(cut)).toVar();
        // the sun has come through what lies between, and the sky's light through what is above
        const through = exp(shape.mul(billow.mul(0.5).add(0.25)).mul(b.w).mul(-1.15).mul(mix(float(1), float(0.55), sunIn.y.max(0)))), foot = smoothstep(0.08, 0.5, shape), above = mix(smoothstep(0, 0.7, billow).mul(0.4).add(0.3), float(0.95), foot).add(smoothstep(0.35, 1.6, shape).mul(0.6)); // (whitest where it strikes, and there a thin place is a veil, not a hollow)
        if (sky.shade) If(i.mod(3).equal(0), () => { sunny.assign(sky.shade!.at(cameraPosition.add(ray.mul(s)).add(vec3(b.x, 0, b.y).mul(max(float(OUT).sub(p.z.max(0)), 0))))); }); // the hill's shadow lies through the cloud too
        glow.addAssign(vec3(got.mul(through).mul(sunny), got.mul(above), 0).mul(mix(turned, float(1.05), smoothstep(0.4, 1.6, shape).mul(0.8).max(foot.mul(0.4)))));
        left.mulAssign(cut);
        If(left.lessThan(0.02), () => { Break(); });
      });
      // Where it strikes, the pool leaps up in white heads, each with its own outline: a low hedge along the foot of the sheet, a tenth of the fall or so high.
      // It is thin beside the cloud, so it is marched through by itself, in short steps.
      const lo2 = min(vec3(b.z.add(H.mul(0.16)).negate(), -0.5, H.mul(-0.05)).sub(o).mul(inv), vec3(b.z.add(H.mul(0.16)), H.mul(0.34), H.mul(0.3)).sub(o).mul(inv)).toVar(), hi2 = max(vec3(b.z.add(H.mul(0.16)).negate(), -0.5, H.mul(-0.05)).sub(o).mul(inv), vec3(b.z.add(H.mul(0.16)), H.mul(0.34), H.mul(0.3)).sub(o).mul(inv)).toVar();
      const from2 = max(max(lo2.x, lo2.y), max(lo2.z, 0)).toVar(), till2 = min(min(hi2.x, hi2.y), min(min(hi2.z, pool), z.div(ahead))).toVar(), HEADS = 9;
      If(till2.greaterThan(from2).and(left.greaterThan(0.03)), () => {
        const step2 = till2.sub(from2).div(HEADS).toVar(), clear = float(1).toVar(), tile = H.mul(0.2).max(2).toVar(), pace = sqrt(float(40).div(H.max(4))).toVar();
        Loop({ start: int(0), end: int(HEADS), type: 'int', name: 'h' }, ({ h }: N) => {
          const s = from2.add(step2.mul(float(h).add(j))).toVar(), p = o.add(r.mul(s)).toVar(), up = max(p.y, 0).div(H).toVar(), off = max(p.x.abs().sub(b.z.mul(0.86)), 0).div(H).toVar(), out = p.z.div(H).toVar();
          const q = p.div(vec3(tile, tile.mul(1.3), tile)).sub(vec3(0, 0.36, 0.2).mul(this.clock).mul(pace)).toVar(), a1 = texture3D(bubbles, fract(q)).level(0).toVar(), a2 = texture3D(bubbles, fract(q.mul(0.37).add(0.3))).level(0).toVar(), a3 = texture3D(bubbles, fract(q.mul(vec3(2.7, 1.6, 2.7)).add(a1.a.mul(0.2)))).level(0).toVar();
          const lumps = a1.r.mul(0.55).add(a1.g.mul(0.3)).add(a2.a.mul(0.9)).add(a3.a.sub(0.5).mul(0.8)).sub(0.87).toVar();
          // how deep inside it this is, from 1 at the foot to 0 at its skin
          const deep = float(1).sub(up.div(0.10)).sub(off.div(0.09)).sub(max(out.sub(0.03), 0).div(0.13)).sub(oneMinus(b.w).max(0)).add(lumps.mul(1.5)).toVar();
          const dens = smoothstep(0, 0.9, deep).mul(smoothstep(-0.05, 0.01, out)).mul(smoothstep(0.34, 0.24, up)).mul(smoothstep(0.3, 0.2, out)).mul(smoothstep(0.16, 0.08, p.x.abs().sub(b.z).div(H))).mul(26).div(H.max(6)).mul(smoothstep(1, 12, s)).toVar(), cut = exp(dens.mul(step2).negate()).toVar(), got = clear.mul(oneMinus(cut)).mul(left).toVar();
          // bright at its skin and on its tops, dimmer in the folds between the heads
          const lit = smoothstep(-0.35, 0.45, lumps).mul(0.85).add(smoothstep(0, 0.12, up).mul(0.25)).add(0.5);
          // (the sun picks the heads out harder than the sky does)
          const side = clamp(a1.a.sub(texture3D(bubbles, fract(q.add(toLight.mul(1.4)))).level(0).a).mul(2.6).add(0.62), 0.15, 1.2);
          glow.addAssign(vec3(got.mul(lit).mul(side).mul(sunny).mul(0.9), got.mul(lit), 0));
          clear.mulAssign(cut);
        });
        left.mulAssign(clear);
      });
      const alpha = oneMinus(left).toVar();
      If(alpha.lessThan(0.003), () => { Discard(); });
      const c = dot(ray, sky.sunDir).toVar(), day = sky.key.mul(smoothstep(-0.02, 0.06, sky.sunDir.y)).toVar();
      // drops throw most light onward, so spray blazes with the sun behind it; what has gone from drop to drop comes out every way
      const ahead1 = float(0.55).add(clamp(c, 0, 1).pow(8).mul(1.7)), col = day.mul(this.pale()).mul(glow.x).mul(ahead1).add(this.round(float(0.3)).mul(ALL).mul(glow.y).mul(mix(vec3(1), vec3(0.95, 1.0, 1.06), 0.5))).mul(SPRAY).mul(0.92).toVar();
      // the bow: red at 42.4 degrees from the point opposite the sun, violet at 40.6, brighter inside it than out, and best in thin spray
      const deg = c.negate().clamp(-1, 1).acos().mul(180 / Math.PI).toVar(), band = (at: number, w: number) => exp(deg.sub(at).div(w).pow(2).negate());
      const bow = vec3(band(42.1, 0.42), band(41.6, 0.4), band(41.1, 0.36).mul(0.9)).mul(0.85).add(smoothstep(42.6, 39, deg).mul(0.05));
      // (the drops that make it are the few large ones, which hide little: it stands bright in spray one hardly sees, and not at all where there is none)
      const drops = oneMinus(left.mul(left).mul(left)).mul(smoothstep(0.01, 0.08, alpha)).mul(glow.x.div(alpha));
      col.addAssign(day.mul(bow).mul(0.2).mul(drops).mul(oneMinus(smoothstep(0.7, 0.97, sky.cover)))); // and none under a closed deck
      return vec4(col.div(alpha), alpha);
    })();
    this.cloudy = m;
    // The rock and the turf that the spray keeps wet are darker than the rest, and drip: laid on whatever stands there, before the water.
    const wet = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, side: THREE.FrontSide });
    wet.vertexNode = m.vertexNode;
    wet.colorNode = Fn(() => {
      const a = A.toVar(), b = B.toVar(), H = a.w.toVar(), ray = looking().toVar(), far = this.viewZ(screenUV).div(cameraViewMatrix.mul(vec4(ray, 0)).z.negate()).toVar();
      const at = cameraPosition.add(ray.mul(far)).sub(a.xyz).toVar(), p = vec3(at.z.mul(b.x).sub(at.x.mul(b.y)), at.y, at.x.mul(b.x).add(at.z.mul(b.y))).toVar(), C = middle(a), E = half(a, b);
      const off = max(p.x.abs().sub(b.z.mul(0.9)), 0).div(H).toVar(), runs = texture(noiseTexture(), vec2(p.x.div(23), p.y.div(190))).level(0).r.sub(0.5).mul(0.9);
      const edge = smoothstep(1, 0.5, p.x.sub(C.x).abs().div(E.x)).mul(smoothstep(1, 0.5, p.y.sub(C.y).div(E.y))).mul(smoothstep(1, 0.4, p.z.sub(C.z).abs().div(E.z.mul(1.2)))).mul(smoothstep(0.1, 0.5, p.y));
      const much = clamp(exp(off.mul(-3.4)).mul(1.15).add(runs.mul(0.5)), 0, 1).mul(edge).mul(b.w.min(1)).mul(0.7).toVar();
      If(much.lessThan(0.01), () => { Discard(); });
      return vec4(0, 0, 0, much);
    })();
    this.damp = new THREE.Mesh(g, wet);
    this.damp.frustumCulled = false;
    this.damp.renderOrder = 1;
    this.group.add(this.damp);
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    mesh.renderOrder = 7;
    return mesh;
  }
}

/** The way this pixel looks. */
function looking(): N {
  const p = screenUV.mul(vec2(2, -2)).add(vec2(-1, 1)), v = vec3(p.x.div(cameraProjectionMatrix[0].x), p.y.div(cameraProjectionMatrix[1].y), -1);
  return normalize(cameraViewMatrix.transpose().mul(vec4(v, 0)).xyz);
}
