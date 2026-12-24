// The sun's four shadow maps: which stretch of the view each one holds.
//
// three's SunLight has two, and splits them half way between an even and a logarithmic share: seen to 700 metres the first map
// ended at 179 m, was 358 m wide, and gave a pixel of 17 cm, broader than a leg. People, chairs and posts threw smears.
// Here there are four, each some three times as deep as the one before: to 26, 75, 220 and 700 metres for somebody on
// foot, at 2.5, 7, 21 and 70 cm a pixel. From higher up nothing is so close, and the first ones reach out further.
//
// Only the two close by are drawn in every frame, and those hold a tenth of the ground that the first of the two used to; the two
// far ones are kept (kept-shadow.ts). So whoever draws many things at once asks `touches` which of the near maps a thing
// can throw a shadow into, and leaves the rest out. In the last map a person is a pixel, and is left out of it altogether.
import * as THREE from 'three/webgpu';
import { SunLightShadow } from 'three/addons/lights/SunLightShadow.js';

/** What three's own class keeps to itself. */
interface Inside {
  _cameras: THREE.OrthographicCamera[]; _matrices: THREE.Matrix4[]; _frustums: THREE.Frustum[]; _viewports: THREE.Vector4[]; _cascadeData: THREE.Vector4[]; _cascadeSplits: number[];
  _viewportCount: number; _frameExtents: THREE.Vector2; radius: number; mapSize: THREE.Vector2; camera: THREE.OrthographicCamera;
  _updateMatrix(c: THREE.Camera, m: THREE.Matrix4, f: THREE.Frustum, v: THREE.Vector4): void;
}

export const MAPS = 4;
/** how many of them are drawn in every frame */
export const LIVE = 2;

/** Layers that only the sun's cameras tell apart. What moves from place to place: whoever looks sees it too, the kept maps have it drawn over them. */
export const MOVERS = 12;
/** Small things that throw no shadow further off than the live maps reach: whoever looks sees them too. */
export const NEARBY = 13;
/** What only throws shadows, in place of something one sees: into the live maps, the kept ones, one map or the other; and those who move, into the third and into the last. */
export const FOR_LIVE = 14, FOR_KEPT = 15, FOR_FIRST = 16, FOR_SECOND = 17, FOR_THIRD = 18, MOVE_THIRD = 19, MOVE_LAST = 21;
/** What only the water's mirror sees (mirror.ts), in place of something finer. */
export const FOR_MIRROR = 20;
/** `?crowdshadow=all`: a crowd throws its shadows with the very shapes that are seen, into all four maps, as it did before. */
export const CROWD_WHOLE = new URLSearchParams(globalThis.location?.search ?? '').get('crowdshadow') === 'all';
/** what is drawn over the kept maps, when somebody is about */
export const OVER = [[MOVERS, MOVE_THIRD], [MOVERS, MOVE_LAST]];
/** what each camera sees besides the world itself */
const SEES = [[MOVERS, NEARBY, FOR_LIVE, FOR_FIRST], [MOVERS, NEARBY, FOR_LIVE, FOR_SECOND], [FOR_KEPT, FOR_THIRD], [FOR_KEPT]];

/** Set three's own two maps up as they were, for comparing. */
export function asOne(s: THREE.LightShadow): void {
  s.mapSize.set(2048, 2048);
  (s.camera as THREE.OrthographicCamera).near = 0.5;
  (s.camera as THREE.OrthographicCamera).far = 700;
  s.normalBias = 0.06;
  [[MOVERS, NEARBY, FOR_KEPT, FOR_FIRST], [MOVERS, FOR_KEPT, MOVE_THIRD]].forEach((l, i) => l.forEach((k) => (s as unknown as Inside)._cameras[i].layers.enable(k)));
}

/** what `stands` says of the last map */
const LAST = 1 << (MAPS - 1);
/** share of a map's depth that blends into the next */
const FADE = 0.1;
/** metres the first map reaches on foot, and the third */
const FIRST = 26, THIRD = 220;

export class SunMaps extends (SunLightShadow as unknown as new () => THREE.LightShadow<THREE.OrthographicCamera>) {
  /** how far over the ground the eye is */
  above = 1.7;
  /** counts up when the maps' reaches change, or the sun has moved on */
  shape = 0;
  /** how far off a surface each map is asked, metres: half a pixel of it. More, and a shadow stands away from the foot that throws it. */
  readonly lifts = Array.from({ length: MAPS }, () => ({ value: 0.06 }));
  /** how wide a pixel of each is, metres */
  readonly texels = new Array<number>(MAPS).fill(0);
  private high = 1;
  private readonly was = new THREE.Vector3();
  private readonly down = new THREE.Vector3(0, -1, 0);
  private readonly turn = new THREE.Matrix4();
  private readonly toLight = new THREE.Matrix4();
  private readonly near = Array.from({ length: 4 }, () => new THREE.Vector3());
  private readonly farther = Array.from({ length: 4 }, () => new THREE.Vector3());
  private readonly corner = Array.from({ length: 8 }, () => new THREE.Vector3());
  private readonly mid = Array.from({ length: MAPS }, () => new THREE.Vector3());
  private readonly wide = new Array<number>(MAPS).fill(0);
  private readonly eye = new THREE.Vector3();
  private readonly ahead = new THREE.Vector3(0, 0, -1);
  private readonly right = new THREE.Vector3(1, 0, 0);
  private readonly up = new THREE.Vector3(0, 1, 0);

  constructor(size: number) {
    super();
    const s = this as unknown as Inside;
    this.mapSize.set(size, size);
    this.camera.near = 0.5;
    this.camera.far = 700;
    s._viewportCount = MAPS;
    s._frameExtents.set(1, 1); // each has a layer to itself (kept-shadow.ts)
    while (s._cameras.length < MAPS) {
      s._cameras.push(new THREE.OrthographicCamera());
      s._matrices.push(new THREE.Matrix4());
      s._frustums.push(new THREE.Frustum());
      s._cascadeData.push(new THREE.Vector4());
    }
    while (s._viewports.length < MAPS) s._viewports.push(new THREE.Vector4());
    s._cameras.forEach((c, i) => SEES[i].forEach((l) => c.layers.enable(l)));
  }

  /** Where each map ends. */
  private ends(near: number, far: number): number[] {
    // in steps of a quarter, and not to and fro over the edge of one: a map that changes its size every frame crawls
    const h = Math.max(1, this.above / 12);
    if (h > this.high * 1.3 || h < this.high / 1.3) { this.high = 1.25 ** Math.round(Math.log(h) / Math.log(1.25)); this.shape++; }
    const a = Math.min(FIRST * this.high, 170), c = Math.max(THIRD, a * 2), e = [near, a, Math.sqrt(a * c), c, far];
    for (let i = 1; i < MAPS; i++) e[i] = Math.min(Math.max(e[i], e[i - 1] * 1.5), far * (1 - 0.1 * (MAPS - i)));
    return e;
  }

  /** Fit the maps to a view. As three does it for its two, but for where they end. */
  updateMatrices(light: THREE.Light, view?: THREE.Camera): void {
    if (!view) return;
    const s = this as unknown as Inside, V = view as THREE.PerspectiveCamera, size = this.mapSize.x, C = this.camera;
    const inset = Math.min(0.25, (Math.ceil(s.radius) + 1) / size), pixels = size * (1 - 2 * inset);
    for (let i = 0; i < MAPS; i++) s._viewports[i].set(inset, inset, 1 - 2 * inset, 1 - 2 * inset);
    const near = V.near, far = Math.max(near + 1e-6, Math.min(C.far, V.far)), ends = this.ends(near, far);
    ends.forEach((v, i) => { s._cascadeSplits[i] = v; });

    const down = this.corner[0].setFromMatrixPosition(light.matrixWorld).negate().normalize(), head = Math.abs(down.y) > 0.99 ? this.up.set(0, 0, 1) : this.up.set(0, 1, 0);
    this.eye.setFromMatrixPosition(V.matrixWorld);
    this.ahead.setFromMatrixColumn(V.matrixWorld, 2).negate();
    this.down.copy(down);
    if (this.was.distanceTo(down) > 0.02) { this.was.copy(down); this.shape++; }
    this.turn.lookAt(this.mid[0].set(0, 0, 0), down, head);
    this.right.setFromMatrixColumn(this.turn, 0);
    this.up.setFromMatrixColumn(this.turn, 1);
    this.toLight.copy(this.turn).transpose().multiply(V.matrixWorld);
    const front = (V as unknown as { reversedDepth: boolean }).reversedDepth ? 1 : V.coordinateSystem === THREE.WebGPUCoordinateSystem ? 0 : -1;
    let top = -Infinity;
    for (let i = 0; i < 4; i++) {
      const n = this.near[i].set(i < 2 ? 1 : -1, i === 0 || i === 3 ? 1 : -1, front).applyMatrix4(V.projectionMatrixInverse), f = this.farther[i];
      if (V.isPerspectiveCamera) f.copy(n).multiplyScalar(far / near); else f.set(n.x, n.y, -far);
      n.applyMatrix4(this.toLight);
      f.applyMatrix4(this.toLight);
      top = Math.max(top, n.z, f.z);
    }
    top += far; // what stands outside the view, toward the sun, still throws its shadow in

    for (let i = 0; i < MAPS; i++) {
      const from = i === 0 ? ends[0] : s._cascadeData[i - 1].z, to = ends[i + 1], c = this.mid[i].set(0, 0, 0);
      s._cascadeData[i].set(i === 0 ? -1e10 : from, to, to - FADE * (to - ends[i]), 0);
      for (let j = 0; j < 8; j++) c.add(this.corner[j].lerpVectors(this.near[j >> 1], this.farther[j >> 1], ((j & 1 ? to : from) - near) / (far - near)));
      c.multiplyScalar(1 / 8);
      let r = 0, low = Infinity;
      for (const q of this.corner) { r = Math.max(r, q.distanceTo(c)); low = Math.min(low, q.z); }
      r /= 1 - 1 / pixels;
      // on a grid of its own pixels, so that shadows do not crawl as the eye moves
      const texel = (2 * r) / pixels;
      c.x = Math.round(c.x / texel) * texel;
      c.y = Math.round(c.y / texel) * texel;
      c.z = top + C.near;
      this.wide[i] = r;
      this.texels[i] = texel;
      this.lifts[i].value = Math.min(0.06, texel * 0.5);
      const o = s._cameras[i];
      o.position.copy(c).applyMatrix4(this.turn);
      o.quaternion.setFromRotationMatrix(this.turn);
      o.left = o.bottom = -r;
      o.right = o.top = r;
      o.near = C.near;
      o.far = top - low + 2 * C.near;
      o.coordinateSystem = C.coordinateSystem;
      (o as unknown as { _reversedDepth: boolean })._reversedDepth = (C as unknown as { reversedDepth: boolean }).reversedDepth;
      o.updateProjectionMatrix();
      o.updateMatrixWorld();
      s._updateMatrix(o, s._matrices[i], s._frustums[i], s._viewports[i]);
    }
  }

  /** metres from the eye to where the first map ends */
  get first(): number { return (this as unknown as Inside)._cascadeSplits[1] ?? 0; }

  /**
   * Which of the first three maps something can throw a shadow into: 1 the first, 2 the second, 4 the third. A ball of r metres round x, y, z; `go`
   * and `turn` say how far the eye may move, and how far it may turn, before this is asked again.
   */
  touches(x: number, y: number, z: number, r: number, go = 0, turn = 0): number {
    const { right: a, up: b, mid, wide } = this, u = x * a.x + y * a.y + z * a.z, v = x * b.x + y * b.y + z * b.z, ends = (this as unknown as Inside)._cascadeSplits;
    let of = 0;
    for (let i = 0; i < MAPS - 1; i++) {
      const R = wide[i] + r + go + turn * ends[i + 1];
      if (Math.abs(u - mid[i].x) < R && Math.abs(v - mid[i].y) < R) of |= 1 << i;
    }
    return of;
  }

  /** The same for somebody who stands on the ground at x, y, z and is so tall, or for a squareful of them so `wide`: asked anew in every frame, and only of the stretch of the view their own short shadow lies in.
   *  And 8 for the last map, where that is needed at all: whoever is no more than a pixel there pays it no heed. */
  stands(x: number, y: number, z: number, tall: number, wide = 0): number {
    const { eye, ahead: f, down: d } = this, D = (this as unknown as Inside)._cascadeData, r = tall * 0.7 + wide;
    // from their middle to where the shadow of their head comes down, and half as far again where the ground falls away
    const from = (x - eye.x) * f.x + (y + tall / 2 - eye.y) * f.y + (z - eye.z) * f.z, long = (Math.min(60, tall / Math.max(0.03, -d.y)) * 1.5) * (d.x * f.x + d.y * f.y + d.z * f.z);
    const lo = Math.min(from, from + long) - r, hi = Math.max(from, from + long) + r;
    let of = this.touches(x, y + tall / 2, z, r);
    for (let i = 0; i < MAPS - 1; i++) if (hi < D[i].x || lo > D[i].y) of &= ~(1 << i);
    return hi < D[MAPS - 1].x ? of : of | LAST;
  }
}
