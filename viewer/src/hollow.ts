// How much of the sky a place sees.
//
// Under an arch, a deck, a crown or a parked van it is dark because the sky is hidden there. The picture alone cannot tell: what hides
// the sky mostly stands outside it. So the world is drawn, depth only, from fifteen places in the sky, as the sun's shadow
// map is drawn from the sun: once finely for the ground close by, once coarsely for what stands further off. A point that lies deeper than
// one of these maps says is shut off from that part of the sky. The sixteenth looks from the sun, to tell which of a point's light is the
// sun's own: that light is none of the sky's, and what hides the sky takes nothing from it.
//
// What the hidden part would have sent is not all lost. In its place stands a wall or a vault with some light on it, and that light has the
// colour of the ground and not of the sky: shade in a street is less blue than shade in a field.
//
// EVERY THIRD PIXEL. All fifteen, asked three times each, are forty-five looks into a large picture for every pixel, here and there and everywhere: on GitHub's Mac
// they took as long as drawing all of Chicago (2026-12-24). While the picture moves, a pixel asks five of the fifteen, twice each, and its neighbours the other
// ten: the blur that follows (finish.ts) spans them all, and so do three frames of temporal.ts. A still has everything asked at every pixel.
//
// The maps are drawn one or two a frame, and only when the eye has gone some way: nothing they hold ever moves.
import * as THREE from 'three/webgpu';
import { If, Loop, abs, clamp, dot, float, fract, int, ivec2, length, max, min, mix, oneMinus, renderGroup, smoothstep, textureLoad, uniform, uniformArray, vec2, vec3 } from './nodes';
import { lampLight, lampStrength, overStreet, thrownLight } from './lamplight';
import { FOR_KEPT, FOR_THIRD } from './sun-maps';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** Rings of the sky: how high each stands, degrees, how many look from it, and what share of the sky each of these stands for. */
const RINGS = [[12, 6, 0.407 / 6], [36, 5, 0.359 / 5], [64, 4, 0.234 / 4]];
/** What stands before each ring sends back, as a share of what open ground does: low down it is mostly the street and the walls across it, with light on them; overhead the dark underside of something. */
const WALLS = [0.45, 0.25, 0.1];
/** Whom one pixel in three asks, while the picture moves: two that stand opposite each other low down, and some from higher up. */
const THIRDS = [0, 3, 6, 8, 11, 1, 4, 7, 9, 12, 2, 5, 10, 13, 14], EACH = THIRDS.length / 3;
/** How much redder light may be in there than under the open sky, red against blue. In photographs of canyon walls the darkest tenth of the rock is some 1.5 times as red as the middle of it. */
const REDDEST = 1.6;
const SIDE = 4, COUNT = SIDE * SIDE, SUN = COUNT - 1;
/** Metres from the middle to the edge of the fine maps and the coarse ones, and how far up toward the light they look for something in the way. */
/** How high street lamps and the lowest lit boards hang over what they light, metres. */
const HUNG = 7;
const LEVELS = [{ half: 36, deep: 260 }, { half: 230, deep: 620 }];

export class Hollow {
  /** 0 for none of it */
  readonly amount = uniform(1).setGroup(renderGroup);
  /** what the sky sends, the ground, and the sun: the same three that light everything */
  readonly sky = uniform(new THREE.Vector3()).setGroup(renderGroup);
  readonly ground = uniform(new THREE.Vector3()).setGroup(renderGroup);
  /** the part of the ground's light that comes straight from the sun */
  readonly sunny = uniform(0).setGroup(renderGroup);
  readonly sun = uniform(new THREE.Vector3()).setGroup(renderGroup);
  /** the colour of light that has come off the ground, against light from the sky */
  readonly warm = uniform(new THREE.Vector3(1, 1, 1)).setGroup(renderGroup);
  /** 1 while every pixel asks a third of them */
  readonly thrift = uniform(0).setGroup(renderGroup);
  /** draw all that is out of date at once, for a still */
  whole = false;
  /** how many maps have been drawn, for checking */
  drawn = 0;
  private readonly to: THREE.RenderTarget;
  private readonly cam = new THREE.OrthographicCamera();
  private readonly right: THREE.Vector4[] = [];
  private readonly up: THREE.Vector4[] = [];
  /** the way to each part of the sky, and its share */
  private readonly way: THREE.Vector4[] = [];
  /** the middle of each map; w is 1 once it holds something */
  private readonly mid: THREE.Vector4[] = [];
  private readonly uRight: N;
  private readonly uUp: N;
  private readonly uWay: N;
  private readonly uMid: N;
  private readonly reversed = uniform(0);
  private readonly stale = new Set<number>();
  private readonly eye = new THREE.Vector3();
  private readonly ahead = new THREE.Vector3();

  constructor(private readonly size = 512) {
    const d = new THREE.DepthTexture(size * SIDE * LEVELS.length, size * SIDE);
    d.minFilter = d.magFilter = THREE.NearestFilter;
    this.to = new THREE.RenderTarget(size * SIDE * LEVELS.length, size * SIDE, { format: THREE.RedFormat, depthTexture: d });
    let turn = 0.4;
    for (const [high, many, share] of RINGS) {
      for (let i = 0; i < many; i++) {
        const a = turn + (i / many) * Math.PI * 2, e = (high * Math.PI) / 180;
        this.way.push(new THREE.Vector4(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e), share));
      }
      turn += 0.7;
    }
    this.way.push(new THREE.Vector4(0, 1, 0, 0));
    for (let i = 0; i < COUNT; i++) { this.right.push(new THREE.Vector4()); this.up.push(new THREE.Vector4()); this.face(i); }
    for (let i = 0; i < COUNT * LEVELS.length; i++) this.mid.push(new THREE.Vector4());
    const list = (v: THREE.Vector4[]) => (uniformArray as N)(v, 'vec4').setGroup(renderGroup);
    [this.uRight, this.uUp, this.uWay, this.uMid] = [list(this.right), list(this.up), list(this.way), list(this.mid)];
  }

  private face(i: number): void {
    const d = this.way[i], r = new THREE.Vector3(d.z, 0, -d.x);
    if (r.lengthSq() < 1e-6) r.set(1, 0, 0);
    r.normalize();
    const u = new THREE.Vector3(d.x, d.y, d.z).cross(r);
    // (and in their fourth places: what stands before this ring sends back, and who comes as the i-th when thirds are asked)
    this.right[i].set(r.x, r.y, r.z, WALLS[i < RINGS[0][1] ? 0 : i < RINGS[0][1] + RINGS[1][1] ? 1 : 2]);
    this.up[i].set(u.x, u.y, u.z, THIRDS[i] ?? 0);
  }

  /** Say where the eye and the sun are. */
  aim(camera: THREE.Camera, sun: THREE.Vector3): void {
    const w = this.way[SUN];
    if (Math.abs(w.x * sun.x + w.y * sun.y + w.z * sun.z) < 0.99996) {
      w.set(sun.x, sun.y, sun.z, 0);
      this.face(SUN);
      LEVELS.forEach((_, l) => this.stale.add(l * COUNT + SUN));
    }
    this.eye.setFromMatrixPosition(camera.matrixWorld);
    this.ahead.setFromMatrixColumn(camera.matrixWorld, 2).negate();
    this.ahead.y *= 0.3;
    LEVELS.forEach(({ half }, l) => {
      const c = this.eye.clone().addScaledVector(this.ahead, half * 0.6);
      for (let i = 0; i < COUNT; i++) { const m = this.mid[l * COUNT + i]; if (!m.w || c.distanceTo(m as unknown as THREE.Vector3) > half * 0.25) this.stale.add(l * COUNT + i); }
    });
  }

  /** What stands there has changed. */
  again(): void { for (let i = 0; i < COUNT * LEVELS.length; i++) this.stale.add(i); }

  /** What it drew had things missing: all of it is wanted anew before the next picture. */
  forget(): void { this.again(); this.drawn = 0; }

  /** Draw what is out of date; called while the sun's own maps are drawn, when every material is set to say only how deep it lies. `clear` is a sheet at the greatest depth. `busy`: this frame has enough to
   *  do, and it can wait, but for the first time and for a still. */
  draw(renderer: THREE.WebGPURenderer, scene: THREE.Scene, clear: THREE.Scene, flat: THREE.Camera, busy = false): void {
    if (!this.stale.size || !this.amount.value || (busy && !this.whole && this.drawn >= COUNT * LEVELS.length)) return;
    const { cam, to, size } = this, back = renderer.getRenderTarget(), how = renderer.getRenderObjectFunction(), reversed = !!renderer.reversedDepthBuffer;
    this.reversed.value = reversed ? 1 : 0;
    cam.layers.set(0);
    cam.layers.enable(FOR_KEPT);
    cam.layers.enable(FOR_THIRD);
    renderer.setRenderTarget(to);
    if (!this.drawn) renderer.clear();
    // the first time round they are all wanted, and then the fine ones before the coarse
    const now = [...this.stale].sort((a, b) => a - b).slice(0, this.whole || this.drawn < COUNT * LEVELS.length ? undefined : 1);
    for (const k of now) {
      const l = Math.floor(k / COUNT), i = k % COUNT, { half, deep } = LEVELS[l], d = this.way[i], r = this.right[i], u = this.up[i], m = this.mid[k];
      const c = this.eye.clone().addScaledVector(this.ahead, half * 0.6), texel = (2 * half) / size;
      // on a grid of its own pixels, so that nothing crawls when it is drawn again
      const x = Math.round((c.x * r.x + c.y * r.y + c.z * r.z) / texel) * texel, y = Math.round((c.x * u.x + c.y * u.y + c.z * u.z) / texel) * texel, z = c.x * d.x + c.y * d.y + c.z * d.z;
      m.set(r.x * x + u.x * y + d.x * z, r.y * x + u.y * y + d.y * z, r.z * x + u.z * y + d.z * z, 1);
      cam.position.set(m.x + d.x * deep, m.y + d.y * deep, m.z + d.z * deep);
      cam.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(r as unknown as THREE.Vector3, u as unknown as THREE.Vector3, d as unknown as THREE.Vector3));
      cam.left = cam.bottom = -half;
      cam.right = cam.top = half;
      cam.near = 0;
      cam.far = deep * 2;
      cam.coordinateSystem = renderer.coordinateSystem;
      (cam as unknown as { _reversedDepth: boolean })._reversedDepth = reversed;
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld();
      to.viewport.set(((i % SIDE) + l * SIDE) * size, Math.floor(i / SIDE) * size, size, size);
      renderer.setRenderObjectFunction(null);
      renderer.render(clear, flat);
      renderer.setRenderObjectFunction(how);
      renderer.render(scene, cam);
      this.stale.delete(k);
      this.drawn++;
    }
    renderer.setRenderTarget(back);
  }

  /** How much of the sun's light falls on p, against level ground in the open; by its square root, as an eye counts light by stops. What stands within a metre is p's own: leaves, blocks, a hand. */
  sunlit(p: N, n: N): N {
    const s = this.uWay.element(SUN).xyz;
    return min(max(dot(n, s), 0).div(max(s.y, 0.15)), 1).sqrt().mul(this.sees(SUN, p, n, vec2(0.5), float(1)).sky);
  }

  /** 1 where p, lifted off its face n, sees that part of the sky, 0 where something stands before it. Past the maps nothing is known, and it does.
   *  `sunk`: p may lie so far under the ground, along the way there, and the ground is not to count then.
   *  `own`: metres of itself that p may have over it, which are not to count either.
   *  And the same of a lamp or a lit board in that direction: what stands taller than those hang is behind them, and hides nothing. */
  private sees(who: number | N, p: N, n: N, noise: N, sunk: N = float(0), own: N = float(0)): { sky: N; lamp: N } {
    const i: N = typeof who === 'number' ? int(who) : who, sun = who === SUN, place = vec2(float(i.mod(int(SIDE))), float(i.div(int(SIDE)))).toVar();
    const d = this.uWay.element(i).xyz.toVar(), r = this.uRight.element(i).xyz.toVar(), u = this.uUp.element(i).xyz.toVar();
    const [fine, coarse] = LEVELS.map(({ half, deep }, l) => {
      const texel = (2 * half) / this.size, m = this.uMid.element(i.add(int(l * COUNT))), q = p.add(n.mul(texel * 1.3)).sub(m.xyz).toVar();
      return { at: vec2(dot(q, r), dot(q, u)).toVar(), w: dot(q, d).toVar(), half, deep, texel };
    });
    const out = (a: N, half: number) => max(abs(a.x), abs(a.y)).div(half);
    // (a metre short of the edge, for what is asked a little to the side)
    const near = out(fine.at, fine.half).lessThan(0.95).toVar(), pick = (k: 'half' | 'deep' | 'texel') => near.select(float(fine[k]), float(coarse[k])).toVar();
    const at = near.select(fine.at, coarse.at).toVar(), w = near.select(fine.w, coarse.w).toVar(), half = pick('half'), deep = pick('deep'), texel = pick('texel');
    /** how far above p, toward the light, the first thing stands that the light meets */
    const above = (a: N): N => {
      const uv = vec2(a.x.div(half).mul(0.5).add(0.5).clamp(0, 0.999).add(place.x).add(near.select(0, SIDE)), a.y.div(half).mul(-0.5).add(0.5).clamp(0, 0.999).add(place.y)).mul(this.size).toVar();
      const raw = textureLoad(this.to.depthTexture!, ivec2(int(uv.x), int(uv.y)), int(0)).r;
      return deep.sub(mix(raw, float(1).sub(raw), this.reversed).mul(deep).mul(2)).sub(w).toVar();
    };
    // a thing thinner than two pixels of the map is not to stand in its own way
    const slack = texel.mul(1.6).add(0.03).add(own).toVar(), side = noise.sub(0.5).toVar();
    const first = above(at.add(side.mul(texel))), step = (h: N) => h.lessThan(slack).select(1, 0), under = (h: N) => h.lessThan(slack).or(h.mul(d.y).greaterThan(HUNG)).select(1, 0);
    // each looks for a whole patch of sky and not one point of it, so the higher that thing stands, the softer its edge
    const wide = first.clamp(0, sun ? 0 : 40).mul(0.45).toVar();
    const past = smoothstep(0.85, 0.97, out(coarse.at, coarse.half)).toVar();
    if (sun) return { sky: max(first.lessThan(slack.add(sunk)).select(1, 0), past), lamp: float(1) };
    const second = above(at.add(side.yx.mul(vec2(-1, 1)).mul(max(wide, texel)))).toVar(), third = float(0).toVar(), whole = this.thrift.lessThan(0.5);
    If(whole, () => { third.assign(above(at.add(side.mul(max(wide, texel))))); });
    const share = (f: (h: N) => N): N => max(whole.select(f(first).add(f(second)).add(f(third)).div(3), f(first).add(f(second)).div(2)), past);
    return { sky: share(step), lamp: share(under) };
  }

  /**
   * For a place p with its face toward n: how much is left of its light, with what comes back off the walls in place of the sky they hide.
   * `noise` is two numbers of the pixel's own, and `cut` the part of the lamps' light that something close by keeps off it. `own`: metres about it that it has
   * shaded itself: a crown's leaves know how much sky their own tree leaves them, and only what stands beyond it is asked for here. `turn`: 0, 1 or 2, which third
   * of the sky this pixel asks while the picture moves.
   */
  over(p: N, n: N, noise: N, cut: N = float(0), own: N = float(0), turn: N = int(0)): N {
    const all = float(0).toVar(), open = float(0).toVar(), most = float(0).toVar(), round = float(0).toVar(), walls = float(0).toVar(), lit = float(0).toVar();
    // what faces down is lit off the ground, and how light the ground is there is asked from a little way below
    const from = p.add(vec3(0, min(n.y, 0).mul(1.2), 0)).toVar(), down = smoothstep(-0.2, -0.6, n.y).toVar();
    const thrift = this.thrift.greaterThan(0.5), third = int(turn).toVar();
    Loop({ start: int(0), end: thrift.select(int(EACH), int(SUN)), type: 'int', condition: '<', name: 'way' } as N, ({ way }: N) => {
      const i = thrift.select(int(this.uUp.element(third.mul(int(EACH)).add(way)).w.add(0.5)), way).toVar();
      const d = this.uWay.element(i), c = dot(n, d.xyz).toVar(), eyes = this.sees(i, from, n, fract(noise.add(vec2(float(i).mul(0.7549), float(i).mul(0.5698)))), float(0), own), s = eyes.sky.toVar();
      all.addAssign(max(c, 0).mul(d.w));
      open.addAssign(max(c, 0).mul(d.w).mul(s));
      lit.addAssign(max(c, 0).mul(d.w).mul(eyes.lamp));
      walls.addAssign(max(c, 0).mul(d.w).mul(s.oneMinus()).mul(this.uRight.element(i).w));
      const g = d.y.mul(d.w).mul(max(smoothstep(0, 0.15, c), down));
      most.addAssign(g);
      round.addAssign(g.mul(s));
    });
    const seen = open.div(max(all, 1e-3)).toVar(), about = round.div(max(most, 1e-3)).toVar(), up = n.y.mul(0.5).add(0.5);
    const lum = (v: N) => dot(v, vec3(0.2126, 0.7152, 0.0722)), g = lum(this.ground).toVar();
    const S = lum(this.sky).mul(up).toVar(), G = g.mul(up.oneMinus()).toVar();
    const straight = lum(this.sun).div(Math.PI).mul(max(dot(n, this.uWay.element(SUN).xyz), 0)).mul(this.sees(SUN, p, n, noise).sky).toVar();
    // ground and walls round about have most of their light from the sun, and where the street lies in shade they have none of it: asked a few steps out from here, and lower
    const flat = length(n.xz).toVar(), out = vec3(n.x, 0, n.z).toVar(), high = max(this.uWay.element(SUN).y, 0.15).toVar();
    const floor = float(0).toVar();
    Loop({ start: int(0), end: thrift.select(int(1), int(3)), type: 'int', condition: '<', name: 'pace' } as N, ({ pace }: N) => {
      const k = thrift.select(third, pace).toVar(), one = k.equal(int(0)), two = k.equal(int(1)), far = one.select(1.5, two.select(4, 9)), down = flat.mul(flat).mul(one.select(0.8, two.select(2.5, 5))).toVar();
      floor.addAssign(this.sees(SUN, p.add(out.mul(far)).sub(vec3(0, down, 0)), n, two.select(noise.yx, noise), min(down.div(high), 8)).sky);
    });
    floor.divAssign(thrift.select(1, 3));
    const has = mix(float(1), floor, this.sunny).toVar();
    // the ground is seen all the way to the horizon, and further off some of it always has light on it
    // and at dusk the lamps light the street whatever the sky does, but not under a car, an awning or somebody's feet
    const lamps = lum(lampLight(p)).toVar(), reached = lamps.mul(lit.div(max(all, 1e-3)).mul(0.94).add(0.06)).mul(oneMinus(clamp(cut.mul(9).mul(lampStrength).div(max(lamps, 1e-6)), 0, 0.85)));
    // and what sunlit walls and pavements throw (thrown.ts) comes from the very houses that hide the sky: they take nothing from it
    const thrown = lum(thrownLight(p, n, overStreet(p, n))).toVar();
    // whatever comes in goes to and fro between the fronts, and each time about half of it comes back off them: the more they close the street in, the more
    const again = float(1).div(oneMinus(seen).mul(0.52).oneMinus());
    const left = S.mul(seen).add(g.mul(up).mul(walls.div(max(all, 1e-3))).mul(has.mul(0.7).add(0.3))).add(G.mul(about.mul(0.85).add(0.15)).mul(has.mul(0.85).add(0.15))).add(reached).add(thrown).mul(again).add(straight).div(max(S.add(G).add(straight).add(lamps).add(thrown), 1e-6));
    return mix(float(1), left.min(1), this.amount);
  }

  /** The colour of light in there: that of the ground, beside that of the sky. `white` is how much of the sky is cloud, thin or thick, whose light is
   *  white already, `mild` what dull things take off its hue, and `balance` what the eye does to either. */
  tone(white: number, mild: THREE.Vector3, balance: THREE.Vector3): void {
    const [s, g] = [this.sky.value, this.ground.value].map((v) => { const l = Math.max(1e-6, 0.2126 * v.x + 0.7152 * v.y + 0.0722 * v.z); return [v.x / l, v.y / l, v.z / l]; });
    for (let c = 0; c < 3; c++) s[c] = (s[c] + (1 - s[c]) * white) * mild.getComponent(c);
    const by = g.map((x, c) => Math.min(2, Math.max(0.4, x / Math.max(s[c], 1e-3)))), far = by[0] / by[2];
    // over red ground that would be five times as red as the sky's light, and every hollow in a canyon wall looked painted orange
    // and a deep street is grey: what bounces about in it takes the blue off the shade, and never makes it brown
    const most = Math.min(REDDEST, Math.max(1, (0.84 * s[2] * balance.z) / (s[0] * balance.x)));
    const held = far > most ? Math.log(most) / Math.log(far) : 1;
    this.warm.value.fromArray(by.map((x) => x ** (held * (this.amount.value as number))));
  }
}
