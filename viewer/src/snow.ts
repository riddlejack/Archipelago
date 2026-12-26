// SNOW, where it lies and as it falls. weather.ts says how much there is on open ground, on what stands about, on twigs, on pavements and on
// roads; here it is laid on everything that has a lit surface, by one rule and without any material knowing of it: white where a face looks
// up, broken by drifts where there is little, none where something hangs over the place (a map of heights seen from above says so).
// Until somebody asks for a day with snow in it none of this is in any shader.
//
// A material says what it is by `userData.snow`: 'open' (land), 'paved', 'road', 'twigs', or false for what no snow stays on (people, water,
// glass, screens). Nothing said is 'things': roofs, cars, walls, rocks.
// `userData.flat`: lies in a street like the cover of a drain, and is not seen once it is under snow.
import { flat } from './flat';
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { Fn, abs, attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, dot, float, floor, fract, int, ivec2, length, max, mix, normalView, normalWorld, normalize, oneMinus, positionGeometry, positionWorld, property, renderGroup, sin, smoothstep, step, texture, textureLoad, uniform, varying, vec2, vec3, vec4 } from './nodes';
import { depthOnly, onlyDepth } from './casters';
import { lampLight, thrownLight } from './lamplight';
import { noiseTexture } from './noise';
import type { Sky } from './sky';
import type { Hour } from './weather';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
export type Lies = 'open' | 'things' | 'paved' | 'road' | 'twigs';
/** Say what kind of thing a material is for snow. */
export function snowy<M extends THREE.Material>(m: M, kind: Lies | false): M { m.userData.snow = kind; return m; }
/** Where wheels have run on a road, 0 to 1: a road's own shader may write it. */
export const wheels: N = property('float', 'snowWheels');
/** Where a road's plough leaves its snow, 0 to 1. */
export const heaped: N = property('float', 'snowHeap');

/** How much of the open ground here is a walk that people keep clear, or tread, 0 to 1: the land's shader writes it (terrain.ts), where its name is `KEPT`. */
export const walked: N = property('float', 'snowWalked');
export const KEPT = 'ground0';

const { diffuseColor, diffuseContribution, roughness, metalness, specularColorBlended, clearcoat, normalViewGeometry } = TSL as N;
const SIDE = 1024, HALF = 110, HIGH = 700, RANGE = 1000;
const amount: Record<Lies, N> = { open: uniform(0).setGroup(renderGroup), things: uniform(0).setGroup(renderGroup), paved: uniform(0).setGroup(renderGroup), road: uniform(0).setGroup(renderGroup), twigs: uniform(0).setGroup(renderGroup) };
/** how far it has filled what is uneven, 0 to 1 */
export const fill = uniform(0).setGroup(renderGroup) as N;
/** how far a storm has shut the streets: no wheels run, and a kerb is a wave in the snow */
const lost = uniform(0).setGroup(renderGroup) as N;
/** the middle of the map from above, its height, and 1 once there is one */
const mid = uniform(new THREE.Vector4()).setGroup(renderGroup) as N, reversed = uniform(0) as N;
const above = new THREE.DepthTexture(SIDE, SIDE);
above.minFilter = above.magFilter = THREE.NearestFilter;

/** How much further up than p the topmost thing over it stands, metres; far under zero where nothing is known. */
const over = (p: N): N => {
  const q = p.xz.sub(mid.xz).div(HALF).toVar(), uv = q.mul(0.5).add(0.5).clamp(0, 0.999).mul(SIDE).toVar(), raw = textureLoad(above, ivec2(int(uv.x), int(uv.y)), int(0)).r;
  const top = mid.y.add(HIGH).sub(mix(raw, float(1).sub(raw), reversed).mul(RANGE));
  return mix(float(-1), top.sub(p.y), mid.w.mul(step(max(abs(q.x), abs(q.y)), 0.97)));
};

let on = false;
const WHITE = vec3(0.87, 0.89, 0.915), SLUSH = vec3(0.30, 0.29, 0.28);

/** Soles pressed into it: which way the snow leans at p (x, y) and how deep in one it is (z). */
const footprints = (p: N, near: N): N => Fn(() => {
  const out = vec3(0).toVar();
  for (const [cell, turn, share] of [[0.47, 0, 0.62], [0.43, 5.3, 0.5]]) {
    const q = p.add(turn).div(cell).toVar(), id = floor(q).toVar(), h = fract(sin(vec3(dot(id, vec2(127.1, 311.7)), dot(id, vec2(269.5, 183.3)), dot(id, vec2(419.2, 371.9)))).mul(43758.5453)).toVar();
    // most go along the street or across it, some their own way
    const a = h.x.mul(6.2832), way = vec2(sin(a), sin(a.add(1.5708))).toVar(), d = fract(q).sub(h.yz.mul(0.3).add(0.35)).mul(cell).toVar(), l = vec2(d.x.mul(way.y).sub(d.y.mul(way.x)), d.x.mul(way.x).add(d.y.mul(way.y))).toVar();
    const o = abs(l.div(vec2(oneMinus(smoothstep(0.0, -0.09, l.y).mul(0.35)).mul(0.047), 0.135))).toVar(), e = o.x.pow(3).add(o.y.pow(3)).pow(1 / 3).toVar(), on = step(h.x.mul(7.3).add(h.y).fract(), share).mul(near).toVar();
    const rim = smoothstep(0.7, 0.95, e).mul(smoothstep(1.35, 1.0, e)).mul(on), side = vec2(l.x.mul(way.y).mul(6).add(l.y.mul(way.x)), l.y.mul(way.y).sub(l.x.mul(way.x).mul(6)));
    out.addAssign(vec3(side.div(max(length(side), 1e-4)).mul(rim).mul(-0.9), smoothstep(1.04, 0.9, e).mul(on)));
  }
  return vec3(out.xy, out.z.min(1));
})();

/** Lay it over what the material has worked out, before any light falls on it. Gives how much of the pixel it is. */
function lay(m: THREE.MeshStandardNodeMaterial, kind: Lies): N {
  const p = positionWorld, n1 = texture(noiseTexture(), p.xz.div(6.1)).toVar(), n2 = texture(noiseTexture(), p.xz.div(0.77)).toVar(), n3 = texture(noiseTexture(), p.xz.div(43)).r;
  const run = wheels.mul(oneMinus(lost)), patch = n1.b.mul(0.45).add(n2.r.mul(0.3)).add(n3.mul(0.25)).toVar(), up = normalWorld.y.toVar(), c: N = kind === 'open' && m.name === KEPT ? mix(amount.open, amount.paved, walked) : amount[kind];
  const hold = kind === 'twigs' ? smoothstep(0, 0.7, up).mul(0.9) : kind === 'open' ? smoothstep(0.45, 0.72, up) : kind === 'things' ? smoothstep(0.42, 0.75, up) : max(smoothstep(0.42, 0.75, up), lost);
  // what hangs over a place keeps it bare; the wind carries some in under the edge. (Not on the land further out: little hangs over that, and the finest of it reads
  // sixteen pictures already. With a seventeenth a card that gives sixteen draws no ground at all: Horseshoe Bend in snow.)
  const dry = kind === 'twigs' || kind === 'road' || /^ground[1-9]/.test(m.name) ? float(0) : smoothstep(0.3, 0.6, over(p.add(vec3(n2.g.sub(0.5).mul(0.9), 0, n2.b.sub(0.5).mul(0.9))))).toVar();
  let much = c.mul(oneMinus(dry)).toVar();
  if (kind === 'road' && !m.transparent) much = max(much.mul(1.15).sub(run.mul(oneMinus(c.mul(0.65)))), heaped.mul(smoothstep(0.35, 0.9, fill)).mul(1.1).mul(smoothstep(0.02, 0.3, amount.things))).max(0).toVar();
  // where people have walked each step has pressed it down
  const foot = kind === 'paved' ? footprints(p.xz, smoothstep(16, 7, length(p.sub(cameraPosition)))) : null;
  const k = smoothstep(patch.mul(0.78).add(0.02), patch.mul(0.78).add(0.27), much).mul(hold).toVar();
  // trodden and driven on it goes grey
  const steps = smoothstep(0.42, 0.62, n2.g.mul(0.6).add(n1.r.mul(0.4))), trod = kind === 'road' ? float(0.62).sub(c.mul(0.42)).add(run.mul(0.45)).add(steps.mul(0.12)).mul(oneMinus(lost.mul(0.7))) : kind === 'paved' ? steps.mul(0.44).mul(oneMinus(c.mul(0.45))).add(n1.g.mul(0.12)) : kind === 'open' && m.name === KEPT ? walked.mul(steps.mul(0.4).add(n1.g.mul(0.16))) : float(0);
  const white = mix(WHITE, SLUSH, trod.mul(n2.b.mul(0.5).add(0.6)).clamp(0, 1)).mul(n2.r.sub(0.5).mul(0.06).add(1)).toVar();
  if (foot) white.mulAssign(oneMinus(foot.z.mul(n1.g.mul(0.16))));
  // what is laid over something else, as paint on a road, is gone under it: the snow is on what lies below
  if (m.transparent) diffuseColor.a.mulAssign(oneMinus(k));
  if (m.userData.flat) (k.greaterThan(0.5) as N).discard();
  diffuseColor.rgb.assign(mix(diffuseColor.rgb, white, k));
  metalness.assign(metalness.mul(oneMinus(k)));
  diffuseContribution.assign(diffuseColor.rgb.mul(oneMinus(metalness)));
  specularColorBlended.assign(mix(specularColorBlended, vec3(0.02), k));
  roughness.assign(mix(roughness, float(0.82), k));
  if ((m as unknown as { useClearcoat?: boolean }).useClearcoat) clearcoat.assign(clearcoat.mul(oneMinus(k)));
  if (kind !== 'twigs') {
    // it fills the small and rounds the large, and has soft waves of its own
    const e = 0.09, a = texture(noiseTexture(), p.xz.div(3.3)), b = texture(noiseTexture(), p.xz.add(vec2(e, 0)).div(3.3)), d = texture(noiseTexture(), p.xz.add(vec2(0, e)).div(3.3));
    const far = length(p.sub(cameraPosition)).toVar(), lean = vec3(a.b.sub(b.b), 0, a.b.sub(d.b)).mul(1.5).mul(smoothstep(60, 12, far)).toVar();
    if (foot) lean.addAssign(vec3(foot.x, 0, foot.y));
    // feet and wheels leave it lumpy
    if (kind === 'paved' || kind === 'road') { const s = 0.02, q = p.xz.div(0.77), x = texture(noiseTexture(), q.add(vec2(s, 0))).g, z = texture(noiseTexture(), q.add(vec2(0, s))).g; lean.addAssign(vec3(n2.g.sub(x), 0, n2.g.sub(z)).mul(1.6).mul(smoothstep(22, 5, far))); }
    const own = normalize(normalViewGeometry.mul(m.side === THREE.DoubleSide ? dot(normalViewGeometry, normalView).sign() : float(1)).add(cameraViewMatrix.transformDirection(vec3(0, 1, 0)).mul(0.4)).add(cameraViewMatrix.mul(vec4(lean, 0)).xyz));
    normalView.assign(normalize(mix(normalView, own, k.mul(mix(float(0.55), float(0.97), fill)))));
  }
  return { k, white };
}

/** Have all lit materials take snow once it is asked for. Before anything is drawn. */
function teach(): void {
  type Lit = THREE.MeshStandardNodeMaterial & { setupVariants(b: unknown): void; setup(b: unknown): void; isMeshPhysicalNodeMaterial?: boolean };
  const kind = (m: THREE.Material): Lies | false => { const s = m.userData.snow as Lies | false | undefined; return s ?? (m.transparent ? false : 'things'); };
  const S = THREE.MeshStandardNodeMaterial.prototype as unknown as Lit, P = THREE.MeshPhysicalNodeMaterial.prototype as unknown as Lit;
  const laid = new WeakMap<THREE.Material, { k: N; white: N }>();
  for (const proto of [S, P]) {
    const vary = proto.setupVariants, own = proto.customProgramCacheKey;
    proto.setupVariants = function (this: Lit, b) {
      vary.call(this, b);
      const s = on && !!this.isMeshPhysicalNodeMaterial === (proto === P) && kind(this);
      if (s) laid.set(this, lay(this, s));
    };
    if (Object.prototype.hasOwnProperty.call(proto, 'customProgramCacheKey') || proto === S) proto.customProgramCacheKey = function (this: Lit) { return own.call(this) + (on ? 'snow' : ''); };
  }
  // what lamps and sunlit walls throw is added by each material by itself, times its own colour: on snow, times the snow's
  const light = (S as unknown as { setupLighting(b: unknown): N }).setupLighting;
  (S as unknown as { setupLighting(b: unknown): N }).setupLighting = function (this: Lit, b) {
    const q = on ? laid.get(this) : undefined, was = this.emissiveNode, shut = this.aoNode;
    if (!q) return light.call(this, b);
    // the shade between stalks and stones is under it too
    if (shut) this.aoNode = mix(float(shut as N), float(shut as N).mul(0.5).add(0.5), q.k.mul(fill));
    if (was) this.emissiveNode = mix(vec3(was as N), q.white.mul(lampLight(positionWorld).add(thrownLight(positionWorld, vec3(0, 1, 0), float(0)))), q.k);
    try { return light.call(this, b); } finally { this.emissiveNode = was; this.aoNode = shut; }
  };
}
teach();

export class Snow {
  readonly group = new THREE.Group();
  /** how hard it snows, 0 to 1, as it is now */
  readonly falling = uniform(0).setGroup(renderGroup);
  private want: Record<Lies, number> | null = null;
  private deep = 0;
  private fall = 0;
  private shut = 0;
  private readonly to = onlyDepth(new THREE.RenderTarget(SIDE, SIDE, { format: THREE.RedFormat, depthTexture: above }));
  private readonly cam = new THREE.OrthographicCamera(-HALF, HALF, HALF, -HALF, 0, RANGE);
  private stale = true;
  private flakes: THREE.Mesh | null = null;
  private readonly time = uniform(0).setGroup(renderGroup);
  private readonly drift = uniform(new THREE.Vector3()).setGroup(renderGroup);
  private readonly way = uniform(new THREE.Vector3(0, -1, 0)).setGroup(renderGroup);

  /** `hidden`: what the map from above is drawn without. */
  constructor(private readonly renderer: THREE.WebGPURenderer, private readonly scene: THREE.Scene, private readonly sky: Sky, private readonly hidden: () => (THREE.Object3D | undefined)[]) {}

  /** The snow of an hour, or none. True when every material has to be made anew for it: the first time, and when there will be none again. */
  set(h: Hour | null, now = false): boolean {
    const deep = h?.deep ?? 0;
    this.want = h && (deep > 0.002 || h.things > 0.01 || h.snowfall > 0) ? { open: THREE.MathUtils.smoothstep(deep, 0.002, 0.05), things: h.things, twigs: h.twigs, paved: h.paved, road: h.road } : null;
    this.deep = THREE.MathUtils.smoothstep(deep, 0.01, 0.15);
    this.shut = h?.lost ?? 0;
    this.fall = h ? Math.min(1, Math.sqrt(h.snowfall / 4)) : 0;
    if (h && this.fall) {
      const w = h.record.wind_speed_10m * 0.55, a = ((h.record.wind_direction_10m + 180) * Math.PI) / 180;
      this.way.value.set(Math.sin(a) * w, -1.15, -Math.cos(a) * w);
      this.show();
    }
    if (now) this.step(1e3, 0);
    // (once taught they stay so while the date does: snow that has melted costs a texture or two, a new set of shaders some seconds)
    if (!!this.want === on || (!this.want && h)) return false;
    on = !!this.want;
    this.stale = true;
    this.scene.traverse((o) => { for (const m of [(o as THREE.Mesh).material ?? []].flat()) if ((m as { isMeshStandardNodeMaterial?: boolean }).isMeshStandardNodeMaterial) m.needsUpdate = true; });
    return true;
  }

  step(dt: number, clock: number): void {
    const go = (u: { value: number }, to: number): void => { u.value += (to - u.value) * (1 - Math.exp(-dt / 1.2)); if (Math.abs(u.value - to) < 0.003) u.value = to; };
    for (const k in amount) go(amount[k as Lies], this.want?.[k as Lies] ?? 0);
    go(fill, this.want ? this.deep : 0);
    go(lost, this.want ? this.shut : 0);
    go(this.falling, this.fall);
    if (dt < 1) this.drift.value.addScaledVector(this.way.value, dt);
    this.time.value = clock % 3600;
    if (this.flakes) this.flakes.visible = this.falling.value > 0;
  }

  /** What stands there has changed. */
  forget(): void { this.stale = true; }

  /** Before the world is drawn: look down on it, when the eye has gone some way. */
  look(eye: THREE.Vector3): void {
    const m = mid.value as THREE.Vector4, { cam, renderer, to } = this;
    if (!on || (!this.stale && Math.hypot(eye.x - m.x, eye.z - m.z) < HALF * 0.3)) return;
    this.stale = false;
    const cell = (2 * HALF) / SIDE;
    m.set(Math.round(eye.x / cell) * cell, eye.y, Math.round(eye.z / cell) * cell, 1);
    reversed.value = renderer.reversedDepthBuffer ? 1 : 0;
    cam.position.set(m.x, m.y + HIGH, m.z);
    cam.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
    cam.coordinateSystem = renderer.coordinateSystem;
    (cam as unknown as { _reversedDepth: boolean })._reversedDepth = !!renderer.reversedDepthBuffer;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    const away = this.hidden().filter((g): g is THREE.Object3D => !!g?.visible), back = renderer.getRenderTarget(), dome = this.scene.background;
    for (const g of away) g.visible = false;
    renderer.setRenderTarget(to);
    renderer.clear();
    depthOnly(renderer, () => renderer.render(this.scene, cam), true); // (whoever draws with more than its shape may ask this very map)
    renderer.setRenderTarget(back);
    this.scene.background = dome;
    for (const g of away) g.visible = true;
  }

  // ------------------------------------------------------------------------------------------------------------------ as it falls

  /** Flakes in three boxes round the eye, each of which comes in again on the other side: many small ones close by, fewer and larger farther off. */
  private show(): void {
    if (this.flakes) return;
    const BOXES = [[9, 5200], [24, 7000], [60, 7800]], n = BOXES.reduce((a, b) => a + b[1], 0), at = new Float32Array(n * 4), g = new THREE.InstancedBufferGeometry();
    let r = 7;
    const next = (): number => (r = (r * 48271) % 2147483647) / 2147483647;
    for (let i = 0, j = 0; j < BOXES.length; j++) for (let k = 0; k < BOXES[j][1]; k++, i++) at.set([next(), next(), next(), BOXES[j][0]], i * 4);
    // (dealt out so that a part of the list is a part of every box)
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); for (let c = 0; c < 4; c++) [at[i * 4 + c], at[j * 4 + c]] = [at[j * 4 + c], at[i * 4 + c]]; }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('flake', new THREE.InstancedBufferAttribute(at, 4));
    g.instanceCount = n;
    const m = flat(new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide }));
    const f = attribute('flake', 'vec4') as N, box = f.w, h = fract(sin(f.x.mul(91.7).add(f.y.mul(37.1))).mul(4375.8)).toVar(), corner = positionGeometry.xy;
    const vA = varying(float(0), 'vFlakeA') as N, vP = varying(vec3(0), 'vFlakeP') as N, vC = varying(vec2(0), 'vFlakeC') as N;
    m.vertexNode = Fn(() => {
      // each sinks at its own pace and swings as it does
      const t = this.time, pace = h.mul(0.5).add(0.75), swing = vec3(sin(t.mul(h.mul(1.7).add(0.8)).add(f.x.mul(40))), sin(t.mul(1.3).add(f.z.mul(31))).mul(0.3), sin(t.mul(h.mul(1.3).add(1)).add(f.y.mul(40)))).mul(0.16);
      const free = f.xyz.mul(box).add(this.drift.mul(pace)).add(swing), p = cameraPosition.add(fract(free.sub(cameraPosition).div(box)).sub(0.5).mul(box)).toVar();
      const v = cameraViewMatrix.mul(vec4(p, 1)).toVar(), far = length(v.xyz).toVar();
      // drawn out along its way for as long as a shutter is open, and never thinner than the picture can show: then it is fainter
      const px = far.mul(2).div(cameraProjectionMatrix.element(1).element(1).mul(720)), size = h.mul(0.008).add(0.006), wide = max(size, px.mul(0.75)).toVar();
      const run = cameraViewMatrix.mul(vec4(this.way.mul(pace), 0)).xy.mul(1 / 90).toVar(), l = length(run).toVar(), d = run.div(max(l, 1e-5)).toVar();
      vA.assign(size.div(wide).pow(1.25).mul(wide.div(wide.add(l.mul(0.5)))).mul(smoothstep(0.35, 0.9, far)).mul(smoothstep(box.mul(0.5), box.mul(0.4), far)).mul(step(h.mul(7.77).fract(), this.falling)).mul(step(over(p), 0.4)));
      vP.assign(p);
      vC.assign(corner);
      v.xy.addAssign(vec2(d.y, d.x.negate()).mul(corner.x).mul(wide).add(d.mul(corner.y).mul(wide.add(l.mul(0.5)))));
      return cameraProjectionMatrix.mul(v);
    })();
    m.colorNode = Fn(() => {
      const soft = smoothstep(1, 0.25, length(vC)), lit = this.sky.around(float(0.4)).mul(1.1).add(this.sky.key.mul(0.12)).add(lampLight(vP).mul(2.4));
      return vec4(lit, soft.mul(vA));
    })();
    m.toneMapped = false;
    m.name = 'flakes';
    this.flakes = new THREE.Mesh(g, m);
    this.flakes.frustumCulled = false;
    this.flakes.renderOrder = 1200;
    this.flakes.castShadow = false;
    this.group.add(this.flakes);
  }
}
