// The sun's far shadow maps, kept from one frame to the next.
//
// The sun has four shadow maps (sun-maps.ts). In the two close by, trees sway and people walk, and they are drawn in every
// frame. In the two far ones nothing moves that one could see move, but for cars, people and beasts, and drawing them was
// half of all the shadow work. So all that stands still is drawn into a map of its own, a little wider than the view needs,
// and drawn again only when the view leaves it, when the sun has moved on, or when somebody says that what stands there has
// changed (`stale`). In a frame where somebody is about so far off (`lively`), that map is laid down as it was and only
// they are drawn over it. Where both are out of date but would still do, one is drawn in this frame and the other in the next.
//
// All four are layers of one texture, because ground shaders have no room to bind another. They used to lie side by side in one
// picture, and a chip that draws in tiles (Apple's, every phone's) fetches and puts back the whole picture for each pass that touches a
// part of it: seven passes, 1.8 gigabytes a frame, more than all the rest together. A pass now touches the layer it draws, and what is
// drawn whole is not fetched at all. Nor is the colour that three keeps beside the depth, which nobody looks at (`onlyDepth`).
import * as THREE from 'three/webgpu';
import { SunShadowNode } from 'three/addons/lights/SunShadowNode.js';
import { If, abs, cameraPosition, cross, dFdx, dFdy, dot, float, floor, int, ivec2, min, mix, normalWorld, normalize, oneMinus, positionGeometry, positionView, reference, renderGroup, select, shadowPositionWorld, smoothstep, sqrt, step, texture, textureLoad, uniform, varying, vec2, vec3, vec4 } from './nodes';
import type { Hollow } from './hollow';
import { onlyDepth } from './casters';
import { LIVE, MAPS, OVER, type SunMaps } from './sun-maps';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** Between the last of the twilight and the moon the light that these maps are for gives nothing. Then they are neither drawn nor asked
 *  (`?dusk=drawn`: they are). */
const DUSK = new URLSearchParams(globalThis.location?.search ?? '').get('dusk') !== 'drawn';
/** how much wider than needed, of the view's own share */
const ROOM = 0.14;
/** How far the sun may turn before each is out of date, radians: what stands a hundred metres high throws its shadow a pixel of the map off by
 *  then. Let the day pass in 24 minutes, and the sun has turned 0.002 in half a second (`?farturn=strict`: 0.0004 for both, and both at once). */
const STRICT = new URLSearchParams(globalThis.location?.search ?? '').get('farturn') === 'strict', TURN = STRICT ? [0.0004, 0.0004] : [0.003, 0.006];
/** and how far, before they will not do for another frame: somebody has moved the clock by hand */
const JUMP = STRICT ? 0 : 0.015;
/** how far the eye may go, of how far the map reaches (6 m for the third on foot, 19 m for the fourth, more from high up): what is drawn of trees, roofs and the like follows it */
const STEP = 0.027;

/**
 * The edge of a shadow, three squares of the map wide and the same for every pixel: four looks, each of which blends four squares, laid so that together
 * they weigh the squares as a smooth hill does (Castano, "Shadow Mapping Summary", 2013). Three's own five looks lie on a disk only a square wide, turned
 * from pixel to pixel; under a high sun each square is drawn out down a wall, and there its edge showed them one by one, like corrugated card.
 *
 * `slope` is how fast the surface itself comes nearer to the sun, across and down the map. Each look is asked at the depth the surface has over there:
 * asked at one depth for all, a wall that the sun grazes stood in its own light, and lost a third of it in ribs.
 */
const soft = ({ depthTexture, shadowCoord, shadow, depthLayer }: N, slope: N): N => {
  const size = vec2((reference as N)('mapSize', 'vec2', shadow).setGroup(renderGroup)).toVar(), at = shadowCoord.xy.mul(size).toVar(), middle = floor(at.add(0.5)).toVar(), s = at.add(0.5).sub(middle).toVar();
  const w = [float(3).sub(s.mul(2)).toVar(), s.mul(2).add(1).toVar()], o = [float(2).sub(s).div(w[0]).sub(1.5).toVar(), s.div(w[1]).add(0.5).toVar()];
  const look = (i: number, j: number): N => {
    const to = middle.add(vec2(o[i].x, o[j].y)).div(size).toVar();
    return (texture as N)(depthTexture, to).depth(depthLayer).compare(shadowCoord.z.add(dot(slope, to.sub(shadowCoord.xy)))).mul(w[i].x).mul(w[j].y);
  };
  return look(0, 0).add(look(1, 0)).add(look(0, 1)).add(look(1, 1)).div(16);
};

/** Which way a surface truly lies, whatever is painted on it: the round nose drawn on a curb with its back to the sun sees the sun, and light fell down its face in a comb. */
const facing = (at: N): N => { const g = normalize(cross(dFdx(at), dFdy(at)).add(vec3(0, 1e-12, 0))).toVar(); return g.mul(select(dot(g, (cameraPosition as N).sub(at)).lessThan(0), float(-1), float(1))); };

/** What the shadow of three's SunLight keeps to itself. */
interface Maps {
  _cameras: THREE.OrthographicCamera[]; _matrices: THREE.Matrix4[]; _frustums: THREE.Frustum[]; _viewports: THREE.Vector4[]; _cascadeData: THREE.Vector4[];
  _updateMatrix(c: THREE.Camera, m: THREE.Matrix4, f: THREE.Frustum, v: THREE.Vector4): void;
  updateMatrices(light: THREE.Light, view: THREE.Camera): void;
  getCamera(i: number): THREE.OrthographicCamera; getMatrix(i: number): THREE.Matrix4;
  mapSize: THREE.Vector2; lifts: SunMaps['lifts'];
}

/** One far map: where it lies, and what it holds. */
class Kept {
  stale = true;
  /** they were about in the last frame */
  were = false;
  /** frames it has been out of date while the other was drawn */
  waited = 0;
  /** has it been drawn at all */
  made = false;
  drawn = 0;
  /** radians the sun has gone since */
  turned = 0;
  readonly eye = new THREE.Vector3(1e9, 0, 0);
  private readonly at = { left: 0, right: 0, top: 0, bottom: 0, near: 0, far: 0, position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), size: 0 };
  private readonly middle = new THREE.Vector3();
  readonly to: THREE.RenderTarget;
  readonly sheet = new THREE.Scene();

  constructor(readonly i: number, size: number, reversed: boolean) {
    const d = new THREE.DepthTexture(size, size);
    d.minFilter = d.magFilter = THREE.NearestFilter;
    this.to = onlyDepth(new THREE.RenderTarget(size, size, { format: THREE.RedFormat, depthTexture: d }));
    const uv = varying((positionGeometry as N).xy.mul(vec2(0.5, -0.5)).add(0.5)).mul(size);
    this.sheet.add(sheet((textureLoad as N)(d, ivec2(int(uv.x), int(uv.y)), int(0)).r, reversed));
  }

  /** Does the kept map still cover what the view now needs? */
  holds(shadow: Maps, w: number): boolean {
    const k = this.at, c = shadow._cameras[this.i], r = c.right;
    this.turned = k.quaternion.angleTo(c.quaternion);
    if (k.size !== w || this.turned > Math.max(JUMP, TURN[this.i - LIVE])) return false;
    const d = this.middle.copy(c.position).sub(k.position).applyQuaternion(c.quaternion.clone().invert());
    // d.z is how much higher toward the sun the new one begins
    return Math.abs(d.x) + r <= k.right && Math.abs(d.y) + r <= k.top && d.z - c.near <= -k.near && d.z - c.far >= -k.far;
  }

  /** Take the map that the view needs, with some room about it. */
  widen(shadow: Maps, w: number): void {
    const k = this.at, c = shadow._cameras[this.i], r = c.right * (1 + ROOM), deep = c.right * ROOM;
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

  restore(shadow: Maps): void {
    const k = this.at, c = shadow._cameras[this.i];
    c.position.copy(k.position);
    c.quaternion.copy(k.quaternion);
    c.left = k.left; c.right = k.right; c.top = k.top; c.bottom = k.bottom; c.near = k.near; c.far = k.far;
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    shadow._updateMatrix(c, shadow._matrices[this.i], shadow._frustums[this.i], shadow._viewports[this.i]);
  }
}

export class KeptSunShadow extends (SunShadowNode as unknown as new (light: THREE.Light) => N) {
  static get type(): string { return 'KeptSunShadow'; }
  /** the far maps, the nearer one first; there once the first frame has been drawn */
  readonly kept: Kept[] = [];
  /** somebody moves in the third map, and in the fourth */
  readonly lively = [false, false];
  /** the maps of what hides the sky, drawn in the same way and on the same occasion */
  hollow: Hollow | null = null;
  /** called in every frame, once it is settled where the maps lie */
  settled: ((maps: SunMaps) => void) | null = null;
  /** where the sun stood in the last frame, and for how many it has not moved */
  private readonly sun = new THREE.Quaternion();
  private rested = 0;
  /** all four have been drawn at least once */
  private there = false;
  private readonly clear = new THREE.Scene();
  private readonly flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  /**
   * What stands far off has changed: draw it again. `step`: only in that trees were chosen anew for where the eye has gone,
   * every six metres at most. That is for the nearer of the two; in the other they are pictures, and it goes by its own step.
   */
  stale(step = false): void { for (const k of this.kept) if (!step || k.i === LIVE) k.stale = true; }
  /** What they hold is not to be used at all: both are drawn again in the next frame. */
  forget(): void { for (const k of this.kept) { k.made = false; k.stale = true; } }
  /** how many times they have been drawn, for checking */
  get drawn(): number[] { return this.kept.map((k) => k.drawn); }

  setupRenderTarget(shadow: Maps, builder: N): N {
    const w = shadow.mapSize.x, depthTexture = new THREE.DepthTexture(w, w, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, MAPS);
    depthTexture.name = 'the sun\'s maps';
    depthTexture.compareFunction = builder.renderer.reversedDepthBuffer ? THREE.GreaterEqualCompare : THREE.LessEqualCompare;
    const shadowMap = onlyDepth(builder.createRenderTarget(w, w, { format: THREE.RedFormat, depth: MAPS, useArrayDepthTexture: true }) as THREE.RenderTarget);
    shadowMap.depthTexture = depthTexture;
    return { shadowMap, depthTexture };
  }

  /** As three does it for its two maps, but that each is asked at its own distance off the surface (SunMaps.lifts). */
  _setupCascades(builder: N): N {
    builder.observer.hasNode = true;
    const { shadow, shadowMap } = this as unknown as { shadow: Maps; shadowMap: THREE.RenderTarget };
    const faced = !!builder.material.userData.faced, at = (shadowPositionWorld as N).toVar(), n = (faced ? facing(shadowPositionWorld) : (normalWorld as N)).toVar(), deep = (positionView as N).z.negate().toVar(), sun = float(1).toVar('shadowValue');
    // two ways along the surface, and how much of its slope to believe: edge on to the sun it has no end
    const t = normalize(cross(n, mix(vec3(0, 1, 0), vec3(1, 0, 0), step(0.9, abs(n.y))))).toVar(), u = cross(n, t).toVar();
    const toward = dot(n, (uniform as N)(new THREE.Vector3(0, 1, 0)).setGroup(renderGroup).onRenderUpdate((_: N, self: N) => self.value.setFromMatrixColumn(shadow._cameras[0].matrixWorld, 2).normalize())).toVar(), c0 = abs(toward).max(1e-3).toVar();
    const trust = min(c0.mul(5).div(sqrt(oneMinus(c0.mul(c0)).max(1e-4))), 1).toVar();
    // from the back, so that each can blend with the one behind it
    const { light } = this as unknown as { light: THREE.Light }, up = (uniform as N)(1).setGroup(renderGroup).onRenderUpdate(() => (light.intensity > 0 ? 1 : 0)), each = () => { for (let i = MAPS - 1; i >= 0; i--) {
      const m = (uniform as N)('mat4').setGroup(renderGroup).onRenderUpdate(() => shadow.getMatrix(i)), c = (uniform as N)('vec4').setGroup(renderGroup).onRenderUpdate(() => shadow._cascadeData[i]);
      const lift = (uniform as N)(0).setGroup(renderGroup).onRenderUpdate(() => shadow.lifts[i].value);
      If(deep.greaterThanEqual(c.x).and(deep.lessThan(c.y)), () => {
        const on = (p: N): N => (this as N).setupShadowCoord(builder, m.mul(vec4(p, 1))), p = at.add(n.mul(lift)).toVar(), shadowCoord = on(p).toVar();
        const a = on(p.add(t)).sub(shadowCoord).toVar(), b = on(p.add(u)).sub(shadowCoord).toVar(), det = a.x.mul(b.y).sub(a.y.mul(b.x)).toVar();
        const slope = vec2(a.z.mul(b.y).sub(b.z.mul(a.y)), b.z.mul(a.x).sub(a.z.mul(b.x))).div(select(abs(det).lessThan(1e-12), float(1e-12), det)).mul(trust).toVar();
        const one = (this as N).setupShadowFilter(builder, { filterFn: (of: N) => soft(of, slope), shadowTexture: shadowMap.texture, depthTexture: shadowMap.depthTexture, shadowCoord, shadow: (this as N)._filterShadow, depthLayer: int(i) });
        sun.assign(mix(one, sun, smoothstep(c.z, c.y, deep)));
      });
    } };
    if (DUSK) If(up.greaterThan(0), each); else each();
    if (faced) sun.mulAssign(smoothstep(0, 0.06, toward)); // (it lies in its own shade, which the maps tell only by whole squares)
    return mix(float(1), sun, (uniform as N)(1).setGroup(renderGroup).onRenderUpdate(() => (shadow as unknown as THREE.LightShadow).intensity));
  }

  renderShadow(frame: N): void {
    const { shadow, shadowMap, light, kept } = this as unknown as { shadow: Maps; shadowMap: THREE.RenderTarget; light: THREE.Light; kept: Kept[] }, { renderer, scene, camera } = frame;
    shadow.updateMatrices(light, camera);
    this.settled?.(shadow as unknown as SunMaps);
    const w = shadow.mapSize.width;
    if (!kept.length) {
      for (let i = LIVE; i < MAPS; i++) kept.push(new Kept(i, w, renderer.reversedDepthBuffer));
      this.clear.add(sheet(float(renderer.reversedDepthBuffer ? 0 : 1), renderer.reversedDepthBuffer));
    }
    const name = scene.name;
    if (DUSK && this.there && !(light.intensity > 0)) {
      this.forget(); // (when it comes up again they are drawn at once)
      scene.name = 'Sun';
      renderer.autoClear = false;
      this.hollow?.draw(renderer, scene, this.clear, this.flat, false);
      scene.name = name;
      return;
    }
    this.there = true;
    // (once the sun has stood still for a second or so, they are brought up to where it is)
    const far = shadow._cameras[LIVE].quaternion;
    if (this.sun.angleTo(far) > 1e-6) { this.sun.copy(far); this.rested = 0; } else this.rested++;
    const rests = this.rested > 80;
    // which of the far maps to draw again: whichever no longer covers the view, and of those merely out of date one a frame
    const again = kept.map((k) => !k.made || !k.holds(shadow, w));
    if (!again.includes(true)) {
      const old = kept.map((k, i) => (k.stale || k.turned > (rests ? 0.0004 : TURN[i]) || k.eye.distanceTo(camera.position) > STEP * shadow._cascadeData[k.i].y ? k.eye.distanceTo(camera.position) + (k.stale ? 1 : 0) + k.waited * 100 : -1)), most = Math.max(...old);
      if (most >= 0) { const one = old.indexOf(most); again[one] = true; kept.forEach((k, i) => { k.waited = i !== one && old[i] >= 0 ? k.waited + 1 : 0; }); }
    }
    shadowMap.setSize(w, w, MAPS);
    (this as N)._atlasSize.set(w, w);
    scene.name = 'Sun';
    /** `over`: what is there stays */
    const draw = (to: THREE.RenderTarget, i: number, over = false) => {
      const v = shadow._viewports[i];
      to.viewport.set(w * v.x, w * (1 - v.y - v.w), w * v.z, w * v.w);
      renderer.autoClear = !over;
      renderer.render(scene, shadow.getCamera(i));
    };
    const lay = (what: THREE.Scene) => {
      const how = renderer.getRenderObjectFunction();
      renderer.setRenderObjectFunction(null);
      renderer.autoClear = true;
      shadowMap.viewport.set(0, 0, w, w);
      renderer.render(what, this.flat);
      renderer.setRenderObjectFunction(how);
    };
    kept.forEach((k, j) => {
      const c = shadow.getCamera(k.i), all = c.layers.mask, lively = this.lively[j];
      if (again[j]) {
        k.widen(shadow, w);
        k.eye.copy(camera.position);
        k.stale = false;
        k.made = true;
        k.drawn++;
        renderer.setRenderTarget(k.to);
        draw(k.to, k.i);
      } else k.restore(shadow);
      renderer.setRenderTarget(shadowMap, k.i);
      if (again[j] || lively || k.were) lay(k.sheet);
      if (lively) {
        c.layers.mask = 0;
        for (const l of OVER[j]) c.layers.enable(l);
        draw(shadowMap, k.i, true);
        c.layers.mask = all;
      }
      k.were = lively;
    });
    for (let i = 0; i < LIVE; i++) {
      renderer.setRenderTarget(shadowMap, i);
      draw(shadowMap, i);
    }
    renderer.autoClear = false;
    // (what hides the sky can wait for a frame in which neither of the far maps was drawn)
    this.hollow?.draw(renderer, scene, this.clear, this.flat, again.includes(true) && !STRICT);
    scene.name = name;
  }

  dispose(): void {
    for (const k of this.kept) k.to.dispose();
    super.dispose();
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
