// WHAT THE PICTURE SHOWS AT A SPOT. A name may float only over a thing that can be seen, and what hides it may be anything: a rock that was cut
// after the ground was measured, a bush, a bus. The picture just drawn knows, for it keeps how far off everything in it is. So it is asked, for a
// few dozen spots at once and a few times a second: one row of pixels, one pixel a spot.
import * as THREE from 'three/webgpu';
import { Fn, float, max, screenCoordinate, texture, uniform, uniformArray, vec2, vec4 } from './nodes';
import { metres } from './photo';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
const MOST = 64;
/** the spot itself and four beside it, CSS pixels: what shows between leaves counts as seen */
const ROUND = [[0, 0], [0, -7], [0, 9], [-6, 2], [6, 2]];

export class InSight {
  private readonly to = new THREE.RenderTarget(MOST, 1, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  private readonly spots = Array.from({ length: MOST }, () => new THREE.Vector4());
  private readonly lens = uniform(new THREE.Vector3(0.1, 1000, 1));
  private readonly pixel = uniform(new THREE.Vector2());
  private readonly quad: THREE.QuadMesh;
  private state: unknown;
  private waits = false;
  /** it could not be asked: then nobody waits for it again */
  lost = false;

  private readonly depth: N;

  /** `scene`: the pass whose depth is asked. Its picture is taken as it lies there, and not by the pass's own node: whoever draws with that has the whole world drawn
   *  first, and outside of side-by-side.ts, which held the page for one to three seconds just as a place came into sight. */
  constructor(private readonly scene: { getTexture(name: string): THREE.Texture }) {
    const depth = (this.depth = texture(scene.getTexture('depth')) as N), spots = uniformArray(this.spots, 'vec4') as N;
    const m = new THREE.NodeMaterial();
    m.fragmentNode = Fn(() => {
      const at = spots.element(screenCoordinate.x.toInt()).toVar(), far = float(0).toVar();
      for (const [x, y] of ROUND) far.assign(max(far, metres(depth.sample(at.xy.add(vec2(x, y).mul(this.pixel))).r, (this.lens as N).x, (this.lens as N).y, (this.lens as N).z)));
      return vec4(far.max(1e-3).log2(), 0, 0, 1);
    })() as never;
    m.depthTest = m.depthWrite = false;
    m.blending = THREE.NoBlending;
    this.quad = new THREE.QuadMesh(m);
  }

  /** How far off, in metres along the look, the farthest thing is that was drawn at each of these spots of a window `w` by `h`; null if it is still at the last ones. */
  async ask(renderer: THREE.WebGPURenderer, camera: THREE.PerspectiveCamera, at: readonly { x: number; y: number }[], w: number, h: number): Promise<number[] | null> {
    if (this.waits || this.lost || !at.length) return null;
    this.waits = true;
    try {
      const n = Math.min(MOST, at.length);
      for (let i = 0; i < n; i++) this.spots[i].set(at[i].x / w, at[i].y / h, 0, 0);
      this.depth.value = this.scene.getTexture('depth');
      this.lens.value.set(camera.near, camera.far, renderer.reversedDepthBuffer ? 1 : 0);
      this.pixel.value.set(1 / w, 1 / h);
      this.state = THREE.RendererUtils.resetRendererState(renderer, this.state as never);
      renderer.setRenderTarget(this.to);
      this.quad.render(renderer);
      THREE.RendererUtils.restoreRendererState(renderer, this.state as never);
      const px = (await renderer.readRenderTargetPixelsAsync(this.to, 0, 0, MOST, 1)) as Uint16Array;
      return Array.from({ length: n }, (_, i) => 2 ** THREE.DataUtils.fromHalfFloat(px[i * 4]));
    } catch {
      this.lost = true;
      return null;
    } finally {
      this.waits = false;
    }
  }
}
