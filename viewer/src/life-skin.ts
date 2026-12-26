// How the bodies are drawn and moved. A texture holds every species' body, a row each; an instance says which row, where and
// when it is in its day; the vertex shader does the rest: feet that hold the ground, necks that reach down to it, wings.
import * as THREE from 'three/webgpu';
import {
  Fn, If, abs, atan, attribute, cameraPosition, clamp, cos, cross, dFdx, dFdy, dot, float, floor, fract, int, ivec2, length, max, min, mix, normalize, oneMinus, positionWorld, property, select, sign, sin, smoothstep, sqrt, step, texture, textureLoad,
  transformNormalToView, varyingProperty, vec2, vec3, vec4,
} from './nodes';
import { flat } from './flat';
import { solid } from './casters';
import { noiseTexture } from './noise';
import { EAR, EYE, HEAD, HORN, LEG, NECK, TAIL, type Body } from './life-shape';
import { POINT, type Close } from './life-near';
import { BEAD, NAPE, SHANK, WINGL, WINGR } from './life-bird';
import { FeatherLight } from './leaf-light';
import type { Sky } from './sky';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
/** What the ground says under a point: its height, and which way is up. */
export type Under = (xz: N) => { y: N; up: N };

/** the colour a feather came out as, for the light that goes through it */
const pFeather = property('vec3', 'lifeFeather');
const ROWS = 5, FACTS = 9; // texel rows a body: place, normal, colour, resting place, facts
export interface Marks { kind?: string; colour?: readonly number[] }
export const MARKS: Record<string, number> = { stripe: 1, patch: 2, spot: 3, flank: 4, mosaic: 5, brindle: 6, fleece: 7, cape: 8, tabby: 9 };

/** One draw: every species of a plan at one fineness, `most` of them at once. */
export class Herd {
  readonly mesh: THREE.Mesh;
  /** the dark on the ground below each of them; of the birds those that stand on it */
  readonly shade?: THREE.Mesh;
  readonly at: THREE.InstancedBufferAttribute[];
  triangles = 0;
  /** every body's points and the numbers it moves by */
  readonly numbers: THREE.DataTexture;
  count = 0;
  private readonly geo = new THREE.InstancedBufferGeometry();
  private readonly flat?: THREE.InstancedBufferGeometry;

  /** `close`: one species' own modelled skin (life-near.ts), which moves by the numbers in the herd's texture `by`. */
  constructor(bodies: Body[], readonly plan: 'beast' | 'bird', readonly most: number, clock: N, pixel: N, under: Under, marks: Marks[], sky: Sky, close?: { body: Close; by: THREE.DataTexture }) {
    const t = close ? this.skinned(close.body, close.by) : this.netted(bodies, marks);
    this.numbers = t;
    this.at = ['lifeA', 'lifeB', 'lifeC', 'lifeD'].map((k) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4);
      a.setUsage(THREE.DynamicDrawUsage);
      this.geo.setAttribute(k, a);
      return a;
    });
    this.geo.instanceCount = 0;
    this.mesh = new THREE.Mesh(this.geo, plan === 'beast' ? beastSkin(t, clock, under, !!close) : birdSkin(t, clock, pixel, sky));
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = plan === 'beast'; // of the birds only the near ones have one (life.ts): further off it is too small and quick to be missed, and costs four more draws
    this.mesh.receiveShadow = true;
    this.mesh.visible = false;
    const g = (this.flat = new THREE.InstancedBufferGeometry());
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], 3));
    g.setIndex([0, 2, 1, 0, 3, 2]);
    ['lifeA', 'lifeB', 'lifeC', 'lifeD'].forEach((k, i) => g.setAttribute(k, this.at[i]));
    g.instanceCount = 0;
    this.shade = new THREE.Mesh(g, plan === 'beast' ? underneath(t, clock, under) : beneath(under));
    this.shade.name = plan === 'beast' ? 'beasts contact' : 'birds contact';
    this.shade.renderOrder = 2;
    this.shade.frustumCulled = this.shade.visible = false;
  }

  private skinned(c: Close, by: THREE.DataTexture): THREE.DataTexture {
    const b = new THREE.InterleavedBuffer(c.points, POINT);
    ['position', 'lifeN', 'lifeP', 'lifeT', 'lifeK'].forEach((k, i) => this.geo.setAttribute(k, new THREE.InterleavedBufferAttribute(b, 4, i * 4)));
    this.geo.setIndex(new THREE.BufferAttribute(c.idx, 1));
    this.triangles = c.idx.length / 3;
    return by;
  }

  private netted(bodies: Body[], marks: Marks[]): THREE.DataTexture {
    const pts = bodies[0].flesh.pts, n = pts.length, tex = new Float32Array(n * ROWS * bodies.length * 4);
    bodies.forEach((b, s) => {
      const put = (row: number, i: number, v: readonly number[]) => tex.set(v, ((s * ROWS + row) * n + i) * 4);
      b.flesh.pts.forEach((p, i) => {
        put(0, i, p.local); put(1, i, [p.n.x, p.n.y, p.n.z, p.occ]); const y = p.colour[0] * 0.3 + p.colour[1] * 0.6 + p.colour[2] * 0.1; // the eye's film makes every brown redder than it is
        put(2, i, [...p.colour.map((c) => y + (c - y) * 0.8), p.mark]); put(3, i, [p.p.x, p.p.y, p.p.z, b.flesh.pile?.[i] ?? 1]);
      });
      for (let i = 0; i < b.facts.length; i += 4) put(4, i / 4, b.facts.slice(i, i + 4));
      put(4, FACTS - 1, [MARKS[marks[s]?.kind ?? ''] ?? 0, ...(marks[s]?.colour ?? [0, 0, 0])]);
    });
    const t = new THREE.DataTexture(tex, n, ROWS * bodies.length, THREE.RGBAFormat, THREE.FloatType);
    t.needsUpdate = true;
    // which point, which piece: the same for every species
    const who = new Float32Array(n * 3);
    pts.forEach((p, i) => who.set([i, p.part, p.part === LEG || p.part === HORN || p.part === EAR || p.part === SHANK ? p.side : 0], i * 3));
    this.geo.setAttribute('position', new THREE.BufferAttribute(who, 3));
    this.geo.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(bodies[0].flesh.idx) : new Uint16Array(bodies[0].flesh.idx), 1));
    this.triangles = bodies[0].flesh.idx.length / 3;
    return t;
  }

  clear(): void { this.count = 0; }
  /** Copy one animal's sixteen numbers in. */
  /** `grown`: the share of its size it is drawn at, for a small one that has just come near enough to be told. */
  put(from: Float32Array, k: number, grown = 1): void {
    if (this.count >= this.most) return;
    for (let a = 0; a < 4; a++) { const out = this.at[a].array as Float32Array; for (let c = 0; c < 4; c++) out[this.count * 4 + c] = from[k + a * 4 + c]; }
    if (grown < 1) { const size = this.plan === 'beast' ? 4 : 11; (this.at[size >> 2].array as Float32Array)[this.count * 4 + (size & 3)] *= grown; }
    this.count++;
  }
  done(): void {
    this.geo.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    if (this.flat) { this.flat.instanceCount = this.count; this.shade!.visible = this.count > 0; }
    if (this.count) for (const a of this.at) { a.clearUpdateRanges(); a.addUpdateRange(0, this.count * 4); a.needsUpdate = true; }
  }
}

/** Turn v in its x-y plane. */
const spin = (v: N, a: N): N => { const c = cos(a), s = sin(a); return vec2(v.x.mul(c).sub(v.y.mul(s)), v.x.mul(s).add(v.y.mul(c))); };

/** A stretch of length L that leaves at angle a and bends evenly to angle b: where it has got to at t, and its angle there. */
const bend = (L: N, a: N, b: N, t: N): N => {
  const d0 = b.sub(a), d = select(abs(d0).lessThan(0.002), float(0.002), d0), q = a.add(d.mul(t));
  return vec3(sin(q).sub(sin(a)).mul(L).div(d), cos(a).sub(cos(q)).mul(L).div(d), q);
};

const cmul = (a: N, b: N): N => vec2(a.x.mul(b.x).sub(a.y.mul(b.y)), a.x.mul(b.y).add(a.y.mul(b.x)));

const varyings = () => ({
  nor: varyingProperty('vec3', 'vLifeNor') as N, col: varyingProperty('vec4', 'vLifeCol') as N, pos: varyingProperty('vec4', 'vLifePos') as N, mark: varyingProperty('vec4', 'vLifeMark') as N, occ: varyingProperty('float', 'vLifeOcc') as N, hair: varyingProperty('float', 'vLifeHair') as N,
});

/** Where a beast's day has got to: a look round, a few steps on along its loop of two straights and two half turns. */
const walk = (clock: N, A: N, B: N, C: N, stride: N) => {
  const cyc = clock.div(B.z).add(B.y).toVar(), day = floor(cyc).toVar(), u = fract(cyc).toVar();
  const wv = clamp(u.sub(0.72).div(0.26), 0, 1).toVar(), went = wv.mul(wv).mul(wv).mul(wv.mul(wv.mul(6).sub(15)).add(10)).toVar();
  const R = abs(C.y).toVar(), hand = select(C.y.lessThan(0), float(-1), float(1)).toVar(), half = C.x.add(R.mul(Math.PI)).toVar(), gait = day.add(went).mul(C.z).toVar(), s = gait.mul(stride).mul(B.x).toVar();
  const m0 = fract(s.div(half.mul(2))).mul(half.mul(2)).toVar(), far = step(half, m0).toVar(), m = m0.sub(far.mul(half)).toVar(), arcs = max(m.sub(C.x), 0).div(R).toVar();
  const lx = min(m, C.x).add(sin(arcs).mul(R)).toVar(), lz = oneMinus(cos(arcs)).mul(R).toVar();
  const px = mix(lx, C.x.sub(lx), far).toVar(), pz = mix(lz, R.mul(2).sub(lz), far).mul(hand).toVar();
  const curve = step(C.x, m).mul(hand).div(R).toVar(), yaw = A.z.add(arcs.add(far.mul(Math.PI)).mul(hand)).toVar();
  const c0 = cos(A.z).toVar(), s0 = sin(A.z).toVar(), at = A.xy.add(vec2(px.mul(c0).sub(pz.mul(s0)), px.mul(s0).add(pz.mul(c0)))).toVar();
  return { day, u, wv, gait, curve, at, cy: cos(yaw).toVar(), sy: sin(yaw).toVar() };
};

/**
 * A beast. lifeA: home x, z, the way it faces, its row. lifeB: size, where it is in its cycle, seconds a cycle, seed.
 * lifeC: the length of the straights of the loop it wanders, the radius of its ends (below 0 it turns left), steps it takes a cycle, how much it looks about.
 * lifeD: the colour of its own coat; then, before the point, how light its kind's coat is in thousandths (0: it wears that one), and after it how far it has let itself down to lie, in heights of its shoulder.
 */
function beastSkin(tex: THREE.DataTexture, clock: N, under: Under, close = false): THREE.MeshStandardNodeMaterial {
  const v = varyings();
  const place = Fn(() => {
    // a net's points lie in the texture, a row for every species; a modelled skin brings its own (life-near.ts: `lifeP` which piece, on which side, how much of it and how far along)
    const own4 = (k: string) => attribute(k, 'vec4') as N, piece = close ? own4('lifeP') : null, reach4 = close ? own4('lifeT') : null, tint4 = close ? own4('lifeK') : null;
    const who = close ? vec3(0, piece!.xy) : attribute('position', 'vec3') as N, A = attribute('lifeA', 'vec4') as N, B = attribute('lifeB', 'vec4') as N, C = attribute('lifeC', 'vec4') as N, W = attribute('lifeD', 'vec4') as N, row = int(A.w.add(0.5)).mul(ROWS).toVar(), vi = int(who.x.add(0.5)).toVar();
    const load = (r: number, i: N) => textureLoad(tex, ivec2(i, row.add(int(r))), int(0)), fact = (i: number) => load(4, int(i)).toVar();
    const spot = close ? own4('position') : null, face = close ? own4('lifeN') : null;
    const loc = (close ? vec4(reach4!.xy, spot!.z, piece!.w) : load(0, vi)).toVar(), nr = (close ? vec4(face!.xyz, spot!.w) : load(1, vi)).toVar(), rest = (close ? vec4(spot!.xyz, face!.w) : load(3, vi)).toVar(), part = float(who.y).toVar();
    const [f0, f1, f2, f3, f4, f5, f6, f7] = [0, 1, 2, 3, 4, 5, 6, 7].map(fact);
    const seed = B.w, S = B.x, hop = f3.w, stride = f5.w, duty = f7.z;

    // its day: head down, a look round, a few steps on. One that lies has its legs under it, out of sight in the ground, and its head up
    const { day, u, wv, gait, curve, at, cy, sy } = walk(clock, A, B, C, stride), r1 = fract(sin(day.mul(12.99).add(seed.mul(78.2))).mul(4375.85)).toVar(), sunk = fract(W.w).toVar(), lies = step(0.01, sunk).toVar();
    const go = smoothstep(0, 0.16, wv).mul(oneMinus(smoothstep(0.84, 1, wv))).mul(oneMinus(lies)).toVar();
    const watch = step(oneMinus(C.w), r1).toVar(); // some turns it never puts its head down at all
    const look = smoothstep(0.40, 0.45, u).mul(oneMinus(smoothstep(0.66, 0.72, u))).mul(step(fract(r1.mul(7.3)), C.w.mul(4))).toVar(), alert = max(max(look, watch), lies).toVar();
    const down = oneMinus(max(alert, go.mul(0.62))).toVar();

    // the ground under its fore feet and its hind feet
    const wheel = f7.y.mul(S).mul(0.32).toVar(), gf = under(at.add(vec2(cy, sy).mul(wheel))), gb = under(at.sub(vec2(cy, sy).mul(wheel))), yf = float(gf.y).toVar(), yb = float(gb.y).toVar();
    const base = yf.add(yb).mul(0.5).toVar(), rise = yf.sub(yb).div(wheel.mul(2)).toVar(), upv = normalize(gf.up.add(gb.up)).toVar();
    const across = dot(upv.xz, vec2(sy.negate(), cy)).negate().div(max(upv.y, 0.3)).toVar(); // how the hill climbs from its left to its right

    // the trunk: with the slope, a sway as it walks; some rear up to look, and leap along
    // it halts with its feet near under it, one side or the other a little ahead
    const own = mix(floor(seed.mul(2)).mul(0.5).add(0.02).add(fract(seed.mul(13)).mul(0.14)), duty.mul(0.5), hop).toVar(), air = clamp(fract(gait.add(own)).sub(duty).div(oneMinus(duty)), 0, 1).toVar(), leap = sin(air.mul(Math.PI)).mul(go).mul(hop).toVar();
    const rear = f4.w.mul(max(oneMinus(down).mul(oneMinus(go)), go.mul(0.42))).mul(hop).toVar(), lean = atan(rise.mul(0.85)).toVar(), pitch = lean.add(rear).add(sin(gait.mul(12.566)).mul(0.012).mul(go).mul(oneMinus(hop))).toVar();
    // (a rabbit between its hops sits down on its feet, its belly in the grass; a kangaroo, whose tail rests on the ground, stands)
    const crouch = hop.mul(oneMinus(go)).mul(step(-1.5, f6.w)).mul(0.15).toVar();
    const pivot = mix(vec2(0, 0.55), f1.xy, hop).toVar(), bob = sin(gait.mul(12.566).add(1)).mul(0.008).mul(go).mul(oneMinus(hop)).add(leap.mul(0.24)).sub(go.mul(0.008).mul(oneMinus(hop))).sub(crouch).toVar();
    const trunk = (q: N) => spin(q.sub(pivot), pitch).add(pivot).add(vec2(0, bob));

    const p = vec3(rest.xyz).toVar(), n = vec3(nr.xyz).toVar();
    // the neck bends as one curve; the head hangs from its end and turns with it
    const roam = sin(clock.mul(0.21).add(seed.mul(40))).add(sin(clock.mul(0.37).add(seed.mul(17)))).mul(0.5).toVar(), aside = roam.mul(alert).mul(0.9).add(sin(clock.mul(0.5).add(seed.mul(23))).mul(0.18).mul(down)).toVar();
    const chew = sin(clock.mul(5.2).add(seed.mul(6))).mul(down).mul(0.03).toVar(), held = pitch.sub(lean.mul(0.6)).toVar();
    const na = mix(f4.x.add(held.mul(0.35)), f5.x.add(lean.mul(0.8)), down).toVar(), nb = mix(f4.y.add(held.mul(0.1)), f5.y.add(lean.mul(0.8)), down).toVar(), nh = mix(f4.z, f5.z.add(lean.mul(0.6)), down).add(chew).toVar();
    // when the neck goes down the withers go with it
    const crest = f7.y.mul(0.26).toVar(), stoop = (q: N) => { const o = vec2(crest, 0.62); return spin(q.sub(o), na.sub(f4.x).mul(0.40).mul(smoothstep(crest.sub(f7.y.mul(0.10)), f7.y.mul(0.5), q.x)).mul(oneMinus(hop))).add(o); };
    const root = trunk(stoop(f3.xy)).toVar(), poll = root.add(bend(f3.z, na, nb, float(1)).xy).toVar();
    const aroundRoot = (angle: N) => { const c = cos(angle).toVar(), q = sin(angle).toVar(), dx = p.x.sub(root.x).toVar(), z = float(p.z).toVar(), nx = float(n.x).toVar(), nz = float(n.z).toVar(); p.x.assign(root.x.add(dx.mul(c)).sub(z.mul(q))); p.z.assign(dx.mul(q).add(z.mul(c))); n.x.assign(nx.mul(c).sub(nz.mul(q))); n.z.assign(nx.mul(q).add(nz.mul(c))); };

    const headOf = () => {
      const own2 = vec2(loc.xy).toVar();
      If(abs(part.sub(EAR)).lessThan(0.5), () => { // now and then an ear flicks
        const t = abs(loc.w), f = smoothstep(0.90, 0.97, sin(clock.mul(0.9).add(seed.mul(50)).add(who.z.mul(1.7)))).mul(sin(clock.mul(21)));
        own2.x.addAssign(t.mul(t).mul(f).mul(0.05)); own2.y.addAssign(t.mul(t).mul(f).mul(-0.03));
      });
      p.xy.assign(poll.add(spin(own2, nh)));
      n.xy.assign(spin(nr.xy, nh));
      aroundRoot(aside);
    };
    const tailOf = () => {
      // (one that hangs down behind a leaper lies on the ground while it stands, and streams after it as it leaps)
      const rests = step(f6.w, -1.5).mul(hop).toVar(), streams = rests.mul(go), lift = pitch.mul(mix(float(1), mix(float(0.3), float(0.12), rests), hop)), q = bend(f6.z, f6.w.add(lift).sub(streams.mul(0.9)), f7.x.add(lift).sub(streams.mul(0.1)), loc.x).toVar();
      p.xy.assign(trunk(f6.xy).add(q.xy).add(vec2(sin(q.z).negate(), cos(q.z)).mul(loc.y)));
      n.xy.assign(spin(nr.xy, q.z));
      const beat = sin(clock.mul(3.1).add(seed.mul(30)).sub(loc.x.mul(1.4))).mul(smoothstep(-0.2, 0.6, sin(clock.mul(0.43).add(seed.mul(12))))).mul(f7.w);
      p.z.addAssign(loc.x.mul(loc.x).mul(f6.z).mul(beat).mul(0.42));
    };
    const legOf = () => {
      // a leg: hung from the trunk, its foot where the ground says, its joint wherever that leaves it
      const hind = step(1.5, who.z).toVar(), off = fract(who.z.mul(0.5)).toVar(); // off: 0 left, a half right
      const H0 = mix(f0.xy, f1.xy, hind).toVar(), K0 = mix(f0.zw, f1.zw, hind).toVar(), F0 = mix(f2.xy, f2.zw, hind).toVar();
      const c = fract(gait.add(own).add(mix(off.negate().sub(0.25), off, hind).mul(oneMinus(hop)))).toVar(), q = clamp(c.sub(duty).div(oneMinus(duty)), 0, 1).toVar(), reach = duty.mul(stride).mul(0.5).toVar();
      const back = select(c.lessThan(duty), c.div(duty).mul(2).sub(1), oneMinus(q.mul(q).mul(q.mul(-2).add(3)).mul(2))).mul(reach).toVar(), swing = sin(q.mul(Math.PI)).mul(go).toVar();
      const z = float(rest.z).toVar(), bent = curve.mul(S).toVar();
      const fx = F0.x.sub(back.mul(oneMinus(bent.mul(z)))).toVar(), foot = vec2(fx, F0.y.add(swing.mul(mix(float(0.10), float(0.30), hop))).add(rise.mul(fx)).add(across.mul(z))).toVar();
      const hip = trunk(H0).toVar(), tilt = swing.mul(-0.95).toVar();
      // a hopper's hands hang when it sits up
      const hang = smoothstep(0.08, 0.5, rear.add(go)).mul(hop).mul(oneMinus(hind)).toVar();
      foot.assign(mix(foot, hip.add(spin(F0.sub(H0).mul(0.82), pitch.mul(0.22).add(0.12))), hang));
      tilt.assign(mix(tilt, pitch.mul(0.4), hang));
      const a0 = K0.sub(H0).toVar(), b0 = F0.sub(K0).toVar(), l1 = length(a0).toVar(), l2 = length(b0).toVar(), way = foot.sub(hip).toVar(), L = max(length(way), 0.02).toVar(), dir = way.div(L).toVar();
      const side = select(a0.x.mul(b0.y).sub(a0.y.mul(b0.x)).greaterThan(0), float(-1), float(1)).toVar();
      const along = select(L.lessThan(l1.add(l2)), l1.mul(l1).sub(l2.mul(l2)).add(L.mul(L)).div(L.mul(2)), L.mul(l1).div(l1.add(l2))).toVar(), out = sqrt(max(l1.mul(l1).sub(along.mul(along)), 0)).mul(step(L, l1.add(l2))).toVar();
      const knee = hip.add(dir.mul(along)).add(vec2(dir.y.negate(), dir.x).mul(out).mul(side)).toVar();
      // turn and stretch each bone from how it lay to how it lies: one complex number each
      const flip = vec2(1, -1), t1 = cmul(knee.sub(hip), a0.mul(flip)).div(l1.mul(l1)).toVar(), t2 = cmul(foot.sub(knee), b0.mul(flip)).div(l2.mul(l2)).toVar(), t3 = vec2(cos(tilt), sin(tilt)).toVar();
      const low = clamp(loc.w, 0, 1).toVar(), end = clamp(loc.w.sub(1), 0, 1).toVar();
      p.xy.assign(mix(mix(hip.add(cmul(rest.xy.sub(H0), t1)), knee.add(cmul(rest.xy.sub(K0), t2)), low), foot.add(cmul(rest.xy.sub(F0), t3)), end));
      n.xy.assign(cmul(nr.xy, normalize(mix(mix(t1, t2, low), t3, end))));
      // on a bend the foot stays where it was put while the body swings round it
      p.z.assign(z.add(oneMinus(hang).mul(low).mul(bent.mul(back).mul(F0.x).add(bent.mul(back).mul(back).mul(0.5)))));
    };
    if (close) {
      // the trunk with its neck carries every point; what belongs to the head, a leg or the tail goes with that as far as its share says, so no piece has an edge
      const breath = rest.xy.add(nr.xy.mul(sin(clock.mul(1.7).add(seed.mul(9))).mul(0.003))), turned = pitch.add(na.sub(f4.x).mul(0.40).mul(smoothstep(crest.sub(f7.y.mul(0.10)), f7.y.mul(0.5), rest.x)).mul(oneMinus(hop))), lay = mix(f4.x, f4.y, loc.x).toVar();
      const q = bend(f3.z, na, nb, loc.x).toVar(), w = smoothstep(0, 0.34, loc.x).mul(step(0.5, abs(part.sub(TAIL)))).toVar();
      p.xy.assign(mix(trunk(stoop(breath)), root.add(q.xy).add(vec2(sin(q.z).negate(), cos(q.z)).mul(loc.y)), w));
      n.xy.assign(spin(nr.xy, mix(turned, q.z.sub(lay), w)));
      aroundRoot(aside.mul(min(loc.x, 1)).mul(w));
      const p0 = p.toVar(), n0 = n.toVar(), share = piece!.z;
      p.assign(rest.xyz); n.assign(nr.xyz);
      If(part.greaterThan(LEG - 0.5), legOf).ElseIf(part.greaterThan(TAIL - 0.5), () => { nr.xy.assign(spin(nr.xy, mix(f6.w, f7.x, loc.x).negate())); tailOf(); }).ElseIf(part.greaterThan(HEAD - 0.5), () => {
        const back = f4.z.negate(), from = f3.xy.add(bend(f3.z, f4.x, f4.y, float(1)).xy);
        loc.xy.assign(spin(rest.xy.sub(from), back)); nr.xy.assign(spin(nr.xy, back));
        headOf();
      });
      p.assign(mix(p0, p, share)); n.assign(normalize(mix(n0, n, share)));
    } else If(part.lessThan(NECK - 0.5), () => {
      p.xy.assign(trunk(stoop(rest.xy.add(nr.xy.mul(sin(clock.mul(1.7).add(seed.mul(9))).mul(0.003))))));
      n.xy.assign(spin(nr.xy, pitch.add(na.sub(f4.x).mul(0.40).mul(smoothstep(crest.sub(f7.y.mul(0.10)), f7.y.mul(0.5), rest.x)).mul(oneMinus(hop)))));
    }).ElseIf(part.lessThan(NECK + 0.5), () => {
      const q = bend(f3.z, na, nb, loc.x).toVar(), w = smoothstep(0, 0.34, loc.x).toVar();
      p.xy.assign(mix(trunk(stoop(rest.xy)), root.add(q.xy).add(vec2(sin(q.z).negate(), cos(q.z)).mul(loc.y)), w));
      n.xy.assign(spin(nr.xy, q.z));
      aroundRoot(aside.mul(loc.x));
    }).ElseIf(part.lessThan(HORN + 0.5).or(part.greaterThan(EYE - 0.5)), headOf).ElseIf(part.lessThan(TAIL + 0.5), tailOf).Else(legOf);
    v.nor.assign(vec3(n.x.mul(cy).sub(n.z.mul(sy)), n.y, n.x.mul(sy).add(n.z.mul(cy))));
    const col = (close ? vec4(tint4!.xyz, reach4!.z) : load(2, vi)).toVar();
    // a coat of its own colour, as light and dark from part to part as its kind's is; eyes and horns keep theirs
    const plain = floor(W.w).div(1000).toVar(), light = dot(col.rgb, vec3(0.3, 0.6, 0.1)).div(max(plain, 0.001)).toVar(), pale = max(smoothstep(1.3, 2.0, light).mul(hop), smoothstep(2.4, 3.2, light)), // a red kangaroo's legs, belly and tail are as pale as a gray one's, and a black cow's nose ring and white face as white as a red one's
      wears = mix(col.rgb, mix(W.xyz.mul(light.min(1.5)), col.rgb, pale), step(-1.5, col.a).mul(step(0.0005, plain)));
    v.col.assign(vec4(wears.mul(fract(seed.mul(7.31)).mul(0.26).add(0.87)), seed));
    v.pos.assign(vec4(rest.xyz, close ? tint4!.w : part));
    v.mark.assign(vec4(col.a, load(4, int(8)).yzw));
    v.occ.assign(nr.w.add(load(4, int(8)).x.mul(2))); // the pattern's number rides on the shade
    v.hair.assign(rest.w);
    const w = p.mul(S).toVar();
    return vec3(at.x.add(w.x.mul(cy)).sub(w.z.mul(sy)), base.add(w.y).sub(sunk.mul(S)), at.y.add(w.x.mul(sy)).add(w.z.mul(cy)));
  });
  return dress(place(), v, true, undefined, close);
}

/** The soft dark under a beast, where its body hides the sky from the grass: faint below one that stands, deep and close round one that lies. */
function underneath(tex: THREE.DataTexture, clock: N, under: Under): THREE.MeshBasicNodeMaterial {
  const m = flat(new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide })), spot = varyingProperty('vec3', 'vLifeSpot') as N;
  m.userData.lies = true;
  m.positionNode = Fn(() => {
    const A = attribute('lifeA', 'vec4') as N, B = attribute('lifeB', 'vec4') as N, C = attribute('lifeC', 'vec4') as N, W = attribute('lifeD', 'vec4') as N, row = int(A.w.add(0.5)).mul(ROWS).add(4), stride = textureLoad(tex, ivec2(int(5), row), int(0)).w, long = textureLoad(tex, ivec2(int(7), row), int(0)).y;
    const { at, cy, sy } = walk(clock, A, B, C, stride), g = (attribute('position', 'vec3') as N).xz, q = g.mul(vec2(long.mul(0.5).add(0.38), 0.62)).mul(B.x).toVar(), ground = under(at), up = normalize(ground.up).toVar();
    spot.assign(vec3(g, step(0.01, fract(W.w))));
    const o = vec2(q.x.mul(cy).sub(q.y.mul(sy)), q.x.mul(sy).add(q.y.mul(cy))).toVar(), p = vec3(at.x.add(o.x), ground.y.sub(o.dot(up.xz).div(max(up.y, 0.3))).add(0.02), at.y.add(o.y)).toVar();
    const see = cameraPosition.sub(p).toVar(), far = length(see).toVar();
    return p.add(see.div(far).mul(far.mul(0.006).add(0.03).min(0.3))); // a little toward the eye, out of the grass
  })();
  m.colorNode = Fn(() => { const r = length(spot.xy); return vec4(vec3(0), oneMinus(smoothstep(mix(float(0.1), float(0.55), spot.z), 1, r)).mul(mix(float(0.34), float(0.62), spot.z))); })();
  return m;
}

/** The dark under a bird that stands on the ground: without it a vulture on a lawn looks pasted there. One on a roof or a rail, in the air or afloat has none. */
function beneath(under: Under): THREE.MeshBasicNodeMaterial {
  const m = flat(new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide })), spot = varyingProperty('vec2', 'vLifeSpot') as N;
  m.userData.lies = true;
  m.positionNode = Fn(() => {
    const A = attribute('lifeA', 'vec4') as N, B = attribute('lifeB', 'vec4') as N, C = attribute('lifeC', 'vec4') as N, E = attribute('lifeD', 'vec4') as N, g = (attribute('position', 'vec3') as N).xz, up = normalize(under(A.xz).up).toVar();
    const on = step(0.5, E.z).mul(step(E.z, 1.5)).mul(C.y), q = g.mul(vec2(0.55, 0.40)).mul(C.w).mul(on).toVar(), c = cos(B.z), n = sin(B.z);
    spot.assign(g);
    const o = vec2(q.x.mul(c).sub(q.y.mul(n)), q.x.mul(n).add(q.y.mul(c))).toVar(), p = vec3(A.x.add(o.x), A.y.sub(o.dot(up.xz).div(max(up.y, 0.3))).add(0.012), A.z.add(o.y)).toVar();
    const see = cameraPosition.sub(p).toVar(), far = length(see).toVar();
    return p.add(see.div(far).mul(far.mul(0.006).add(0.02).min(0.3)));
  })();
  m.colorNode = Fn(() => vec4(vec3(0), oneMinus(smoothstep(0.15, 1, length(spot))).mul(0.66)))();
  return m;
}

/**
 * A bird. lifeA: the middle of its path x, y, z, its row. lifeB: the path's reach, how far it is drawn out, which way, turns a second (radians).
 * lifeC: where along it, how far beside and above the flock's middle, size. lifeD: how the path tilts, x and z; 0 flying 1 standing 2 afloat 3 swimming; seed.
 * A swimmer's height above the middle is the seconds from one breath to the next instead.
 * Standing, lifeB is: how much it pecks, 0, the way it faces, 0, and lifeC's second is 1 on the ground, 0 on a perch. `pixel` is how wide a pixel is a metre off.
 */
function birdSkin(tex: THREE.DataTexture, clock: N, pixel: N, sky: Sky): THREE.MeshStandardNodeMaterial {
  const v = varyings();
  const place = Fn(() => {
    const who = attribute('position', 'vec3') as N, A = attribute('lifeA', 'vec4') as N, B = attribute('lifeB', 'vec4') as N, C = attribute('lifeC', 'vec4') as N, E = attribute('lifeD', 'vec4') as N, row = int(A.w.add(0.5)).mul(ROWS).toVar(), vi = int(who.x.add(0.5)).toVar();
    const load = (r: number, i: N) => textureLoad(tex, ivec2(i, row.add(int(r))), int(0)), fact = (i: number) => load(4, int(i)).toVar();
    const loc = load(0, vi).toVar(), nr = load(1, vi).toVar(), rest = load(3, vi).toVar(), part = float(who.y).toVar();
    const [f0, f1, f2, f3, f4] = [0, 1, 2, 3, 4].map(fact), seed = E.w, S = C.w, stands = step(0.5, E.z).mul(step(E.z, 1.5)).toVar(), floats = step(1.5, E.z).toVar(), flies = oneMinus(step(0.5, E.z)).toVar(), dives = step(2.5, E.z).toVar();

    // the path: a ring drawn out into an oval, with a lobe or three so that no two laps look alike
    const th = clock.mul(B.w).add(C.x).toVar(), a3 = B.x.mul(0.10).toVar(), p3 = th.mul(3).add(B.z.mul(2)).toVar();
    const e1 = vec2(cos(th), sin(th)).mul(B.x).toVar(), e2 = vec2(cos(B.z.sub(th)), sin(B.z.sub(th))).mul(B.y).toVar(), e3 = vec2(cos(p3), sin(p3)).mul(a3).toVar(), quarter = (q: N) => vec2(q.y.negate(), q.x);
    const go = quarter(e1).sub(quarter(e2)).add(quarter(e3).mul(3)).mul(B.w).toVar(), pull = e1.add(e2).add(e3.mul(9)).mul(B.w).mul(B.w).negate().toVar();
    const pace = max(length(go), 0.001).toVar(), way = go.div(pace).toVar(), beside = vec2(way.y.negate(), way.x).toVar();
    // each keeps its own loose place in the flock; a large bird on broad wings swings about less and never tips up on one, and only the swifts and swallows lean over by more than 35 degrees
    const heavy = smoothstep(0.45, 0.8, S).toVar(), nu = abs(B.w).mul(mix(4.3, 1.5, heavy)).add(0.08).toVar(), wide = min(pace.mul(0.22), 3.2).mul(flies).toVar(), q1 = clock.mul(nu).add(seed.mul(37)).toVar(), wob = sin(q1).mul(wide).toVar();
    const still = vec2(cos(B.z), sin(B.z)), head = normalize(mix(way.mul(pace).add(beside.mul(cos(q1).mul(wide).mul(nu))), still, stands)).toVar();
    const lateral = dot(beside, pull).sub(sin(q1).mul(wide).mul(nu).mul(nu)), most = mix(mix(float(1.05), float(0.62), smoothstep(0.18, 0.32, S)), float(0.5), heavy), roll = clamp(atan(lateral.div(9.8)), most.negate(), most).mul(flies).toVar();
    const at = A.xz.add(mix(e1.add(e2).add(e3), vec2(0), stands)).add(beside.mul(C.y.add(wob)).mul(oneMinus(stands))).toVar();

    // wingbeats come in bouts, more or fewer by kind
    const beat = f1.w.mul(6.2832).mul(clock).mul(fract(seed.mul(5.7)).mul(0.16).add(0.92)).add(seed.mul(60)).toVar(), share = f2.x;
    const flap = smoothstep(-0.18, 0.18, sin(clock.mul(0.47).add(seed.mul(70))).add(share.mul(2).sub(1).mul(1.2))).mul(flies).toVar();
    const y0 = A.y.add(E.x.mul(cos(th))).add(E.y.mul(sin(th))).add(C.z.mul(oneMinus(dives))).add(sin(clock.mul(nu).mul(0.63).add(seed.mul(11))).mul(wide).mul(0.35));
    const y = y0.add(floats.mul(sin(clock.mul(1.7).add(seed.mul(20))).mul(0.012).sub(f3.y.mul(S)))).toVar();

    const p = vec3(rest.xyz).toVar(), n = vec3(nr.xyz).toVar(), wing = step(WINGL - 0.5, part).mul(step(part, WINGR + 0.5)).toVar();
    If(wing.mul(flies).greaterThan(0.5), () => {
      const s = select(part.greaterThan(WINGR - 0.5), float(1), float(-1)).toVar(), W = f0.w, k = smoothstep(W.mul(0.80), W.mul(1.12), loc.z).toVar();
      const up = max(cos(beat), 0).mul(flap).toVar(), a1 = mix(f1.x, sin(beat).mul(f1.z).add(0.10), flap).toVar(), a2 = mix(f1.y, sin(beat.sub(0.85)).mul(f1.z).mul(1.25).sub(0.05), flap).sub(up.mul(0.30)).toVar();
      const e = up.mul(0.62).toVar(), dx = loc.x.sub(f2.y).toVar(), r2 = max(loc.z.sub(W), 0).toVar(), r1 = min(loc.z, W).toVar();
      const hx = mix(dx, dx.mul(cos(e)).sub(r2.mul(sin(e))), k).toVar(), hr = mix(r2, r2.mul(cos(e)).add(dx.mul(sin(e))), k).toVar(), a = mix(a1, a2, k).toVar();
      const x = hx.add(f2.y).toVar(), twist = cos(beat).mul(flap).mul(0.22).mul(loc.z).toVar();
      p.assign(vec3(f0.x.add(x), f0.y.add(r1.mul(sin(a1))).add(hr.mul(sin(a2))).add(loc.y.mul(cos(a))).sub(x.sub(f2.y).mul(twist)), s.mul(f0.z.add(r1.mul(cos(a1))).add(hr.mul(cos(a2))).sub(loc.y.mul(sin(a))))));
      const nz = nr.z.mul(s).toVar();
      n.assign(vec3(nr.x, nz.mul(sin(a)).add(nr.y.mul(cos(a))), s.mul(nz.mul(cos(a)).sub(nr.y.mul(sin(a))))));
    });
    If(flies.lessThan(0.5), () => {
      // it looks about in quick turns, and pecks
      const t = clock.mul(0.55).add(seed.mul(90)).toVar(), i0 = floor(t).toVar(), h = (q: N) => fract(sin(q.mul(91.7).add(seed.mul(47))).mul(4375.5)).sub(0.5), gaze = mix(h(i0), h(i0.add(1)), smoothstep(0.80, 0.95, fract(t))).mul(1.7).toVar();
      const w = clock.mul(0.13).add(seed.mul(13)).toVar(), dip = smoothstep(0.08, 0.16, fract(w)).mul(oneMinus(smoothstep(0.42, 0.50, fract(w)))).mul(abs(sin(clock.mul(4.4))).mul(0.25).add(0.75)).mul(B.x).mul(stands).toVar();
      const isNeck = select(abs(part.sub(NAPE)).lessThan(0.5).or(part.greaterThan(BEAD - 0.5)), float(1), float(0)).mul(loc.w).toVar();
      const rootN = f2.zw, turn = gaze.mul(isNeck).mul(oneMinus(dip)).toVar(), c = cos(turn).toVar(), q = sin(turn).toVar(), d = p.x.sub(rootN.x).toVar(), z = float(p.z).toVar(), nx = float(n.x).toVar(), nz = float(n.z).toVar();
      p.x.assign(rootN.x.add(d.mul(c)).sub(z.mul(q))); p.z.assign(d.mul(q).add(z.mul(c))); n.x.assign(nx.mul(c).sub(nz.mul(q))); n.z.assign(nx.mul(q).add(nz.mul(c)));
      const bow = dip.mul(f3.x).mul(isNeck).negate().toVar();
      p.xy.assign(spin(p.xy.sub(rootN), bow).add(rootN)); n.xy.assign(spin(n.xy, bow));
      const legs = select(abs(part.sub(SHANK)).lessThan(0.5), float(1), float(0)).toVar(), tip = dip.mul(f4.z).negate().mul(oneMinus(legs)).toVar(), hub = vec2(0, f4.y);
      p.xy.assign(spin(p.xy.sub(hub), tip).add(hub)); n.xy.assign(spin(n.xy, tip));
      p.assign(mix(p, vec3(0, f4.y, 0), legs.mul(floats))); // afloat, the feet are out of sight
    });
    p.y.subAssign(sin(beat).mul(flap).mul(0.035));

    // a dolphin rolls: up through the skin of the sea, back arched, and under again; now and then one comes right out
    const turnOf = clock.div(max(C.z, 1)).add(seed), breath = clamp(fract(turnOf).div(float(2.6).div(max(C.z, 1))), 0, 1).toVar(), rise = sin(breath.mul(Math.PI)).toVar(), arch = rise.mul(rise).mul(dives).toVar();
    const jump = step(0.86, fract(sin(floor(turnOf).mul(12.99).add(seed.mul(78.2))).mul(4375.85))).mul(step(S, 4)).mul(arch).toVar();
    If(dives.greaterThan(0.5), () => {
      const aft = max(p.x.negate(), 0).toVar(), beatOf = sin(clock.mul(5.5).add(seed.mul(40)).add(p.x.mul(4))).mul(aft).mul(aft).mul(oneMinus(arch).mul(0.32)), nose = sin(breath.mul(6.2832)).mul(jump.mul(0.12).add(0.26)).toVar();
      p.y.addAssign(beatOf.sub(p.x.mul(p.x).mul(arch).mul(0.42)));
      n.xy.assign(spin(n.xy, p.x.mul(arch).mul(-0.84)));
      p.xy.assign(spin(p.xy, nose)); n.xy.assign(spin(n.xy, nose));
      p.y.addAssign(arch.mul(0.62).sub(0.55).add(jump.mul(0.34)));
    });

    // bank into the turn, then face along the path
    const cr = cos(roll).toVar(), sr = sin(roll).toVar(), set = (q: N) => { const b = vec3(q.x, q.y.mul(cr).sub(q.z.mul(sr)), q.z.mul(cr).add(q.y.mul(sr))).toVar(); return vec3(b.x.mul(head.x).sub(b.z.mul(head.y)), b.y, b.x.mul(head.y).add(b.z.mul(head.x))); };
    v.nor.assign(set(n));
    const col = load(2, vi).toVar();
    // small and high against the sky a bird is a dark shape: with a belly as light as the cloud behind it, a swallow fell into a head, a bar and a tail
    const off = vec3(at.x, y, at.y).sub(cameraPosition).toVar(), apart = max(length(off), 0.1).toVar(), specks = oneMinus(smoothstep(16, 44, S.div(apart.mul(pixel)))).mul(smoothstep(0.06, 0.2, off.y.div(apart))).mul(flies);
    v.col.assign(vec4(col.rgb.mul(fract(seed.mul(7.31)).mul(0.12).add(0.94)).mul(mix(float(1), float(0.45), specks)), seed));
    v.pos.assign(vec4(rest.xyz, part));
    v.mark.assign(vec4(col.a, wing.max(step(299, col.a)).mul(flies), 0, 0)); // y: an open wing or tail
    v.occ.assign(mix(nr.w, nr.w.max(0.95), flies)); // nothing hides the ground's light from a belly in the air
    const w = vec3(at.x, y, at.y).add(set(p.mul(S))).toVar();
    // a wing seen edge on is thinner than a pixel and would break into dots: far off it is never drawn thinner than one
    const least = min(length(w.sub(cameraPosition)).mul(pixel).mul(0.55), S.mul(0.05)).mul(v.mark.y);
    return w.add(normalize(v.nor).mul(least));
  });
  return dress(place(), v, false, sky);
}

/** Coat or plumage: the painted colour, broken up as hair and feathers break it, and matt. */
function dress(place: N, v: ReturnType<typeof varyings>, fur: boolean, sky?: Sky, close = false): THREE.MeshStandardNodeMaterial {
  const m = solid(new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide }));
  m.userData.snow = false;
  m.positionNode = place;
  m.shadowSide = THREE.DoubleSide;
  const kind = floor(v.occ.div(2).add(0.01)), occ = v.occ.sub(kind.mul(2)), P = v.pos.xyz, noise = (q: N) => texture(noiseTexture(), q);
  const eye = step(-2.5, v.mark.x).mul(step(v.mark.x, -1.5)), hornlike = step(v.mark.x, -2.5), wet = step(v.mark.x, -4.5);
  // a feather is one sheet: from below it shows its under side
  // locks of hair, lying back and down (counted from the spine outward on both sides: counted straight across, they ran in rings on one flank); far off the picture's own small copies smooth them away
  const lie = vec2(P.x.mul(0.8).add(P.y.mul(0.35)), P.y.sub(P.x.mul(0.3)).sub(abs(P.z).mul(0.7))).toVar(), pile = noise(lie.mul(fur ? vec2(2.4, 7) : vec2(5, 5))).b.toVar(), pile2 = noise(lie.mul(fur ? vec2(2.4, 7) : vec2(5, 5)).add(0.37)).b.toVar();
  const n0 = normalize(v.nor.add(vec3(pile.sub(0.5), pile2.sub(0.5), pile.sub(pile2)).mul(fur ? oneMinus(max(eye, hornlike)).mul(0.62).mul(v.hair) : 0.18))), sheet = float(fur ? 0 : 1).mul(step(199, v.mark.x)), side = sign(dot(n0, cameraPosition.sub(positionWorld))), n1 = n0.mul(mix(float(1), side, sheet));
  // a fleece parts into locks, thick as two fingers, that hang from the back; x: how deep in a parting, y: which lock, z: where there is wool
  const lean = property('vec2', 'lockLean'); // from the middle of its lock
  const unroll = vec2(P.x.mul(27), atan(P.z, P.y.sub(0.60)).mul(4.4));
  // a bison's cape: curls on all that stands before the ribs, brow and forelegs too, but not the muzzle, the ears or the horns
  const caped = smoothstep(0.0, 0.16, P.x.add(P.y.sub(0.6).mul(0.12))).mul(select(v.pos.w.greaterThan(HEAD + 0.5).and(v.pos.w.lessThan(TAIL + 0.5)), float(0), float(1))).mul(select(abs(v.pos.w.sub(HEAD)).lessThan(0.5), smoothstep(0.42, 0.62, P.y), smoothstep(0.10, 0.20, P.y)));
  const locks = fur ? Fn(() => {
    const part = v.pos.w, on = step(6.5, kind).mul(step(kind, 8.5)).mul(oneMinus(eye)).mul(mix(select(part.greaterThan(HEAD - 0.5).and(part.lessThan(TAIL - 0.5)), float(0), float(1)).mul(smoothstep(0.36, 0.44, P.y)).mul(smoothstep(0.03, 0.17, length(vec2(P.z, P.y.sub(0.60))))), caped, step(7.5, kind))).toVar(); // (where they would all meet, at the tail, they are felted)
    const g0 = unroll, wild = noise(P.xy.add(P.z).mul(1.3)).rg.sub(0.5).mul(3.4), g = g0.add(wild).toVar(), blur = max(length(dFdx(g0)), length(dFdy(g0))).toVar();
    const c = floor(g).toVar(), f = fract(g).toVar(), d1 = float(9).toVar(), d2 = float(9).toVar(), who = float(0).toVar();
    lean.assign(vec2(0));
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const o = vec2(i, j), h = fract(sin(vec2(dot(c.add(o), vec2(127.1, 311.7)), dot(c.add(o), vec2(269.5, 183.3)))).mul(4375.5)).toVar(), to = f.sub(o.add(h.mul(0.85))).toVar(), d = length(to).toVar();
      who.assign(select(d.lessThan(d1), h.x, who)); lean.assign(select(d.lessThan(d1), to, lean)); d2.assign(min(d2, max(d1, d))); d1.assign(min(d1, d));
    }
    const plain = smoothstep(0.35, 1.1, blur).toVar();
    lean.mulAssign(oneMinus(plain));
    return vec3(mix(smoothstep(0.34, 0.0, d2.sub(d1)), float(0.25), plain), mix(who, float(0.5), plain), on);
  })().toVar() : null;
  const n = locks ? Fn(() => { // each lock is a round of its own
    const wool = locks.toVar(), p = positionWorld, sx = dFdx(p).toVar(), sy = dFdy(p).toVar(), r1 = cross(sy, n1).toVar(), r2 = cross(n1, sx).toVar(), hand = sign(dot(sx, r1)), way = (g: N) => { const w = dFdx(g).mul(r1).add(dFdy(g).mul(r2)).toVar(); return w.div(length(w).max(1e-9)).mul(hand); };
    return normalize(n1.add(way(P.x).mul(lean.x).add(way(P.y).mul(lean.y).mul(sign(P.z).negate())).mul(wool.z).mul(mix(float(0.42), float(0.7), step(7.5, kind)))));
  })() : n1;
  m.colorNode = Fn(() => {
    const col = vec3(v.col.rgb).toVar(), mark = float(v.mark.x).toVar(), seed = float(v.col.a).toVar();
    // sampled first, outside any branch, so the picture's steps in size are right everywhere
    const big = noise(P.xy.mul(0.42).add(vec2(seed.mul(3.7), P.z.mul(0.5).add(seed)))).r.toVar(), mid = noise(P.xy.mul(vec2(1.1, 1.9)).add(P.z.mul(1.3))).r.toVar(), hair = noise(vec2(P.x.mul(0.45).add(P.z.mul(0.7)), P.y.add(P.x.mul(0.2))).mul(fur ? 5 : 9)).r.toVar();
    if (fur) {
      col.mulAssign(big.sub(0.5).mul(0.22).add(hair.sub(0.5).mul(v.hair.mul(0.24).add(0.10))).add(pile.sub(0.5).mul(0.9).mul(v.hair)).add(1));
      const other = vec3(v.mark.yzw).toVar(), on = float(0).toVar(), body = step(v.pos.w, NECK + 0.5).toVar();
      If(kind.greaterThan(0.5).and(mark.greaterThan(-0.5)), () => {
        const t = mark.add(mid.sub(0.5).mul(0.5)).toVar();
        If(kind.lessThan(1.5), () => { on.assign(smoothstep(-0.12, 0.16, sin(t.mul(6.2832))).mul(oneMinus(smoothstep(0.02, 0.10, P.y.negate().add(0.10))))); }) // stripes
          .ElseIf(kind.lessThan(2.5), () => { on.assign(smoothstep(0.505, 0.525, big.add(mid.sub(0.5).mul(0.10))).mul(step(0.36, P.y))); }) // patches
          .ElseIf(kind.lessThan(3.5), () => { // spots in broken rows
            const g = P.xy.mul(vec2(15, 17)).add(vec2(floor(P.y.mul(17)).mul(0.5), 0)).toVar(), c = floor(g), j = fract(sin(dot(c, vec2(12.99, 78.23))).mul(4375.5)).sub(0.5);
            on.assign(oneMinus(smoothstep(0.18, 0.30, length(fract(g).sub(0.5).add(vec2(j.mul(0.35), j.mul(-0.3)))))).mul(smoothstep(0.62, 0.70, P.y)).mul(body));
            If(other.r.lessThan(0.2), () => { on.assign(smoothstep(0.50, 0.64, mid.add(hair.sub(0.5).mul(0.5))).mul(smoothstep(-0.02, 0.45, P.y)).mul(0.72)); }); // dark ones are a seal's: blotches of every size, thickest on the back
          }).ElseIf(kind.lessThan(4.5), () => { on.assign(smoothstep(0.255, 0.285, t.add(mid.sub(0.5).mul(-0.44))).mul(oneMinus(smoothstep(0.42, 0.45, t.add(mid.sub(0.5).mul(-0.44))))).mul(step(v.pos.w, 0.5))); }) // a band along the flank
          .ElseIf(kind.lessThan(5.5), () => { // a net of pale lines round dark patches
            const g = vec2(P.x.add(P.z.mul(0.8)), P.y).mul(9).add(mid.mul(1.1)).toVar(), c = floor(g).toVar(), f = fract(g).toVar(), d1 = float(9).toVar(), d2 = float(9).toVar();
            for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
              const o = vec2(i, j), h = fract(sin(vec2(dot(c.add(o), vec2(127.1, 311.7)), dot(c.add(o), vec2(269.5, 183.3)))).mul(4375.5)), d = length(o.add(h.mul(0.8)).sub(f)).toVar();
              d2.assign(min(d2, max(d1, d))); d1.assign(min(d1, d));
            }
            on.assign(smoothstep(0.05, 0.13, d2.sub(d1)).mul(smoothstep(0.30, 0.48, P.y)));
          }).ElseIf(kind.lessThan(6.5), () => { on.assign(smoothstep(0.1, 0.8, sin(P.x.mul(75).add(mid.mul(9)))).mul(0.6).mul(step(v.pos.w, 1.5)).mul(smoothstep(0.45, 0.65, P.y)).mul(smoothstep(-0.05, 0.25, P.x))); })
          .ElseIf(kind.greaterThan(8.5), () => { other.assign(col.mul(0.42)); on.assign(smoothstep(0.0, 1.0, sin(t.mul(8.6).add(mid.mul(3.2)).add(hair.mul(1.6)))).mul(0.62).mul(smoothstep(0.38, 0.62, big.mul(0.5).add(hair.mul(0.5))).mul(0.65).add(0.35)).mul(mix(float(0.35), float(1), smoothstep(0.42, 0.62, P.y)))); }); // a tabby's: soft-edged, of its own coat's color, uneven and broken, faint on the belly
      });
      col.assign(mix(col, other.mul(hair.mul(0.5).add(0.75)), on));
      // wool: each sheep greyer or whiter than the next, each lock its own shade, clean and yellowish in the partings, stained by the ground underneath and behind
      const soiled = smoothstep(0.56, 0.36, P.y).max(smoothstep(-0.50, -0.66, P.x).mul(0.6)).mul(big.mul(0.9).add(0.35)).min(1).mul(step(kind, 7.5));
      const wool = col.mul(fract(v.col.w.mul(3.7)).mul(0.28).add(0.74)).mul(locks!.y.sub(0.5).mul(0.22).add(1)).mul(mix(vec3(1), mix(vec3(0.74, 0.67, 0.56), vec3(0.62, 0.54, 0.43), step(7.5, kind)), locks!.x)).mul(mix(vec3(1), vec3(0.60, 0.50, 0.38), soiled));
      col.assign(mix(col, wool, locks!.z));
    } else {
      // feathers: vanes edge to edge across the wing, soft scales on the back
      const vane = fract(mark).toVar(), flight = step(199, mark).toVar();
      col.mulAssign(mix(mid.sub(0.5).mul(0.30).add(1), mix(float(0.80), float(1.06), smoothstep(0.02, 0.35, vane)), flight));
      col.mulAssign(hair.sub(0.5).mul(0.28).add(1));
      // the under side of a flight feather is paler and greyer than its upper one
      const below = side.negate().max(0).mul(flight).mul(v.mark.y);
      col.assign(mix(col, vec3(dot(col, vec3(0.3, 0.6, 0.1))).mul(vec3(1.12, 1, 0.86)).mul(1.35).add(0.022), below.mul(0.7)));
      pFeather.assign(col);
    }
    return vec4(col, 1);
  })();
  m.normalNode = transformNormalToView(n);
  m.roughnessNode = mix(mix(float(fur ? 0.86 : 0.74), float(0.5), hornlike), float(0.08), eye).sub(wet.mul(0.30));
  m.specularIntensityNode = mix(float(fur ? 0.28 : 0.4), float(1), max(eye, hornlike.mul(0.5)));
  // short hair that lies flat shines along a horse's back and quarters, long hair along its length, wool not at all
  if (close) { const sleek = oneMinus(smoothstep(0.1, 0.65, v.hair)).mul(oneMinus(eye)); m.roughnessNode = mix(m.roughnessNode as N, float(0.6), sleek); m.specularIntensityNode = mix(m.specularIntensityNode as N, float(0.5), sleek); }
  m.metalnessNode = float(0);
  if (sky) m.setupLightingModel = () => new FeatherLight(sky, pFeather.mul(v.mark.y).mul(0.30)) as never;
  m.aoNode = occ;
  return m;
}
