// The living ground near the eye: scanned squares of soil, fallen leaves, moss and turf (photocopy/floor.py says which lie where),
// laid in patches, never twice the same way side by side, with depth between the leaves once a pixel is finer than they are.
import * as THREE from 'three/webgpu';
import { Break, If, Loop, abs, clamp, dot, float, floor, fract, int, log2, max, min, mix, oneMinus, select, sin, smoothstep, step, texture, uniformArray, vec2, vec3 } from './nodes';
import type { Surfaces } from './materials';
import { noiseTexture } from './noise';
import { OWN, REST, clothed } from './grass-colour';
import { chance, dice } from './pick';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

const KINDS = 18, BANK = 16, VERGE = 17; // surface.py's sixteen, the raw face of a bank that a river has cut, and a road's shoulder
const STEPS = 8, DEEP = 0.0032; // metres a pixel covers, under which there is depth

/** What a spot looks like: its colour as a share of the usual one, how it leans across and along, how rough, how high (0 to 1), whether the sun gets
 *  to it, and the square's own usual colour. */
export interface Lie { tint: N; lean: N; rough: N; high: N; lit: N; own: N }

/** Where a lawn is walked on: from the noise `n1` over 7.3 m and `n2` over 1.1 m (WALKED says where they are read). The turf thins there and the earth shows. */
export const worn = (n1: N, n2: N): N => smoothstep(0.76, 0.96, mix(n1.g, n2.r, 0.35));
/** `?turf=off`: a lawn seen from above as it was before, to see what the change does or costs */
export const ABOVE = typeof location === 'undefined' || new URLSearchParams(location.search).get('turf') !== 'off' ? 1 : 0;
export const WALKED = { wide: 7.3, on: 0.4, fine: 1.1 };

/** What a lawn is made of, metre by metre: darker clover, yellower meadow-grass, worn and well-fed patches. */
export function patches(n1: N, n2: N): N {
  const clover = smoothstep(0.50, 0.68, mix(n1.b, n2.b, 0.45)), pale = smoothstep(0.40, 0.72, mix(n1.r, n2.g, 0.5));
  return mix(mix(mix(vec3(0.97, 1, 1), vec3(1.10, 1.06, 0.95), pale), vec3(0.78, 0.87, 0.80), clover), vec3(1.34, 1.06, 0.92), worn(n1, n2)).mul(mix(float(0.86), float(1.14), n2.r));
}

export class Floor {
  /** a row for each kind of ground and one for a bank's sheer, as many of how dark it lies under its grass and how grey that is, as many of what grass that is (`clothed`), then two a square: metres, depth, roughness; its usual colour. In one, for a stage may have but fourteen of them under WebGL. */
  private readonly known: N;
  private readonly under: THREE.Vector4[];
  private readonly grass: THREE.Vector4[];
  private readonly banks: boolean;
  /** whether the gravel beside its roads is another than that of its rivers and tracks */
  readonly verges: boolean;
  /** whether most of its gravel is the lanes and yards of a village by the water: then only what lies by the water is a beach */
  readonly lanes: boolean;

  /** `of`: by kind of ground (surface.py's number) the square on most of it, the one in patches, the share of that, how much of its own colour it wears; under `bank` the same for the raw face of a bank, under `verge` for a road's shoulder */
  constructor(private readonly set: Surfaces, of: Record<string, [string, string, number, number]>, private readonly sun: N, sward: number[][] = []) {
    this.banks = !!of.bank;
    this.verges = !!of.verge;
    this.lanes = this.verges && !!of.lanes;
    const rows = Array.from({ length: KINDS }, (_, c) => { const r = of[c === BANK ? 'bank' : c === VERGE ? 'verge' : c]; return r ? new THREE.Vector4(set.at(r[0]), set.at(r[1]), r[2], r[3]) : new THREE.Vector4(-1, -1, 0, 0); });
    const usual = set.list.flatMap((q) => q.sizes.map(() => q.colour));
    set.second.forEach((to, i) => { usual[to] = usual[i]; });
    this.grass = rows.map(() => new THREE.Vector4());
    this.under = rows.map(() => new THREE.Vector4());
    this.grown(sward);
    const all = [...rows, ...this.under, ...this.grass, ...set.metres.flatMap((m, i) => [new THREE.Vector4(m, set.depth[i], set.rough[i], 0), new THREE.Vector4(...usual[i], 0)])];
    while (all.length % 32) all.push(new THREE.Vector4()); // (so that a town with one kind of ground more has the same shader, made ahead: lets.ts `counted`)
    this.known = uniformArray(all, 'vec4');
  }

  /** Which grass stands on each kind of ground (plants.py's swards), now or in another month. */
  grown(sward: number[][]): void {
    this.under.forEach((v, c) => v.set(1 - 0.5 * Math.min(1, sward[c]?.[1] ?? 0) ** 1.5, sward[c]?.[8] ?? 0, 0, 0));
    this.grass.forEach((v, c) => { const s = sward[c]; v.set(s?.[0] ?? 0, s?.[1] ?? 0, s?.[9] ?? OWN[c] ?? REST, s?.[6] ?? 0); });
  }

  /** The colour of this kind of ground with its grass on it, from too far off for tufts (grass-colour.ts). */
  clothed(cls: N, seen: N, down: N): N { return clothed(seen, this.known.element(int(cls).add(KINDS * 2)), this.known.element(int(cls).add(KINDS)).y, down); }

  /** 1 where the grass on it closes: whoever looks down on that sees grass and nothing else. */
  closes(cls: N): N { return smoothstep(0.75, 0.95, this.known.element(int(cls).add(KINDS * 2)).y); }

  /** 1 where the tufts of a closed sward are too low to be made out any more and stand no longer (plant-tuft.ts): a pixel covers `size` metres there. */
  gone(cls: N, size: N): N { return smoothstep(4, 1.4, this.known.element(int(cls).add(KINDS * 2)).x.mul(1.2).div(max(size, 1e-4))).mul(this.closes(cls)); }

  /** 1 where this kind of ground is laid with these squares. */
  lies(cls: N): N { return step(0, this.known.element(int(cls)).x); }

  /**
   * The ground at `xz`. `gx`, `gy`: how it changes from pixel to pixel; `ray`: from the eye, a unit long.
   * Call it inside the If of whoever wants it; what it gives back are variables of that block.
   */
  read(cls: N, xz: N, gx: N, gy: N, ray: N): Lie {
    const S = this.set, row = this.known.element(int(cls)).toVar(), near = min(dot(gx, gx), dot(gy, gy)).max(1e-9).sqrt().toVar(); // metres a pixel covers, across the view
    // which of the two squares: patches a metre or three wide with crumbled edges
    const n1 = texture(noiseTexture(), xz.div(6.7)).level(0).toVar(), n2 = texture(noiseTexture(), xz.div(1.3).add(0.37)).level(0).toVar();
    const which = step(n1.g.mul(0.62).add(n2.b.mul(0.38)), row.z.sub(0.5).mul(0.62).add(0.5));
    const id = int(select(which.greaterThan(0.5), row.y, row.x)).toVar(), F = this.known.element(id.mul(2).add(KINDS * 3)).toVar();
    // the square starts somewhere else in every patch, and between two of them the higher lies on top
    const k = n1.r.mul(9).add(n2.r.mul(0.5)).toVar(), k0 = floor(k).toVar();
    const start = (q: N) => fract(sin(vec2(q.mul(12.9898), q.mul(78.233))).mul(43.7)).toVar();
    const uv = xz.div(F.x).toVar(), ux = gx.div(F.x).toVar(), uy = gy.div(F.x).toVar();
    const other = smoothstep(0.42, 0.58, fract(k)).toVar(), o0 = start(k0), o1 = start(k0.add(1));
    const deep = near.lessThan(DEEP).toVar();
    // far off one of the two by its weight (pick.ts), close by both
    const first = chance.on ? select(deep, step(0.5, other), step(dice(4), other)) : step(0.5, other);
    const off = mix(o0, o1, first.toVar()).toVar(), lod = log2(near.div(F.x.div(1024))).max(0).toVar();
    const high = (at: N) => texture(S.relief, at).depth(id).level(lod).b;

    // down into it along the ray, until the ground is met
    If(deep, () => {
      const go = ray.xz.div(max(ray.y.negate(), 0.22)).mul(F.y.mul(smoothstep(DEEP, DEEP * 0.5, near))).div(F.x).toVar();
      const at = float(1).toVar(), was = float(1).toVar(), z0 = float(0).toVar();
      Loop(STEPS, ({ i }: { i: N }) => {
        const z = float(i).add(1).div(STEPS).toVar(), over = oneMinus(high(uv.add(off).add(go.mul(z)))).sub(z).toVar(); // how far the ray is still above the ground
        If(over.greaterThanEqual(0), () => { at.assign(mix(z0, z, was.div(max(was.add(over), 1e-4)))); Break(); });
        was.assign(over.negate());
        z0.assign(z);
      });
      uv.addAssign(go.mul(at));
    });

    const read = (o: N) => {
      const c = texture(S.colour, uv.add(o)).depth(id).grad(ux, uy).rgb.toVar(), r = texture(S.relief, uv.add(o)).depth(id).grad(ux, uy).toVar();
      return { tint: c.mul(c).mul(4).toVar(), slope: r.xy.sub(0.502).mul(2 * S.steep).toVar(), h: r.z.toVar() };
    };
    const r = read(off);
    if (!chance.on) { this.over(r, read, other, o0, o1, abs(other.sub(0.5)).lessThan(0.49)); } else this.over(r, read, other, o0, o1, deep.and(abs(other.sub(0.5)).lessThan(0.49)));
    // nearer than the scan was fine, its own grain again, smaller
    If(near.lessThan(0.0011), () => {
      const f = texture(S.relief, uv.mul(6.3).add(0.21)).depth(id).grad(ux.mul(6.3), uy.mul(6.3)).rgb.toVar(), much = smoothstep(0.0011, 0.0004, near);
      r.slope.addAssign(f.xy.sub(0.502).mul(2 * S.steep).mul(much.mul(0.4)));
      r.tint.mulAssign(mix(float(1), f.z.mul(0.7).add(0.65), much.mul(0.6)));
    });
    const lit = float(1).toVar(), sun = this.sun;
    If(near.lessThan(DEEP * 0.8).and(sun.y.greaterThan(0.03)), () => {
      // as far as the tallest thing about could throw its shade
      const from = uv.add(off).toVar(), out = max(sun.y, 0.14).toVar(), h0 = high(from).toVar(), way = sun.xz.div(out).mul(F.y.mul(0.6)).div(F.x).toVar();
      Loop(6, ({ i }: { i: N }) => {
        const t = float(i).add(1).div(6).pow(1.7).toVar(), over = high(from.add(way.mul(t))).sub(h0).sub(t.mul(0.6)).toVar();
        lit.assign(min(lit, oneMinus(smoothstep(0, t.mul(0.10).add(0.03), over))));
        If(lit.lessThan(0.02), () => { Break(); });
      });
      lit.assign(mix(float(1), lit, smoothstep(DEEP * 0.8, DEEP * 0.4, near)));
    });
    // the picture's own way up is away from z
    return { tint: r.tint, lean: vec2(r.slope.x.negate(), r.slope.y).toVar(), rough: F.z, high: r.h, lit, own: this.known.element(id.mul(2).add(KINDS * 3 + 1)).rgb.toVar() };
  }

  /** Where the square starts anew: the other of the two as well, the higher on top. */
  private over(r: { tint: N; slope: N; h: N }, read: (o: N) => { tint: N; slope: N; h: N }, other: N, o0: N, o1: N, on: N): void {
    If(on, () => {
      const q = read(select(other.greaterThan(0.5), o0, o1)), side = abs(other.sub(0.5));
      const w = clamp(side.add(0.5).add(r.h.sub(q.h).mul(0.9).mul(oneMinus(side.mul(2)))).sub(0.5).mul(5).add(0.5), 0, 1);
      r.tint.assign(mix(q.tint, r.tint, w));
      r.slope.assign(mix(q.slope, r.slope, w));
      r.h.assign(mix(q.h, r.h, w));
    });
  }

  /** What gravel is laid with beside a road (`by`: 1 there). */
  verge(cls: N, by: N): N { return select(abs(cls.sub(7)).lessThan(0.5).and(by.greaterThan(0.5)), float(VERGE), cls); }

  /** What a steep piece of this ground is laid with. */
  bank(cls: N): N { return this.banks ? select(cls.lessThan(0.5), float(BANK), cls) : cls; }

  /** How much of its own colour a kind of ground wears where the eye is near. */
  say(cls: N): N { return this.known.element(int(cls)).w; }

  /** What the grass on it leaves of the light. */
  shade(cls: N): N { return this.known.element(int(cls).add(KINDS)).x; }
}
