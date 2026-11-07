// The goats' ledge on the north cliff below his tripod (Jack, November 7: "if I looked off to the left side, so facing
// the lighthouse ... this portion of the cliff that kind of jutted out below me to the left, pretty far down ... at
// least 20, 30, 40 feet off of the sheer part ... the rocks had like orange stuff on them. There was like thick,
// luscious grass. There were trees, a bunch of rocks ... two goats"; docs/ideation/2026-11-07-mallorca-goats-ledge.
// verbatim.md; his photograph mallorca-20250406-009, DSC_6232, 19:09, 65 mm, handheld).
//
// WHERE IT IS. His photograph's camera, solved against the 2024 survey's bare earth (the shelf's lip against the sea,
// photo against a ray-cast of the 0.5 m heights, within 0.15 degrees along the whole lip): the brink 20 m WNW of his
// tripod, looking NNW 66 degrees down. The ledge it shows is in the survey and in the island's own heights (the 0.5 m
// window, within 0.5 m): a band of the cliff 45 m along it and 8 to 14 m out from the face above, 97 to 124 m over the
// sea (60 m under his tripod), about 40 degrees at a metre's size, its lip at 100 to 109 m over the sheer drop. The
// outline below is the survey's (slope under 55 degrees at 1 m, 97 to 127 m, the band joined to the goats' place),
// in world metres (the lane's notes: Portfolio/builds/fleet-2026-11-07/mallorca-ledge-log.md).
//
// WHY THE ISLAND DREW IT AS CLIFF. ground.ts lays the cape's own ground only where the slope over about 8 m is gentle
// (round eight's `broadK`, which keeps the orthophoto's shade and bush crowns off the cliffs' ledges), and over 8 m this
// one is 54 degrees: it took rock.ts's bare cliff stone. The orthophoto was flown with the north cliff in shade (the
// ledge's tone there 0.018 against 0.15 to 0.3 for lit limestone), so the sheets hold nothing of its green either; and
// the survey's canopy sees its shrubs but not its grass. So this file gives it its own ground, laid by its own mask:
//  - the turf (ledgeSurface, read by ground.ts): his photograph's grass, dark and lit greens in clumps of a few
//    decimetres to two metres with dry stems and red earth between, the cape's limestone breaking through where the
//    ledge steepens past 50 degrees, at its lip and along its foot under the face, with orange lichen on the stone;
//  - its plants (ledgeTufts, ledgeCrowns, drawn by the cape's plant kit): the carritx grass's tussocks thick over the
//    turf, Helichrysum among them, lentisk and a few small Aleppo pines toward its north-east end where his
//    photograph's right side is dark with shrubs;
//  - its rocks (createLedgeRocks): bedded limestone blocks along the lip facing the sea and scattered over the turf,
//    pale where lit and orange with lichen on their tops (his 009: 211 194 180 lit, the lichen 216 144 74);
//  - the two goats (goats.ts), where his photograph has them.
// `?ledge=old`: none of it (the ledge as before November 7). `?goats=0`: the ledge without its goats.
import * as THREE from 'three/webgpu';
import { abs, float, mix, mx_noise_float, normalWorld, normalize, positionWorld, smoothstep, texture, vec2, vec3 } from 'three/tsl';
import type { PlantRecord } from '../kit/plants';
import type { IslandContext } from '../types';
import { noiseTaps } from './sand';

const _q = typeof location === 'undefined' ? new URLSearchParams() : new URLSearchParams(location.search);
/** the ledge as built from November 7 (false: `?ledge=old`, as before) */
export const LEDGE_ON = _q.get('ledge') !== 'old';

/** The survey's outline of the ledge, world metres (x, z), the sea side at the least z */
export const LEDGE_OUTLINE: [number, number][] = [
  [-160.58, -245.19], [-166.23, -249.45], [-172.6, -248.05], [-174.72, -248.76], [-176.48, -250.54], [-177.9, -249.83],
  [-180.38, -250.19], [-182.15, -248.43], [-183.56, -248.43], [-184.97, -249.85], [-186.04, -248.79], [-189.57, -249.51],
  [-192.4, -248.81], [-196.29, -252.0], [-197.0, -251.29], [-196.64, -250.23], [-198.42, -248.47], [-201.25, -249.18],
  [-204.08, -246.36], [-205.5, -246.36], [-208.32, -249.2], [-210.09, -248.14], [-215.39, -251.34], [-216.1, -250.63],
  [-211.86, -246.38], [-209.38, -248.14], [-207.27, -246.01], [-207.98, -244.6], [-207.27, -243.89], [-205.15, -243.88],
  [-201.97, -240.69], [-200.56, -240.69], [-197.03, -237.85], [-195.61, -239.26], [-192.78, -237.84], [-190.3, -240.31],
  [-181.81, -240.29], [-179.34, -239.23], [-176.15, -241.69], [-170.14, -239.2], [-166.6, -242.73], [-163.06, -242.72],
];
/** where the two goats stand in his photograph (world x, z), from the solved camera, and which way each faces (goats.ts:
 *  the goat faces world (cos heading, 0, sin heading); his frame's right is world (0.92, -0.40)): A grazing along the
 *  slope toward the frame's right (set 0.7 m upslope of the solve, off the brink of the drop), B walking toward the
 *  frame's left (its head at the left end in his photograph) */
export const LEDGE_GOATS: { x: number; z: number; heading: number }[] = [
  { x: -192.2, z: -249.9, heading: Math.atan2(-0.4, 0.92) },
  { x: -190.4, z: -248.4, heading: Math.atan2(0.4, -0.92) },
];
/** the mask's rectangle (world) and its cell */
const RECT = { x0: -222, x1: -154, z0: -258, z1: -232 };
const CELL = 0.25;

/** inside the outline (even-odd) */
function inside(x: number, z: number): boolean {
  let c = false;
  const P = LEDGE_OUTLINE;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [xi, zi] = P[i], [xj, zj] = P[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}

/** the lip's z (the outline's least z) and the foot's (its greatest) at each x of the mask's columns */
function edges(nx: number): { lip: Float32Array; foot: Float32Array } {
  const lip = new Float32Array(nx).fill(NaN), foot = new Float32Array(nx).fill(NaN);
  const P = LEDGE_OUTLINE;
  for (let i = 0; i < nx; i++) {
    const x = RECT.x0 + (i + 0.5) * CELL;
    for (let a = 0, b = P.length - 1; a < P.length; b = a++) {
      const [x1, z1] = P[a], [x2, z2] = P[b];
      if ((x1 <= x && x2 > x) || (x2 <= x && x1 > x)) {
        const z = z1 + ((x - x1) / (x2 - x1)) * (z2 - z1);
        if (!(z >= lip[i])) lip[i] = Number.isNaN(lip[i]) ? z : Math.min(lip[i], z);
        if (!(z <= foot[i])) foot[i] = Number.isNaN(foot[i]) ? z : Math.max(foot[i], z);
      }
    }
  }
  return { lip, foot };
}

let _mask: THREE.DataTexture | null = null;
/**
 * The ledge's mask over RECT, a quarter-metre a texel (RGBA8, row 0 at z0, column 0 at x0, linear, clamped):
 * R how far inside the outline (blurred over about 1.5 m), G nearness to the lip (1 on it, 0 by 3.5 m in), B nearness
 * to the foot under the face (1 on it, 0 by 2.5 m out), A the north-east end where the shrubs stand.
 */
export function ledgeMask(): THREE.DataTexture {
  if (_mask) return _mask;
  const nx = Math.round((RECT.x1 - RECT.x0) / CELL), nz = Math.round((RECT.z1 - RECT.z0) / CELL);
  const raw = new Float32Array(nx * nz);
  // (and the lip's own band out to the brink of the sheer drop, 3 m seaward of the outline: his 009 has it a jumble of
  // lichened blocks and plants, where the cliff stone drew a smooth pale bank)
  const { lip: lip0 } = edges(nx);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = RECT.x0 + (i + 0.5) * CELL, z = RECT.z0 + (j + 0.5) * CELL;
    raw[j * nx + i] = inside(x, z) || (!Number.isNaN(lip0[i]) && z < lip0[i] && z > lip0[i] - 3.2) ? 1 : 0;
  }
  // a box blur three times over (about 1.5 m) for a soft edge
  const tmp = new Float32Array(raw.length), R = 2;
  let a = raw, b = tmp;
  for (let pass = 0; pass < 3; pass++) {
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      let s = 0, n = 0;
      for (let d = -R; d <= R; d++) { const ii = i + d; if (ii >= 0 && ii < nx) { s += a[j * nx + ii]; n++; } }
      b[j * nx + i] = s / n;
    }
    [a, b] = [b, a];
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      let s = 0, n = 0;
      for (let d = -R; d <= R; d++) { const jj = j + d; if (jj >= 0 && jj < nz) { s += a[jj * nx + i]; n++; } }
      b[j * nx + i] = s / n;
    }
    [a, b] = [b, a];
  }
  const { lip, foot } = edges(nx);
  const px = new Uint8Array(nx * nz * 4);
  const sm = (e0: number, e1: number, v: number) => { const t = Math.min(1, Math.max(0, (v - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = (j * nx + i) * 4, z = RECT.z0 + (j + 0.5) * CELL, x = RECT.x0 + (i + 0.5) * CELL;
    px[k] = Math.round(a[j * nx + i] * 255);
    px[k + 1] = Number.isNaN(lip[i]) ? 0 : Math.round(255 * (1 - sm(0.8, 3.5, z - lip[i])));
    px[k + 2] = Number.isNaN(foot[i]) ? 0 : Math.round(255 * (1 - sm(0.3, 2.5, foot[i] - z)));
    px[k + 3] = Math.round(255 * sm(-188, -176, x));
  }
  const t = new THREE.DataTexture(px, nx, nz, THREE.RGBAFormat);
  t.colorSpace = THREE.NoColorSpace;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.needsUpdate = true;
  _mask = t;
  return t;
}

/** linear albedos from his photograph's ledge (009, sRGB as exposed: grass 64 81 57 median, 89 105 79 lit, 45 62 40
 *  in shade; the earth 141 111 78; the lit stone 211 194 180; the lichen 216 144 74), taken down to albedos the
 *  island's evening light gives back at about those values */
const GRASS = vec3(0.15, 0.2, 0.085), GRASS_DARK = vec3(0.07, 0.1, 0.045), GRASS_DRY = vec3(0.26, 0.24, 0.15);
const EARTH = vec3(0.27, 0.15, 0.08), STONE = vec3(0.66, 0.58, 0.48), LICHEN = vec3(0.7, 0.27, 0.05);

/**
 * The ledge's ground for ground.ts: its weight `k` (0 off the ledge), and its colour and roughness there. `macroNormal`
 * is the ground's normal (world); the stone shows where it steepens past about 50 degrees, along the lip and at the
 * foot of the face above.
 */
export function ledgeSurface(o: { noise: THREE.Texture; macroNormal: any }) {
  const p = positionWorld;
  const M = texture(ledgeMask(), vec2(p.x.sub(RECT.x0).div(RECT.x1 - RECT.x0), p.z.sub(RECT.z0).div(RECT.z1 - RECT.z0)));
  const noise = noiseTaps(o.noise);
  const n1 = noise.at(p.x.div(0.45), p.z.div(0.45), 0.13, 0.71);   // tussocks and stones, under half a metre
  const n2 = noise.at(p.x.div(1.9), p.z.div(1.9), 0.57, 0.29);     // clumps of a metre or two
  const n0 = noise.at(p.x.div(0.12), p.z.div(0.12), 0.91, 0.37);   // blades and grit
  const nb = mx_noise_float(p.mul(0.35)), nc = mx_noise_float(p.mul(3.3)), nd = mx_noise_float(p.mul(9.1));
  // its edge broken by the clumps, not a drawn line
  const k = smoothstep(0.2, 0.6, M.r.add(n2.x.mul(0.22)).add(n1.y.mul(0.12))).mul(smoothstep(0.42, 0.56, o.macroNormal.y));
  const up = o.macroNormal.y;
  // the stone: past about 50 degrees (up 0.64), at the lip (beds of rock facing the sea) and under the face
  const steep = smoothstep(0.7, 0.58, up);
  const stone = smoothstep(0.45, 0.72, steep.add(M.g.mul(0.8)).add(M.b.mul(0.55)).add(n2.y.mul(0.28)).add(n1.z.mul(0.2))
    .add(smoothstep(0.55, 0.75, n2.w.mul(0.6).add(n1.x.mul(0.4))).mul(0.5)));
  // the turf: greens in clumps, darker in their hearts and between, dry stems and red earth in the gaps
  const clump = smoothstep(-0.25, 0.45, n1.x.mul(0.6).add(n2.z.mul(0.5)));
  let turf: any = mix(GRASS_DARK, GRASS, clump);
  turf = mix(turf, GRASS_DRY, smoothstep(0.35, 0.75, n0.y.mul(0.5).add(n2.w.mul(0.4))).mul(0.45));
  turf = mix(turf, EARTH, smoothstep(0.42, 0.7, n1.w.mul(0.6).add(n2.x.mul(0.35)).sub(clump.mul(0.3))).mul(0.85));
  turf = turf.mul(float(1).add(n0.x.mul(0.18)));
  // the small stones in it everywhere (his 009: pale chips of a hand's size and less between the tussocks)
  const chips = smoothstep(0.52, 0.66, n0.z.mul(0.7).add(n1.w.mul(0.45)));
  turf = mix(turf, STONE.mul(float(0.8).add(n0.y.mul(0.15))), chips.mul(0.85));
  // the stone: pale limestone, greyer in its joints, orange lichen on what faces up and out
  // (solid noise: a map's noise would run down the steeper stone in streaks)
  const lichen = smoothstep(0.05, 0.4, nb.mul(0.5).add(nc.mul(0.45)).add(nd.mul(0.3))).mul(smoothstep(0.1, 0.7, up.add(0.25)));
  let rock: any = STONE.mul(float(0.72).add(nc.mul(0.12)).add(nd.mul(0.08)));
  rock = mix(rock, vec3(0.2, 0.19, 0.17), smoothstep(0.3, 0.65, nd.mul(0.6).add(nc.mul(0.5))).mul(0.4)); // grey weathering, grit
  rock = mix(rock, LICHEN, lichen.mul(0.8));
  const color = mix(turf, rock, stone);
  // a small lean of the normal by the clumps (the tussocks stand; the stone's joints are rock.ts's affair)
  const normal = normalize(o.macroNormal.add(vec3(n1.x.sub(n1.y), 0, n1.z.sub(n1.w)).mul(0.18).mul(float(1).sub(stone))));
  return { k, color, normal, roughness: mix(float(0.95), float(0.88), stone), stone, grass: k.mul(float(1).sub(stone)) };
}

/** a seeded generator */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/**
 * The ledge's grass and small plants for the cape's plant kit (records in the kit's frame: east = world x, north =
 * -world z): carritx tussocks thick over the turf (about one a square metre, half to one metre across), Helichrysum
 * among them, spiny cushions here and there; none on the lip's stone or within a metre of the outline.
 */
export function ledgeTufts(): PlantRecord[] {
  const r = rng(9006232);
  const out: PlantRecord[] = [];
  const { lip, foot } = edges(Math.round((RECT.x1 - RECT.x0) / CELL));
  const col = (x: number) => Math.min(lip.length - 1, Math.max(0, Math.floor((x - RECT.x0) / CELL)));
  for (let x = RECT.x0; x < RECT.x1; x += 0.55) {
    for (let z = RECT.z0; z < RECT.z1; z += 0.55) {
      const px = x + (r() - 0.5) * 0.55, pz = z + (r() - 0.5) * 0.55;
      if (!inside(px, pz)) continue;
      const c = col(px), dl = pz - lip[c], df = foot[c] - pz;
      if (!(dl > 1.0) || !(df > 0.7)) continue;
      const u = r();
      if (u < 0.08) continue;
      const species = u < 0.72 ? 'carritx' : u < 0.9 ? 'helichrysum' : 'spiny-cushion';
      const width = species === 'carritx' ? (r() < 0.3 ? 0.6 + r() * 0.45 : 0.28 + r() * 0.25) : species === 'helichrysum' ? 0.3 + r() * 0.25 : 0.3 + r() * 0.25;
      // (the kit's value jitter, -1 to 1, at its bright end: the ledge's grass is lit green in his 009, 64 81 57 to 89 105 79)
      out.push({ east: px, north: -pz, species, width, yaw: r() * Math.PI * 2, hue: (r() - 0.5) * 0.08, value: 0.55 + r() * 0.45 });
    }
  }
  return out;
}

/**
 * Shrubs and small trees on the ledge, as the survey's crowns are written (cape-trees.json: x, z in slab metres,
 * height, radius, kind 0 shrub / 1 tree, the crown's sRGB from above), for the cape's trees to grow with its own:
 * lentisk clumps toward the north-east end (his photograph's right, dark with shrubs) and three small Aleppo pines
 * along the foot of the face. `toSlab` takes world (x, z) to slab (xs, zs).
 */
export function ledgeCrowns(toSlab: (x: number, z: number) => [number, number]): number[][] {
  const at: [number, number, number, number, 0 | 1][] = [
    // shrubs (x, z, height, radius, kind)
    [-185.5, -244.0, 1.5, 1.6, 0], [-181.0, -242.6, 1.8, 1.9, 0], [-176.5, -244.2, 1.3, 1.4, 0], [-171.0, -242.0, 1.7, 1.8, 0],
    [-166.5, -244.6, 1.2, 1.3, 0], [-199.5, -243.4, 1.1, 1.2, 0], [-205.0, -245.5, 0.9, 1.0, 0],
    // small pines along the foot
    [-188.5, -240.9, 4.2, 1.7, 1], [-178.0, -240.6, 3.8, 1.5, 1], [-168.5, -241.9, 4.6, 1.9, 1],
  ];
  return at.map(([x, z, h, rad, kind]) => { const [xs, zs] = toSlab(x, z); return [xs, zs, h, rad, kind, 58, 70, 52]; });
}

/**
 * The ledge's rocks: bedded limestone blocks along its lip facing the sea and scattered over its turf, seated in the
 * ground (`heightAt`), pale where lit with orange lichen over their tops. One instanced mesh of a few shapes' worth
 * (each block a noisy, flattened box, turned and sized by its own numbers).
 */
export function createLedgeRocks(ctx: IslandContext): THREE.InstancedMesh {
  const r = rng(6232);
  // a few shapes of broken, bedded limestone: an icosphere flattened, cut by planes into flat facets (as the stone
  // splits along its beds and joints) and roughened; each block picks one and its own size and turn
  const shape = (seed: number) => {
    const g = new THREE.IcosahedronGeometry(0.5, 3);
    const rr = rng(seed);
    const cuts = Array.from({ length: 5 }, () => {
      const n = new THREE.Vector3(rr() - 0.5, (rr() - 0.5) * 0.6, rr() - 0.5).normalize();
      return { n, d: 0.2 + rr() * 0.12 };
    });
    cuts.push({ n: new THREE.Vector3(0, 1, 0), d: 0.13 + rr() * 0.06 }, { n: new THREE.Vector3(0, -1, 0), d: 0.25 });
    const a = g.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3();
    for (let i = 0; i < a.count; i++) {
      v.fromBufferAttribute(a, i);
      v.y *= 0.62;
      for (const c of cuts) { const k = v.dot(c.n) - c.d; if (k > 0) v.addScaledVector(c.n, -k); }
      const n = Math.sin(v.x * 17.1 + v.z * 9.3 + seed) * Math.sin(v.z * 13.7 - v.y * 11.9) * 0.025;
      v.multiplyScalar(1 + n);
      a.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    return g;
  };
  const geo = shape(11);
  geo.deleteAttribute('uv');
  const { lip } = edges(Math.round((RECT.x1 - RECT.x0) / CELL));
  type B = { x: number; z: number; w: number; h: number; d: number; yaw: number; sink: number };
  const blocks: B[] = [];
  // along the lip: blocks of half a metre to a metre and a quarter, facing the sea, in twos and threes
  for (let x = RECT.x0 + 4; x < RECT.x1 - 3; x += 0.35 + r() * 0.9) {
    const c = Math.min(lip.length - 1, Math.floor((x - RECT.x0) / CELL));
    if (Number.isNaN(lip[c])) continue;
    const z = lip[c] - 2.6 + r() * 3.6;
    if (LEDGE_GOATS.some((g) => Math.hypot(g.x - x, g.z - z) < 1.8)) continue;
    const w = 0.7 + r() * 1.1;
    blocks.push({ x, z, w, h: w * (0.5 + r() * 0.35), d: w * (0.6 + r() * 0.5), yaw: r() * Math.PI * 2, sink: 0.4 });
  }
  // over the turf: smaller stones, and a few bigger slabs breaking through
  for (let n = 0; n < 160; n++) {
    const x = RECT.x0 + r() * (RECT.x1 - RECT.x0), z = RECT.z0 + r() * (RECT.z1 - RECT.z0);
    if (!inside(x, z)) continue;
    // (none where a goat grazes)
    if (LEDGE_GOATS.some((g) => Math.hypot(g.x - x, g.z - z) < 1.8)) continue;
    const big = r() < 0.2, w = big ? 0.5 + r() * 0.6 : 0.12 + r() * 0.25;
    // (the big ones flat-lying slabs of the bed, the small ones chips)
    blocks.push({ x, z, w, h: w * (big ? 0.25 + r() * 0.2 : 0.4 + r() * 0.3), d: w * (0.6 + r() * 0.5), yaw: r() * Math.PI * 2, sink: big ? 0.35 : 0.3 });
  }
  const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.9, metalness: 0 });
  const p = positionWorld;
  const nb = mx_noise_float(p.mul(3.1)), nf = mx_noise_float(p.mul(11.0)), ng = mx_noise_float(p.mul(0.9)), nr = mx_noise_float(p.mul(23.0));
  // the limestone (his lit 211 194 180), greyer and darker in its pits, and the lichen in orange rosettes on what faces
  // up (and some down the sea side), with a little black lichen in streaks
  const base = STONE.mul(float(0.85).add(nf.mul(0.1)).add(ng.mul(0.08)));
  const lichenOn = smoothstep(0.0, 0.35, nb.mul(0.7).add(nf.mul(0.4)).add(nr.mul(0.2))).mul(smoothstep(-0.5, 0.4, normalWorld.y));
  const black = smoothstep(0.45, 0.7, abs(ng)).mul(0.25);
  mat.colorNode = mix(mix(base, LICHEN, lichenOn.mul(0.8)), vec3(0.06, 0.06, 0.055), black);
  const mesh = new THREE.InstancedMesh(geo, mat, blocks.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), t = new THREE.Vector3();
  const seat = () => {
    blocks.forEach((b, i) => {
      // seated on the slope: tilted to the ground under it (its fall over a metre), sunk into it
      const y0 = ctx.heightAt(b.x, b.z);
      const gx = (ctx.heightAt(b.x + 0.5, b.z) - ctx.heightAt(b.x - 0.5, b.z)), gz = (ctx.heightAt(b.x, b.z + 0.5) - ctx.heightAt(b.x, b.z - 0.5));
      e.set(Math.atan(gz) * 0.35, b.yaw, -Math.atan(gx) * 0.35, 'YXZ');
      q.setFromEuler(e);
      // (none on the sheer face past the lip: a block there would hang on nothing)
      const sheer = Math.hypot(gx, gz) > 3.2;
      sc.set(b.w, b.h, b.d).multiplyScalar(sheer ? 0 : 1);
      t.set(b.x, y0 + b.h * (0.5 - b.sink), b.z);
      m.compose(t, q, sc);
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  };
  seat();
  // the cape's half-metre window lands in heightAt once the camera comes near (def.ts, `relief`): seated again on it
  const probe = () => ctx.heightAt(-188, -245) + ctx.heightAt(-172, -243) + ctx.heightAt(-204, -246);
  let last = probe(), since = 0;
  const stop = ctx.onFrame((dt) => {
    since += dt;
    if (since < 0.5) return;
    since = 0;
    const now = probe();
    if (Math.abs(now - last) > 0.02) { last = now; seat(); ctx.shadows.invalidate(); }
  });
  ctx.onDispose(stop);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = 'goats ledge rocks';
  ctx.onDispose(() => { geo.dispose(); mat.dispose(); });
  return mesh;
}
