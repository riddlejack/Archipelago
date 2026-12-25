// WHAT THE PICTURE SHOWS AT A SPOT. A name may float only over a thing that can be seen, and what hides it may be anything: a rock that was cut
// after the ground was measured, a bush, a bus. The picture just drawn knows, for it keeps how far off everything in it is. So it is asked, for a
// few dozen spots at once and a few times a second: one row of pixels, one pixel a spot.
import * as THREE from 'three/webgpu';
import { Fn, float, screenCoordinate, step, texture, uniform, uniformArray, vec2, vec4 } from './nodes';
import { metres } from './photo';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
const MOST = 64;
/** The spot itself and what lies round it, CSS pixels: at the first five nothing may stand before the thing, and at any of them all it has to be the thing itself that was
 *  drawn. A name lies on top of what it names, so they reach farther down than up. */
const ROUND = [[0, 0], [0, -7], [0, 9], [-6, 2], [6, 2], [0, 16], [-5, 12], [5, 12]], BEFORE = 5;
/** The same round a spot lower down on the thing: a tower's top is thinner than a pixel, and the sky shows all round it. */
const BODY = [[0, 0], [-4, 0], [4, 0], [0, -6], [0, 6]];

/** A spot of the window, how far off the thing is that is asked for, in metres along the look, and between which two shares of that it counts as the thing itself. */
export interface Asked { x: number; y: number; z: number; from: number; to: number; /** a spot lower down on it */ low: readonly [number, number] }
/** `open`: at what share of the points round the spot nothing stands before it; `there`: at what share something is that is as far off as it; `far`: how far off the spot itself is, metres */
export interface Seen { open: number; there: number; far: number }

export class InSight {
  private readonly to = new THREE.RenderTarget(MOST, 1, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  private readonly spots = Array.from({ length: MOST }, () => new THREE.Vector4());
  private readonly spans = Array.from({ length: MOST }, () => new THREE.Vector4());
  private readonly lens = uniform(new THREE.Vector3(0.1, 1000, 1));
  private readonly pixel = uniform(new THREE.Vector2());
  private readonly quad: THREE.QuadMesh;
  private state: unknown;
  private waits = false;
  /** it could not be asked: then nobody waits for it again */
  lost = false;
  /** and why */
  why = '';

  private readonly depth: N;

  /** `scene`: the pass whose depth is asked. Its picture is taken as it lies there, and not by the pass's own node: whoever draws with that has the whole world drawn
   *  first, and outside of side-by-side.ts, which held the page for one to three seconds just as a place came into sight. */
  constructor(private readonly scene: { getTexture(name: string): THREE.Texture }) {
    const depth = (this.depth = texture(scene.getTexture('depth')) as N), spots = uniformArray(this.spots, 'vec4') as N, spans = uniformArray(this.spans, 'vec4') as N;
    const m = new THREE.NodeMaterial();
    m.fragmentNode = Fn(() => {
      const at = spots.element(screenCoordinate.x.toInt()).toVar(), span = spans.element(screenCoordinate.x.toInt()).toVar(), open = float(0).toVar(), there = float(0).toVar(), mid = float(0).toVar();
      ROUND.forEach(([x, y], i) => {
        const d = metres(depth.sample(at.xy.add(vec2(x, y).mul(this.pixel))).r, (this.lens as N).x, (this.lens as N).y, (this.lens as N).z).toVar(), past = step(span.x, d).toVar();
        if (!i) mid.assign(d);
        if (i < BEFORE) open.addAssign(past.div(BEFORE));
        there.addAssign(past.mul(step(d, span.y)).div(ROUND.length + BODY.length));
      });
      for (const [x, y] of BODY) {
        const d = metres(depth.sample(span.zw.add(vec2(x, y).mul(this.pixel))).r, (this.lens as N).x, (this.lens as N).y, (this.lens as N).z).toVar();
        there.addAssign(step(span.x, d).mul(step(d, span.y)).div(ROUND.length + BODY.length));
      }
      return vec4(open, there, mid.max(1e-3).log2(), 1);
    })() as never;
    m.depthTest = m.depthWrite = false;
    m.blending = THREE.NoBlending;
    this.quad = new THREE.QuadMesh(m);
  }

  /** What was drawn at each of these spots of a window `w` by `h`; null if it is still at the last ones. */
  async ask(renderer: THREE.WebGPURenderer, camera: THREE.PerspectiveCamera, at: readonly Asked[], w: number, h: number): Promise<Seen[] | null> {
    if (this.waits || this.lost || !at.length) return null;
    this.waits = true;
    try {
      const n = Math.min(MOST, at.length);
      for (let i = 0; i < n; i++) { const { x, y, z, from, to, low } = at[i]; this.spots[i].set(x / w, y / h, 0, 0); this.spans[i].set(z * from, z * to, low[0] / w, low[1] / h); }
      this.depth.value = this.scene.getTexture('depth');
      this.lens.value.set(camera.near, camera.far, renderer.reversedDepthBuffer ? 1 : 0);
      this.pixel.value.set(1 / w, 1 / h);
      this.state = THREE.RendererUtils.resetRendererState(renderer, this.state as never);
      renderer.setRenderTarget(this.to);
      this.quad.render(renderer);
      THREE.RendererUtils.restoreRendererState(renderer, this.state as never);
      const px = (await renderer.readRenderTargetPixelsAsync(this.to, 0, 0, MOST, 1)) as Uint16Array;
      const v = (i: number): number => THREE.DataUtils.fromHalfFloat(px[i]);
      return Array.from({ length: n }, (_, i) => ({ open: v(i * 4), there: v(i * 4 + 1), far: 2 ** v(i * 4 + 2) }));
    } catch (e) {
      this.why = String(e).slice(0, 200);
      this.lost = true;
      return null;
    } finally {
      this.waits = false;
    }
  }
}
