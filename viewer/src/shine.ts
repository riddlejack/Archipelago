// What polished steel shows (kit.py MIRROR): the city round it, drawn once from its own middle into six squares of one picture, and drawn
// again when the light has changed. A bent mirror shows all of the world at once and small, so one such look serves every spot on it.
//
// Seen from its middle a thing near by is not quite where it is seen from its skin. So a ray that leaves the skin is first followed to
// where it lands, on the ground or on the houses round about, and that spot is what is looked up: paving meets its mirror image.
import * as THREE from 'three/webgpu';
import { alike } from './alike';
import { MOVERS, NEARBY } from './sun-maps';
import { If, abs, dFdx, dFdy, dot, float, length, log2, max, min, renderGroup, select, sqrt, texture, uniform, vec2, vec3 } from './nodes';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** pixels to a side of each square */
const SIDE = 1024;
/** a little more than a right angle, so that nothing is missing where two squares meet */
const EDGE = 1.03;
/** looks to a pixel */
const TAPS = 6;
/** metres: about how far off the houses round it stand, and from how far away one sees what it mirrors */
const FAR = 110, SEEN = 450;
/** within how many metres people see each other go by in it, so that a square is drawn anew every so many frames */
const CLOSE = 45, ANEW = 45;
/** forward and up of each square; right is their product */
const FACES: [THREE.Vector3, THREE.Vector3][] = ([[1, 0, 0, 0, 1, 0], [-1, 0, 0, 0, 1, 0], [0, 1, 0, 0, 0, 1], [0, -1, 0, 0, 0, 1], [0, 0, 1, 0, 1, 0], [0, 0, -1, 0, 1, 0]] as const)
  .map(([a, b, c, d, e, f]) => [new THREE.Vector3(a, b, c), new THREE.Vector3(d, e, f)]);

/** 1 while the picture is being drawn, for the mirror to take itself out of it */
export const away: N = uniform(0).setGroup(renderGroup);

export class Shine {
  private readonly target = new THREE.RenderTarget(SIDE * 3, SIDE * 2, { type: THREE.HalfFloatType, samples: 0, depthBuffer: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  /** what the mirror reads: the picture, or nothing while that is being drawn. WebGPU throws away a whole pass that could read what it writes, even if the mirror has no size in it. */
  private readonly nothing = new THREE.DataTexture(new Uint16Array(4), 1, 1, THREE.RGBAFormat, THREE.HalfFloatType);
  private readonly seen = texture(this.target.texture) as N;
  /** it sees as far as the eye does (app.ts): the sky hangs just before the end of that */
  private readonly camera = new THREE.PerspectiveCamera((Math.atan(EDGE) * 360) / Math.PI, 1, 0.3, 160000);
  private readonly on = uniform(0) as N;
  private readonly mid = uniform(new THREE.Vector3()) as N;
  private readonly ground = uniform(0) as N;
  private readonly sun = new THREE.Vector3();
  private next = 0;
  /** squares still to be drawn for the light to be right */
  private owed = FACES.length;

  /** `box` is what the mirror fills */
  constructor(private readonly box: THREE.Box3) {
    this.nothing.needsUpdate = true;
    box.getCenter(this.mid.value);
    this.mid.value.y = box.min.y + (box.max.y - box.min.y) * 0.3;
    this.ground.value = box.min.y;
    this.camera.position.copy(this.mid.value);
    for (const l of [MOVERS, NEARBY]) this.camera.layers.enable(l);
  }

  /** How many squares to draw now: all at first, or for a picture to keep; later, as the day goes on, one in some frames. */
  due(eye: THREE.Vector3, sun: THREE.Vector3, frame: number, still: boolean): number {
    if (this.box.distanceToPoint(eye) > SEEN) return 0;
    if (this.sun.angleTo(sun) > 0.02) { this.sun.copy(sun); this.owed = FACES.length; }
    if (this.owed) return still || !this.on.value ? this.owed : +(frame % 8 === 0);
    return +(!still && frame % ANEW === 0 && this.box.distanceToPoint(eye) < CLOSE);
  }

  /** Have all of it drawn again. */
  stale(): void { this.owed = FACES.length; }

  /** Draw the next `n` squares. `look` makes the world ready for a camera; `way` is how the frame's own pass sees materials. */
  draw(renderer: THREE.WebGPURenderer, scene: THREE.Scene, n: number, look: (c: THREE.PerspectiveCamera) => void, way: unknown): void {
    const c = this.camera, t = this.target, r = renderer, old = r.getRenderTarget(), context = r.contextNode, auto = r.autoClear, lights: { shadow: THREE.LightShadow; auto: boolean }[] = [];
    // (the kind of target that the street's glass and the water's mirror draw on too, or every material is made ready a second time, for this one)
    if (!t.depthTexture) (t.depthTexture = new THREE.DepthTexture(1, 1)).type = r.reversedDepthBuffer ? THREE.FloatType : THREE.UnsignedIntType;
    c.coordinateSystem = r.coordinateSystem;
    (c as unknown as { _reversedDepth: boolean })._reversedDepth = r.reversedDepthBuffer;
    c.updateProjectionMatrix();
    away.value = 1;
    this.seen.value = this.nothing;
    for (; n > 0; n--) {
      const f = this.next, [ahead, up] = FACES[f], x = (f % 3) * SIDE, y = Math.floor(f / 3) * SIDE;
      c.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(ahead, up), up, ahead.clone().negate()));
      c.updateMatrixWorld(true);
      look(c);
      lights.length = 0;
      scene.traverseVisible((o) => { const s = (o as THREE.DirectionalLight).shadow; if ((o as THREE.Light).isLight && s) { lights.push({ shadow: s, auto: s.autoUpdate }); s.autoUpdate = false; } });
      t.viewport.set(x, y, SIDE, SIDE); t.scissor.set(x, y, SIDE, SIDE); t.scissorTest = true;
      r.autoClear = false;
      if (way) r.contextNode = way as typeof context;
      r.setRenderTarget(t);
      if (f === 0 && !this.on.value) { t.scissorTest = false; r.clear(); t.scissorTest = true; } else r.clearDepth();
      alike(r, t, () => r.render(scene, c));
      r.setRenderTarget(old);
      r.contextNode = context;
      r.autoClear = auto;
      for (const l of lights) l.shadow.autoUpdate = l.auto;
      this.next = (f + 1) % FACES.length;
      this.owed = Math.max(this.owed - 1, 0);
    }
    away.value = 0;
    this.seen.value = t.texture;
    if (!this.owed) this.on.value = 1;
  }

  /** What the skin at p shows of the way d, in the light of the picture; `none` before there is one. */
  read(p: N, d: N, none: N): N {
    const out = vec3(none).toVar(), q = p.sub(this.mid).toVar();
    If(this.on.greaterThan(0.5), () => {
      const b = dot(q, d).toVar(), ball = b.negate().add(sqrt(max(b.mul(b).sub(dot(q, q)).add(FAR * FAR), 0))), floor = select(d.y.lessThan(-1e-3), this.ground.sub(p.y).div(min(d.y, -1e-3)).max(0), float(1e6));
      const w = q.add(d.mul(min(ball, floor))).normalize().toVar(), wx = dFdx(w).toVar(), wy = dFdy(w).toVar(), side = (v: N): N => select(v.greaterThan(0), float(1), float(-1));
      const look = (w: N, wide: N): N => {
        const a = abs(w).toVar(), uv = vec2(0).toVar(), cell = vec2(0).toVar(), deep = float(1).toVar();
        If(a.x.greaterThanEqual(a.y).and(a.x.greaterThanEqual(a.z)), () => { const s = side(w.x); uv.assign(vec2(w.z.mul(s), w.y)); deep.assign(a.x); cell.assign(vec2(select(s.greaterThan(0), float(0), float(1)), 0)); })
          .ElseIf(a.y.greaterThanEqual(a.z), () => { const s = side(w.y); uv.assign(vec2(w.x.mul(s), w.z)); deep.assign(a.y); cell.assign(select(s.greaterThan(0), vec2(2, 0), vec2(0, 1))); })
          .Else(() => { const s = side(w.z); uv.assign(vec2(w.x.mul(s).negate(), w.y)); deep.assign(a.z); cell.assign(vec2(select(s.greaterThan(0), float(1), float(2)), 1)); });
        const near = 1.5 / SIDE, at = vec2(uv.x.div(deep).div(EDGE).mul(0.5).add(0.5), float(0.5).sub(uv.y.div(deep).div(EDGE).mul(0.5))).clamp(near, 1 - near);
        return this.seen.sample(cell.add(at).div(vec2(3, 2))).level(log2(max(wide.mul(SIDE / 2), 1)).min(4)).rgb;
      };
      // A bent mirror squeezes the world far more one way than the other. One soft look as wide as the longer way made a smear of the paving:
      // so several sharp ones, laid along it.
      const long = select(dot(wx, wx).greaterThan(dot(wy, wy)), wx, wy).toVar(), l = length(long).toVar(), other = min(length(wx), length(wy)), each = max(other, l.div(TAPS)).toVar();
      const sum = vec3(0).toVar();
      for (let i = 0; i < TAPS; i++) sum.addAssign(look(w.add(long.mul((i + 0.5) / TAPS - 0.5)).toVar(), each).min(20));
      out.assign(sum.div(TAPS));
    });
    return out;
  }
}
