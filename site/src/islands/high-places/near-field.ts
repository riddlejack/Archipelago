// The near field: what stands within reach of the tripod's view along the lakefront, drawn as itself (a tree
// with its trunk, boughs and leaves; the shore's stones and grass) and not as the forest's far shapes.
// Mounted by def.ts and island.ts; trees.ts leaves out every surveyed tree this module says it draws.
// `?near=0` turns it off (the far shapes take the trees back).
//
// The trees: every crown of the laser survey (trees.bin) inside BOUNDS, at its surveyed place and height. Which
// kind each is, is read from the cover photograph by its place (NAMED) or drawn from its height and ground
// (kindOf). Where the photograph of April 2025 plainly contradicts the older survey, the photograph's height is
// used and said so in NAMED; `?near=survey` draws those at the survey's height instead.
import * as THREE from 'three/webgpu';
import { stairClears } from './water-stair';
import { onStreet } from './street-mesh-data';
import { TRIPOD } from './descent';
import { attribute, cameraPosition, cameraProjectionMatrix, float, fwidth, length, log2, max, mix, normalWorld, positionWorld, screenSize, smoothstep, texture, uv, vec2, vec3 } from 'three/tsl';
import { BASE, type Cut } from './cut';
import { coverOver, leafCoverage, leafOf, type Env } from './light';
import { planedReader } from './trees';
import { ATLAS_PX, sharedLeafAtlas } from './near-atlas';
import { grow, lin, makeSink, type Kind, type Leaves, type Plant, type Sink, type Wood } from './near-plants';

/** The lakefront strip the tripod looks along, in the island's map (metres east, north of the origin). */
export const BOUNDS = { e0: -70, e1: 90, n0: -80, n1: 290 };

/** Does the near field draw the surveyed tree at this map point (metres east, north of the origin)? */
export function inNearField(e: number, n: number): boolean {
  return e > BOUNDS.e0 && e < BOUNDS.e1 && n > BOUNDS.n0 && n < BOUNDS.n1 && (!fabric || fabric(e, n));
}

// Inside the bounds, only the town's own fabric (def.ts gives the test: within about 20 m of a house or a street).
// The forest behind the town stays the canopy's: a straight-sided patch of modelled trees showed from the orbit.
let fabric: ((e: number, n: number) => boolean) | null = null;
export function setNearFabric(test: ((e: number, n: number) => boolean) | null) {
  fabric = test;
}

// Trees named from the cover photograph (hallstatt-apr-20250428-001), by their index in trees.bin.
// `h` and `r` replace the survey's where given: `photo` marks a height taken from the photograph against the survey.
const NAMED: Record<number, { kind?: Kind; h?: number; r?: number; photo?: boolean }> = {
  45659: { kind: 'droop' },                              // the tall dark drooping conifer at the church's gable
  46027: { kind: 'round', h: 9.6, r: 3.5, photo: true }, // the round bright broadleaf left of it (survey: 24.6 m; it has been cut back since)
  45725: { kind: 'ball', r: 2.6 },                       // the clipped ball in front of the church
  49081: { kind: 'ball' },                               // the small clipped tree on the quay by the shops
  45027: { kind: 'thuja' }, 45046: { kind: 'thuja' }, 45191: { kind: 'thuja' }, // the three columns on the right
  45292: { kind: 'plum' },                               // the purple-leaved tree beside them
  44920: { kind: 'shrub' },
  47329: { kind: 'lilac' }, 47565: { kind: 'lilac' },    // the lilac in flower at the point, far left
  47480: { kind: 'yew' },                                // the dark low conifer at its tip
  47236: { kind: 'plum' },                               // the small red-leaved tree before the hotel
  47355: { kind: 'round' }, 48136: { kind: 'round' },
  // the hotel's terrace: the survey has four trees of 8 to 13 m against its lake front; the photograph has the
  // front standing clear over small trees
  47028: { kind: 'round', h: 5.2, r: 2.2, photo: true }, 46892: { kind: 'round', h: 4.6, r: 2.0, photo: true },
  46792: { kind: 'blossom', h: 4.4, r: 2.0, photo: true }, 46690: { kind: 'round', h: 4.8, r: 2.1, photo: true },
  // by the tripod: the shrub in white blossom over the bank
  41311: { kind: 'blossom' }, 41262: { kind: 'blossom' }, 42395: { kind: 'blossom' },
  // crowns the survey puts within reach of a wall: kept clear of it
  41145: { r: 1.4 }, 45658: { r: 2.8 }, 46246: { r: 2.6 },
};

const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** A tree's kind where the photograph does not name it: by the ground it stands on and its height. */
function kindOf(id: number, ground: number, h: number, flag: number): Kind {
  const u = hash(id * 1.37 + 3);
  if (ground > 13) {
    // the slope behind the houses: beech in new leaf (the file's conifer flag is a guess; the photograph shows none here)
    if (h >= 9) return 'beech';
    if (h >= 5) return u < 0.6 ? 'hazel' : 'beech';
    return u < 0.22 ? 'blossom' : 'hazel';
  }
  if (flag < 0.5) return 'yew';
  if (h >= 9) return 'round';
  if (h >= 5) return u < 0.3 ? 'blossom' : u < 0.42 ? 'lilac' : 'round';
  return u < 0.3 ? 'blossom' : u < 0.45 ? 'lilac' : 'shrub';
}

/** The drawn ground's own height: the same triangles ground.ts lays (every MESH_STEP-th sample, split b to c), and
 *  inside the village inlaid in a wider cut, the inlay's own (cut.ts, drawnAt). */
export function drawnGround(cut: Cut) {
  return cut.drawnAt;
}

function leafGeometry(l: Leaves) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(l.p.done(), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(l.u.done(), 2));
  g.setAttribute('crown', new THREE.BufferAttribute(l.c.done(), 4));
  g.setAttribute('tint', new THREE.BufferAttribute(l.t.done(), 3));
  // the crown's own facing and openness (snorm8: a crown's mean needs no more) and its mean colour
  const s = l.s.done(), q = new Int8Array(s.length);
  for (let i = 0; i < s.length; i++) q[i] = Math.round(Math.max(-1, Math.min(1, s[i])) * 127);
  g.setAttribute('shape', new THREE.BufferAttribute(q, 4, true));
  g.setAttribute('base', new THREE.BufferAttribute(l.b.done(), 3));
  g.setIndex(new THREE.BufferAttribute(l.i.done(), 1));
  g.computeBoundingSphere();
  return g;
}
function woodGeometry(w: Wood) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(w.p.done(), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(w.n.done(), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(w.u.done(), 2));
  g.setAttribute('tint', new THREE.BufferAttribute(w.t.done(), 4));
  g.setIndex(new THREE.BufferAttribute(w.i.done(), 1));
  g.computeBoundingSphere();
  return g;
}

/** Foliage: cut out of the atlas by its coverage, lit by the island's one rule on the facing of the leaf mass the
 *  card belongs to (so both faces of a card take the same light and nothing turns as the camera does), darker
 *  inside the crown. `petals`: the two colours of the flowers the atlas marks. */
function leafMaterial(env: Env, atlas: THREE.Texture, petals?: [number, number]) {
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
  const at = uv();
  const crown = attribute('crown', 'vec4');
  const tint = attribute('tint', 'vec3');
  const shape = attribute('shape', 'vec4'), base = attribute('base', 'vec3');
  // A leaf is cut out crisp while it is a few pixels across; finer than that it is the share of the pixel it
  // covers (light.ts, leafCoverage), so the town's trees do not sparkle in orbit; far away a card is a few pixels
  // across and its leaves are kept from thinning to nothing
  const lod = max(log2(length(fwidth(at)).mul(ATLAS_PX)), 0);
  // How small a card is goes by its distance, not by its texture's footprint, which a card seen edge-on makes large
  // at any distance: a pixel's width there in metres, against a card's 256 texels to about 0.65 m. The tripod's
  // trees, 30 to 250 m off, are at sizes 1 to 4 and keep the crisp cut; a house at 600 m in orbit is at about 6.
  const pixelM = cameraPosition.sub(positionWorld).length().mul(2).div((cameraProjectionMatrix as any).element(1).element(1).mul(screenSize.y));
  const size = log2(pixelM.mul(394.0));
  // (and read a mip blurrier past that, so the leaves' light and dark do not crawl)
  const tex = texture(atlas, at).bias(smoothstep(5.0, 6.5, size));
  m.opacityNode = leafCoverage(tex.r, lod, { gain: 0.3, lo: 4.0, hi: 5.5, size });
  m.alphaToCoverage = true;
  coverOver(m);
  // Once a card is a few pixels across, what reads is the crown, not the card: overlapping cards of one crown lie
  // closer together than the depth can tell apart from the orbit, and each with its own colour, facing and shade
  // they speckled from frame to frame. So, as they shrink, each card takes the crown's mean colour, its outward
  // facing and the openness of its outside (near-plants.ts, Leaves); up close every card is its own, as before.
  // (most of the way, not all: the cards' own light and dark is the crown's texture at 600 m)
  const asCrown = smoothstep(4.5, 5.8, size).mul(0.6);
  let albedo: any = mix(tint, base, asCrown).mul(mix(0.6, 1.2, tex.g));
  if (petals) {
    const a = lin(petals[0]), b = lin(petals[1]);
    const flower = mix(vec3(a[0], a[1], a[2]), vec3(b[0], b[1], b[2]), smoothstep(0.55, 0.95, tex.g));
    albedo = mix(albedo, flower, smoothstep(0.4, 0.6, tex.b));
  }
  const open = mix(crown.w, shape.w, asCrown);
  const facing = mix(crown.xyz, shape.xyz, asCrown).normalize();
  // the forest's own rule (light.ts, foliage): light comes a little way round a leaf, and its surface gives back
  // a little of the sky, so these trees and the forest's beside them are lit alike
  m.colorNode = env.foliage(albedo, facing, { ao: open, wrap: 0.45 }).mul(mix(0.46, 1.0, open));
  return m;
}

function woodMaterial(env: Env) {
  const m = new THREE.MeshBasicNodeMaterial();
  const tint = attribute('tint', 'vec4');
  const at = uv();
  const streak = env.n(vec2(at.x.mul(9.0), at.y.mul(0.8))).r;
  const fine = env.n(vec2(at.x.mul(46.0), at.y.mul(7.0))).g;
  const albedo = tint.rgb.mul(mix(0.66, 1.16, streak)).mul(mix(0.84, 1.1, fine));
  m.colorNode = env.shade(albedo, normalWorld, tint.a).mul(mix(0.5, 1.0, tint.a));
  return m;
}

export async function createNearField(cut: Cut, env: Env, q: URLSearchParams, clears?: (x: number, z: number, r: number) => boolean): Promise<{ object: THREE.Object3D } | null> {
  const res = await fetch(`${BASE}/trees.bin`);
  if (!res.ok) return null;
  const t = new Float32Array(await res.arrayBuffer());
  const survey = q.get('near') === 'survey';
  const groundAt = drawnGround(cut);
  const planedAt = planedReader(cut);
  const group = new THREE.Group();
  group.name = 'near field';

  // --- the trees, in stretches of the shore ---
  const BAND = 62;
  const sinks = new Map<number, Sink>();
  const kinds: Record<string, number> = {};
  let count = 0;
  for (let i = 0; i < t.length / 7; i++) {
    const e = t[i * 7], n = t[i * 7 + 1];
    if (!inNearField(e, n)) continue;
    const [x, z] = cut.fromMap(e, n);
    if (Math.abs(x) > cut.W / 2 - 1 || Math.abs(z) > cut.D / 2 - 1) continue;
    const y = groundAt(x, z);
    if (y < 0.05) continue; // land only
    if (planedAt(x, z) > 0.2) continue; // nor where a cap planed the ground off
    const named = NAMED[i] ?? {};
    const useNamed = !(survey && named.photo);
    const h = (useNamed && named.h) || t[i * 7 + 3];
    const r = (useNamed && named.r) || t[i * 7 + 4];
    const kind = named.kind ?? kindOf(i, t[i * 7 + 2], h, t[i * 7 + 5]);
    if (stairClears(x, z, r)) continue; // the steps to the water at his tripod (water-stair.ts)
    if (onStreet(cut, x, z)) continue; // (no trunk in a street: street-mesh.ts)
    if (clears?.(x, z, r)) continue; // Jack's spot (jack-landing.ts), when he is on the island
    const lod: 0 | 1 = t[i * 7 + 2] > 13 ? 1 : 0;
    const plant: Plant = { kind, x, y, z, h, r, seed: t[i * 7 + 6] * 0.731 + hash(i) * 0.269, lod };
    // the slope's beech and hazel take the forest's leaf colour (light.ts, LEAF): the same beech as the trees
    // standing above them, by seed and height
    if (kind === 'beech' || kind === 'hazel') plant.leaf = leafOf(false, Math.round(t[i * 7 + 6] * 255) / 255, y + 0.6 * h);
    const band = Math.floor((n - BOUNDS.n0) / BAND);
    if (!sinks.has(band)) sinks.set(band, makeSink());
    grow(sinks.get(band)!, plant);
    kinds[kind] = (kinds[kind] ?? 0) + 1;
    count++;
  }
  // THE TOWN'S BANKS (November 6, Jack's N55): the steep garden banks among the houses (fabric.png, in the inlay's
  // light texture's blue: cut.ts) are scrub and hazel down to the water, as his 0428-002 has the bank by his tripod,
  // not bare grass: about one shrub to 8 m2 of bank over 32 degrees, off yards, streets and the stair.
  // `?bankshrubs=0` leaves them out.
  const inl = cut.inlay;
  let banks = 0;
  if (inl && q.get('bankshrubs') !== '0') {
    const L = inl.light.image.data as Uint8Array, C = inl.cover.image.data as Uint8Array;
    const [ix0, iz0, ix1, iz1] = inl.rect;
    const STEP = 2.4;
    // full detail where he stands and looks along the bank; past NEAR the plants' far build (half the leaf cards, no
    // fold: about a third of the triangles), which reads the same from a few metres off and keeps the opening's cost
    // near what it was before the banks were planted (?bankshrubs=full builds every one at full detail)
    const [tx, tz] = cut.fromMap(TRIPOD.map[0], TRIPOD.map[1]);
    const NEAR = q.get('bankshrubs') === 'full' ? Infinity : 30;
    let k = 0;
    for (let gx = ix0 + 2; gx < ix1 - 2; gx += STEP) {
      for (let gz = iz0 + 2; gz < iz1 - 2; gz += STEP) {
        k++;
        const x = gx + (hash(k * 3.1) - 0.5) * STEP * 0.9, z = gz + (hash(k * 7.7) - 0.5) * STEP * 0.9;
        const [e, n] = cut.toMap(x, z);
        if (!inNearField(e, n)) continue;
        const i = Math.round(((x - ix0) / (ix1 - ix0)) * (inl.w - 1)), j = Math.round(((z - iz0) / (iz1 - iz0)) * (inl.h - 1));
        const o = (j * inl.w + i) * 4;
        // the bank and a wall's soft edges (bushes over and under it), off yards and streets (cover's blue: a yard
        // shows from about 60, ground.ts yardAmt)
        if (L[o + 2] < 90 || L[o + 2] > 200 || C[o + 2] > 75) continue;
        const y = groundAt(x, z);
        if (y < 0.4) continue;
        const sx = groundAt(x + 1, z) - groundAt(x - 1, z), sz = groundAt(x, z + 1) - groundAt(x, z - 1);
        if (Math.hypot(sx, sz) / 2 < Math.tan((32 * Math.PI) / 180) || hash(k * 1.37) > 0.72) continue;
        const h = 0.9 + hash(k * 2.3) * 2.3, r = 0.7 + hash(k * 4.1) * 0.9;
        if (stairClears(x, z, r)) continue;
        const kind: Kind = hash(k * 5.3) < 0.55 ? 'shrub' : 'hazel';
        const plant: Plant = { kind, x, y, z, h, r, seed: hash(k * 9.1), lod: Math.hypot(x - tx, z - tz) > NEAR ? 1 : 0 };
        if (kind === 'hazel') plant.leaf = leafOf(false, Math.round(hash(k * 6.6) * 255) / 255, y + 0.6 * h);
        const band = Math.floor((n - BOUNDS.n0) / BAND);
        if (!sinks.has(band)) sinks.set(band, makeSink());
        grow(sinks.get(band)!, plant);
        kinds[kind] = (kinds[kind] ?? 0) + 1;
        banks++;
        count++;
      }
    }
  }
  const atlas = sharedLeafAtlas(); // one for the page, as the other per-mount textures here (core thread, October 8)
  const mats = {
    wood: woodMaterial(env),
    leaf: leafMaterial(env, atlas),
    lilac: leafMaterial(env, atlas, [0x9a78b4, 0xd2b4e0]),
    white: leafMaterial(env, atlas, [0xd9d6c4, 0xfbf9ee]),
  };
  let triangles = 0;
  for (const [band, s] of sinks) {
    if (s.wood.verts) {
      const mesh = new THREE.Mesh(woodGeometry(s.wood), mats.wood);
      mesh.name = `near wood ${band}`;
      group.add(mesh);
      triangles += s.wood.triangles;
    }
    for (const k of ['leaf', 'lilac', 'white'] as const) {
      if (!s[k].verts) continue;
      const mesh = new THREE.Mesh(leafGeometry(s[k]), mats[k]);
      mesh.name = `near ${k} ${band}`;
      group.add(mesh);
      triangles += s[k].triangles;
    }
  }
  group.userData.near = { trees: count, banks, kinds, triangles, bounds: BOUNDS };
  group.userData.tex = { atlas };
  return { object: group };
}
