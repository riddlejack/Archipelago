// The rock of a place as photographs show it (photocopy/strata.py): a picture whose rows keep their height, laid along every wall.
import * as THREE from 'three/webgpu';
import { atan, cos, dFdx, dFdy, dot, float, floor, fract, int, mix, mod, sin, texture, uniformArray, vec2, vec3 } from './nodes';
import type { Source } from './load';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
/** directions a wall can be read from, over half a turn (photocopy/strata.py has the same) */
const WAYS = 8;

export interface StoneDoc {
  colour: string; relief: string;
  /** height of its first row, and the metres it covers up and along; it runs on beyond that, the other way up and from the beginning */
  top: number; high: number; wide: number;
  /** metres to a pixel (0.05 in worlds made before there were others) */
  px?: number;
  /** how far along each direction starts, and the colour of it all */
  slide: number[]; mean: [number, number, number];
}

const loaded = new WeakMap<StoneDoc, Promise<THREE.Texture[]>>();

/** Its colour and its relief: tilt along and up the wall, and how open it lies. Loaded once, whoever asks. */
export function loadStone(src: Source, S: StoneDoc): Promise<THREE.Texture[]> {
  let q = loaded.get(S);
  if (!q) {
    q = Promise.all([src.texture(S.colour, true), src.texture(S.relief, false)]).then((two) => {
      for (const t of two) { t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.MirroredRepeatWrapping; t.anisotropy = 16; t.needsUpdate = true; }
      return two;
    });
    loaded.set(S, q);
  }
  return q;
}

/** The photographed face at a point `p` of a wall that looks towards `way` (x, z), read along whichever two of eight directions run nearest to
 *  the wall: its colour beside the whole's, how it tilts, and how open it lies. */
export function readStone(S: StoneDoc, seen: THREE.Texture[], p: N, way: N): { col: N; tilt: N; open: N } {
  const slide = uniformArray(S.slide, 'float') as N;
  const f = fract(atan(way.y, way.x).div(Math.PI).add(1.5)).mul(WAYS).toVar(), k = floor(f), t = fract(f).sub(0.5).div(0.3).add(0.5).clamp(0, 1).toVar();
  const gx = dFdx(p).toVar(), gy = dFdy(p).toVar();
  const two = [0, 1].map((i) => {
    const m = mod(k.add(i), WAYS).toVar(), a = m.mul(Math.PI / WAYS), T = vec2(cos(a), sin(a)).toVar();
    const at = vec2(dot(p.xz, T).add(slide.element(int(m))).div(S.wide), float(S.top).sub(p.y).div(S.high)).toVar();
    const by = [gx, gy].map((q) => vec2(dot(q.xz, T).div(S.wide), q.y.negate().div(S.high)).toVar());
    const c = texture(seen[0], at).grad(by[0], by[1]).rgb, r = texture(seen[1], at).grad(by[0], by[1]).rgb.toVar();
    return { c, tilt: vec3(T.x, 0, T.y).mul(r.x.sub(0.502)).add(vec3(0, r.y.sub(0.502), 0)).mul(2), open: r.z };
  });
  return {
    col: mix(two[0].c, two[1].c, t).div(vec3(...S.mean)).toVar(),
    tilt: mix(two[0].tilt, two[1].tilt, t).toVar(),
    open: mix(two[0].open, two[1].open, t).toVar(),
  };
}
