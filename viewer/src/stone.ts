// The rock of a place as photographs show it (photocopy/strata.py): a picture whose rows keep their height, laid along every wall.
import * as THREE from 'three/webgpu';
import { If, abs, atan, cos, dFdx, dFdy, dot, float, floor, fract, int, length, max, min, mix, mod, oneMinus, sin, smoothstep, texture, uniformArray, vec2, vec3, vec4 } from './nodes';
import type { Source } from './load';
import { noiseTexture } from './noise';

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
  /** walls that were photographed, each in a picture of its own (photocopy/panels.py), all in one; `who` says which two show each point */
  walls?: WallsDoc;
  /** how far its beds stand out, centimetres over 128, coarsely: of the stone and then of each wall (hew.ts) */
  /** how rough its beds are beside each other, metre by metre of height: `of` from `foot` up in steps of `step` metres */
  rough?: { foot: number; step: number; of: number[] };
  ledges?: { bin: string; size: [number, number][]; /** metres to a pixel of it (0.25 in older worlds) */ px?: number };
}

export interface WallsDoc {
  colour: string; relief: string; who: string;
  /** pixels of it all */
  size: [number, number];
  /** which way a wall runs (x, z), how far along that it starts, metres to a pixel, and where in the picture it lies */
  each: { run: [number, number]; start: number; px: number; at: [number, number]; size: [number, number] }[];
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

/** The walls that have a picture of their own. */
export async function loadWalls(src: Source, D: WallsDoc): Promise<THREE.Texture[]> {
  const two = await Promise.all([src.texture(D.colour, true), src.texture(D.relief, false)]);
  for (const t of two) { t.anisotropy = 16; t.needsUpdate = true; }
  return two;
}

/** What a picture says of a point: its colour beside the whole's, how it tilts, how open it lies, the metres of its pixels, and how squarely it
 *  looks at a wall that faces `n` (1: straight on; 0: along it, so that one pixel is drawn out over all of it). */
interface Seen { col: N; tilt: N; open: N; px: N; square: N }

/** The finest that such a picture shows, metres, and how far it is to be believed: rock that leans back from it is drawn out long in it. */
export const sharp = (px: N, square: N): { px: N; on: N } => ({ px: px.div(max(square, 0.2)), on: smoothstep(0.35, 0.65, square) });

/** Walked up to, a picture taken from far off is a smear: its pixels lie spread over many of ours, and hold back the true stone at just the sizes an eye looks at. So the nearer, the
 *  less of it is believed: from here on only what is `BROAD` of its pixels wide, and all that is finer is the rock's own. But beds lie level and run on, so it is smeared along them
 *  alone: across them it stays as sharp as it was taken, or a stack of cream, orange and grey beds comes out one brown. */
export const BROAD = 10;
const broader = (px: N, foot: N): N => mix(float(BROAD), float(1), smoothstep(0.12, 0.7, foot.div(px))).toVar();
/** The finest that is left of it so, in its pixels: what the rock's own stone must not say again. (From some steps off, the beds it still tells apart are what one sees, and a crumple as
 *  large as they are would hide them.) */
const finest = (wide: N, px: N, foot: N): N => mix(wide, wide.sqrt(), smoothstep(0.08, 0.22, foot.div(px))).toVar();
/** Between its pixels a stain has no edge but a breath of an airbrush. On stone it stops at a crack, a flake, a rougher leaf: so it is read a little aside, here this way and there that, by
 *  a few of its own pixels. How far, in its pixels, along the wall and up it, at `x`, `y` metres. */
const RAGGED = 3.5;
const ragged = (x: N, y: N, px: N, wide: N, foot: N): N => {
  const n = (m: number, aside: number) => texture(noiseTexture(), vec2(x.div(m * 2.2), y.div(m)).add(aside)).level(0);
  const a = n(5.3, 0.31).b, b = n(1.7, 0.77).b, c = n(2.9, 0.13).b;
  return vec2(c.sub(0.5).mul(wide).mul(2), a.sub(0.5).add(b.sub(0.5).mul(0.7)).mul(2 * RAGGED)).mul(smoothstep(0.75, 0.3, foot.div(px)));
};
const footOf = (gx: N, gy: N): N => max(length(gx), length(gy)).max(1e-5).toVar();

/** How rough the bed at a point is beside the rest of the wall, 1 being usual; null where nothing was measured. */
export function roughness(S: StoneDoc): ((p: N) => N) | null {
  const R = S.rough;
  if (!R?.of.length) return null;
  const n = R.of.length, all = uniformArray(Array.from({ length: Math.ceil(n / 4) }, (_, i) => new THREE.Vector4(...[0, 1, 2, 3].map((k) => R.of[Math.min(i * 4 + k, n - 1)]) as [number, number, number, number])), 'vec4') as N;
  const get = (i: N): N => dot(all.element(i.div(4)), vec4(i.mod(4).equal(0), i.mod(4).equal(1), i.mod(4).equal(2), i.mod(4).equal(3)));
  return (p) => {
    const h = p.y.sub(R.foot).div(R.step).clamp(0, n - 1.001).toVar(), i = int(floor(h)).toVar();
    return mix(get(i), get(i.add(1)), smoothstep(0.2, 0.8, fract(h)));
  };
}

/** What `readStone` gives, for walls that were photographed: `who` is the two pictures that show a point (255: the stone of the place), `much` how much of the second. */
export function readWalls(S: StoneDoc, seen: THREE.Texture[], own: THREE.Texture[], p: N, way: N, who: N, much: N, n: N): Seen {
  const D = S.walls!, [w, h] = D.size;
  const runs = uniformArray(D.each.map((q) => new THREE.Vector4(q.run[0], q.run[1], q.start, q.px)), 'vec4') as N;
  const box = uniformArray(D.each.map((q) => new THREE.Vector4(q.at[0], q.at[1], q.size[0], q.size[1])), 'vec4') as N;
  const col = vec3(0).toVar(), tilt = vec3(0).toVar(), open = float(0).toVar(), px = float(0).toVar(), square = float(0).toVar();
  const gx = dFdx(p).toVar(), gy = dFdy(p).toVar(), up = float(S.top).sub(p.y).toVar(), foot = footOf(gx, gy);
  const add = (id: N, share: N) => {
    const i = int(id.add(0.5)), q = runs.element(i).toVar(), b = box.element(i).toVar();
    const wide = broader(q.w, foot), more = max(q.w.mul(wide).div(foot), 1).toVar(), run = dot(p.xz, q.xy).toVar(), aside = ragged(run, up, q.w, wide, foot).toVar();
    const x = run.sub(q.z).div(q.w).add(aside.x).clamp(0.5, b.z.sub(0.5));
    const r = mod(up.div(q.w).add(aside.y).abs(), b.w.mul(2)).toVar(), y = min(r, b.w.mul(2).sub(r)).clamp(0.5, b.w.sub(0.5));
    const at = vec2(b.x.add(x).div(w), b.y.add(y).div(h)).toVar();
    const by = [gx, gy].map((g) => vec2(dot(g.xz, q.xy).div(q.w.mul(w)).mul(more), g.y.negate().div(q.w.mul(h))).toVar());
    const c = texture(own[0], at).grad(by[0], by[1]).rgb, k = texture(own[1], at).grad(by[0], by[1]).rgb.toVar();
    col.addAssign(c.mul(share));
    tilt.addAssign(vec3(q.x, 0, q.y).mul(k.x.sub(0.502)).add(vec3(0, k.y.sub(0.502), 0)).mul(share.mul(2)));
    open.addAssign(k.z.mul(share));
    px.addAssign(q.w.mul(finest(wide, q.w, foot)).mul(share));
    square.addAssign(abs(n.z.mul(q.x).sub(n.x.mul(q.y))).mul(share));
  };
  const place = who.y.greaterThan(254).toVar(), one = who.x.lessThan(254).toVar(), t = much.clamp(0, 1).toVar();
  If(place, () => {
    const q = readStone(S, seen, p, way, n), share = one.select(t, float(1)).toVar();
    col.addAssign(q.col.mul(vec3(...S.mean)).mul(share));
    tilt.addAssign(q.tilt.mul(share));
    open.addAssign(q.open.mul(share));
    px.addAssign(q.px.mul(share));
    square.addAssign(q.square.mul(share));
  }).Else(() => { add(who.y, t); });
  If(one, () => { add(who.x, oneMinus(t)); });
  return { col: col.div(vec3(...S.mean)).toVar(), tilt, open, px, square };
}

/** The photographed face at a point `p` of a wall that looks towards `way` (x, z), read along whichever two of eight directions run nearest to
 *  the wall: its colour beside the whole's, how it tilts, and how open it lies. `along`: how `p` changes from pixel to pixel, for whoever asks inside an `If`, where the card can't tell. */
export function readStone(S: StoneDoc, seen: THREE.Texture[], p: N, way: N, n: N, along?: [N, N]): Seen {
  const slide = uniformArray(S.slide, 'float') as N;
  const f = fract(atan(way.y, way.x).div(Math.PI).add(1.5)).mul(WAYS).toVar(), k = floor(f), t = fract(f).sub(0.5).div(0.3).add(0.5).clamp(0, 1).toVar();
  const gx = along?.[0] ?? dFdx(p).toVar(), gy = along?.[1] ?? dFdy(p).toVar(), foot = footOf(gx, gy), wide = broader(float(S.px), foot), more = max(wide.mul(S.px).div(foot), 1).toVar();
  const two = [0, 1].map((i) => {
    const m = mod(k.add(i), WAYS).toVar(), a = m.mul(Math.PI / WAYS), T = vec2(cos(a), sin(a)).toVar();
    const at = vec2(dot(p.xz, T).add(slide.element(int(m))).div(S.wide), float(S.top).sub(p.y).div(S.high)).toVar();
    const by = [gx, gy].map((q) => vec2(dot(q.xz, T).div(S.wide).mul(more), q.y.negate().div(S.high)).toVar());
    const c = texture(seen[0], at).grad(by[0], by[1]).rgb, r = texture(seen[1], at).grad(by[0], by[1]).rgb.toVar();
    return { c, tilt: vec3(T.x, 0, T.y).mul(r.x.sub(0.502)).add(vec3(0, r.y.sub(0.502), 0)).mul(2), open: r.z };
  });
  return {
    col: mix(two[0].c, two[1].c, t).div(vec3(...S.mean)).toVar(),
    tilt: mix(two[0].tilt, two[1].tilt, t).toVar(),
    open: mix(two[0].open, two[1].open, t).toVar(),
    px: finest(wide, float(S.px), foot).mul(S.px),
    square: length(n.xz).toVar(),
  };
}
