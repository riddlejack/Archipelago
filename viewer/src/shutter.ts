// The shutter held open: every frame drawn while it is goes into one picture, as light went onto the film. Water turns to
// silk, clouds and people blur, and a lamp that goes by leaves its line.
import * as THREE from 'three/webgpu';
import { dot, max, mix, screenUV, smoothstep, texture, uniform, vec3, vec4 } from './nodes';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
/** A lamp is thousands of times brighter than what it lights, and the drawn one is not: its brightest moment stays, however short, and this many times over. */
const TRAIL = 3.5;

export class Shutter {
  /** 0 shut, as ever; 1 what has been gathered is shown */
  readonly open = { value: 0 };
  /** how much of passing lamps stays: none by day, when it would be sun on the waves */
  readonly night = uniform(0) as N;
  /** from how bright a thing counts as a lamp: what shows as white */
  readonly white = uniform(1) as N;
  private n = 0;
  private readonly part = uniform(1) as N;
  private readonly means = [this.target(), this.target()];
  private readonly peaks = [this.target(THREE.HalfFloatType), this.target(THREE.HalfFloatType)];
  private readonly mean = texture(this.means[0].texture) as N;
  private readonly peak = texture(this.peaks[0].texture) as N;
  /** what the film holds, as it is shown */
  private readonly film = this.target(THREE.HalfFloatType, THREE.LinearFilter);
  private readonly drawn: THREE.Texture;
  private readonly quads: THREE.QuadMesh[];
  private state: unknown;
  private readonly size = new THREE.Vector2();

  /**
   * `shown` is the node every later pass reads the drawn scene from. While the shutter is open it is handed the film in place of
   * the scene: a pass can hold sixteen pictures, and the one the photo is laid in has no room for the film beside them.
   */
  constructor(private readonly shown: N) {
    this.drawn = shown.value as THREE.Texture;
    const now = texture(this.drawn).sample(screenUV) as N, was = this.mean.sample(screenUV), top = this.peak.sample(screenUV);
    const lit = now.rgb.mul(smoothstep(this.white.mul(0.15), this.white.mul(0.6), max(now.r, max(now.g, now.b))));
    this.quads = [mix(was, vec4(now.rgb.min(4000), now.a), this.part), vec4(mix(max(top.rgb, lit.min(4000)), lit.min(4000), this.part.greaterThan(0.999).select(1, 0)), 1), this.held()].map((node) => {
      const m = new THREE.NodeMaterial();
      m.fragmentNode = node as never;
      m.depthTest = m.depthWrite = false;
      m.blending = THREE.NoBlending;
      return new THREE.QuadMesh(m);
    });
  }

  private target(type: THREE.TextureDataType = THREE.FloatType, filter: THREE.MagnificationTextureFilter = THREE.NearestFilter): THREE.RenderTarget {
    return new THREE.RenderTarget(4, 4, { type, depthBuffer: false, minFilter: filter, magFilter: filter });
  }

  /** What has been gathered of a pixel, and the lines the lamps left on it. */
  private held(): N {
    const mean = this.mean.sample(screenUV), line = max(this.peak.sample(screenUV).rgb.sub(mean.rgb), vec3(0)).mul(this.night).mul(TRAIL);
    // a line of light is as bright as film can hold, not as the lamp was
    return vec4(mean.rgb.add(line.div(dot(line, vec3(0.33)).div(this.white.mul(6)).add(1))), mean.a);
  }

  start(): void { this.n = 0; }
  shut(): void { this.open.value = 0; this.shown.value = this.drawn; }

  /** Take in the frame that was just drawn. */
  add(renderer: THREE.WebGPURenderer): void {
    renderer.getDrawingBufferSize(this.size);
    const im = this.drawn.image as { width?: number; height?: number }, w = im.width || this.size.x, h = im.height || this.size.y;
    this.part.value = 1 / ++this.n;
    this.state = THREE.RendererUtils.resetRendererState(renderer, this.state as never);
    ([[this.means, this.mean], [this.peaks, this.peak]] as const).forEach(([pair, read], i) => {
      const to = pair[this.n % 2];
      to.setSize(w, h);
      read.value = pair[(this.n + 1) % 2].texture;
      renderer.setRenderTarget(to);
      this.quads[i].render(renderer);
    });
    this.mean.value = this.means[this.n % 2].texture;
    this.peak.value = this.peaks[this.n % 2].texture;
    this.film.setSize(w, h);
    renderer.setRenderTarget(this.film);
    this.quads[2].render(renderer);
    THREE.RendererUtils.restoreRendererState(renderer, this.state as never);
    this.open.value = 1;
    this.shown.value = this.film.texture;
  }
}
