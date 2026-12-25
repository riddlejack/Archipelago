// Falling water: the sheets the builder let go over each brink (photocopy/falls.py), with the seconds since the lip at every
// point. Whatever is drawn at (across, seconds) moves with the water; what is drawn there, ropes, clumps and spray, comes from
// falls-weave.ts by the water's age. Two sheets of it hang one before another, so it has depth. Where it lands it throws up
// a cloud, marched through as the sky's clouds are, which the wind takes, and which bends the sun into a bow when the sun is behind you.
import * as THREE from 'three/webgpu';
import {
  Break, Discard, Fn, If, Loop, attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, cross, dFdx, dFdy, dot, exp, float, fract, instanceIndex, int, length, max, min, mix, normalize,
  cos, oneMinus, positionWorld, renderGroup, sin, screenCoordinate, screenUV, select, smoothstep, sqrt, texture, texture3D, uniform, varying, vec2, vec3, vec4,
} from './nodes';
import { Source } from './load';
import { bubbleTexture, noiseTexture } from './noise';
import type { Sky } from './sky';
import { Weave } from './falls-weave';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** How much light the whitest of a fresh fall throws back of what reaches it: nothing on Earth but snow is whiter. */
const WHITE = 0.9;
/** and its spray, which is seldom so thick */
const SPRAY = 0.6;
/** and how much more reaches it than would a wall there, from its own spray */
const ALL = 1.1;
/** sheets one behind another */
const SHEETS = 2;
/** metres out from the rock at which the light on it is asked for */
const OUT = 45;

export interface FallsDoc { full?: number /* how full its rivers run this month, about 1 */; silt?: number /* how much red earth the greatest of them carries, 0 to 1 */; verts: string; index: string; each: { name: string | null; foot: number[]; way: number[]; high: number; wide: number; n?: number /* how many of the points are its */; run?: number /* for a narrow one: how far it goes for each metre it falls */; flow?: number; heart?: number /* of a great fall: how near the middle of its curve, where all its spray gathers */ }[] }

/** How much of what a broad river throws up a stream so wide does: one of a few metres comes down as a thread, and what it scatters is gone in the wood. */
const thin = (wide: number) => { const x = Math.max(0, Math.min(1, (wide - 1) / 8)); return 0.2 + 0.8 * x * x * (3 - 2 * x); };

export class Falls {
  readonly group = new THREE.Group();
  private readonly clock = uniform(0).setGroup(renderGroup);
  /** turns the grain of the cloud from frame to frame, where frames are gathered (temporal.ts) */
  readonly phase = uniform(0).setGroup(renderGroup);
  /** 1 while the water's mirror is drawn, where the depth that can be read is the frame's own and says nothing of what stands before the spray */
  private readonly mirrored = uniform(0).setGroup(renderGroup);
  private cloudy: THREE.Material | null = null;
  private damp: THREE.Object3D | null = null;
  private full = 1;
  private silt = 0;

  constructor(private readonly sky: Sky, private readonly away: (at: N) => N, private readonly weave: Weave) {}

  /** How far what stands at a spot of the picture is. In the mirror that would be the frame's own depth read through the mirror's lens: any number, or none. */
  private viewZ(at: N): N { return select(this.mirrored.greaterThan(0.5), float(1e6), this.away(at)); }

  static async load(src: Source, d: FallsDoc, sky: Sky, viewZ: (at: N) => N): Promise<Falls> {
    const [v, i, w] = await Promise.all([src.bin(d.verts), src.bin(d.index), Weave.load(new Source(''))]), f = new Falls(sky, viewZ, w);
    f.full = d.full ?? 1; f.silt = d.silt ?? 0;
    const g = new THREE.InstancedBufferGeometry(), b = new THREE.InterleavedBuffer(new Float32Array(v), 8);
    g.setAttribute('position', new THREE.InterleavedBufferAttribute(b, 3, 0));
    g.setAttribute('sheet', new THREE.InterleavedBufferAttribute(b, 4, 3)); // metres across, seconds, in the air, in from the side
    g.setAttribute('along', new THREE.InterleavedBufferAttribute(b, 1, 7));
    const slim = new Float32Array(b.count).fill(1); // a stream of a few metres lies on its slope, and does not stand out from it as a broad river does
    if (d.each.every((e) => e.n)) d.each.reduce((at, e) => slim.fill(thin(e.wide), at, at + e.n!) && at + e.n!, 0);
    g.setAttribute('slim', new THREE.BufferAttribute(slim, 1));
    const over = new Float32Array(b.count); // metres over where it lands: it comes in columns from the brink down, each with 1 at its end
    for (let k = 0, from = 0; k < b.count; k++) if (b.array[k * 8 + 7] >= 1) { for (; from <= k; from++) over[from] = b.array[from * 8 + 1] - b.array[k * 8 + 1]; }
    g.setAttribute('over', new THREE.BufferAttribute(over, 1));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(i), 1));
    g.computeVertexNormals();
    g.instanceCount = SHEETS;
    const water = new THREE.Mesh(g, f.water());
    water.renderOrder = 6;
    f.group.frustumCulled = water.frustumCulled = false; // whoever looks among the water's own meshes for a surface to float on passes this by
    f.group.add(water, f.boil(d), f.cloud(d));
    return f;
  }

  update(t: number): void { this.clock.value = t; }

  /** What a cloud of drops sends back of the sky and the ground about it. Light goes from drop to drop, to the rocks and back before it comes out,
   *  which takes the blue off it, and lets hardly less of it out below than above. `y` is how far the place looks up. */
  private round(y: N): N {
    const all = this.sky.around(y.mul(0.4).add(0.45)).toVar();
    return mix(all, vec3(dot(all, vec3(0.2126, 0.7152, 0.0722))).mul(vec3(1.01, 1, 0.985)), 0.7);
  }

  /** Before and after the water's mirror is drawn. In it the cloud is as deep as its foot, and what stands nearer hides it. */
  mirror(on: boolean): void {
    this.mirrored.value = on ? 1 : 0;
    if (this.cloudy) this.cloudy.depthTest = on;
    if (this.damp) this.damp.visible = !on;
  }

  /** White water looks white in the last of the sun too, or nearly: what the low sun's own color is taken down by. */
  private pale(): N { return mix(vec3(1), vec3(this.sky.key.y).div(vec3(this.sky.key).max(1e-4)).clamp(0.6, 1.6), 0.6); }

  private water(): THREE.Material {
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }), sky = this.sky;
    const hue = (clear: number[], earth: number[]) => clear.map((v, i) => v + (earth[i] - v) * this.silt) as [number, number, number];
    const S = varying(attribute('sheet', 'vec4')) as N, down = varying(attribute('along', 'float')) as N, nor = varying(attribute('normal', 'vec3')) as N, sheet = varying(float(instanceIndex)) as N, zv = varying(float(0), 'vFallZ') as N;
    m.vertexNode = Fn(() => {
      const p = (attribute('position', 'vec3') as N).toVar(), s = attribute('sheet', 'vec4') as N, to = cameraPosition.sub(p).toVar(), d = length(to).toVar(), n = (attribute('normal', 'vec3') as N).toVar();
      // the rock behind is craggier than the survey the sheet was let down over, so from far it is seen a little nearer; and the sheets stand apart, more the longer it has fallen
      n.y.assign(0);
      const ahead = n.mul(n.dot(to).sign()).toVar(), whole = smoothstep(1.2, 1.9, s.w).toVar();
      ahead.assign(mix(ahead, vec3(to.x, 0, to.z).div(length(to.xz).max(0.1)), whole)); // (a great fall is drawn in pieces whose normals differ where they meet: there it is moved straight at the eye, or a thin slit opens)
      p.addAssign(ahead.mul(float(instanceIndex).mul(min(s.y, 2.5).mul(0.42).add(0.06))));
      p.addAssign(to.div(d).mul(min(d.mul(0.045), smoothstep(2.4, 1.2, s.y).mul(4).add(3))).mul(attribute('slim', 'float') as N)); // (and most at the brink, where crags stand out)
      const v = cameraViewMatrix.mul(vec4(p, 1)).toVar();
      zv.assign(v.z.negate());
      return cameraProjectionMatrix.mul(v);
    })();
    m.colorNode = Fn(() => {
      const u = S.x.add(sheet.mul(0.9)).toVar(), t = S.y.toVar(), when = this.clock.sub(t).add(sheet.mul(0.53)).toVar(), young = smoothstep(2.0, 0.6, t).toVar(), deep = smoothstep(1.04, 1.9, S.w).toVar() /* a great river goes over whole, metres deep */, fore = sheet.greaterThan(0.5).toVar();
      const noise = (m: number, k: number, at: N, v: N = float(0)) => texture(noiseTexture(), vec2(at.div(m).add(k), v)).r;
      // The lip lets more over in some places than in others, and always the same ones: ropes that hold together most of the way down, broad ones and
      // narrow, widening and fraying as they go. How far they sway goes with the water, and comes with its age.
      const sway = noise(70, 0.3, u, when.mul(0.31)).sub(0.5).mul(clamp(t.sub(0.5), 0, 3)).mul(0.2).toVar(), q = u.add(sway).toVar();
      // (and no two of a great river's are as wide as each other: from one metre to eight)
      const Q = q.add(noise(67, 0.57, q).sub(0.5).mul(46).add(noise(21, 0.77, q).sub(0.5).mul(11)).mul(deep)).add(noise(37, 0.21, q.mul(0.3), t.mul(0.11)).sub(0.5).mul(1.6).mul(smoothstep(0.3, 2, t)) /* (water falls straight: a gap that swerves is a crack) */.mul(oneMinus(deep))).toVar();
      const broad = noise(14, 0.13, Q, t.mul(0.004).add(0.44)).sub(0.5).toVar(), rope = noise(8, 0.31, Q, t.mul(0.008).add(0.17)).sub(0.5).toVar(), thread = noise(3.6, 0.53, Q, t.mul(0.02).add(when.mul(0.05))).sub(0.5).mul(mix(float(0.5), float(1), young)).toVar();
      const ropes = broad.mul(1.6).add(rope.mul(1.8)).add(thread.mul(1.6)).mul(mix(float(1), float(0.75), smoothstep(0.5, 2, t))).toVar(); // about -1 to 1
      // what falls in them: plumes, each a dense front with a veil behind it, of two sizes, and to whoever stands near a third
      const a = mix(this.weave.at(q, when, t, 0.9, 0.55), this.weave.at(q, when, t, 0.9, 1.1), smoothstep(0.35, 0.8, down)).toVar() /* (drawn out the farther they have come) */, b = this.weave.at(q.mul(1.07).add(9.1), when.add(1.7), t, 2.1, 0.55).toVar();
      const wide = max(length(dFdx(positionWorld)), length(dFdy(positionWorld))).toVar(), close = smoothstep(0.13, 0.03, wide).toVar(), d = vec4(0.5, 0.5, 0.5, 0).toVar();
      If(close.greaterThan(0), () => { d.assign(this.weave.at(q.add(1.9), when.add(2.1), t, 0.31, 0.6)); });
      // some columns come down as smooth veils and others as bumpy plumes, and keep so
      const veil = smoothstep(-0.12, 0.2, noise(23, 0.71, q, t.mul(0.004).add(0.8)).sub(0.5)).mul(smoothstep(0.08, 0.4, down)).mul(0.7).toVar();
      const lump0 = a.x.add(b.x).sub(1.24).toVar(), coarse = smoothstep(-0.12, 0.14, noise(17, 0.93, q, t.mul(0.006).add(0.6)).sub(0.5)).toVar() /* some columns come in small clots and others in great ones */, lump = a.x.sub(0.62).mul(mix(float(0.75), float(0.3), coarse)).add(b.x.sub(0.62).mul(mix(float(0.35), float(0.95), coarse))).add(d.x.sub(0.62).mul(close).mul(0.35)).mul(oneMinus(veil)).mul(smoothstep(0.1, 0.95, t).mul(0.8).add(0.2)).toVar(); // -0.7 to 0.45
      // where the lip is dry the rock shows, until the ropes beside it have spread that far: a third of the way down it is all one curtain, thin there
      const shut = smoothstep(0.0, 0.34, down).toVar();
      const clots = smoothstep(0.46, 0.56, noise(19, 0.37, Q, t.mul(0.006))).mul(smoothstep(0.08, 0.2, down)).toVar();
      const full = Math.max(0, Math.min(0.7, (this.full - 1.4) * 2.3)); // when the snow melts there is more water in all of it: fewer holes, and whiter
      const much = ropes.mul(mix(float(1.5), mix(float(0.9), mix(float(1.7), float(1), clots), deep), shut)).add(lump.mul(mix(float(1.2), float(1.7), shut)).mul(oneMinus(deep.mul(mix(float(0.5), float(-0.5), clots))))) /* (most of a great river's folds hold together all the way down, a third tear into clumps) */.add(mix(float(0.6), float(0.6), shut)).add(full * 0.36).toVar();
      much.assign(mix(much, max(much, lump.mul(mix(float(1.2), float(0.6), deep)).add(mix(float(0.35), float(0.1), deep))), shut));
      much.assign(mix(min(much, float(-0.65)), much, smoothstep(0, 1, S.w.mul(4.5).add(lump.mul(1.1)).add(thread.mul(0.8)).add(rope.mul(0.8)).add(0.1)))); // frayed at its sides, the strong ropes too
      much.subAssign(smoothstep(float(-0.08), float(-0.36), broad.add(rope.mul(0.6)).add(lump.mul(0.3))).mul(mix(float(0.95), float(0.6), smoothstep(0.1, 0.4, down))).mul(smoothstep(0.95, 0.5, down)).mul(oneMinus(deep.mul(0.7))));
      const brink = smoothstep(0.08, 0.17, S.w.add(thread.mul(0.06))).toVar(); // (it goes over between two shoulders of rock, not past them)
      // its sides are never a line: the outer part of it comes and goes along the way down, in tatters of some metres and of less than one
      const tatter = noise(5, 0.21, q, t.mul(0.09).add(when.mul(0.05))).sub(0.5).mul(0.9).add(noise(1.9, 0.77, q, t.mul(0.3).add(when.mul(0.2))).sub(0.5).mul(0.45)).toVar(), hem = smoothstep(0.02, 0.26, S.w.add(tatter.mul(smoothstep(0.05, 0.6, t)).mul(0.42))).mul(smoothstep(0, 0.05, S.w)).max(deep).toVar();
      const body = smoothstep(-0.55, 1.15, much).mul(hem).mul(smoothstep(0, 0.2, S.w.add(lump.add(thread.mul(0.6)).mul(0.16))).mul(smoothstep(0, 0.04, S.w))).mul(fore.select(float(1), float(0.6))).toVar();
      body.mulAssign(mix(brink, float(1), smoothstep(0.1, 0.6, t)));
      // Behind the rocks that stand up in the brink nothing goes over but a trickle. Such a gap is widest there and closes as the ropes beside it spread; a few metres across at most, and never in the middle, where the river runs deepest.
      const strand = noise(1.7, 0.27, q, t.mul(0.03).add(when.mul(0.04))).add(noise(0.7, 0.61, q, t.mul(0.05).add(when.mul(0.09))).mul(0.7)).sub(0.85).toVar(); // (at the brink it comes in strands, fine ones beside broad ones, that keep their places)
      const edge = mix(float(-0.13), float(-0.5), smoothstep(0, float(0.75), down)), hole = noise(23, 0.37, S.x.add(sway.mul(0.5)), t.mul(0.003).add(0.2)).sub(0.5).add(thread.mul(0.12)).toVar();
      // what trickles down there finds its way over the rock: it bends from ledge to ledge, a broad thread beside thin ones, and starts where the rock does
      const astray = q.add(noise(11, 0.19, q.mul(0.3), t.mul(0.055).add(0.3)).sub(0.5).mul(2.6)).add(noise(4.3, 0.83, q.mul(0.5), t.mul(0.13)).sub(0.5).mul(0.7)).toVar();
      const trickle = noise(1.9, 0.4, astray, t.mul(0.02).add(when.mul(0.02))).add(noise(5.3, 0.11, astray, t.mul(0.01)).sub(0.5).mul(0.5)).toVar();
      const wide0 = hole.add(S.w.sub(0.42).abs().mul(0.5)).add(lump.mul(0.14)).toVar(), dry = smoothstep(edge, edge.sub(0.05), wide0).mul(oneMinus(deep)).toVar();
      body.assign(mix(body, body.min(smoothstep(0.6, 0.8, trickle.add(lump0.mul(0.35)).add(noise(0.55, 0.9, q, t.mul(1.1).add(when.mul(0.8))).sub(0.5).mul(0.7).mul(smoothstep(0.45, 1.1, t)))).mul(0.7)), dry));
      body.assign(body.max(smoothstep(0.14, 0.02, t).mul(brink).mul(oneMinus(dry)).mul(0.98))); // whole where it bends over: no sky shows through a river
      // out at its sides it thins over its last third and is gone before it lands: no strand comes down to the pool as a line
      body.mulAssign(oneMinus(smoothstep(0.4, 0.12, S.w.add(lump.mul(0.12))).mul(smoothstep(0.45, 0.85, down))));
      body.assign(body.max(deep.mul(smoothstep(0, 0.12, S.w)).mul(0.98))); // (a great river wets all of its lip: between its plumes there is green water, not rock)
      const mist = fore.select(smoothstep(0.4, 3.6, t).mul(smoothstep(-1.2, 0.8, much)).mul(a.y.mul(0.6).add(0.4)).mul(0.26), float(0)).mul(smoothstep(0, 0.12, S.w)).mul(smoothstep(0, 0.55, S.w.add(tatter.mul(0.35)))./* (thinning out over a good part of its breadth: a haze has no edge) */max(deep)).toVar();
      // Whoever looks up at the brink sees the water that bends over it stand against the sky, whole and with one crisp edge, and nothing above that.
      const rim = smoothstep(0.02, 0.12, positionWorld.y.sub(cameraPosition.y).div(length(positionWorld.sub(cameraPosition)))).mul(oneMinus(this.mirrored)).mul(smoothstep(2.3, 1.5, t)).toVar();
      const front = smoothstep(0, mix(float(0.9), float(0.05), rim), this.viewZ(screenUV).sub(zv).add(deep.mul(6))).max(this.mirrored), near = smoothstep(0.3, 2.5, zv); // it wraps whatever stands in it, and has no edge there
      const there = front.mul(near).mul(smoothstep(0, 0.02, down)).mul(smoothstep(1.0, 0.985, down)).toVar();
      const over_ = varying(attribute('over', 'float')) as N;
      // where it lands it comes apart in its own spray: the pool heaves there, and would cut whole water off along the corners of its mesh
      there.mulAssign(mix(smoothstep(0.35, 1.5, over_.add(lump0.mul(0.9)).add(ropes.mul(0.4))), float(1), deep));
      // from below, the water still running level toward the brink lies behind what bends over it, and is not seen through it
      const top = normalize(nor).mul(nor.y.sign()).toVar();
      there.mulAssign(mix(float(1), smoothstep(-0.02, 0.08, dot(top, normalize(cameraPosition.sub(positionWorld)))), smoothstep(0.35, 0.6, top.y).mul(oneMinus(rim))));
      there.mulAssign(oneMinus(rim.mul(fore.select(smoothstep(0.03, -0.03, t.sub(mix(float(0.4), float(0.2), deep)).add(lump0.mul(0.05))), float(1)))));
      there.mulAssign(oneMinus(max(dry, smoothstep(-0.09, -0.14, hole.add(S.w.sub(0.42).max(0).mul(0.5))).mul(oneMinus(deep))).mul(rim).mul(smoothstep(1.2, 0.8, t)))); // (nor does what is left of it, or runs beyond it, stand up over the rock)
      const over = (m: number) => select(this.viewZ(screenUV.sub(vec2(0, cameraProjectionMatrix[1].y.mul(m * 0.5).div(zv)))).lessThan(zv.add(25)), float(1), float(0)); // is there rock that much higher up, or sky?
      there.mulAssign(mix(float(1), over(0.15).add(over(0.5)).add(over(1)).div(3).max(this.mirrored), dry.mul(smoothstep(1.4, 0.9, t)))); // (a trickle starts on the edge of the rock, not in the air before it)
      there.mulAssign(mix(float(1), smoothstep(-0.05, 0.05, t.sub(smoothstep(0.17, 0, wide0.sub(edge).min(hole.add(S.w.sub(0.42).max(0).mul(0.5)).add(0.1)).add(lump0.mul(0.03))).mul(0.55))), oneMinus(deep).mul(smoothstep(0.85, 0.6, t)))); // (nor does the water beside a gap end square: it thins out toward it over a metre or two)
      const cover = body.toVar();
      body.assign(body.max(rim.mul(brink).mul(smoothstep(2.1, 1.4, t.add(lump0.mul(0.4))).mul(oneMinus(dry)))));
      // where it bends away from the eye its rim is broken by the lumps, or it ends against the sky like cut cloth
      there.mulAssign(mix(float(1), smoothstep(0.02, float(0.4), dot(normalize(nor), normalize(cameraPosition.sub(positionWorld))).abs().add(lump0.mul(0.3)).add(thread.mul(0.3))), smoothstep(2.2, 1.2, t).mul(oneMinus(this.mirrored)).mul(oneMinus(rim))));
      // the first metre or two are clear: thin water with the dark rock showing through it, white first in the strongest ropes
      const steep = smoothstep(0.8, 0.3, normalize(nor).y.abs()), milky = smoothstep(deep.mul(0.45).add(0.35), deep.mul(1.35).add(1.0), t.add(ropes.mul(deep.mul(0.6).add(0.35))).add(lump0.mul(deep.mul(0.3).add(0.3)))).mul(mix(steep, float(1), smoothstep(0.6, 1.3, t))).max(rim.mul(oneMinus(deep))).toVar(); // (nor is it white while it still runs over the slope before the brink)
      there.mulAssign(mix(mix(float(0.55), float(0.96), deep), float(1), milky));
      const thick = oneMinus(oneMinus(body).mul(oneMinus(mist))).mul(there).toVar();
      // rock behind a fall is wet and in its shade, whatever grows beside it
      // (rock, and not the pool: whoever looks down on its foot saw a gray cloth with straight edges lie on the foam)
      const rocky = smoothstep(0.3, 1.6, cameraPosition.y.add(positionWorld.y.sub(cameraPosition.y).mul(this.viewZ(screenUV).div(zv))).sub(positionWorld.y.sub(over_))).max(this.mirrored).max(deep).toVar();
      const wet = fore.not().select(smoothstep(0.02, 0.5, S.w).mul(0.72).mul(hem.mul(hem)).mul(oneMinus(dry.mul(0.35))).mul(there).mul(rocky), float(0)), alpha = oneMinus(oneMinus(thick).mul(oneMinus(wet))).toVar();
      If(alpha.lessThan(0.008), () => { Discard(); });
      // how the clumps stand out of the sheet, and so which way each side of them looks
      const P = positionWorld, N0 = normalize(vec3(nor.x, nor.y.abs().mul(0.3).add(0.12), nor.z)).toVar();
      N0.assign(N0.mul(vec3(N0.x, 0, N0.z).dot(cameraPosition.sub(P)).sign()));
      N0.y.assign(N0.y.abs());
      const A = normalize(cross(vec3(0, 1, 0), N0)), n = normalize(N0.sub(A.mul(a.w.mul(mix(float(1.7), float(0.8), coarse)).add(b.w.mul(mix(float(0.6), float(1.5), coarse))).add(d.w.mul(close).mul(0.5)))).add(vec3(0, lump.mul(0.3), 0))).toVar();
      // (the map of shade is coarse, and takes the foot of a wall for the inside of the hill: ask well out from it)
      const sunny = sky.shade ? sky.shade.at(P.add(normalize(vec3(N0.x, 0, N0.z)).mul(OUT))) : float(1), nl = dot(n, sky.sunDir).toVar(), back = clamp(dot(N0, sky.sunDir).negate(), 0, 1);
      // light goes in and is thrown about: the lit side is soft, thin water glows from behind, the fullest columns are whitest, and what lies between or behind the lumps is dim
      const own = clamp(ropes.mul(deep.mul(0.35).add(0.26)).add(lump.mul(oneMinus(deep.mul(0.5)).mul(1.1))).add(0.7).add(a.z.sub(0.5).mul(mix(float(1.2), float(0.6), coarse)).add(b.z.sub(0.5).mul(mix(float(0.8), float(1.7), coarse))).mul(oneMinus(veil)).mul(0.5)).add(full * 0.24), 0.2 + full * 0.3, 1.12).mul(fore.select(float(1), a.x.add(b.x).mul(0.5).mul(0.75).add(0.22))).toVar(); // (what is seen between the plumes of the front sheet is dimmer, and has its own)
      own.assign(max(own, deep.mul(0.7)));
      own.addAssign(d.z.sub(0.5).mul(close).mul(float(0.5)));
      own.assign(mix(own, smoothstep(0.0, 1.2, cover.add(strand.mul(0.9)).add(lump0.mul(0.5))).mul(0.8).add(0.18), rim.mul(smoothstep(1.6, 0.7, t))));
      // It is clear where it bends over, and takes its first few metres to turn white.
      own.mulAssign(mix(mix(float(0.45), float(0.8), rim), float(1), smoothstep(0, float(0.85), t.sub(rim.mul(oneMinus(deep)).mul(0.35)).add(strand.mul(0.6)))));
      const hollow = mix(float(0.55), own, body.div(body.add(mist).max(0.01))).toVar();
      const sun = sky.key.mul(sunny).mul(max(nl.mul(0.4).add(0.6), 0).add(back.mul(oneMinus(body).mul(0.5).add(0.12)))).mul(smoothstep(-0.02, 0.06, sky.sunDir.y)).mul(own.min(1).pow(1.6).mul(0.7).add(0.3));
      const white = sun.mul(this.pale()).div(Math.PI).add(this.round(n.y).mul(ALL).mul(vec3(1.0, 1, 0.99))).mul(hollow).mul(WHITE).mul(mix(vec3(1), mix(vec3(...hue([0.66, 1, 0.92], [1, 0.9, 0.72])), vec3(1), smoothstep(0.6, 1.05, own)), deep.mul(smoothstep(0.7, 0.2, down).mul(0.6).add(0.4)))).toVar(); // (between the ropes of a great river its green shows until far down)
      // whole water at the brink is dark and shows the sky; only a great river is deep enough there to be green
      const thin = sky.clear(vec3(0.01, 1, 0)).mul(mix(vec3(0.105, 0.125, 0.122), vec3(0.10, 0.17, 0.17), deep)), green = sky.key.mul(sunny).mul(max(nl.mul(0.5).add(0.5), 0)).div(Math.PI).add(this.round(n.y).mul(ALL)).mul(vec3(...hue([0.052, 0.185, 0.142], [0.25, 0.195, 0.095]))); // (and light that has been through metres of it comes out green, or the color of what it carries)
      const glass = mix(thin, green.mul(lump.mul(0.7).add(ropes.mul(0.3)).add(1)).add(thin.mul(0.35)), deep);
      return vec4(mix(glass, white, milky).mul(thick.div(alpha)), alpha);
    })();
    return m;
  }

  /** Where it lands the pool leaps up white, a metre or two, in tongues that rise and drop back: rows of them one behind another, torn along their tops. */
  private boil(d: FallsDoc): THREE.Object3D {
    const ROWS = 9, g = new THREE.InstancedBufferGeometry(), card = new THREE.PlaneGeometry(1, 1, 24, 1), n = d.each.length * ROWS, at = new Float32Array(n * 4), how = new Float32Array(n * 4);
    d.each.forEach((f, i) => {
      const flow = Math.min(1, f.flow ?? 1), up = Math.min(2.6, 0.35 + 0.045 * f.high) * (0.5 + 0.5 * flow); // as high as it leaps
      for (let k = 0; k < ROWS; k++) {
        const out = k < 5 ? (k - 0.8) * 0.75 * up : 2.4 * up + [1.5, 5, 11, 19][k - 5] * Math.min(1, f.high / 50); // (the last rows are no spray but the first waves it throws, which break here and there: whoever stands low sees the foot's edge torn by them)
        at.set([f.foot[0] + f.way[0] * out, f.foot[1], f.foot[2] + f.way[1] * out, k < 5 ? up * [0.9, 1, 0.8, 0.5, 0.28][k] : (0.12 + 0.1 * up) * [1.4, 1.15, 0.95, 0.75][k - 5]], (i * ROWS + k) * 4);
        how.set([f.way[0], f.way[1], (f.wide / 2) * (1.22 - 0.04 * Math.min(k, 5)) + 0.5 * up + Math.max(k - 4, 0) * 1.5, k + i * 9], (i * ROWS + k) * 4);
      }
    });
    g.setAttribute('position', card.getAttribute('position'));
    g.setIndex(card.getIndex());
    g.setAttribute('at', new THREE.InstancedBufferAttribute(at, 4));
    g.setAttribute('how', new THREE.InstancedBufferAttribute(how, 4));
    g.instanceCount = n;
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }), sky = this.sky;
    const A = varying(attribute('at', 'vec4')) as N, B = varying(attribute('how', 'vec4')) as N, q = varying(attribute('position', 'vec3')) as N, zv = varying(float(0), 'vBoilZ') as N;
    m.vertexNode = Fn(() => {
      const a = attribute('at', 'vec4') as N, b = attribute('how', 'vec4') as N, p = attribute('position', 'vec3') as N, x = p.x.mul(2).mul(b.z), strays = sin(x.mul(0.83).add(b.w.mul(2.1))).mul(0.9).add(sin(x.mul(0.31).add(b.w))).mul(select(b.w.mod(9).greaterThan(4.5), float(1.6), float(0))), bow = float(1).sub(p.x.mul(p.x).mul(4)).mul(b.z.mul(0.12).min(2)).add(strays); // (bent round the foot, and the waves farther out keep no line)
      const v = cameraViewMatrix.mul(vec4(a.x.sub(b.y.mul(x)).add(b.x.mul(bow)), a.y.add(p.y.add(0.5).mul(a.w).mul(1.5)).sub(0.05), a.z.add(b.x.mul(x)).add(b.y.mul(bow)), 1)).toVar();
      zv.assign(v.z.negate());
      return cameraProjectionMatrix.mul(v);
    })();
    m.colorNode = Fn(() => {
      const x = q.x.mul(2).mul(B.z).toVar(), y = q.y.add(0.5).mul(1.5).toVar(), up = A.w, row = B.w.mul(0.371).toVar(), T = this.clock;
      const look = (size: number, pace: number, k: number, v: N = float(0)) => texture(noiseTexture(), vec2(x.div(size).add(row).add(k), T.mul(pace).add(row.mul(3)).add(v))).r.sub(0.5);
      const tongue = look(9, 0.05, 0).mul(1.5).add(look(3.3, 0.11, 0.4).mul(1.3)).toVar(), torn = look(5.5, -0.07, 0.7, y.mul(up).div(9)).add(look(1.9, -0.12, 0.2, y.mul(up).div(3)).mul(0.8)).toVar();
      const side = smoothstep(1, 0.45, q.x.abs().mul(2)).toVar(), waves = B.w.mod(9).greaterThan(4.5), top = tongue.add(select(waves, float(0.27).sub(B.w.mod(9).mul(0.05)), float(0.72))).mul(side).toVar(), body = smoothstep(-0.1, select(waves, float(0.12), float(0.9)), top.sub(y).add(torn.mul(0.6))).mul(side).mul(smoothstep(1.48, 1.1, y)).mul(smoothstep(0, 0.6, this.viewZ(screenUV).sub(zv)).max(this.mirrored)).mul(smoothstep(0.5, 0.2, normalize(cameraPosition.sub(A.xyz)).y)).mul(0.9).toVar(); // (from above they would be seen for the cards they are)
      body.mulAssign(select(waves, smoothstep(35, 75, zv), float(1))); // (from nearby the pool's own surface shows what breaks on it)
      If(body.lessThan(0.01), () => { Discard(); });
      const N0 = vec3(B.x, 0, B.y), sunny = sky.shade ? sky.shade.at(A.xyz.add(N0.mul(OUT))) : float(1), lit = clamp(torn.mul(1.1).add(y.mul(0.25)).add(0.72), 0.4, 1.08);
      const nl = max(dot(normalize(N0.add(vec3(0, 0.8, 0))), sky.sunDir).mul(0.7).add(0.3), 0);
      return vec4(sky.key.mul(sunny).mul(nl).mul(smoothstep(-0.02, 0.06, sky.sunDir.y)).mul(this.pale()).div(Math.PI).add(this.round(float(0.6)).mul(ALL)).mul(lit).mul(WHITE), body);
    })();
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    mesh.renderOrder = 6.5;
    return mesh;
  }

  /** The cloud at the foot. How high and how far it stands follows the power that lands there, and it is marched through in a box round it. */
  private cloud(d: FallsDoc): THREE.Object3D {
    const g = new THREE.InstancedBufferGeometry(), box = new THREE.BoxGeometry(1, 1, 1), n = d.each.length, at = new Float32Array(n * 4), how = new Float32Array(n * 4), tall = new Float32Array(n), soar = new Float32Array(n);
    d.each.forEach((f, i) => {
      tall[i] = f.high;
      soar[i] = (f.heart ?? 0) ** 4; // over the middle of a great fall it stands up higher than the brink
      // the water's height and its breadth both feed it, the height more: a tall thin fall is all spray, a low broad one little
      const size = Math.min(1, 0.35 + f.high / 60) * Math.min(1.15, 0.55 + f.wide / 40) * (1 + 0.7 * (f.heart ?? 0)), flow = (f.flow ?? 1) * thin(f.wide) * (f.run ? Math.min(1, Math.max(0.1, 1 / f.run - 0.7)) : 1); // what slides down a hillside lands softly
      // and no thread of water, from however high, keeps a hill of it standing
      at.set([f.foot[0], f.foot[1], f.foot[2], Math.max(4, Math.min(f.high * size, 5 * Math.sqrt(f.wide * flow * Math.sqrt(f.high))))], i * 4);
      how.set([f.way[0], f.way[1], f.wide / 2, Math.min(1, 0.35 + (Math.sqrt(f.high) * Math.sqrt(f.wide)) / 34) * flow * (1 + 1.2 * (f.heart ?? 0))], i * 4);
    });
    g.setAttribute('position', box.getAttribute('position'));
    g.setIndex(box.getIndex());
    g.setAttribute('at', new THREE.InstancedBufferAttribute(at, 4));
    g.setAttribute('how', new THREE.InstancedBufferAttribute(how, 4));
    g.setAttribute('tall', new THREE.InstancedBufferAttribute(tall, 1));
    g.setAttribute('soar', new THREE.InstancedBufferAttribute(soar, 1));
    g.instanceCount = n;
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, side: THREE.FrontSide /* `place` below mirrors the box, so these are its far sides, which are there also for who stands in the cloud */ }), sky = this.sky;
    const A = varying(attribute('at', 'vec4')) as N, B = varying(attribute('how', 'vec4')) as N, soars = varying(attribute('soar', 'float')) as N, bubbles = bubbleTexture();
    // the box: x along the lip, y up, z out from the rock, in metres from the foot
    const half = (a: N, b: N, h: N) => vec3(b.z.add(a.w.mul(0.75)), a.w.mul(h.mul(0.4).add(0.52)), a.w.mul(0.72)), middle = (a: N, h: N) => vec3(0, a.w.mul(h.mul(0.4).add(0.27)), a.w.mul(0.52));
    m.vertexNode = Fn(() => {
      const a = attribute('at', 'vec4') as N, b = attribute('how', 'vec4') as N, h = attribute('soar', 'float') as N, q = (attribute('position', 'vec3') as N).mul(2).mul(half(a, b, h)).add(middle(a, h)).toVar();
      const place = (x: N, y: N, z: N) => vec3(a.x.sub(b.y.mul(x)).add(b.x.mul(z)), a.y.add(y), a.z.add(b.x.mul(x)).add(b.y.mul(z))), see = (p: N) => cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(p, 1)).toVar();
      const P = place(q.x, q.y, q.z).toVar(), at = see(P), mid = see(place(float(0), a.w.mul(0.15), a.w.mul(0.4))).w;
      // the mirror's depth slopes with the water, so each corner is asked for the depth its own ray has where the foot is
      const flat = see(mix(cameraPosition, P, mid.div(at.w.max(0.1))));
      return vec4(at.xy, select(this.mirrored.greaterThan(0.5).and(mid.greaterThan(0.1)).and(at.w.greaterThan(0.1)), flat.z.div(flat.w.max(0.1)).mul(at.w), at.z), at.w);
    })();
    const STEPS = 14, great = d.each.some((f) => f.heart !== undefined), thinner = 1 - Math.max(0, Math.min(0.7, (this.full - 1.4) * 2.3)) / 0.7;
    m.colorNode = Fn(() => {
      const a = A.toVar(), b = B.toVar(), H = a.w.toVar(), E = half(a, b, soars).toVar(), C = middle(a, soars).toVar();
      const local = (p: N) => vec3(p.z.mul(b.x).sub(p.x.mul(b.y)), p.y, p.x.mul(b.x).add(p.z.mul(b.y)));
      const ray = looking().toVar(), o = local(cameraPosition.sub(a.xyz)).toVar(), r = local(ray).toVar();
      // in and out of the box, and no further than what stands there
      const inv = vec3(1).div(select(r.abs().lessThan(1e-5), vec3(1e-5), r)).toVar(), t0 = C.sub(E).sub(o).mul(inv).toVar(), t1 = C.add(E).sub(o).mul(inv).toVar(), lo = min(t0, t1), hi = max(t0, t1);
      const z = this.viewZ(screenUV).toVar(), ahead = cameraViewMatrix.mul(vec4(ray, 0)).z.negate().toVar();
      // nor into the pool: what can be read is how far the bed is, and a boulder under water would stand in the cloud as a dome
      const pool = select(r.y.lessThan(-1e-4).and(o.y.greaterThan(0)), o.y.add(0.3).div(r.y.negate()), float(1e6));
      const from = max(max(lo.x, lo.y), max(lo.z, 0)).toVar(), out0 = min(min(hi.x, hi.y), min(hi.z, pool)).toVar(), own = z.div(ahead).toVar();
      // Mist wraps whatever stands in it: at the edge of a rock some of the cloud beyond it is seen before it, and some of the rock through the cloud beside it.
      // So a few places round about are asked how far they are, and each step counts as many of them as it lies before. What stands clear of the cloud keeps its edge.
      const grain = dot(screenCoordinate.xy.floor(), vec2(12.9898, 78.233)).mod(6.2831853).toVar(), turn = fract(sin(grain).mul(43758.5453)).add(this.phase).mul(Math.PI * 2).toVar(), apart = H.mul(0.09).clamp(0.4, 4).div(max(from.max(own.min(out0)), 1)).mul(cameraProjectionMatrix[1].y).mul(0.5).min(0.06).toVar();
      const inside = smoothstep(-3, 1, own.sub(from)).mul(oneMinus(this.mirrored)).toVar();
      const ask = (k: number) => { const a1 = turn.add(k * 2.4), w = apart.mul(Math.sqrt((k + 0.7) / 6)), d1 = this.viewZ(screenUV.add(vec2(cos(a1).mul(w).mul(cameraProjectionMatrix[0].x).div(cameraProjectionMatrix[1].y), sin(a1).mul(w)))).div(ahead).toVar(); return select(this.mirrored.greaterThan(0.5), own, mix(own, select(d1.lessThan(from.sub(1)), own, d1), inside)).toVar(); };
      const near1 = vec3(ask(0), ask(1), ask(2)).toVar(), near2 = vec3(ask(3), ask(4), ask(5)).toVar(), soft = H.mul(0.03).clamp(0.2, 2).toVar();
      const till = min(out0, max(own, max(max(near1.x, near1.y), max(near1.z, max(near2.x, max(near2.y, near2.z)))))).toVar();
      const before = (s: N) => dot(smoothstep(vec3(0), vec3(soft), near1.sub(s)), vec3(1)).add(dot(smoothstep(vec3(0), vec3(soft), near2.sub(s)), vec3(1))).div(6);
      If(till.lessThanEqual(from), () => { Discard(); });
      const step = till.sub(from).div(STEPS).toVar(), j = fract(sin(grain.add(1.7)).mul(24634.6345).add(this.phase)).toVar(); // (each pixel its own: a woven dither shows through thin mist)
      // Whoever stands in it sees the wall through moving holes, and the burst where it strikes brighter than all else; from afar the same cloud is one veil.
      const within = smoothstep(1.5, 0.65, length(o.xz).div(H.max(20))).toVar();
      const wind = local(vec3(sky.wind.x, 0, sky.wind.y)).toVar(), left = float(1).toVar(), sunny = float(1).toVar(), lee = wind.x.div(2.5).clamp(-1, 1).toVar(), glow = vec3(0).toVar(), drops = float(0).toVar();
      const sunIn = local(sky.sunDir).toVar(), toLight = normalize(vec3(0, 1, 0).add(sunIn.mul(oneMinus(sky.cover)))).mul(0.09).toVar();
      Loop({ start: int(0), end: int(STEPS), type: 'int' }, ({ i }: N) => {
        const s = from.add(step.mul(float(i).add(j))).toVar(), p = o.add(r.mul(s)).toVar();
        // what has been up longer has been blown further
        const up = max(p.y, 0).div(H).toVar(), out = p.z.sub(wind.z.mul(up).mul(2.2)).div(H).toVar(), aside = p.x.sub(wind.x.mul(up.add(out.max(0).mul(0.6))).mul(2.2)).toVar(), off = max(aside.abs().sub(b.z.mul(0.82)), 0).div(H).mul(mix(float(0.9), float(2.2), smoothstep(-0.4, 0.4, aside.div(b.z).clamp(-1, 1).mul(lee).negate()))).toVar();
        const wall = smoothstep(-0.14, 0.02, p.z.div(H)); // nothing in the rock
        const burst = exp(up.mul(mix(mix(float(-14), float(-16), within), float(-11), smoothstep(0, 0.12, off)))) /* (lower before the fall than beside it, or nobody sees the water land) */.mul(exp(off.mul(-7))).mul(exp(max(out.sub(0.06), 0).mul(-7))).mul(mix(float(2), float(2.6), smoothstep(0, 0.1, off))) /* (and its strands can be read nearly down to the pool) */;
        const plume = exp(up.mul(-9)).mul(exp(off.mul(off).mul(-9))).mul(exp(max(out, 0).mul(-4.2))).mul(0.2);
        // and what has fallen again creeps out low over the pool, so that the white does not end where the water begins, but over some twenty metres
        const creep = exp(up.mul(-26)).mul(exp(off.mul(-3.2))).mul(exp(max(out, 0).mul(-3))).mul(mix(float(0.24), float(0.14), within));
        const tower = exp(up.mul(-1.5)).mul(exp(off.mul(off).mul(-9))).mul(exp(max(out, 0).mul(-3))).mul(smoothstep(0, 0.3, up)).mul(soars.mul(soars)).mul(0.3);
        const shape = burst.add(plume).add(tower).add(creep).mul(wall).mul(exp(off.mul(this.mirrored).mul(-6))) /* (the mirror can't say where the cliff to its side stands before it, and it would end there on an upright edge) */.toVar();
        // it boils up and rolls out: each size of billow goes at its own pace
        const big = p.div(H.mul(0.62).max(3)).sub(vec3(wind.x.mul(0.004), 0.085, 0.05).mul(this.clock).mul(sqrt(float(40).div(H.max(4))))).toVar(), sm = p.div(H.mul(0.21).max(1.2)).sub(vec3(wind.x.mul(0.01), 0.21, 0.13).mul(this.clock).mul(sqrt(float(40).div(H.max(4))))).toVar();
        const n = texture3D(bubbles, fract(big)).level(0).toVar(), f = texture3D(bubbles, fract(sm.add(n.a.mul(0.35)))).level(0).toVar();
        // (thin between its billows and never quite clear in its midst, or a gap reads as a hole cut in it)
        const billow = n.a.mul(5.2).add(n.r.mul(1.1)).add(f.g.mul(1.0)).add(f.a.mul(2.6)).add(f.b.sub(0.5).mul(1.9)).sub(4.75).sub(within.mul(0.5)).sub(smoothstep(0.35, 1.5, up).mul(smoothstep(0.1, 0.9, aside.abs().div(H)).mul(0.8).add(0.35)).mul(soars).mul(1.3)).add(shape.min(1.6).mul(0.5)).max(smoothstep(0.08, 0.7, shape).mul(mix(float(0.07), float(0.015), within)).add(smoothstep(0.5, 1.8, shape).mul(0.4))).toVar();
        // each billow is light on the side the light comes from and dim on the other
        const turned = clamp(n.a.sub(texture3D(bubbles, fract(big.add(toLight))).level(0).a).mul(3.2).add(f.a.sub(0.5).mul(0.5)).add(0.92), float(0.68), float(1.35)).toVar();
        const edge = smoothstep(1, 0.6, p.x.sub(C.x).abs().div(E.x)).mul(smoothstep(1, 0.66, p.y.sub(C.y).div(E.y))).mul(smoothstep(1, 0.6, p.z.sub(C.z).div(E.z)));
        const dens = shape.mul(billow).mul(edge).mul(b.w).mul(6.2).div(H.max(6)).mul(smoothstep(2, 30, s)).mul(before(s)).toVar(), cut = exp(dens.mul(step).negate()).toVar(), got = left.mul(oneMinus(cut)).toVar();
        // the sun has come through what lies between, and the sky's light through what is above
        const through = exp(shape.mul(billow.mul(0.5).add(0.25)).mul(b.w).mul(-0.7).mul(mix(float(1), float(0.55), sunIn.y.max(0)))), foot = smoothstep(0.08, float(0.36), shape), above = mix(smoothstep(0, 0.7, billow).mul(0.65).add(0.55), float(1.05), foot).add(smoothstep(0.5, 2, shape).mul(0.18)); // (whitest where it strikes, and there a thin place is a veil, not a hollow)
        if (sky.shade) If(i.mod(3).equal(0), () => { sunny.assign(sky.shade!.at(cameraPosition.add(ray.mul(s)).add(vec3(b.x, 0, b.y).mul(max(float(OUT).sub(p.z.max(0)), 0))))); }); // the hill's shadow lies through the cloud too
        glow.addAssign(vec3(got.mul(through).mul(sunny), got.mul(above).mul(within.mul(smoothstep(0.3, 1.6, shape)).mul(0.4).add(1)), 0).mul(mix(turned, float(1.05), smoothstep(0.4, 1.6, shape).mul(0.35).max(foot.mul(0.25)))));
        // round the cloud hang fine drops that nobody sees but by their bow, fewer the farther off
        drops.addAssign(step.div(H.max(6)).mul(exp(up.mul(-1.8).sub(off.mul(6)).sub(max(out, 0).mul(1.8)))).mul(before(s)).mul(edge).mul(wall).mul(sunny).mul(left).mul(oneMinus(this.mirrored)));
        left.mulAssign(cut);
        If(left.lessThan(0.02), () => { Break(); });
      });
      const alpha = oneMinus(left).toVar();
      // the spray hides where the fall ends on the pool, all of it when the river is full; from nearby one bank does, and above that lumps a few metres across climb in the spray, and between them the fall is seen
      const meet = o.add(r.mul(H.mul(0.05).sub(o.z).div(select(r.z.abs().lessThan(1e-3), float(-1e-3), r.z)))).toVar(), strikes = mix(smoothstep(0.2, 0.05, meet.y.div(H)).mul(thinner), smoothstep(0.42, 0.2, meet.y.div(H)).mul(smoothstep(0.1, 0.18, meet.y.div(H))), within).mul(smoothstep(1.25, 0.95, meet.x.abs().div(b.z))).mul(smoothstep(0, 0.05, r.z.negate())).mul(great ? 0 : 1).toVar(); // (a great river's is too thick for that)
      const small = vec3(meet.x.div(H.mul(0.13).max(1)), meet.y.div(H.mul(0.2).max(1.5)).sub(this.clock.mul(0.35)), this.clock.mul(0.07)), climbs = texture3D(bubbles, fract(small)).level(0).toVar(), climb = clamp(climbs.a.mul(1.3).add(climbs.g.sub(0.5).mul(0.5)).sub(0.15), 0, 1).toVar();
      alpha.mulAssign(oneMinus(strikes.mul(oneMinus(climb)).mul(0.3)));
      If(alpha.add(drops).lessThan(0.003), () => { Discard(); });
      const c = dot(ray, sky.sunDir).toVar(), day = sky.key.mul(smoothstep(-0.02, 0.06, sky.sunDir.y)).toVar();
      // drops throw most light onward, so spray blazes with the sun behind it; what has gone from drop to drop comes out every way
      const ahead1 = float(0.55).add(clamp(c, 0, 1).pow(8).mul(1.7)), col = day.mul(this.pale()).mul(glow.x).mul(ahead1).add(this.round(float(0.3)).mul(ALL).mul(vec3(1.0, 1, 0.99)).mul(glow.y)).mul(SPRAY).mul(oneMinus(sky.cover.mul(0.1))).mul(alpha.div(oneMinus(left).max(0.01))).mul(mix(float(1), climb.mul(0.4).add(0.76), strikes)).toVar();
      // the bow: red at 42.4 degrees from the point opposite the sun, violet at 40.6, brighter inside it than out, and best in thin spray
      const deg = c.negate().clamp(-1, 1).acos().mul(180 / Math.PI).toVar(), band = (at: number, w: number) => exp(deg.sub(at).div(w).pow(2).negate());
      const hues = vec3(band(42.1, 0.5), band(41.6, 0.48), band(41.05, 0.44).mul(0.9)).toVar(), bow = mix(hues, vec3(dot(hues, vec3(0.4))), 0.45).add(smoothstep(42.6, 39, deg).mul(0.09)); // (pale, or the picture's own tone curve takes from one color what it gives another)
      col.addAssign(day.mul(bow).mul(smoothstep(0, 0.16, alpha).mul(0.45).add(0.55)).mul(oneMinus(within.mul(0.35)).mul(0.1)).mul(oneMinus(exp(drops.mul(b.w).mul(-5)))).mul(oneMinus(smoothstep(0.7, 0.97, sky.cover)))); // and none under a closed deck
      alpha.assign(alpha.max(0.004));
      return vec4(col.div(alpha), alpha);
    })();
    this.cloudy = m;
    // The rock and the turf beside a fall that its spray keeps wet are far darker than the rest, from the lip down, in streaks that run: laid on whatever stands there, before the water.
    const wet = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, side: THREE.FrontSide }), high = varying(attribute('tall', 'float')) as N;
    // how far it wets, and the box that holds it, as above
    const reach = (h: N, b: N) => clamp(min(h.mul(0.2), b.z.mul(2.4).add(1)), 1.5, 16), room = (h: N, b: N) => vec3(b.z.add(reach(h, b).mul(3)), h.mul(0.5).add(1), h.mul(0.36).add(4)), core = (h: N) => vec3(0, h.mul(0.5), h.mul(-0.05));
    wet.vertexNode = Fn(() => {
      const a = attribute('at', 'vec4') as N, b = attribute('how', 'vec4') as N, h = attribute('tall', 'float') as N, q = (attribute('position', 'vec3') as N).mul(2).mul(room(h, b)).add(core(h)).toVar();
      return cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(a.x.sub(b.y.mul(q.x)).add(b.x.mul(q.z)), a.y.add(q.y), a.z.add(b.x.mul(q.x)).add(b.y.mul(q.z)), 1));
    })();
    wet.colorNode = Fn(() => {
      const a = A.toVar(), b = B.toVar(), h = high.toVar(), ray = looking().toVar(), far = this.viewZ(screenUV).div(cameraViewMatrix.mul(vec4(ray, 0)).z.negate()).toVar();
      const at = cameraPosition.add(ray.mul(far)).sub(a.xyz).toVar(), p = vec3(at.z.mul(b.x).sub(at.x.mul(b.y)), at.y, at.x.mul(b.x).add(at.z.mul(b.y))).toVar(), C = core(h), E = room(h, b), up = p.y.div(h).toVar();
      const patch = texture(noiseTexture(), p.xy.div(43)).level(0).toVar(), x = p.x.add(patch.g.sub(0.5).mul(5)).toVar(); // (no streak runs down a real face as if ruled)
      const off = max(p.x.abs().sub(b.z.mul(0.85)), 0).div(reach(h, b)).toVar(), runs = (m: number, k: number) => texture(noiseTexture(), vec2(x.div(m).add(k), p.y.div(m * 7))).level(0).r.sub(0.5);
      const edge = smoothstep(1, 0.7, p.x.abs().div(E.x)).mul(smoothstep(1.02, 0.94, up)).mul(smoothstep(1, 0.75, p.z.sub(C.z).abs().div(E.z))).mul(smoothstep(-2, -1, p.y)); // (and the boulders in the pool)
      const streaks = runs(31, 0).mul(1.6).add(runs(9, 0.4).mul(1.1)).add(patch.r.sub(0.5).mul(0.35)).toVar();
      // it runs farther out the lower one looks, and the wet ends in a ragged edge and not in a haze
      const much = smoothstep(0.05, 0.75, exp(off.mul(mix(float(0.55), float(1.5), up.clamp(0, 1))).negate()).add(streaks.mul(0.6))).mul(edge).mul(b.w.add(0.25).min(1)).mul(mix(float(0.45), float(0.74), smoothstep(0.5, 4, b.z))).toVar();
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
export function looking(): N {
  const p = screenUV.mul(vec2(2, -2)).add(vec2(-1, 1)).add(cameraProjectionMatrix[2].xy) /* (a lens may be shifted: photo.ts `upright`) */, v = vec3(p.x.div(cameraProjectionMatrix[0].x), p.y.div(cameraProjectionMatrix[1].y), -1);
  return normalize(cameraViewMatrix.transpose().mul(vec4(v, 0)).xyz);
}
