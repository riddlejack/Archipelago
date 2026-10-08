// The bowl's ground and its forest. The ground is the laser survey's bare earth (with the drawn bed under the
// lake); the forest is a second surface standing on it, the survey's first return minus its bare earth, so every
// crown is where a tree is. The ground's colours are read from the stack photograph; the forest's are leaf colours
// measured on his photographs (light.ts, LEAF), and its sun side and shade come from the light.
import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, dot, float, max, mix, positionLocal, positionWorld, smoothstep, texture, vec2, vec3 } from 'three/tsl';
import type { Cut } from './cut';
import { LEAF, leafNode, srgb, type Env } from './light';
import { forestRise } from './trees';

/** How many height samples to a mesh vertex: the ground's shape needs far fewer triangles than its shading, which
 *  is carried at the file's full resolution by a normal texture. */
export const MESH_STEP: Record<string, number> = { town: 2, bowl: 2, lake: 2 };

function grid(cut: Cut, y: (i: number) => number, step = 1) {
  const { w, h, W, D } = cut;
  const gw = (w - 1) / step + 1, gh = (h - 1) / step + 1;
  const pos = new Float32Array(gw * gh * 3);
  for (let j = 0, o = 0; j < gh; j++) {
    const z = ((j * step) / (h - 1) - 0.5) * D;
    for (let i = 0; i < gw; i++, o++) {
      pos[o * 3] = ((i * step) / (w - 1) - 0.5) * W;
      pos[o * 3 + 1] = y(j * step * w + i * step);
      pos[o * 3 + 2] = z;
    }
  }
  return { pos, gw, gh };
}

function quads(gw: number, gh: number, keep?: (i: number, j: number) => boolean) {
  let n = 0;
  for (let j = 0; j < gh - 1; j++) for (let i = 0; i < gw - 1; i++) if (!keep || keep(i, j)) n++;
  const idx = new Uint32Array(n * 6);
  for (let j = 0, t = 0; j < gh - 1; j++) {
    for (let i = 0; i < gw - 1; i++) {
      if (keep && !keep(i, j)) continue;
      const a = j * gw + i, b = a + 1, c = a + gw, e = c + 1;
      idx[t++] = a; idx[t++] = c; idx[t++] = b; idx[t++] = b; idx[t++] = c; idx[t++] = e;
    }
  }
  return idx;
}

/** A height field's normals at the file's resolution as a texture (xyz * 0.5 + 0.5), row 0 the far edge. */
function normalTexture(cut: Cut, y: (i: number) => number) {
  const { w, h, W, D } = cut;
  const dx = W / (w - 1), dz = D / (h - 1);
  const px = new Uint8Array(w * h * 4);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const o = j * w + i;
      const l = y(o - (i > 0 ? 1 : 0)), r = y(o + (i < w - 1 ? 1 : 0));
      const u = y(o - (j > 0 ? w : 0)), dn = y(o + (j < h - 1 ? w : 0));
      const nx = -(r - l) / ((i > 0 && i < w - 1 ? 2 : 1) * dx), nz = -(dn - u) / ((j > 0 && j < h - 1 ? 2 : 1) * dz);
      const k = 1 / Math.hypot(nx, 1, nz);
      px[o * 4] = Math.round((nx * k * 0.5 + 0.5) * 255);
      px[o * 4 + 1] = Math.round((k * 0.5 + 0.5) * 255);
      px[o * 4 + 2] = Math.round((nz * k * 0.5 + 0.5) * 255);
      px[o * 4 + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(px, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.colorSpace = THREE.NoColorSpace;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

const GROUND_N = new WeakMap<Cut, THREE.DataTexture>();
/** The bare ground's facing at the file's resolution: made once for a cut, used by the ground and by the forest on it. */
function groundNormal(cut: Cut) {
  let t = GROUND_N.get(cut);
  if (!t) GROUND_N.set(cut, (t = normalTexture(cut, (o) => cut.ground[o])));
  return t;
}

// The shared CC0 ground sets (site/public/_islands/_textures, Poly Haven, credited in its manifest). Only their
// relief of light and dark is taken, each divided by its own mean: the colours stay the photograph's.
const SHARED = '/_islands/_textures';
const SETS = { grass: ['leafy_grass', 0.2476, 2.0], cliff: ['marble_cliff_03', 0.2392, 5.748],
  face: ['cliff_side', 0.114, 1.83], cobble: ['worn_rock_natural_01', 0.2928, 2.0], snow: ['snow_02', 0.38, 2.0] } as const;
type SetName = keyof typeof SETS;

// (loaded once for the page, not once a mount: nothing disposed these, and every remount or return to this
// island on the islands page left another copy of each on the GPU; core thread, October 8)
let SHARED_SETS: ReturnType<typeof loadShared> | null = null;
function shared() {
  return (SHARED_SETS ??= loadShared());
}
async function loadShared() {
  const loader = new THREE.TextureLoader();
  const out = {} as Record<SetName, (uvNode: any) => any>;
  await Promise.all((Object.keys(SETS) as SetName[]).map(async (k) => {
    const [name, mean, tile] = SETS[k];
    const t = await loader.loadAsync(`${SHARED}/${name}/diff.webp`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    out[k] = (uvNode: any) => dot(texture(t, uvNode.div(tile)).rgb, vec3(0.2126, 0.7152, 0.0722)).div(mean);
  }));
  return out;
}

export async function createGround(cut: Cut, env: Env) {
  const tex = await shared();
  const step = MESH_STEP[cut.name] ?? 1;
  const { pos, gw, gh } = grid(cut, (o) => cut.ground[o], step);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(new THREE.BufferAttribute(quads(gw, gh), 1));
  geo.computeBoundingSphere();
  const nTex = groundNormal(cut);

  const p = positionWorld;
  const uvS = env.slabUv(p.xz);
  // the ground's facing, from the survey at its own resolution (the mesh under it is coarser)
  const normalWorld = texture(nTex, uvS).xyz.mul(2).sub(1).normalize();
  const cov = texture(cut.cover, uvS);
  const can = texture(cut.light, uvS).g; // canopy height / 64 m
  const rock = cov.r, paved = cov.b, wet = cov.a;
  const away = cameraPosition.sub(p).length();
  const close = float(1).sub(smoothstep(140.0, 520.0, away));
  const mid = float(1).sub(smoothstep(700.0, 2200.0, away));
  // Dachstein limestone: pale, in thick beds that lie nearly level, cut by joints, streaked dark where water
  // runs down it and stained warm on the faces that weather. Its detail goes down to a hand's width.
  const across = p.x.add(p.z.mul(0.62));
  const wide = env.n(p.xz.mul(0.011));
  const bedY = p.y.add(wide.r.mul(18.0).sub(9.0)).add(p.x.mul(0.06));
  const beds = env.n(vec2(across.mul(0.006), bedY.mul(0.16))).g;
  const thin = env.n(vec2(across.mul(0.03), bedY.mul(1.1))).b;
  const joints = env.n(vec2(across.mul(0.22), p.y.mul(0.035))).a;
  const fine = env.n(vec2(across.mul(1.6), p.y.mul(1.6).add(p.z))).r;
  const blotch = env.n(p.xz.mul(0.007).add(11.3)).g;
  const run = smoothstep(0.52, 0.8, env.n(vec2(across.mul(0.07), p.y.mul(0.008))).b);
  const stone = mix(srgb(0x858d89), srgb(0xbfb8aa), smoothstep(0.25, 0.8, blotch))
    .mul(mix(0.8, 1.04, smoothstep(0.25, 0.7, beds)))
    .mul(mix(float(1), mix(0.86, 1.04, thin), mid))
    .mul(mix(float(1), mix(0.74, 1.0, smoothstep(0.22, 0.4, joints)), mid))
    .mul(mix(float(1), mix(0.9, 1.06, fine), close))
    .mul(mix(float(1), float(0.6), run.mul(0.7)));
  // meadow and verge: April grass in the valley; above the trees dull alpine turf, and old snow lying in the
  // hollows of the high ground at the end of April (drawn: by height and slope, not surveyed)
  const near = env.n(p.xz.mul(0.9));
  const tuft = near.a;
  const patch = wide.g.mul(0.4).add(env.n(p.xz.mul(0.05).add(3.7)).r.mul(0.6));
  const meadow = mix(srgb(0x4f7a22), srgb(0x86a83a), patch).mul(mix(0.82, 1.08, tuft));
  const turf = mix(srgb(0x4b5a2c), srgb(0x6f7442), patch).mul(mix(0.8, 1.05, tuft));
  const high = smoothstep(520.0, 900.0, p.y.add(patch.mul(160.0)));
  const drift = wide.b;
  const snow = smoothstep(980.0, 1250.0, p.y.add(drift.mul(260.0))).mul(smoothstep(0.62, 0.86, normalWorld.y)).mul(float(1).sub(rock.mul(0.6)));
  const grass = mix(mix(meadow, turf, high), vec3(0.86, 0.9, 0.94), snow);
  const floor = srgb(0x3a4424); // under the trees
  const road = mix(srgb(0x7d7a73), srgb(0x979389), tuft);
  const grit = env.n(p.xz.mul(3.1)).b;
  const yard = mix(srgb(0x8f8a7c), srgb(0xb3ac9c), grit).mul(mix(0.85, 1.0, patch));
  const bed = mix(srgb(0x9aa58f), srgb(0x55604f), smoothstep(0.0, 0.25, wet)); // pale silt, darker with depth
  const soil = mix(grass, floor, smoothstep(0.02, 0.12, can));
  const steep = smoothstep(0.8, 0.62, normalWorld.y);
  const lot = mix(mix(soil, stone, max(smoothstep(0.25, 0.7, rock), steep.mul(float(1).sub(smoothstep(0.02, 0.1, can))))), yard, smoothstep(0.2, 0.5, paved));
  const land = mix(lot, road, smoothstep(0.72, 0.92, paved));
  const under = smoothstep(0.0, 0.006, wet);
  // detail to a hand's width, from the shared sets: blades and leaf litter, cobble and gravel, the cliff's own
  // fracture read on whichever of its three faces the ground turns to
  const nW = normalWorld.abs().pow(vec3(4, 4, 4));
  const tri = nW.div(nW.x.add(nW.y).add(nW.z));
  const cliffD = tex.cliff(p.zy).mul(tri.x).add(tex.cliff(p.xz).mul(tri.y)).add(tex.cliff(p.xy).mul(tri.z));
  const faceD = tex.face(p.zy).mul(tri.x).add(tex.face(p.xy).mul(tri.z)).add(tri.y);
  // a 2 m tile seen from two kilometres is a woven hatch, not stone: the fine sets fade out with distance and the
  // beds, joints and streaks (which are metres across) carry the far rock
  const rockD = mix(float(1), cliffD, mid.mul(0.75)).mul(mix(float(1), faceD, close.mul(0.45)));
  const grassD = mix(float(1), tex.grass(p.xz), close.mul(0.7));
  const yardD = mix(float(1), tex.cobble(p.xz), close.mul(0.8));
  const rockAmt = max(smoothstep(0.25, 0.7, rock), steep.mul(float(1).sub(smoothstep(0.02, 0.1, can))));
  const yardAmt = smoothstep(0.2, 0.5, paved);
  const detail = mix(mix(grassD, rockD, rockAmt), yardD, yardAmt);
  const albedo = mix(land.mul(mix(detail, tex.snow(p.xz), snow.mul(float(1).sub(rockAmt)))), bed, under);
  // what light gets down through the water: none of it deep
  const sunk = mix(float(1), float(0.12), smoothstep(0.0, 0.3, wet));
  const mat = new THREE.MeshBasicNodeMaterial();
  // under the forest the ground is in the trees' shade: the floor of a closed stand, lit by what sky gets down
  // between the crowns and by a fleck or two of sun (the same rule as the leaves over it)
  const shadeUnder = smoothstep(0.045, 0.16, can).mul(float(1).sub(rockAmt.mul(0.5)));
  const inSun = env.shade(albedo, normalWorld);
  const inShade = env.foliage(vec3(LEAF.floor[0], LEAF.floor[1], LEAF.floor[2]), normalWorld, { ao: 0.45, sun: env.sunlit(p.xz).mul(0.12), sheen: 0.012 });
  mat.colorNode = mix(inSun, inShade, shadeUnder.mul(0.85)).mul(sunk);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'ground';
  return { object: mesh, positions: pos };
}

/** A box mean of radius r cells, twice (near enough a Gaussian), by running sums. */
function blurred(a: Float32Array, w: number, h: number, r: number) {
  let src = a;
  for (let pass = 0; pass < 2; pass++) {
    const row = new Float32Array(w * h), out = new Float32Array(w * h);
    for (let j = 0; j < h; j++) {
      let acc = 0;
      for (let i = -r; i < w; i++) {
        if (i + r < w) acc += src[j * w + i + r];
        if (i - r - 1 >= 0) acc -= src[j * w + i - r - 1];
        if (i >= 0) row[j * w + i] = acc / (Math.min(w - 1, i + r) - Math.max(0, i - r) + 1);
      }
    }
    for (let i = 0; i < w; i++) {
      let acc = 0;
      for (let j = -r; j < h; j++) {
        if (j + r < h) acc += row[(j + r) * w + i];
        if (j - r - 1 >= 0) acc -= row[(j - r - 1) * w + i];
        if (j >= 0) out[j * w + i] = acc / (Math.min(h - 1, j + r) - Math.max(0, j - r) + 1);
      }
    }
    src = out;
  }
  return src;
}

/** The forest. Its shape is the survey's canopy (the surface model less the terrain model) as a hull, smoothed
 *  over about nine metres: crown by crown a height field is a field of spikes when seen from the side. Its trees
 *  are in the shading: every surveyed crown stamped at its place and height (the crown sheets), beech or spruce
 *  (drawn), each with its own lit side under the low sun and the dark between it and its neighbours.
 *  That is the forest from high above. Seen from the side a hull is melted wax, so there the trees themselves
 *  stand (trees.ts) and this surface sinks nearly to the ground and darkens: it is then what shows
 *  between the crowns, the forest's inside (`forestRise`, 0 from above to 1 from the side).
 *  `skip(east, north)`: map points where something else draws the trees (the near field), left open. */
export function createCanopy(cut: Cut, env: Env, o: { skip?: (e: number, n: number) => boolean } = {}) {
  const { w, h } = cut;
  const step = MESH_STEP[cut.name] ?? 1;
  const hull = blurred(cut.canopy, w, h, Math.max(1, Math.round(4.5 / cut.doc.cell_m[0])));
  const { pos, gw, gh } = grid(cut, (i) => cut.ground[i] + hull[i] * 0.86, step);
  const lift = new Float32Array(gw * gh);
  for (let j = 0, k = 0; j < gh; j++) for (let i = 0; i < gw; i++, k++) lift[k] = hull[j * step * w + i * step];
  const X = (i: number) => ((i * step) / (w - 1) - 0.5) * cut.W, Z = (j: number) => ((j * step) / (h - 1) - 0.5) * cut.D;
  const has = (i: number, j: number) => hull[j * step * w + i * step] > 0.6;
  const open = (i: number, j: number) => !!o.skip && o.skip(...cut.toMap(X(i), Z(j)));
  const idx = quads(gw, gh, (i, j) => (has(i, j) || has(i + 1, j) || has(i, j + 1) || has(i + 1, j + 1)) && !open(i, j));
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('lift', new THREE.BufferAttribute(lift, 1));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeBoundingSphere();

  const p = positionWorld;
  const uvS = env.slabUv(p.xz);
  const cov = texture(cut.cover, uvS);
  const gn = texture(groundNormal(cut), uvS).xyz.mul(2).sub(1);
  const groundSlope = gn.xz.div(max(gn.y, 0.2));
  const leafN = env.n(p.xz.mul(1.7));
  // the ground's rise per metre, for the stand's own shade (env.sunDepth, as the standing trees have it)
  const grad = gn.xz.negate().div(max(gn.y, 0.2));
  const hullM = attribute('lift', 'float');
  let albedo: any, n: any, depthIn: any, below: any;
  if (cut.crown) {
    const cn = texture(cut.crown.normal, uvS).xyz.mul(2).sub(1);
    const ck = texture(cut.crown.kind, uvS);
    const crownSlope = cn.xz.div(max(cn.y, 0.3)).mul(0.8);
    // the slope carries the crowns: each takes the low sun on one side. A leaf's own facing breaks it a little.
    const slope = groundSlope.add(crownSlope).add(vec2(leafN.r.sub(0.5), leafN.g.sub(0.5)).mul(0.35));
    n = mix(vec3(slope.x, 1, slope.y).normalize(), vec3(0, 1, 0), 0.18).normalize();
    // dark where a crown falls away to the gap beside it
    // (gently: a hard rim round every crown reads as scales, not trees)
    depthIn = mix(float(0.66), float(1.0), smoothstep(0.35, 0.9, cn.y));
    // each crown its own leaf colour, by kind, by its seed (the same seed the standing tree has, so a crown keeps
    // its colour through the fold) and by height (light.ts, leafNode); a leaf's grain over it
    albedo = leafNode(ck.r, ck.g, p.y).mul(mix(0.92, 1.06, leafN.b));
    // how far under the stand's top this point of the crowns lies (the crowns' sheet against the hull)
    below = max(hullM.mul(1.05).sub(ck.b.mul(64.0)), 0.0);
  } else {
    // the whole lake: no crowns at this scale; stands of beech and spruce, soft-edged, the tallest leaning spruce
    const tall = texture(cut.light, uvS).g.mul(64.0);
    const cell = env.n(p.xz.mul(0.16));
    const kind = smoothstep(-0.3, 0.3, cov.g.sub(0.5).mul(1.6).add(cell.r.sub(0.5).mul(0.5)).sub(smoothstep(24.0, 36.0, tall).mul(0.3)));
    const slope = groundSlope.add(vec2(leafN.r.sub(0.5), leafN.g.sub(0.5)).mul(0.5));
    n = mix(vec3(slope.x, 1, slope.y).normalize(), vec3(0, 1, 0), 0.3).normalize();
    depthIn = mix(float(0.7), float(1.0), cell.b);
    albedo = leafNode(kind, cell.a, p.y).mul(mix(0.92, 1.06, leafN.b));
    below = mix(float(0.0), float(5.0), cell.g);
  }
  const mat = new THREE.MeshBasicNodeMaterial();
  // The stand's own shade, as the standing trees have it (trees.ts) but averaged over the crowns seen from above:
  // the tops take the low sun as far down as it gets between them, the gaps not.
  const stand = max(smoothstep(below.sub(4.0), below.add(3.0), env.sunDepth(grad, 7.0)), 0.15);
  const arrived = env.sunlit(p.xz);
  const above = env.foliage(albedo, n, { ao: depthIn, sun: arrived.mul(stand), wrap: 0.5 }).mul(mix(0.82, 1.0, depthIn));
  // Under standing trees this surface is the foliage lower in the canopy, between and behind the crowns that
  // stand out of it: the same crowns' colours, little of the sky and a fleck of the sun on them.
  const inside = env.foliage(albedo, n, { ao: depthIn.mul(0.42), sun: arrived.mul(0.18), sheen: 0.015 }).mul(mix(0.6, 1.0, depthIn));
  mat.colorNode = mix(above, inside, forestRise);
  // (0.86 of the canopy's height from above; under standing trees it lies down near the ground, a skin with no
  // folds of its own to show against the slope: seen from the side the hull's smooth folds are the melted wax)
  mat.positionNode = positionLocal.sub(vec3(0, attribute('lift', 'float').mul(0.8).sub(0.5).mul(forestRise), 0));
  // The hull is the canopy smoothed over nine metres: it spreads a sheet over rock where single trees stand. From
  // above nobody can tell; from the side that sheet is a skin on the cliff. As the trees rise it is let go, first
  // where the survey's own canopy (2 m cells) is thin and at the last everywhere: under standing trees what
  // shows between them is the ground in their shade (createGround), and the rock where they stand on rock.
  const canopyM = texture(cut.light, uvS).g.mul(64.0);
  const need = mix(float(-2.0), float(70.0), forestRise.mul(forestRise)); // (the sheet holds heights to 64 m)
  mat.opacityNode = smoothstep(need.sub(1.5), need.add(1.5), canopyM);
  mat.alphaTest = 0.5;
  mat.alphaToCoverage = true;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'canopy';
  return { object: mesh };
}
