// Sand to sea: the rock at his tripod with depth (round six, November 23, 2026; the default since November 30; `?rock2=0`
// the rock as before). Jack's note #349 on the photography film (seven boxes drawn on his photograph mallorca-20250406-013): "look at all these
// piles of rock everywhere. Like there's just crumbled rock and then it's jagged rock on the right ... look at the depth
// of the rock on this cliff ... We need to add depth to these rocks horizontally".
//
// What it adds, from his boxes cast through his lens onto the measured ground, his own pixels saying where the rock
// lies and how it is lit (pipeline/island_sand_to_sea_rock2.py writes the files):
//  - the rock itself (box 7, the outcrop, and box 6, the cut face between the hairpins), shaped as Australia's cliff
//    was: a shell over the ground (cb/rock2-shell.bin), sampled every 8 px of his photograph and moved in at his
//    fissures and out at his ribs by his light and shade, drawn with the ground's material (one draw); the window under
//    it pushed back (cb/cape-heights-rock2.bin, fetched by def.ts in place of cape-heights.bin);
//  - the piles' fines (boxes 1 to 5's slopes): the same shell cut into tilted stones of about 0.4 m with dark gaps, in a draw of
//    their own (November 29: his slopes are stone to stone; at a stone's instance each they cost 1.5 ms)
//  - stones as the scree's caller's stones (scree-core.ts ScreeExtra, drawn with the field's own, no draw added,
//    cb/rock2.bin): the piles under the hairpins (boxes 1, 2, 3 and 5), broken limestone lying with the slope,
//    thinning over a feathered edge; the jagged blocks on the right (box 4); rubble only at the outcrop's and the cut
//    face's foot and edges;
//  - at night, more light off the stone (NIGHT below): his long exposure reads the rock's grey where ours went navy.
// Fetched only under the switch: without it nothing is fetched or made, and the island is today's.
import * as THREE from 'three/webgpu';
import { Fn, abs, attribute, cameraPosition, cross, dFdx, dFdy, dot, float, mix, normalWorld, normalWorldGeometry, normalize, positionWorld, pow, smoothstep, texture, transformNormalToView, uniform, vec3 } from 'three/tsl';
import type { IslandContext } from '../types';
import { CAPE_BOUNCE, CAPE_SKY, capeDaylight } from './cape-ground';
import type { ScreeExtra } from './scree-core';
import { createRock2Wall } from './rock2-wall';

const _q = typeof location === 'undefined' ? new URLSearchParams() : new URLSearchParams(location.search);
/** the rock at his tripod with depth (`?rock2=0`: as before) */
export const ROCK2_ON = _q.get('rock2') !== '0';

/** How much more the cape's stone reflects at night under the switch (linear, per channel; ?rock2night=r,g,b to try
 *  others): his long exposure's rock reads its grey texture where ours went flat navy (#349: "brighter"). It goes in as
 *  the sun goes (cape-ground.ts karstDay), on the stone only (the ground's stone mask, and the scree), so the day, the
 *  plants, the road, the sky and the sea are as they were. Measured in his seven boxes at the descent's night end:
 *  KARST.md, Round six, rock, R6.7. */
const NIGHT = ((v) => (v && v.split(',').length === 3 ? v.split(',').map(Number) : [1.26, 1.27, 1.04]))(_q.get('rock2night')) as [number, number, number];
const triple = (k: string, d: [number, number, number]) => ((v) => (v && v.split(',').length === 3 ? v.split(',').map(Number) : d))(_q.get(k)) as [number, number, number];
/** The shaped rock (the shell): its albedo (the karst faces' pale grey), and its gain by night, measured against his
 *  outcrop's lit faces (100 99 91 at their brightest fifth) (?rock2shelltone= ?rock2shellnight=r,g,b, ?rock2rel= its
 *  tiles' relief) */
const SHELL_TONE = triple('rock2shelltone', [0.4, 0.385, 0.36]);
const SHELL_EDGE = triple('rock2shelledge', [0.2, 0.18, 0.15]);
const SHELL_NIGHT = triple('rock2shellnight', [1.45, 1.46, 1.12]);
const SHELL_REL = Number(_q.get('rock2rel') ?? 0.95), SHELL_FLAT = Number(_q.get('rock2flat') ?? 0.7);
/** (lab, ?rock2gain=0: no gain in the ground's shader) */
export const ROCK2_GAIN = _q.get('rock2gain') !== '0';
/** the gains at the hour, worked out on the page's thread once a frame (a smoothstep and a mix a pixel in the ground's one
 *  large shader cost frame time over the whole ground): 1 by day, NIGHT by night, as karstDay() has it */
const _w = [0.2126, 0.7152, 0.0722];
/** (and only as the sky's light goes blue, descent-seam.ts's last turn of it, red over blue from 0.76 to 0.37: through the
 *  sunset the gains stood the shaped rock out pale and yellow) */
let fillColor: THREE.Color | null = null;
const blueShare = () => (fillColor ? Math.min(1, Math.max(0, (0.76 - fillColor.r / Math.max(1e-3, fillColor.b)) / 0.39)) : 1);
const sunGone = (): number => {
  const c = (capeDaylight as unknown as { value: { r?: number; g?: number; b?: number; x?: number; y?: number; z?: number } }).value;
  const l = (c.r ?? c.x ?? 0) * _w[0] + (c.g ?? c.y ?? 0) * _w[1] + (c.b ?? c.z ?? 0) * _w[2];
  const t = Math.min(1, Math.max(0, (l - 0.02) / 0.33));
  return 1 - t * t * (3 - 2 * t);
};
const nightShare = () => sunGone() * blueShare();
/** `sunset`: the gain while the sun has gone and the sky is not yet blue */
const now = (gain: [number, number, number], late = 1, sunset: [number, number, number] = [1, 1, 1]) => {
  const u = uniform(new THREE.Color(1, 1, 1));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (u as any).onFrameUpdate(() => { const g = sunGone(), k = nightShare() ** late, s = g * (1 - blueShare()); return u.value.setRGB(1 + (gain[0] - 1) * k + (sunset[0] - 1) * s, 1 + (gain[1] - 1) * k + (sunset[1] - 1) * s, 1 + (gain[2] - 1) * k + (sunset[2] - 1) * s); });
  return u;
};
export const rock2NowU = now(NIGHT);
/** the piles' stones by night: his are grey with the sky's teal on them (76 89 90 at their brightest fifth) */
export const rock2Stone = () => stoneU;
const stoneU = now([1.22, 1.2, 0.88]);
/** the parapets' gain by night: his walls are a warm grey */
export const rock2Wall = () => wallU;
const wallU = now([1.75, 1.35, 0.92]);
/** the retaining wall's by night (rock2-wall.ts): his is an even warm grey on the side turned to the west's last light (67 77
 *  75), a teal dark round the bend (34 52 56) */
const wallStoneU = now(triple('rock2wallnight', [2.45, 2.35, 1.62]), 1, [1.06, 1.0, 0.84]);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const rock2WallStone = (n: any): any => (wallStoneU as any).mul(duskOn(n));
/** (through the sunset its neutral grey read mauve in the sky's pink beside the tan ground) */
const rock2ShellU = now(SHELL_NIGHT, 1, [1.2, 1.04, 0.74]);
/** by night, the light left in the west, behind him to his left (the sun went at about 280 degrees): the faces turned to it
 *  hold it, the faces away fall dark, as his long exposure reads its rock (the night's own sky is even, so every face of
 *  a stone read alike): (share off the faces away, added on the faces to it), in and out as the sun goes, 1 by day
 *  (?rock2dusk=lo,hi) */
const DUSK = ((v) => (v && v.split(',').length === 2 ? v.split(',').map(Number) : [0.45, 1.5]))(_q.get('rock2dusk')) as [number, number];
const DUSK_DIR = new THREE.Vector3(-0.5, 0.5, -0.71).normalize();
const duskU = uniform(new THREE.Vector2(1, 1));
// eslint-disable-next-line @typescript-eslint/no-explicit-any
(duskU as any).onFrameUpdate(() => { const k = nightShare(); return duskU.value.set(1 + (DUSK[0] - 1) * k, 1 + (DUSK[1] - 1) * k); });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const duskT = (n: any): any => smoothstep(-0.25, 0.85, dot(n, vec3(DUSK_DIR.x, DUSK_DIR.y, DUSK_DIR.z)));
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const duskOn = (n: any): any => mix((duskU as any).x, (duskU as any).y, duskT(n));
/** (on the outcrop it is warm, once the sky's own light has gone blue: his lit faces 100 99 92, the rest of it 30 42 47) */
const duskWarmU = now([1.42, 1.1, 0.78], 2);
/** (the piles' fines and the jagged rock take the sky's teal at night, as his do) */
const pileU = now(triple('rock2pile', [1.06, 1.03, 0.88]));
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const duskWarm = (n: any, w: any): any => { const t = duskT(n); return mix((duskU as any).x, (duskU as any).y, t).mul(mix(pileU as any, mix(vec3(1), duskWarmU, t), smoothstep(0.5, 0.6, w))); };

/** the stone's night gain at a pixel: 1 by day, NIGHT by night where `stone` (0..1) is stone */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const rock2Night = (stone?: any): any => (stone === undefined ? rock2NowU : mix(vec3(1), rock2NowU, stone));

/** (under the switch) the photographed limestone's tile on a stone grows with the stone past STONE_TILE_M's 0.7 m: on
 *  a block of 1 to 3 m its jointed set repeated every 0.7 m read as stripes at the laptop's device pixels. The tile is
 *  this many of the stone's half-size where that is larger (?rock2tile=0: as the field's own) */
export const ROCK2_TILE = ROCK2_ON && _q.get('rock2tile') !== '0' ? Number(_q.get('rock2tile') ?? 1.5) : 0;

/** (lab, ?rock2acne=<m>) metres the stones read their shadow toward the sun, more where the sun grazes them: tried for
 *  the blocks' fine parallel lines in round six, which were not the near map's acne but their lichen (scree.ts); 0 */
export const ROCK2_ACNE = ROCK2_ON ? Number(_q.get('rock2acne') ?? 0) : 0;

/** cb/rock2.bin's records: 12 int16 a stone (rock2.json `record`) */
const REC = 12;

/** The stones, from the layout's folder (null where it has none: only cb, the cape alone, carries them). */
export async function fetchRock2(dir: string): Promise<ScreeExtra[] | null> {
  try {
    const read = async (f: string) => { const r = await fetch(`${dir}/${f}`); return r.ok ? new Int16Array(await r.arrayBuffer()) : null; };
    const base = await read('rock2.bin');
    if (!base) return null;
    const a = base;
    const out: ScreeExtra[] = [];
    const k = 1 / 1000;
    for (let o = 0; o + REC <= a.length; o += REC) {
      const tint = a[o + 9] * k;
      out.push({
        x: a[o] / 10, z: a[o + 1] / 10, r: a[o + 2] * k, h: a[o + 3] * k, d: a[o + 4] * k, yaw: a[o + 5] * k,
        lean: a[o + 6] * k, sink: a[o + 7] * k, minUp: a[o + 8] * k, tint: tint > 0 ? [tint, tint * 0.98, tint * 0.94] : null,
        lichen: a[o + 10] * k, cast: a[o + 11],
      });
    }
    return out;
  } catch {
    return null;
  }
}

/** The caller's stones with these after them; the list as given (the same array) where there are none. */
export function withRock2(extra: ScreeExtra[] | undefined, rock2: ScreeExtra[] | null): ScreeExtra[] | undefined {
  return rock2 && rock2.length ? (extra ?? []).concat(rock2) : extra;
}

/** The shaped rock's own stone: bare limestone, the karst tiles the ground's faces wear (karst-stone.webp, karst-tone.webp)
 *  at two sizes from three sides, in his pale neutral grey, under the cape's share of the sky and its bounce. The ground's
 *  one large material (sand, road, cover, ledge, beds) on these small triangles was most of the switch's frame time
 *  (November 29), and laid the cover sheet's grass on the rock. */
function shellMaterial(stone: THREE.Texture, tone: THREE.Texture, toSun: { value: THREE.Vector3 } & object): THREE.Material {
  /* eslint-disable @typescript-eslint/no-explicit-any */
  const p: any = positionWorld, N: any = normalize(normalWorldGeometry);
  const w0: any = pow(abs(N), vec3(5));
  const w: any = w0.div(w0.x.add(w0.y).add(w0.z));
  const read = (t: THREE.Texture, size: number, off: number) => ({
    x: texture(t, p.zy.div(size).add(off)) as any, y: texture(t, p.xz.div(size).add(off * 1.7)) as any, z: texture(t, p.xy.div(size).add(off * 2.3)) as any,
  });
  const slopeOf = (t: { x: any; y: any; z: any }, k: number): any => {
    const g = (q: any): any => q.xy.mul(2).sub(1).mul(k);
    const a = g(t.x), b = g(t.y), c = g(t.z);
    return vec3(0, a.y, a.x).mul(w.x).add(vec3(b.x, 0, b.y).mul(w.y)).add(vec3(c.x, c.y, 0).mul(w.z));
  };
  const toneOf = (t: { x: any; y: any; z: any }): any => t.x.x.mul(w.x).add(t.y.x.mul(w.y)).add(t.z.x.mul(w.z)).mul(2);
  const slope: any = slopeOf(read(stone, 2.4, 0), 0.75).add(slopeOf(read(stone, 11, 0.37), 0.7));
  const tv: any = toneOf(read(tone, 2.4, 0)).sub(1).mul(0.75).add(1).max(0.4);
  // (its facets: the triangle's own flat face against the softened one, SHELL_FLAT of it)
  const F0: any = normalize(cross(dFdx(p) as any, dFdy(p) as any));
  const F: any = F0.mul(dot(F0, cameraPosition.sub(p)).sign());
  const B: any = normalize(mix(N, F, SHELL_FLAT) as any);
  const n: any = normalize(B.sub(slope.sub(B.mul(dot(B, slope))).mul(SHELL_REL)));
  const shade: any = attribute('rock2Shade', 'float');
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0 });
  const albedo: any = mix(vec3(...SHELL_EDGE), vec3(...SHELL_TONE), smoothstep(0.08, 0.5, attribute('rock2W', 'float')) as any).mul(tv).mul(shade).min(vec3(0.9)).mul(rock2ShellU).mul(duskWarm(n, attribute('rock2W', 'float')));
  m.colorNode = albedo;
  m.normalNode = transformNormalToView(n);
  m.aoNode = float(CAPE_SKY).mul(shade.min(1));
  m.emissiveNode = albedo.mul(vec3(...CAPE_BOUNCE)).mul(capeDaylight);
  (m as any).receivedShadowNode = Fn(([shadow]: any[]) => shadow.mul(smoothstep(0.0, 0.1, dot(n, toSun as any))));
  return m;
  /* eslint-enable @typescript-eslint/no-explicit-any */
}

/** His outcrop (box 7) and the cut face between the hairpins (box 6) as the rock itself (rock2.json `shell`): a surface
 *  over what he sees of each, a vertex every 6 to 8 px of his photograph, moved along the ground's normal by his light and
 *  shade, darkened by its own sky occlusion (none of his picture's colour or light is laid on it), in its own limestone (shellMaterial), its edges under the ground; the window under it set back
 *  (cape-heights-rock2.bin, def.ts). One draw (and its shadow). Nothing without the switch. */
export async function createRock2Shell(
  ctx: IslandContext, dir: string, tiles: { stone: THREE.Texture; tone: THREE.Texture },
): Promise<THREE.Mesh | null> {
  const [doc, bin, wallTile] = await Promise.all([
    fetch(`${dir}/rock2.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    fetch(`${dir}/rock2-shell.bin`).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null),
    // (without its tile the wall still stands, plain)
    new THREE.TextureLoader().loadAsync(`${dir}/rock2-wall.webp`).catch(() => new THREE.DataTexture(new Uint8Array([127, 127, 128, 255]), 1, 1)),
  ]);
  const sh = doc?.shell as { vertices: number; triangles: number; fines_triangles?: number } | undefined;
  if (!sh || !bin || _q.get('rock2shell') === '0') return null;
  const n = sh.vertices;
  const pos = new Float32Array(bin, 0, n * 3);
  const shade8 = new Uint8Array(bin, n * 12, n);
  const w8 = new Uint8Array(bin, n * 13, n);
  const tOff = n * 14 + ((4 - ((n * 14) % 4)) % 4);
  const index = new Uint32Array(bin, tOff, sh.triangles * 3);
  const shade = new Float32Array(n);
  const weight = new Float32Array(n);
  for (let i = 0; i < n; i++) { shade[i] = shade8[i] / 200; weight[i] = w8[i] / 255; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('rock2Shade', new THREE.Float32BufferAttribute(shade, 1));
  g.setAttribute('rock2W', new THREE.Float32BufferAttribute(weight, 1));
  // (the piles' fines last, in a draw of their own that throws no shadow: stones of 0.4 m, and their triangles in the
  // shadow maps were frame time)
  const fines = (sh.fines_triangles ?? 0) * 3;
  g.setIndex(new THREE.BufferAttribute(index.slice(0, index.length - fines), 1));
  g.computeVertexNormals();
  const gf = new THREE.BufferGeometry();
  if (fines) {
    // (the fines' own vertices, taken out of the one set)
    const fi = index.slice(index.length - fines), lo = fi.reduce((a, b) => Math.min(a, b), Infinity), hi = fi.reduce((a, b) => Math.max(a, b), 0);
    for (let i = 0; i < fi.length; i++) fi[i] -= lo;
    gf.setAttribute('position', new THREE.BufferAttribute(pos.slice(lo * 3, (hi + 1) * 3), 3));
    gf.setAttribute('rock2Shade', new THREE.BufferAttribute(shade.slice(lo, hi + 1), 1));
    gf.setAttribute('rock2W', new THREE.BufferAttribute(weight.slice(lo, hi + 1), 1));
    gf.setIndex(new THREE.BufferAttribute(fi, 1));
    gf.computeVertexNormals();
    gf.computeBoundingSphere();
  }
  g.computeBoundingSphere();
  // (its shadow read toward the sun as the patches' is, def.ts grazebias: 8 cm, to 20 where the sun grazes it)
  fillColor = ctx.fill.color;
  const toSun = uniform(ctx.sunDirection.clone());
  const m = shellMaterial(tiles.stone, tiles.tone, toSun);
  ctx.onFrame(() => { toSun.value.copy(ctx.sunDirection); });
  (m as unknown as { receivedShadowPositionNode: unknown }).receivedShadowPositionNode =
    positionWorld.add(toSun.mul(smoothstep(0.3, 0.06, dot(normalWorld, toSun)).mul(0.12).add(0.08)));
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'rock2 shell';
  mesh.castShadow = _q.get('rock2cast') !== '0';
  mesh.receiveShadow = true;
  mesh.renderOrder = ctx.order.ground - (_q.get('rock2first') === '1' ? 1 : 0);
  ctx.onDispose(() => { g.dispose(); gf.dispose(); m.dispose(); });
  ctx.world.add(mesh);
  if (fines) {
    const f = new THREE.Mesh(gf, m);
    f.name = "rock2 piles' fines";
    f.receiveShadow = true;
    f.renderOrder = mesh.renderOrder;
    ctx.world.add(f);
  }
  // the retaining wall under the right bend (rock2-wall.ts), in place of the piles' stone over it (`?rock2wall=0`: not drawn)
  if (doc.wall && _q.get('rock2wall') !== '0') {
    createRock2Wall(ctx, doc.wall, wallTile, tiles.tone);
    ctx.shadows.invalidate();
    ctx.requestFrame();
  }
  (globalThis as unknown as { __rock2Shell?: unknown }).__rock2Shell = { vertices: n, triangles: sh.triangles };
  return mesh;
}
