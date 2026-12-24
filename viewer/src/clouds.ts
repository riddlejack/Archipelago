// Clouds with a body. A ray is walked through a slab of heaped-up noise for every direction of the sky, but not every
// frame: what it finds is kept in a picture of the whole sky, a few tiles of which are worked out anew each frame. The
// picture holds no colours, only how much sunlight, scattered sunlight and skylight reach the eye and how much of what
// lies behind still shows, so the dome can light it by whatever sun there is now.
//
// Where a photo saw the sky, its own clouds are put back where it saw them (photocopy/skies.py cuts them out), and made-up
// ones of the same sort carry on past its edges. Both hang on the cloud floor, so both go with the wind.
import * as THREE from 'three/webgpu';
import {
  Break, Fn, If, Loop, abs, atan, clamp, cos, dot, exp, float, floor, fract, max, min, mix, normalize, oneMinus, positionWorld, pow, screenCoordinate, select, sign,
  sin, smoothstep, sqrt, texture, texture3D, uniform, vec2, vec3, vec4,
} from './nodes';
import { bubbleTexture, heapTexture } from './noise';
import { aim } from './photo';
import type { PhotoDoc, Source } from './load';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

const EARTH = 6371000; // metres
/** Metres: where cloud begins if nobody has recorded it, and the size of the tiling noises, the widest being the patches it comes in. A flock is the small high sort that dapples the sky. */
const SORTS = {
  heap: { floor: 1400, heaps: 30000, bubbles: 2100, froth: 390, patches: 137000 },
  sheet: { floor: 1100, heaps: 30000, bubbles: 2100, froth: 390, patches: 137000 },
  flock: { floor: 4200, heaps: 7600, bubbles: 1000, froth: 230, patches: 41000 },
};
/** The country that cloud gathers over lies askew to the heaps, so that nowhere do both repeat together. */
const ASKEW = [0.8, 0.6];
export type Sort = keyof typeof SORTS;
/** Rows of the picture crowd toward the horizon, where cloud is small. */
const CROWD = 0.75;

/** Side of the small picture that keeps up with a moving sun. */
const QUICK = 256;
/** What the sum in `level` misses, for none of the sky covered, a tenth, two tenths and so on: found by making the pictures and measuring them. */
const TRIM = [0.034, 0.024, 0.025, 0.023, 0.023, 0.017, 0.012, -0.014, -0.078, -0.164, -0.25];

/** Where in the picture a pixel of the tile being drawn lies, from the top left. The tile knows it, being laid where it is drawn. Asking the screen (screenUV)
 *  goes by a size that is told apart from the drawing, and that has come late: the whole sky was then squeezed into a corner of its picture. */
export const laid = (): N => vec2(positionWorld.x, oneMinus(positionWorld.y));

/** Where in the picture a direction is: the zenith in the middle, the horizon round the edge of the square. */
export function place(d: N): N {
  const s = clamp(d.y, 0, 1).asin().div(Math.PI / 2), r = oneMinus(pow(s, CROWD));
  const wide = abs(d.x).greaterThan(abs(d.z)), a = select(wide, d.x, d.z), b = select(wide, d.z, d.x);
  const q = atan(b.div(select(abs(a).greaterThan(1e-6), a, float(1e-6)))).mul(4 / Math.PI);
  return select(wide, vec2(1, q), vec2(q, 1)).mul(sign(a)).mul(r).mul(0.5).add(0.5);
}

/** The direction a place in the picture stands for. */
export function toward(at: N): N {
  const p = at.mul(2).sub(1).toVar(), r = max(abs(p.x), abs(p.y)).toVar();
  const wide = abs(p.x).greaterThan(abs(p.y)).toVar(), a = select(wide, p.x, p.y).toVar(), b = select(wide, p.y, p.x);
  const t = b.div(select(abs(a).greaterThan(1e-6), a, float(1e-6))).mul(Math.PI / 4).toVar(), s = sign(a);
  const e = pow(max(oneMinus(r), 0), 1 / CROWD).mul(Math.PI / 2).toVar();
  const flat = select(wide, vec2(cos(t), sin(t)), vec2(sin(t), cos(t))).mul(s).mul(cos(e));
  return vec3(flat.x, sin(e), flat.y);
}

/** How far along a ray of slope y a height is reached, over a round Earth. */
export const reach = (y: N, h: N): N => float(h).mul(2 * EARTH).add(float(h).mul(h)).div(float(y).mul(EARTH).add(sqrt(float(y).mul(y).mul(EARTH * EARTH).add(float(h).mul(2 * EARTH)))));

/** A finished picture and what it was made for. */
interface Picture { to: THREE.RenderTarget; cover: number; light: THREE.Vector3; shift: THREE.Vector2; /** how far it has drifted since */ drift: N; /** how much of its light is out of date */ stale: N }

export class Clouds {
  /** toward the sun, or the moon at night */
  readonly sun = new THREE.Vector3(0, 1, 0);
  /** metres a second */
  readonly wind = new THREE.Vector2();
  /** seconds the clouds have been drifting. Stands still while a script is driving. */
  clock = 0;
  /** the cover that the picture now shown was made for */
  shown = -1;

  private readonly heaps = heapTexture();
  private readonly bubbles = bubbleTexture();
  /** metres over the ground at which cloud begins, and how tall it stands */
  readonly floor = uniform(1400);
  readonly tall = uniform(900);
  /** counts the shapes the cloud has had */
  form = 0;
  /** where in the noise the sky overhead is now */
  readonly offset = new THREE.Vector2();
  /** what sort of cloud; null for whatever usually covers that much of the sky */
  private sort: Sort | null = null;
  /** what the weather record says: how high cloud begins, and which sort it is */
  private told: { floor: number | null; sort: Sort | null } = { floor: null, sort: null };
  private tiles = SORTS.heap;

  // the photo's own sky: what of it is cloud, how sure, and how bright; and which way its camera looked
  private readonly blank = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  private readonly photo = texture(this.blank);
  private readonly paint = texture(this.blank);
  private readonly has = uniform(0);
  private readonly painted = uniform(0);
  private readonly lens = uniform(new THREE.Matrix4());
  private readonly home = uniform(new THREE.Vector2());
  /** the sun it was taken by, and how wide a gap was left for it */
  private readonly then = uniform(new THREE.Vector3(0, 1, 0));
  private readonly gap = uniform(0);
  private readonly aged = uniform(0);
  /** the photo with only its sky in it, for whoever compares */
  get heaven(): THREE.Texture | null {
    return this.painted.value ? this.paint.value : null;
  }
  /** toward the sun itself, below the ground or not */
  readonly day = new THREE.Vector3(0, 1, 0);
  /** how far past the photo's edges its own colours go on: only where nothing drawn could carry them on */
  private readonly wide = uniform(0);
  /** 1 where the photo is black and white: it tells where cloud stood and how heavy it was, and its colours are ours */
  private readonly bare = uniform(0);
  /** 1 where the photo's sky is heaps on plain blue */
  private readonly fair = uniform(0);

  // what the picture being drawn is of
  private readonly size1 = uniform(30000);
  private readonly size2 = uniform(2100);
  private readonly size3 = uniform(390);
  private readonly patchy = uniform(0);
  private readonly patches = uniform(137000);
  /** the least stride through clear air, as a share of the way come: thin cloud slips between long ones */
  private readonly stride = uniform(0.007);
  private readonly thr = uniform(0.5);
  private readonly gain = uniform(2.4);
  private readonly cap = uniform(1);
  private readonly least = uniform(-9);
  private readonly rough = uniform(0.9);
  private readonly froth = uniform(0.28);
  private readonly crisp = uniform(9);
  private readonly lumps = uniform(0);
  private readonly thick = uniform(0.03);
  private readonly light = uniform(new THREE.Vector3(0, 1, 0));
  private readonly shift = uniform(new THREE.Vector2());
  private readonly now = uniform(new THREE.Vector2());

  // two pictures in turn, one shown while the other is made; and two small ones that keep up with a moving sun
  private readonly fine: [Picture, Picture];
  private readonly quick: [Picture, Picture];
  private readonly turn = uniform(0);
  private readonly quickTurn = uniform(0);
  private front = 0;
  private quickFront = 0;
  private next = -1;
  private quickNext = -1;
  private parts = 16;
  private last = 0;
  private cover = -1;
  private hurry = false;

  private readonly tile: THREE.Mesh;
  private readonly cam = new THREE.OrthographicCamera(0, 1, 1, 0, -1, 1);

  constructor(private readonly renderer: THREE.WebGPURenderer, private readonly held: boolean, private size: number, private readonly seed: THREE.Vector2, private readonly want: () => number) {
    const make = (n: number): Picture => {
      const to = new THREE.RenderTarget(n, n, { type: THREE.UnsignedByteType, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter });
      to.texture.colorSpace = THREE.NoColorSpace;
      return { to, cover: -1, light: new THREE.Vector3(), shift: new THREE.Vector2(), drift: uniform(new THREE.Vector2()), stale: uniform(0) };
    };
    this.blank.needsUpdate = true;
    this.home.value.copy(seed);
    this.offset.copy(seed);
    this.fine = [make(size), make(size)];
    this.quick = [make(QUICK), make(QUICK)];
    const m = new THREE.NodeMaterial();
    m.fragmentNode = this.march();
    m.blending = THREE.NoBlending;
    m.depthTest = m.depthWrite = false;
    this.tile = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(0.5, 0.5, 0), m);
    this.tile.frustumCulled = false;
  }

  /** Where in the photo a place in the cloud stood when it was taken: -1 to 1 each way, and whether before the camera. */
  private onto(p: N, h: N): N {
    const q = this.lens.mul(vec4(p.x, h.add(this.floor).sub(dot(p, p).div(2 * EARTH)), p.y, 0)).toVar();
    return vec3(q.xy.div(max(q.w, 1e-3)), select(q.w.greaterThan(1e-3), 1, 0));
  }

  /** The picture's own coordinates for a place in or past the photo. A little past its edges what stands at the edge is drawn out, until made-up cloud
   *  has taken over; at dusk, when none can, the picture goes on mirrored, stretched and askew, so that nobody sees the mirror. */
  private past(at: N): N {
    const e = max(abs(at).sub(1), 0).toVar(), q = at.sub(sign(at).mul(e.mul(mix(float(1.1), float(1.12), this.wide)))).toVar();
    const back = oneMinus(abs(oneMinus(abs(q)))).mul(sign(q));
    return vec2(back.x.mul(0.5).add(0.5), float(0.5).sub(back.y.mul(0.5)));
  }

  /** What the photo saw there: how much cloud, how bright, how sure. */
  private saw(p: N, h: N): N {
    const at = this.onto(p, h).toVar();
    // well inside its edges made-up cloud begins to take over, so that nothing is cut off there or drawn out; by night the picture goes on past them, mirrored
    const rim = max(abs(at.x), abs(at.y)), s = this.photo.sample(this.past(at.xy)).level(0).toVar();
    return vec3(s.r, s.b, s.g.mul(smoothstep(mix(float(0.98), float(1.7), this.wide).add(this.bare.mul(0.35)), mix(float(0.7), float(1), this.wide).add(this.bare.mul(0.28)), rim)).mul(at.z).mul(this.has));
  }

  /** The heap a place belongs to, before anything has bitten into it: its shape from the ground plan and the height alone. */
  private heap(q: N, h: N): N {
    const x = q.div(this.size1).mul(512).add(0.5), i = floor(x), f = fract(x);
    const w = texture(this.heaps, i.add(f.mul(f).mul(oneMinus(f.mul(2)).add(2))).sub(0.5).div(512)).level(0).r.toVar();
    If(this.patchy.greaterThan(0), () => { const far = vec2(q.x.mul(ASKEW[0]).sub(q.y.mul(ASKEW[1])), q.x.mul(ASKEW[1]).add(q.y.mul(ASKEW[0]))).div(this.patches); w.addAssign(texture(this.heaps, far).level(0).g.sub(0.5).mul(this.patchy)); });
    const p = q.sub(this.home).toVar();
    // the sun keeps a gap: the nearer to it, the higher a heap must stand to be there, so the gap has the outline of heaps. Cut out of the finished cloud it was a round hole
    If(this.gap.greaterThan(0), () => {
      const near = smoothstep(0.86, 1, dot(normalize(vec3(p.x, h.add(this.floor), p.y)), this.then)).toVar();
      w.subAssign(near.mul(this.gap).mul(texture(this.heaps, q.div(this.size1).mul(5.3).add(0.37)).level(0).r.sub(0.5).mul(1.1).add(0.95)));
    });
    const v = clamp(w.sub(this.thr).mul(this.gain), this.least, this.cap).toVar();
    If(this.has.greaterThan(0), () => {
      const s = this.saw(p, h).toVar();
      // (bright cloud toward the sun is thin cloud)
      v.assign(mix(v, s.x.mul(oneMinus(s.y.mul(this.bare).mul(0.6))).sub(0.42).mul(2.4).add(clamp(v, -0.5, 0.5).mul(0.25)), s.z));
    });
    return v.sub(pow(max(h.div(this.tall).sub(0.1), 0), 1.4));
  }

  /** Above 0 inside cloud, below 0 outside, for a place over the ground and a height above the cloud floor. */
  private field(q: N, h: N, heap: N, fine: boolean, crease?: N, soft?: N): N {
    const y = h.div(this.tall);
    const b = texture3D(this.bubbles, vec3(q.x, h.mul(1.2), q.y).div(this.size2)).level(0);
    const n = b.r.mul(0.5).add(b.g.mul(0.32)).add(b.b.mul(0.18)).sub(0.5);
    let v = heap.add(n.mul(this.rough).mul(smoothstep(-0.1, 0.45, y).mul(0.75).add(0.25)));
    if (fine) {
      const c = texture3D(this.bubbles, vec3(q.y, h.mul(1.1), q.x).div(this.size3).add(0.31)).level(0);
      const f = c.r.mul(0.5).add(c.g.mul(0.3)).add(c.b.mul(0.2)).sub(0.5);
      v = v.add(f.mul(this.froth));
      crease?.assign(clamp(n.add(f.mul(0.45)).mul(1.5).add(0.62), 0, 1));
    }
    // some edges are cut clean and some fray
    soft?.assign(mix(this.crisp.mul(0.16), this.crisp, smoothstep(0.35, 0.62, b.a.add(y.mul(0.12)))));
    // a level floor, uneven where the cloud is a sheet
    return min(v, h.sub(b.a.mul(this.lumps)).div(90));
  }

  /** How much sun comes down through the cloud over a place on its floor. Call aim() first. */
  through(q: N): N {
    return Fn(() => {
      const L = this.light, y = max(L.y, 0.25), deep = float(0).toVar(), n = 10;
      for (let i = 0; i < n; i++) {
        const h = this.tall.mul(((i + 0.5) / n) * 1.6), p = q.add(L.xz.div(y).mul(h)).toVar();
        deep.addAssign(clamp(this.field(p, h, this.heap(p, h), false).mul(3).add(0.1), 0, 1));
      }
      // a cloud's shade still has a good deal of light in it, gone astray inside
      return exp(deep.mul(this.tall.mul(1.6 / n)).div(y).mul(this.thick).mul(-0.5)).mul(0.86).add(0.14);
    })();
  }

  /** Point the light for through(). */
  aim(sun: THREE.Vector3): void {
    this.light.value.copy(sun);
  }

  private march(): N {
    return Fn(() => {
      const d = toward(laid()).toVar();
      const sum = vec3(0).toVar(), left = float(1).toVar();
      const top = this.floor.add(this.tall.mul(2.1));
      const t = reach(d.y, this.floor).toVar(), end = reach(d.y, top).toVar();
      const round = oneMinus(d.y.mul(d.y)).div(2 * EARTH);
      // start each ray a little differently, or the steps show as terraces
      const j = fract(fract(dot(floor(screenCoordinate.xy), vec2(0.06711056, 0.00583715))).mul(52.9829189)).toVar();
      const least = max(t.mul(0.0011), 7).toVar();
      t.addAssign(least.mul(j));
      // how long the last stride through clear air was, and where it ended
      const stride = float(0).toVar(), met = float(0).toVar();
      const crease = float(1).toVar(), soft = float(1).toVar();
      Loop(110, () => {
        If(t.greaterThan(end).or(left.lessThan(0.015)), () => { Break(); });
        const q = d.xz.mul(t).add(this.shift).toVar(), h = t.mul(d.y).add(t.mul(t).mul(round)).sub(this.floor).toVar();
        const v = this.heap(q, h).toVar(), most = this.rough.mul(0.4).add(this.froth.mul(0.45));
        // where no bulge could reach, there is no need to ask
        If(v.add(most).greaterThan(0), () => { v.assign(this.field(q, h, v, true, crease, soft)); }).Else(() => { v.addAssign(most.mul(0.6)); });
        const dt = max(least, t.mul(0.0011)).toVar();
        If(v.greaterThan(0).and(stride.greaterThan(dt.mul(1.5))), () => {
          // overshot the edge: go back and come up to it slowly
          met.assign(t);
          t.subAssign(min(stride, dt.mul(6)).sub(dt));
          stride.assign(0);
        }).ElseIf(v.greaterThan(0), () => {
          const rho = clamp(v.mul(soft), 0, 1).toVar();
          // what lies deeper shows less and can be read in longer steps
          const step = dt.mul(left.oneMinus().mul(3).add(1.4));
          const a = oneMinus(exp(rho.mul(this.thick).mul(step).negate())).toVar();
          // how much cloud stands between here and the sun
          const deep = float(0).toVar();
          let near = 0;
          for (const s of [28, 75, 170, 350, 700, 1300]) {
            const p = q.add(this.light.xz.mul(s)), hh = h.add(this.light.y.mul(s));
            deep.addAssign(clamp(this.field(p, hh, this.heap(p, hh), s < 100).mul(4).add(0.25), 0, 1).mul(select(hh.greaterThan(0), 1, 0)).mul(s - near));
            near = s;
          }
          const above = clamp(this.field(q, h.add(160), this.heap(q, h.add(160)), false).mul(4), 0, 1);
          const one = exp(deep.mul(-0.018)), many = exp(deep.mul(-0.006)).mul(0.75).add(exp(deep.mul(-0.0015)).mul(0.25));
          sum.addAssign(vec3(one, many.mul(crease.mul(0.6).add(0.4)), mix(float(1), float(0.45), above).mul(crease.mul(0.7).add(0.3))).mul(a).mul(left));
          left.mulAssign(oneMinus(a));
          t.addAssign(step);
        }).Else(() => {
          stride.assign(select(t.lessThan(met), dt, clamp(v.negate().mul(this.tall).mul(0.18), max(dt, t.mul(this.stride)), 500)));
          t.addAssign(stride);
        });
      });
      // a last glimmer would let the sun's disc through
      const shut = left.sub(0.02).div(0.98).max(0);
      const all = vec4(sum.mul(oneMinus(shut)).div(max(oneMinus(left), 0.001)), shut).toVar();
      If(this.has.greaterThan(0), () => {
        const s = this.shot(d, this.shift).toVar();
        all.assign(mix(all, this.print(s), s.z));
      });
      return all.add(j.sub(0.5).div(255));
    })();
  }

  /** The photo's sky toward d, when the noise overhead is at `shift`. */
  private shot(d: N, shift: N): N {
    const h = this.tall.mul(0.28);
    return this.saw(d.xz.mul(reach(max(d.y, 0), this.floor.add(h))).add(shift).sub(this.home), h);
  }

  /** The photo's own sky toward d, in the colours that go to the screen, over `own`. Around it `own` is given what it `lacks`, less and less; `bare` takes the photo's edit off. */
  over(d: N, own: N, lacks: N, bare: (c: N) => N): N {
    const h = this.tall.mul(0.28), at = this.onto(d.xz.mul(reach(max(d.y, 0), this.floor.add(h))).add(this.now).sub(this.home), h).toVar();
    const uv = this.past(at.xy).toVar(), rim = max(abs(at.x), abs(at.y));
    const near = mix(own, own.add(lacks.sample(uv).rgb), smoothstep(1.9, 1, rim).mul(at.z).mul(this.painted).mul(oneMinus(this.aged)).mul(oneMinus(this.fair)));
    // of a fair day's sky nothing is laid over: its blue is a smooth thing that needs no picture, and its clouds already stand in `own`, where they were and lit as ours are, so that there is one white for all
    const s = this.photo.sample(uv).level(0).toVar(), what = oneMinus(this.fair);
    return mix(near, bare(this.paint.sample(uv).level(0).rgb), smoothstep(0.1, 0.7, s.g).mul(what).mul(smoothstep(this.wide.mul(0.45).add(1), this.wide.mul(0.6).add(0.6), rim)).mul(at.z).mul(this.painted).mul(oneMinus(this.aged)));
  }

  /** Its cloud as this picture holds cloud: lit as the photo had it while its own sun is up; later, thin cloud bright and thick cloud grey. */
  private print(s: N): N {
    const b = mix(s.y, mix(float(0.75), s.y, 0.35), this.aged).toVar();
    // black and white has no colour of its own to lay over this, so all of a storm's weight has to be in here
    const heavy = vec3(0, pow(b, 1.9).mul(0.62).add(0.01), b.mul(0.35).add(0.05));
    // a heap in the sun is white where the sun strikes it, and grey-blue underneath, where only the sky's light comes
    const lit = mix(vec3(b.mul(b), b.mul(0.92).add(0.04), b.mul(0.7).add(0.25)), vec3(b.mul(b), b.mul(b).mul(0.8), b.mul(0.55).add(0.35)), this.fair.mul(oneMinus(this.aged)));
    return vec4(mix(lit, heavy, this.bare).mul(s.x), oneMinus(s.x));
  }

  /** Toward d: sunlight that reaches the eye straight off the cloud, sunlight that wandered through it first, skylight, and how much still shows from behind. */
  at(d: N): N {
    return Fn(() => {
      // slide each picture along the cloud floor to where the wind has taken it
      const y = clamp(d.y, 0, 1).toVar(), flat = normalize(vec2(d.x, d.z).add(vec2(1e-6, 0))).mul(sqrt(oneMinus(y.mul(y)))).toVar();
      const far = reach(y, this.floor.add(this.tall.mul(0.28))).toVar(), p = flat.mul(far).toVar();
      const look = (m: Picture, p1: N = p) => texture(m.to.texture, place(normalize(vec3(p1.x.add(m.drift.x), y.mul(far).sub(dot(p1, m.drift).div(EARTH)), p1.y.add(m.drift.y))))).level(0);
      // From high up one looks down on the horizon, and the picture ends at eye level: its last row, drawn out to the hills, would stand there as a row of
      // pale towers. So far off no cloud is told from the next, and what is seen is what there is round about.
      const under = smoothstep(0.003, -0.001, d.y).toVar(), across = vec2(p.y.negate(), p.x).toVar();
      const sum = vec4(0).toVar(), q = vec4(0).toVar(), [f0, f1] = this.fine, [q0, q1] = this.quick;
      // most of the time one picture is all there is to look at
      If(f0.stale.add(f1.stale).greaterThan(0), () => { q.assign(mix(look(q0), look(q1), this.quickTurn)); });
      for (const [m, share] of [[f0, oneMinus(this.turn)], [f1, this.turn]] as [Picture, N][]) If(share.greaterThan(0), () => {
        const c = look(m).toVar();
        If(under.greaterThan(0), () => {
          const round = [-0.16, -0.1, -0.055, -0.02, 0.02, 0.055, 0.1, 0.16].map((k) => look(m, p.add(across.mul(k)))).reduce((a: N, b: N) => a.add(b));
          c.assign(mix(c, round.div(8), under));
        });
        const own = oneMinus(c.a);
        // where the sun has moved on, the shape stays and only the light on it is taken from the small picture
        const lit = q.rg.add(c.rg.div(max(own, 0.004)).mul(0.03)).div(oneMinus(q.a).add(0.03)).mul(own);
        sum.addAssign(vec4(mix(c.rg, lit, m.stale), c.ba).mul(share));
      });
      // where the photo looked, it is finer than any picture of the whole sky
      If(this.has.greaterThan(0), () => {
        const s = this.shot(d, this.now).toVar();
        sum.assign(mix(sum, this.print(s), s.z.mul(oneMinus(this.aged))));
      });
      return sum;
    })();
  }

  /** How surely the photo has already shown what is in the sky toward d. */
  known(d: N): N {
    return this.has.greaterThan(0).select(this.shot(d, this.now).z, 0);
  }

  /** The way to the sun the photo was taken by. */
  get sunThen(): THREE.Vector3 { return this.then.value; }

  /** Put back the clouds a photo saw, or with null forget them. `sun` is the way to the sun it was taken by. */
  async like(d: PhotoDoc | null, src: Source, sun: THREE.Vector3): Promise<void> {
    const s = d?.sky;
    this.pour(false);
    this.sort = s && s.kind in SORTS ? (s.kind as Sort) : this.told.sort;
    const pic = s?.file ? await src.texture(s.file, false) : null;
    if (pic) { pic.generateMipmaps = false; pic.minFilter = THREE.LinearFilter; }
    const paint = pic && s?.paint ? await src.texture(s.paint, false) : null;
    if (paint) { paint.generateMipmaps = false; paint.minFilter = THREE.LinearFilter; }
    this.paint.value = paint ?? this.blank;
    this.painted.value = paint ? 1 : 0;
    this.wide.value = s?.glow ? 1 : 0;
    this.bare.value = pic && !paint ? 1 : 0;
    this.fair.value = s?.kind === 'heap' ? 1 : 0;
    this.photo.value = pic ?? this.blank;
    this.has.value = pic ? 1 : 0;
    this.then.value.copy(sun);
    if (pic && d) {
      const cam = new THREE.PerspectiveCamera(), [x, y] = d.pose.shift ?? [0, 0];
      aim(cam, { ...d.pose, slide: [-x * (d.width / d.height), -y] }, d.width / d.height);
      this.lens.value.copy(cam.projectionMatrix).multiply(cam.matrixWorldInverse.setPosition(0, 0, 0));
      this.clock = 0;
    }
    for (const m of [...this.fine, ...this.quick]) m.cover = -2;
    this.cover = -1;
  }

  /** Go by the record of the hour. A heap stands on the air that the day has stirred up from the ground; cloud that begins far above that is a layer of its own. */
  record(w: Record<string, number> | null, held = false): void {
    const base = w?.cloud_base, low = (w?.cloud_cover_low ?? 0) / 100, mid = (w?.cloud_cover_mid ?? 0) / 100;
    if (!base) return;
    const stirred = w.mixed_layer === undefined || base < w.mixed_layer * 1.5 + 300;
    // (a high layer that shuts the whole sky is no flock but a sheet: grey, in folds, and to the eye much nearer than it is)
    const told: typeof this.told = !stirred && mid > low ? mid > 0.8 ? { floor: Math.min(1700, base), sort: 'sheet' } : { floor: Math.min(6500, Math.max(2600, base)), sort: 'flock' } : { floor: Math.min(5500, Math.max(350, base)), sort: null };
    // (`held`: the hours go by, and cloud that hangs a little higher now is still the same cloud)
    if (held && told.sort === this.told.sort && Math.abs(told.floor! / (this.told.floor || 1) - 1) < 0.2) return;
    this.told = told;
    this.sort = this.told.sort;
    this.cover = -1;
  }

  private dry: { told: { floor: number | null; sort: Sort | null }; sort: Sort | null; has: number; painted: number } | null = null;
  /** Rain falls out of one low sheet, whatever stood there before; when it is over, that is put back. */
  pour(on: boolean): void {
    if (on === !!this.dry) return;
    if (on) {
      this.dry = { told: this.told, sort: this.sort, has: this.has.value, painted: this.painted.value };
      this.told = { floor: Math.min(600, this.told.floor ?? 600), sort: 'sheet' };
      this.sort = 'sheet';
      this.has.value = this.painted.value = 0;
    } else {
      ({ told: this.told, sort: this.sort } = this.dry!);
      this.has.value = this.dry!.has;
      this.painted.value = this.dry!.painted;
      this.dry = null;
    }
    this.cover = -1;
  }

  /** Whether the middle cloud of the record is the very heaps that stand on the day's warm air, as over any high dry country. */
  get tallHeaps(): boolean { return this.told.floor !== null && this.told.sort === null; }

  /** The sort of cloud that covers this much of the sky: heaps while there is blue between them, then sheets. */
  private shape(cover: number): void {
    const c = Math.min(1, Math.max(0, cover)), flock = this.sort === 'flock';
    const sheet = this.sort === 'sheet' ? 1 : flock ? 0 : THREE.MathUtils.smoothstep(c, this.sort ? 0.75 : 0.5, this.sort ? 1 : 0.9);
    this.form++;
    this.tiles = SORTS[this.sort ?? 'heap'];
    this.floor.value = this.told.sort === this.sort || !flock ? this.told.floor ?? this.tiles.floor : this.tiles.floor;
    // over hot dry country the floor is high and the heaps on it are larger, but not by as much: that is what makes a desert sky look tall
    const grown = Math.min(1.9, Math.max(0.65, this.floor.value / this.tiles.floor)) ** 0.5;
    this.size1.value = this.tiles.heaps * grown;
    this.size2.value = this.tiles.bubbles * grown;
    this.size3.value = this.tiles.froth * grown;
    this.patches.value = this.tiles.patches;
    this.patchy.value = flock ? 1.1 : 0.45 * (1 - sheet);
    this.stride.value = flock ? 0.003 : 0.007;
    this.gap.value = this.bare.value ? 0 : 1 - THREE.MathUtils.smoothstep(c, 0.7, 0.9);
    const lean = (a: number, b: number) => a + (b - a) * sheet;
    this.tall.value = lean(900 * grown, 480);
    this.gain.value = lean(2.4, 1.5);
    this.cap.value = lean(1.2, 1.3);
    this.least.value = THREE.MathUtils.lerp(-9, 0.2, THREE.MathUtils.smoothstep(c, 0.9, 1) ** 0.1);
    this.rough.value = lean(0.9, 0.8);
    this.froth.value = lean(0.34, 0.2);
    this.crisp.value = lean(5.5, 3);
    this.lumps.value = lean(0, 140);
    this.thick.value = lean(0.03, 0.018) + 0.016 * THREE.MathUtils.smoothstep(c, 0.9, 1);
    if (flock) {
      this.tall.value = 210;
      this.gain.value = 2.6;
      this.cap.value = 0.75;
      this.rough.value = 0.75;
      this.froth.value = 0.34;
      this.crisp.value = 3.2;
      this.lumps.value = 45;
      this.thick.value = 0.011;
    }
    const at = c * (TRIM.length - 1), i = Math.min(TRIM.length - 2, Math.floor(at));
    this.thr.value = c < 0.005 ? 9 : Math.max(flock ? -1 : 0.36, this.level(c) + TRIM[i] + (TRIM[i + 1] - TRIM[i]) * (at - i));
  }

  /**
   * How high the heaps' noise must stand to count as cloud, for that much of the sky to be hidden from here: the part, by
   * solid angle, of what lies more than five degrees up. Every place has its own stretch of the noise, so each is summed
   * for itself: rays are sent up through the bare heaps, and the level is moved until the right share of them is stopped.
   */
  private level(c: number): number {
    const W = this.heaps.image.data as unknown as Uint8Array, rays: number[] = [], R = 600, H = 7, low = Math.sin(5 / 57.3), FLOOR = this.floor.value, HEAPS = this.size1.value, FAR = this.patches.value, patchy = this.patchy.value;
    for (let i = 0; i < R; i++) {
      const y = low + ((i + 0.5) / R) * (1 - low), a = i * 2.399963, f = Math.sqrt(1 - y * y);
      for (let j = 0; j < H; j++) {
        const h = ((j + 0.3) / H) * this.tall.value * 1.6, t = (2 * EARTH * (FLOOR + h)) / (y * EARTH + Math.sqrt(y * y * EARTH * EARTH + 2 * EARTH * (FLOOR + h)));
        const X = t * f * Math.cos(a) + this.seed.x, Z = t * f * Math.sin(a) + this.seed.y, at = (size: number) => ((Math.floor((Z / size) * 512) & 511) * 512 + (Math.floor((X / size) * 512) & 511)) * 4;
        const up = h / this.tall.value;
        // bubbles stand out about a sixth of the way on the whole
        const bulge = 0.16 * (this.rough.value * (0.25 + 0.75 * THREE.MathUtils.smoothstep(up, -0.1, 0.45)) + this.froth.value);
        rays.push(W[at(HEAPS)] / 255 + (patchy ? (W[(((Math.floor(((X * ASKEW[1] + Z * ASKEW[0]) / FAR) * 512) & 511) * 512 + (Math.floor(((X * ASKEW[0] - Z * ASKEW[1]) / FAR) * 512) & 511)) * 4) + 1] / 255 - 0.5) * patchy : 0) - (Math.max(0, up - 0.1) ** 1.4 - bulge) / this.gain.value);
      }
    }
    let lo = -1, hi = 2;
    for (let k = 0; k < 12; k++) {
      const mid = (lo + hi) / 2;
      let n = 0;
      for (let i = 0; i < R; i++) for (let j = 0; j < H; j++) if (rays[i * H + j] > mid) { n++; break; }
      if (n / R > c) lo = mid; else hi = mid;
    }
    return (lo + hi) / 2;
  }

  /** Work out a square of a picture, given in parts of its side. */
  private draw(m: Picture, x: number, y: number, w: number): void {
    const r = this.renderer, old = r.getRenderTarget(), auto = r.autoClear;
    r.autoClear = false;
    r.setRenderTarget(m.to);
    this.tile.position.set(x, y, 0);
    this.tile.scale.set(w, w, 1);
    this.light.value.copy(m.light);
    this.shift.value.copy(m.shift);
    r.render(this.tile, this.cam);
    r.setRenderTarget(old);
    r.autoClear = auto;
  }

  private begin(m: Picture, ahead = 0): void {
    m.cover = this.cover;
    m.light.copy(this.sun);
    this.aged.value = THREE.MathUtils.smoothstep(this.day.angleTo(this.then.value) * 57.3, 2, 14);
    m.shift.copy(this.seed).addScaledVector(this.wind, -this.clock - ahead);
  }

  /** The first pictures, before anyone looks. Finds out on the way how much this machine can be asked for. */
  async ready(): Promise<void> {
    if (this.held) return this.finish();
    const wait = async (m: Picture) => { await this.renderer.readRenderTargetPixelsAsync(m.to, 0, 0, 1, 1); };
    const q = this.quick[0], f = this.fine[0];
    this.shape((this.cover = this.want()));
    this.begin(q);
    this.draw(q, 0, 0, 0.01); // the first use of a shader is spent building it
    await wait(q);
    let t = performance.now();
    this.draw(q, 0, 0, 1);
    await wait(q);
    if (performance.now() - t > 9) this.resize(Math.min(this.size, 1024));
    this.begin(f);
    t = performance.now();
    for (let i = 0; i < 16; i++) { this.draw(f, (i % 4) / 4, (i >> 2) / 4, 0.25); await wait(f); }
    this.shown = f.cover;
    this.parts = Math.min(24, Math.max(6, Math.ceil(Math.sqrt((performance.now() - t) / 0.8))));
  }

  private resize(n: number): void {
    this.size = n;
    for (const m of this.fine) m.to.setSize(n, n);
  }

  /** Call each frame, before drawing. */
  update(): void {
    const now = performance.now(), dt = Math.min(0.1, (now - this.last) / 1000);
    if (this.held) return this.finish();
    if (dt < 0.004) return;
    this.last = now;
    this.clock += dt;
    const anew = this.want() !== this.cover;
    if (anew) this.shape((this.cover = this.want()));
    const off = (m: Picture) => m.light.angleTo(this.sun) * 57.3;

    // the small picture runs after the sun
    const Q = this.quick, qf = this.quickFront;
    if (this.quickNext < 0) {
      if (this.quickTurn.value !== qf) this.quickTurn.value = qf ? Math.min(1, this.quickTurn.value + dt * 12) : Math.max(0, this.quickTurn.value - dt * 12);
      else if (off(Q[qf]) > 0.15 || Q[qf].cover !== this.cover) { this.begin(Q[1 - qf]); this.quickNext = 0; }
    }
    if (this.quickNext >= 0) {
      const i = this.quickNext++;
      this.draw(Q[1 - qf], (i % 2) / 2, (i >> 1) / 2, 0.5);
      if (this.quickNext === 4) { this.quickNext = -1; this.quickFront = 1 - qf; }
    }

    // the large one takes its time
    const F = this.fine, fr = this.front, back = F[1 - fr];
    if (this.next < 0) {
      if (this.turn.value !== fr) this.turn.value = fr ? Math.min(1, this.turn.value + dt * (this.hurry ? 3 : 0.8)) : Math.max(0, this.turn.value - dt * (this.hurry ? 3 : 0.8));
      else {
        this.shown = F[fr].cover;
        this.hurry = off(F[fr]) > 0.15 || this.cover !== F[fr].cover;
        // a picture slid too far no longer shows its clouds from the right side
        if (this.hurry || F[fr].drift.value.length() > 30) { this.begin(back, this.parts * this.parts * 0.008); this.next = 0; }
      }
    } else if (off(back) > 0.5 || anew) { this.begin(back); this.next = 0; this.hurry = true; }
    for (let k = this.hurry ? 3 : 1; k > 0 && this.next >= 0; k--) {
      const n = this.parts, i = this.next++;
      this.draw(back, (i % n) / n, Math.floor(i / n) / n, 1 / n);
      if (this.next === n * n) { this.next = -1; this.front = 1 - fr; }
    }

    const s = this.shift.value.copy(this.seed).addScaledVector(this.wind, -this.clock);
    this.offset.copy(s);
    this.now.value.copy(s);
    for (const m of [...F, ...Q]) m.drift.value.copy(s).sub(m.shift);
    const late = off(Q[this.quickFront]);
    for (const m of F) m.stale.value = THREE.MathUtils.smoothstep(off(m), 0.15, 0.8) * THREE.MathUtils.smoothstep(off(m) - late, 0, 0.6);
  }

  /** The whole picture at once, for stills: the same clouds every time. */
  private finish(): void {
    const m = this.fine[0], s = this.seed.clone().addScaledVector(this.wind, -this.clock);
    if (m.cover === this.want() && this.cover === m.cover && m.light.angleTo(this.sun) < 1e-4 && m.shift.distanceTo(s) < 0.01) return;
    this.shape((this.cover = this.want()));
    this.offset.copy(s);
    this.now.value.copy(s);
    this.begin(m);
    this.draw(m, 0, 0, 1);
    this.shown = m.cover;
  }
}
