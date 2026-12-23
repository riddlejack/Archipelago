// The sun's far shadow map, kept from one frame to the next.
//
// three draws two maps of the sun's shadows in every frame: one of what is close by, and one of all the rest within 700 metres.
// Trees sway in the first. In the second nothing moves that one could see move, but for cars and people, and drawing it was
// half of all the shadow work. So all that stands still is drawn into a map of its own, a little wider than the view needs,
// and drawn again only when the view leaves it, when the sun has moved on, or when somebody says that what stands there has
// changed (`stale`). In a frame where somebody is about so far off (`lively`), that map is laid down as it was and only
// they are drawn over it.
//
// Both maps lie in one texture, because ground shaders have no room to bind another, and a part of a texture cannot be
// cleared by itself: a sheet laid over it at the greatest depth does it, and one with the depths of the kept map lays that down.
import * as THREE from 'three/webgpu';
import { SunShadowNode } from 'three/addons/lights/SunShadowNode.js';
import { float, int, ivec2, positionGeometry, screenCoordinate, textureLoad, vec4 } from './nodes';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** how much wider than needed, of the view's own share */
const ROOM = 0.14;
/** how far the sun may turn, radians: at 700 metres a third of a pixel of the map */
const TURN = 0.0004;

/** how far the eye may go: what is drawn of trees, roofs and the like follows it */
const STEP = 6;

/** the layer of those who move, so that the sun's far camera can draw them by themselves; whoever looks sees it too */
export const MOVERS = 12;

/** What the shadow of three's SunLight keeps to itself. */
interface Maps {
  _cameras: THREE.OrthographicCamera[]; _matrices: THREE.Matrix4[]; _frustums: THREE.Frustum[]; _viewports: THREE.Vector4[];
  _updateMatrix(c: THREE.Camera, m: THREE.Matrix4, f: THREE.Frustum, v: THREE.Vector4): void;
  updateMatrices(light: THREE.Light, view: THREE.Camera): void;
  getCamera(i: number): THREE.OrthographicCamera; getViewport(i: number): THREE.Vector4;
  mapSize: THREE.Vector2;
}

export class KeptSunShadow extends (SunShadowNode as unknown as new (light: THREE.Light) => N) {
  static get type(): string { return 'KeptSunShadow'; }
  /** what stands far off has changed: draw it again */
  stale = true;
  /** somebody moves so far off */
  lively = false;
  /** how many times it has been drawn, for checking */
  drawn = 0;
  private were = false;
  private readonly at = { left: 0, right: 0, top: 0, bottom: 0, near: 0, far: 0, position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), size: 0 };
  private readonly eye = new THREE.Vector3(1e9, 0, 0);
  private keep: THREE.RenderTarget | null = null;
  private readonly sheets = [new THREE.Scene(), new THREE.Scene()];
  private readonly flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly middle = new THREE.Vector3();

  renderShadow(frame: N): void {
    const { shadow, shadowMap, light } = this as unknown as { shadow: Maps; shadowMap: THREE.RenderTarget; light: THREE.Light }, { renderer, scene, camera } = frame;
    shadow.updateMatrices(light, camera);
    const w = shadow.mapSize.width, h = shadow.mapSize.height, [near, far] = [shadow.getCamera(0), shadow.getCamera(1)];
    const again = this.stale || this.eye.distanceTo(camera.position) > STEP || !this.holds(shadow, w);
    if (again) {
      this.widen(shadow, w);
      this.eye.copy(camera.position);
    } else this.restore(shadow);
    this.stale = false;
    const keep = (this.keep ??= this.room(w, h, renderer.reversedDepthBuffer));
    keep.setSize(w, h);
    shadowMap.setSize(w * 2, h);
    (this as N)._atlasSize.set(w * 2, h);
    const name = scene.name;
    scene.name = 'Sun';
    renderer.autoClear = false;
    const draw = (to: THREE.RenderTarget, x: number, i: number) => {
      const v = shadow.getViewport(i);
      to.viewport.set(x + w * (v.x - i), h - h * (v.y + v.w), w * v.z, h * v.w);
      renderer.render(scene, shadow.getCamera(i));
    };
    const lay = (x: number, k: number) => {
      const how = renderer.getRenderObjectFunction();
      renderer.setRenderObjectFunction(null);
      shadowMap.viewport.set(x, 0, w, h);
      renderer.render(this.sheets[k], this.flat);
      renderer.setRenderObjectFunction(how);
    };
    const all = far.layers.mask;
    if (again) {
      renderer.setRenderTarget(keep);
      renderer.clear();
      far.layers.disable(MOVERS);
      draw(keep, 0, 1);
      renderer.setRenderTarget(shadowMap);
      this.drawn++;
    }
    if (again || this.lively || this.were) lay(w, 1);
    if (this.lively) {
      far.layers.set(MOVERS);
      draw(shadowMap, w, 1);
    }
    far.layers.mask = all;
    this.were = this.lively;
    lay(0, 0);
    near.layers.enable(MOVERS);
    draw(shadowMap, 0, 0);
    scene.name = name;
  }

  private room(w: number, h: number, reversed: boolean): THREE.RenderTarget {
    const d = new THREE.DepthTexture(w, h), t = new THREE.RenderTarget(w, h, { format: THREE.RedFormat, depthTexture: d });
    d.minFilter = d.magFilter = THREE.NearestFilter;
    this.sheets[0].add(sheet(float(reversed ? 0 : 1), reversed));
    this.sheets[1].add(sheet((textureLoad as N)(d, ivec2(int(screenCoordinate.x).sub(w), int(screenCoordinate.y)), int(0)).r, reversed));
    return t;
  }

  dispose(): void {
    this.keep?.dispose();
    super.dispose();
  }

  /** Does the kept map still cover what the view now needs? */
  private holds(shadow: Maps, w: number): boolean {
    const k = this.at, c = shadow._cameras[1], r = c.right;
    if (k.size !== w || k.quaternion.angleTo(c.quaternion) > TURN) return false;
    const d = this.middle.copy(c.position).sub(k.position).applyQuaternion(c.quaternion.clone().invert());
    // d.z is how much higher toward the sun the new one begins
    return Math.abs(d.x) + r <= k.right && Math.abs(d.y) + r <= k.top && d.z - c.near <= -k.near && d.z - c.far >= -k.far;
  }

  /** Take the map that the view needs, with some room about it. */
  private widen(shadow: Maps, w: number): void {
    const k = this.at, c = shadow._cameras[1], r = c.right * (1 + ROOM), deep = c.right * ROOM;
    k.size = w;
    k.quaternion.copy(c.quaternion);
    // a grid of its own pixels, so that shadows do not crawl when it is drawn again
    const p = this.middle.copy(c.position).applyQuaternion(c.quaternion.clone().invert()), texel = (2 * r) / w;
    p.set(Math.round(p.x / texel) * texel, Math.round(p.y / texel) * texel, p.z + deep);
    k.position.copy(p.applyQuaternion(c.quaternion));
    k.left = k.bottom = -r;
    k.right = k.top = r;
    k.near = c.near;
    k.far = c.far + deep * 2;
    this.restore(shadow);
  }

  private restore(shadow: Maps): void {
    const k = this.at, c = shadow._cameras[1];
    c.position.copy(k.position);
    c.quaternion.copy(k.quaternion);
    c.left = k.left; c.right = k.right; c.top = k.top; c.bottom = k.bottom; c.near = k.near; c.far = k.far;
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    shadow._updateMatrix(c, shadow._matrices[1], shadow._frustums[1], shadow._viewports[1]);
  }
}

/** A sheet as wide as the map, as deep as `d` says. */
function sheet(d: N, reversed: boolean): THREE.Mesh {
  const m = new THREE.NodeMaterial();
  m.vertexNode = vec4((positionGeometry as N).xy, 0.5, 1);
  m.fragmentNode = vec4(float(0));
  m.depthNode = d;
  m.depthFunc = reversed ? THREE.NeverDepth : THREE.AlwaysDepth; // three turns every comparison round, this one too
  m.depthTest = m.depthWrite = true;
  m.side = THREE.DoubleSide;
  m.blending = THREE.NoBlending;
  const o = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m);
  o.frustumCulled = false;
  return o;
}
