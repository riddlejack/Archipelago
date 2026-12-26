// What glass, lacquer and metal in a street mirror: the street itself. The world round the eye is drawn small into six squares, laid over
// the sky, and blurred for every roughness as three does it for a sky alone; the scene's environment is that picture. So whatever has a
// roughness shows the lit boards, shops and house fronts that are there, and no material needs to be told about it.
//
// Two things a picture taken from one spot gets wrong are put right. What falls on a dull surface from all round stays the sky's alone,
// because openSky, thrown.ts and hollow.ts already say how much of it the houses take away. And a pane up the street mirrors what stands
// across from it, not across from the eye: cityLight follows the ray over to there, and looks up that spot, or the open sky over it.
import * as THREE from 'three/webgpu';
import { pmremTexture } from 'three/tsl';
import { acrossTown, townShare } from './across-town';
import { alike } from './alike';
import { across } from './lamplight';
import { Fn, If, abs, asin, atan, dot, float, floor, length, max, min, mix, nodeObject, normalize, oneMinus, positionWorld, cameraPosition, renderGroup, select, smoothstep, step, texture, uniform, uv, vec2, vec3, vec4 } from './nodes';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** pixels to a side of each square, and of the largest square in three's sheet of blurred skies */
const SIDE = 256, WIDE = SIDE * 3, HIGH = SIDE * 4;
/** the squares are drawn twice as fine as that and softened: a pane of a car close by spreads one pixel over a hand's width, and rows of windows caught at one point each came out as torn feathers */
const FINE = SIDE * 2;
/** a little more than a right angle, so that nothing is missing where two squares meet */
const EDGE = 1.03;
/** metres: how high over the street the eye may be, how far it goes before the picture is taken again, and how far from it a pane still trusts it */
const LOW = 60, STEP = 4, REACH: [number, number] = [80, 190];
/** milliseconds after which boards have changed enough */
const OLD = 4000;
/** where three leaves its sheet empty, the open sky has room, unrolled: left, top, width, height */
const OPEN = [388, 516, 376, 248] as const;
const FACES: [THREE.Vector3, THREE.Vector3][] = ([[1, 0, 0, 0, 1, 0], [-1, 0, 0, 0, 1, 0], [0, 1, 0, 0, 0, 1], [0, -1, 0, 0, 0, 1], [0, 0, 1, 0, 1, 0], [0, 0, -1, 0, 1, 0]] as const)
  .map(([a, b, c, d, e, f]) => [new THREE.Vector3(a, b, c), new THREE.Vector3(d, e, f)]);

const on = uniform(0).setGroup(renderGroup) as N, spot = uniform(new THREE.Vector3()).setGroup(renderGroup) as N;

/** How far what stands at p may trust the picture, 0 to 1. Where it may not, it has to make up the houses across the street itself. */
export const cityShare = (p: N): N => on.mul(oneMinus(smoothstep(REACH[0], REACH[1], length(p.sub(spot)))));

/**
 * What a pane at p mirrors along d: which way that lies from where the picture was taken, and in w how far to trust it, 0 to 1. From an
 * eye close to a wall, the wall itself is seen so much aslant that its picture says nothing of what is on it; and a wall whose back the eye has says nothing at all: a
 * shop window beside one showed its own front, the right way round.
 */
const city = (p: N, n: N, above: N, d: N): { to: N; sky: N; trust: N } => {
  const there = across(p, n, d).toVar(), flat = max(length(d.xz), 0.05), y0 = above.add(d.y.mul(there.x.div(flat))).toVar();
  // down to the road, if that comes first
  const run = select(y0.lessThan(0), above.div(max(d.y.negate(), 0.02)), there.x.div(flat)).toVar(), way = p.add(d.mul(run)).sub(spot).toVar(), aslant = dot(way, n).div(max(length(way), 0.01));
  // (over a square, or where a street opens, nothing stands within the plan's forty meters: down in the street the picture itself says what lies out there, as it is
  // far off. The open sky was put there once, clouds and all, and a row of shops looked out over the sea)
  const met = there.z.mul(max(smoothstep(2, 4, there.y), smoothstep(5, 10, above))).toVar(), sky = smoothstep(-1.5, 1.5, y0.sub(there.y)).mul(met).toVar();
  return { to: mix(d, normalize(way), met), sky, trust: max(max(smoothstep(0.1, 0.32, aslant), sky), max(step(y0, 0), oneMinus(met))).toVar() };
};
/** cityShare for a pane that looks along n and mirrors what lies along d. */
export const paneShare = (p: N, n: N, above: N, d: N): N => max(cityShare(p).mul(city(p, n, above, d).trust), townShare(above, cityShare(p)));

/** The sky with nothing before it, from the empty corner of the sheet. */
function openSky(sheet: THREE.Texture, d: N): N {
  const [x, y, w, h] = OPEN, turn = atan(d.z, d.x).div(Math.PI * 2).add(0.5), up = asin(d.y.clamp(-1, 1)).div(Math.PI / 2).clamp(0, 1);
  return (texture(sheet, vec2(turn.mul(w - 8).add(x + 4).div(WIDE), up.mul(h - 8).add(y + 4).div(HIGH))) as N).level(0).rgb;
}

/** Stands in for the scene's environment on a front with panes in it. `at`: the pane, which way its wall looks, and its height over the street. */
class CityNode extends THREE.TempNode {
  constructor(private readonly at: () => { p: N; n: N; above: N }, private readonly sun: N) { super('vec3'); }
  static get type(): string { return 'CityNode'; }
  setup(builder: N): N {
    const env = builder.environmentNode;
    if (!env) return vec3(0.3);
    const dir = builder.context.getUV(this, builder), rough = builder.context.getTextureLevel(this);
    if (rough.isConstNode || rough.node?.isConstNode) return pmremTexture(env.value, dir, rough);
    // (in a function of its own: what is said after a light is handed over would be worked out after it is used, and count for nothing)
    return (Fn as N)(() => {
      const { p, n, above } = this.at(), d = vec3(dir).normalize().toVar(), to = vec3(d).toVar(), sky = float(0).toVar(), dull = float(0).toVar(), share = cityShare(p).mul(oneMinus(smoothstep(0.35, 0.6, rough))).toVar();
      If(share.greaterThan(0.01), () => {
        const c = city(p, n, above, d);
        dull.assign(oneMinus(c.trust).mul(oneMinus(c.sky)));
        sky.assign(max(c.sky, oneMinus(c.trust)));
        to.assign(c.to);
      });
      const all = vec3(pmremTexture(env.value, to, rough)).toVar();
      // (too far up the street to have what stands across from it in the picture, a pane has the sky, and makes up the houses itself: not the boards round the eye)
      const open = max(share.mul(sky), on.mul(oneMinus(smoothstep(0.35, 0.6, rough))).sub(share).max(0)).toVar();
      If(open.greaterThan(0.01), () => {
        const free = openSky(env.value, d).toVar();
        // (houses do stand across from this pane, only the picture saw them too much aslant: the pane makes them up, and they want an even light. In the sky's own, clouds
        // lay across them in long gray and pink stripes, at the height of the shop's goods)
        If(dull.greaterThan(0.01), () => { free.assign(mix(free, pmremTexture(env.value, normalize(n.add(vec3(0, 0.8, 0))), float(0.55)), dull)); });
        all.assign(mix(all, free, open));
      });
      // high over the street the towers themselves, wherever they stand
      const town = townShare(above, cityShare(p)).mul(oneMinus(smoothstep(0.25, 0.45, rough))).toVar();
      If(town.greaterThan(0.01), () => {
        const heaven = (w: N): N => mix(pmremTexture(env.value, w, float(0)), openSky(env.value, w), on), seen = acrossTown(p, n, above, d, heaven, this.sun).toVar();
        all.assign(mix(all, mix(heaven(d), seen.rgb, seen.w), town));
      });
      return all;
    })();
  }
}
export const cityLight = (at: () => { p: N; n: N; above: N }, sun: N): N => nodeObject(new CityNode(at, sun));

export class Probe {
  /** what the scene has for its environment, from first to last: a new one would have every material built again */
  readonly sheet = new THREE.RenderTarget(WIDE, HIGH, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, colorSpace: THREE.LinearSRGBColorSpace });
  private readonly round: THREE.RenderTarget;
  private readonly camera = new THREE.PerspectiveCamera((Math.atan(EDGE) * 360) / Math.PI, 1, 0.3, 30000);
  private readonly pmrem: THREE.PMREMGenerator;
  private readonly over = new THREE.Scene();
  private readonly cap = uniform(1) as N;
  private readonly much = uniform(0) as N;
  private readonly fade = uniform(1) as N;
  private city: THREE.RenderTarget | null = null;
  private paint: THREE.QuadMesh | null = null;
  private next = 0;
  private when = -1e9;
  private readonly was = new THREE.Vector3(1e9, 0, 0);
  private stale = true;
  /** how wide the eye was open for the picture */
  private open = 0;
  private wide = 1;
  private settling = 0;
  private frame = 0;

  constructor(private readonly renderer: THREE.WebGPURenderer, private readonly sky: () => THREE.Texture, private readonly mild: N) {
    this.round = new THREE.RenderTarget(FINE * 3, FINE * 2, { type: THREE.HalfFloatType, samples: 0, depthBuffer: true });
    // (the same kinds of target as the water's mirror draws on, so that no material has to be made ready twice)
    (this.round.depthTexture = new THREE.DepthTexture(1, 1)).type = renderer.reversedDepthBuffer ? THREE.FloatType : THREE.UnsignedIntType;
    const t = this.sheet.texture as THREE.Texture & { isPMREMTexture: boolean };
    t.mapping = THREE.CubeUVReflectionMapping; t.isPMREMTexture = true; t.name = 'street';
    this.pmrem = new THREE.PMREMGenerator(renderer as never);
  }

  /** Is there a picture of the street yet? */
  get taken(): boolean { return this.much.value > 0; }

  /** The sky has changed. */
  bake(): void {
    this.stale = true;
    this.lay(1);
  }

  /** Something was left out of the last picture, for its shaders were still being made (side-by-side.ts): once more, or glass mirrors the sky where houses stand. */
  again(): void { this.stale = true; }

  /** Boards and lamps are as strong as the eye is shut, and after a leap from noon to dusk the old picture would glow like a furnace: true when it has to be
   *  taken again for that, once whatever shines has been told. */
  leapt(exposure: number): boolean {
    if (!this.open || Math.abs(Math.log2(exposure / this.open)) < 0.35) return false;
    this.stale = true; this.next = 0; this.open = exposure;
    // and what is drawn for the new one must not mirror the old one
    this.much.value = on.value = 0; this.settling = 0; this.lay(1);
    return true;
  }

  /** How many squares to draw now: all for a picture to keep, one in some frames for whoever walks. `high`: the eye over the street; null where there are no houses. */
  due(eye: THREE.Vector3, high: number | null, still: boolean, wait: boolean, eased = 1): number {
    this.frame++;
    // (boards are held back by how wide the eye was open: once it has got used to a shaded street they would burn in every pane)
    if (!this.next && Math.abs(Math.log2(eased / this.wide)) > 0.5) this.stale = true;
    if (high === null || high > LOW) {
      if (this.much.value) { this.much.value = 0; on.value = 0; this.next = 0; this.was.x = 1e9; this.lay(1); }
      return 0;
    }
    if (this.settling > 0 && !this.next) { this.settling--; this.lay(this.settling ? 0.3 : 1); on.value = this.settling ? on.value + (1 - on.value) * 0.3 : 1; }
    const now = performance.now(), moved = this.was.distanceTo(eye);
    // (with water in sight, which is drawn from below as well, it takes its time; it once never came, and every shop by a canal mirrored open sky)
    const turn = +(this.frame % (wait ? 6 : 2) === 0);
    if (this.next) return still ? FACES.length - this.next : turn;
    if (still ? moved < 0.05 && !this.stale : moved < STEP && !this.stale && (wait || now - this.when < OLD)) return 0;
    if (moved > 60) return FACES.length;
    return still ? FACES.length : turn;
  }

  /** Draw the next `n` squares. `exposure` is the sky's, `eased` the eye's own on top of it. `look` makes the world ready for a camera; `way` is how the frame's own pass sees materials. */
  draw(scene: THREE.Scene, eye: THREE.Vector3, n: number, exposure: number, eased: number, dark: number, hide: THREE.Object3D[], look: ((c: THREE.PerspectiveCamera) => void) | null, way: unknown): void {
    const c = this.camera, t = this.round, r = this.renderer, old = r.getRenderTarget(), context = r.contextNode, auto = r.autoClear, bg = scene.background, clear = r.getClearColor(new THREE.Color() as never), alpha = r.getClearAlpha();
    const shown = hide.map((o) => o.visible), lights: { shadow: THREE.LightShadow; auto: boolean }[] = [];
    if (!this.next) { c.position.copy(eye); this.was.copy(eye); this.stale = false; this.open = exposure; this.wide = eased; this.cap.value = (0.6 + 2.4 * dark) / (exposure * eased); } // (a lit board is dimmer than a wall in the sun: by day no pane shows it glowing)
    c.coordinateSystem = r.coordinateSystem;
    (c as unknown as { _reversedDepth: boolean })._reversedDepth = r.reversedDepthBuffer;
    c.updateProjectionMatrix();
    for (const o of hide) o.visible = false;
    scene.background = null;
    for (; n > 0; n--) {
      const f = this.next, [ahead, up] = FACES[f], x = (f % 3) * FINE, y = Math.floor(f / 3) * FINE;
      c.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(ahead, up), up, ahead.clone().negate()));
      c.updateMatrixWorld(true);
      look?.(c);
      lights.length = 0;
      scene.traverseVisible((o) => { const s = (o as THREE.DirectionalLight).shadow; if ((o as THREE.Light).isLight && s) { lights.push({ shadow: s, auto: s.autoUpdate }); s.autoUpdate = false; } });
      t.viewport.set(x, y, FINE, FINE); t.scissor.set(x, y, FINE, FINE); t.scissorTest = true;
      r.autoClear = false;
      if (way) r.contextNode = way as typeof context;
      r.setRenderTarget(t);
      r.setClearColor(0x000000, 0);
      if (f === 0) { t.scissorTest = false; r.clear(); t.scissorTest = true; } else r.clearDepth();
      alike(r, t, () => r.render(scene, c));
      r.setRenderTarget(old);
      r.contextNode = context;
      r.autoClear = auto;
      for (const l of lights) l.shadow.autoUpdate = l.auto;
      this.next = (f + 1) % FACES.length;
    }
    r.setClearColor(clear, alpha);
    scene.background = bg;
    hide.forEach((o, i) => { o.visible = shown[i]; });
    if (this.next) return;
    this.when = performance.now();
    this.blur();
    spot.value.copy(c.position);
    // for one who walks it comes in over a few frames, the first as well: the light on a whole street's paving once changed between two of them
    if (look) { this.settling = 0; this.much.value = on.value = 1; this.lay(1); } else { this.settling = 8; this.much.value = 1; }
  }

  /** The six squares over the sky, blurred for each roughness. */
  private blur(): void {
    if (!this.over.children.length) {
      const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
      m.colorNode = Fn(() => {
        const w = normalize(positionWorld.sub(cameraPosition)).toVar(), a = abs(w).toVar(), at = vec2(0).toVar(), cell = vec2(0).toVar(), deep = float(1).toVar();
        const side = (v: N): N => select(v.greaterThan(0), float(1), float(-1));
        If(a.x.greaterThanEqual(a.y).and(a.x.greaterThanEqual(a.z)), () => { const s = side(w.x); at.assign(vec2(w.z.mul(s), w.y)); deep.assign(a.x); cell.assign(vec2(select(s.greaterThan(0), float(0), float(1)), 0)); })
          .ElseIf(a.y.greaterThanEqual(a.z), () => { const s = side(w.y); at.assign(vec2(w.x.mul(s), w.z)); deep.assign(a.y); cell.assign(select(s.greaterThan(0), vec2(2, 0), vec2(0, 1))); })
          .Else(() => { const s = side(w.z); at.assign(vec2(w.x.mul(s).negate(), w.y)); deep.assign(a.z); cell.assign(vec2(select(s.greaterThan(0), float(1), float(2)), 1)); });
        const near = 0.75 / FINE, q = vec2(at.x.div(deep).div(EDGE).mul(0.5).add(0.5), float(0.5).sub(at.y.div(deep).div(EDGE).mul(0.5))).clamp(near, 1 - near);
        // four looks round the middle, each held down before they are mixed, or one lit board would spill over its edge
        const seen = vec4(0).toVar();
        for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
          const one = (texture(this.round.texture, cell.add(q.add(vec2(i, j).mul(0.9 / FINE)).clamp(near, 1 - near)).div(vec2(3, 2))) as N).level(0).toVar();
          seen.addAssign(vec4(one.rgb.mul(min(float(1), this.cap.div(max(max(one.r, max(one.g, one.b)), 1e-6)))), one.a).mul(0.25));
        }
        return vec4(seen.rgb.add(pmremTexture(this.sky(), w, float(0)).mul(oneMinus(seen.a.clamp(0, 1)))), 1);
      })();
      this.over.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 24), m));
    }
    this.city = this.pmrem.fromScene(this.over, 0, 0.1, 100, { renderTarget: this.city } as never) as unknown as THREE.RenderTarget;
  }

  /** Lay sky and street on the sheet: `k` of the new over what is there. */
  private lay(k: number): void {
    const r = this.renderer;
    if (!this.paint || (this.city && !this.paint.userData.city)) {
      const m = new THREE.MeshBasicNodeMaterial({ depthTest: false, depthWrite: false, transparent: true, toneMapped: false }), q = uv() as N, px = q.mul(vec2(WIDE, HIGH)), sky = this.sky();
      m.fragmentNode = Fn(() => {
        const open = (texture(sky, q) as N).level(0).rgb.toVar(), out = vec3(open).toVar(), nth = floor(px.x.div(48));
        if (this.city) {
          // the last tiles, the dullest, are what falls on a surface from all round: the sky's alone
          const share = mix(float(1), select(nth.greaterThan(5.5), float(0), select(nth.greaterThan(4.5), float(0.5), float(1))), step(HIGH - 64, px.y));
          out.assign(mix(open, (texture(this.city.texture, q) as N).level(0).rgb, share.mul(this.much)));
        }
        out.mulAssign(mix(vec3(1), this.mild, step(HIGH - 64, px.y).mul(smoothstep(3.5, 5.5, nth))));
        const [x, y, w, h] = OPEN, l = px.sub(vec2(x + 4, y + 4)).div(vec2(w - 8, h - 8)), turn = l.x.sub(0.5).mul(Math.PI * 2), up = l.y.clamp(0, 1).mul(Math.PI / 2);
        const free = step(x, px.x).mul(step(px.x, x + w)).mul(step(y, px.y)).mul(step(px.y, y + h));
        out.assign(mix(out, pmremTexture(sky, vec3(turn.cos().mul(up.cos()), up.sin(), turn.sin().mul(up.cos())), float(0)), free));
        return vec4(out, this.fade);
      })();
      this.paint?.material && (this.paint.material as THREE.Material).dispose();
      this.paint = new THREE.QuadMesh(m);
      this.paint.userData.city = !!this.city;
    }
    const old = r.getRenderTarget(), auto = r.autoClear;
    this.fade.value = k;
    r.autoClear = false;
    r.setRenderTarget(this.sheet);
    this.paint.render(r as never);
    r.setRenderTarget(old);
    r.autoClear = auto;
  }
}
