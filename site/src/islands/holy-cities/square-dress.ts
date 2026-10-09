// The square dressed for the Mass of Palm Sunday, 13 April 2025 (behind ?probe=crowd, with probe-crowd.ts): what
// stood on the sagrato, the steps and the square that morning, each at its true size, in plain materials, no words.
//
// DRAWN FROM WHAT (references gathered by a4, wave A: the session's hc/wave/a4-camera-square/ref and dl)
//  - The altar's canopy: his -001 (09:12): a white flat roof with a deep fascia on slender white posts at the top of
//    the steps, on the axis in front of the central door (it shows right of the red-curtained door in -001 only by
//    parallax); under it the altar on a low dais, and a walk from the central door down to it, the way Francis came
//    at 11:44. Size as night one's probe had it: 21 by 9.8 m, 7.5 m clear (estimated from -001 against the giant
//    order's 2.77 m shafts).
//  - The ambo: wood with gilt panels, south of the altar at the top of the steps (-001, left).
//  - The steps: grass strips with smooth travertine paths running down them and rows of potted shrubs about 1 m tall
//    (-001's foreground); the procession's path up the middle.
//  - Olive trees: large ones by Peter and Paul at the foot of the sagrato and round the obelisk (the Governorate's
//    release for the day, in the references file).
//  - The red hanging with its white field from the central loggia (-001).
//  - Crowd barriers: white panels with an X lattice (-010, DSC_7159) along the central aisle and across the foot of
//    the steps; heaps of olive branches about 1 m high behind them near the obelisk (-010).
//  - The camera scaffold: galvanised tube, a platform with a two-rail guard, by the Braccio di Costantino (-003).
//  - Two giant screens before the colonnade, and the grey press grandstand beside the north corridor (DSC_7159).
//
// ESTIMATED (not from a source): every placement off the axis (the screens', the scaffold's, the grandstand's, the
// heaps' and the obelisk's olives), the strips' widths (2.4 m grass, 1.4 m paths, 3 m up the middle), the shrubs'
// spacing (3 m), the barriers' panel (2.5 by 1.1 m), the screens' size (9 by 5 m on a 3 m stand), the grandstand's
// (16 by 8 m in five tiers to 4 m), the hanging's (4.1 by 6.2 m, read from -001 against the shafts).
import { BufferAttribute, BufferGeometry, Mesh as ThreeMesh, MeshStandardNodeMaterial } from 'three/webgpu';
import type { IslandContext } from '../types';
import { FLOOR_Y, SLAB } from './frame';
import { Mesh, ball, box, matMul, matRotY, matScale, matTranslate, type Mat4 } from './geom';
import { OVAL_HALF, PLATFORM, groundY, standY } from './levels';

/** Site to world: along (east of the obelisk), south of the axis. */
const Z0 = -(SLAB.a0 + SLAB.a1) / 2;
const X0 = (SLAB.s0 + SLAB.s1) / 2;
/** The façade's face on the axis. */
const FACE_A = -187.25;
const RAD = Math.PI / 180;
/** The canopy (round three, b2: triangulated from his -001 with the fitted camera, good to a metre or two): its east
 *  and west faces, half its width, the fascia's foot and top over the sagrato. */
export const CANOPY = { east: -159.4, west: -167.4, half: 8.0, clear: 5.9, top: 6.9 } as const;
/** The altar under the canopy's middle, on the axis. */
export const ALTAR_A = (CANOPY.east + CANOPY.west) / 2;
/** A box by site extents. */
const sbox = (a0: number, a1: number, s0: number, s1: number, y0: number, y1: number): Mesh =>
  box(X0 - Math.max(s0, s1), y0, Math.min(a0, a1) + Z0, X0 - Math.min(s0, s1), y1, Math.max(a0, a1) + Z0);
/** The matrix that puts a local object (x north, z east) at a site point, turned by yaw degrees about up. */
const at = (a: number, s: number, y: number, yaw = 0): Mat4 => matMul(matTranslate(X0 - s, y, a + Z0), matRotY(yaw * RAD));
/** A piece placed (adds through a small mesh, so the winding pass runs over the piece only). */
const put = (into: Mesh, o: Mesh, m: Mat4): void => void into.add(new Mesh().add(o, m));
/** A plate lying on one run of the platform (levels.ts PLATFORM) between two souths, `t` thick: over a flight it lies
 *  on the nosings' plane, so no tread shows through. */
function runPlate(r: (typeof PLATFORM.runs)[number], s0: number, s1: number, t: number): Mesh {
  const y0 = r.y0 + (r.n ? 0.02 : 0.01), k = (r.y1 - r.y0) / (r.a1 - r.a0);
  const b = box(X0 - s1, 0, 0, X0 - s0, t, r.a1 - r.a0);
  return new Mesh().add(b, matMul(matTranslate(0, y0, r.a0 + Z0), [1, 0, 0, 0, 0, 1, 0, 0, 0, k, 1, 0, 0, 0, 0, 1]));
}
/** The three flights and their landings down to the square (the runs east of the sagrato). */
const FLIGHTS = PLATFORM.runs.filter((r) => r.a0 >= -138.7);
/** The plates' top over a point of the flights. */
const flightTop = (a: number): number => {
  const r = FLIGHTS.find((q) => a >= q.a0 && a <= q.a1) ?? FLIGHTS[FLIGHTS.length - 1];
  return r.y0 + (r.n ? 0.02 : 0.01) + ((a - r.a0) / (r.a1 - r.a0)) * (r.y1 - r.y0);
};
/** A crowd barrier, 2.5 m along local z, 1.1 m high: posts, rails, the X lattice and two feet. */
function barrier(): Mesh {
  const m = new Mesh(), L = 2.5, H = 1.1, w = 0.045;
  for (const z of [0.05, L - 0.05]) m.add(box(-w, 0.08, z - w, w, H, z + w));
  m.add(box(-w, H - 0.05, 0, w, H, L));
  m.add(box(-w, 0.12, 0, w, 0.17, L));
  const d = Math.hypot(L, H - 0.2), ang = Math.atan2(H - 0.2, L);
  for (const sg of [1, -1]) {
    const piece = box(-0.02, -0.02, -d / 2, 0.02, 0.02, d / 2);
    m.add(new Mesh().add(piece, matMul(matTranslate(0, 0.15 + (H - 0.2) / 2, L / 2), [1, 0, 0, 0, 0, Math.cos(ang), sg * Math.sin(ang), 0, 0, -sg * Math.sin(ang), Math.cos(ang), 0, 0, 0, 0, 1])));
  }
  for (const z of [0.05, L - 0.05]) m.add(box(-0.32, 0, z - 0.05, 0.32, 0.08, z + 0.05));
  return m;
}

/** An olive tree, about 5.5 m: a leaning, forked trunk and a broad, low crown in clumps. */
function olive(seed: number): { wood: Mesh; leaves: Mesh } {
  let r = seed;
  const rnd = (): number => ((r = (r * 16807) % 2147483647) - 1) / 2147483646;
  const wood = new Mesh(), leaves = new Mesh();
  wood.add(box(-0.3, 0, -0.3, 0.3, 1.6, 0.3));
  for (let k = 0; k < 3; k++) {
    const yaw = k * 120 + 40 * rnd(), lean = 0.35 + 0.2 * rnd();
    const limb = box(-0.16, 0, -0.16, 0.16, 2.2, 0.16);
    const tilt: Mat4 = [1, 0, 0, 0, 0, Math.cos(lean), Math.sin(lean), 0, 0, -Math.sin(lean), Math.cos(lean), 0, 0, 0, 0, 1];
    wood.add(new Mesh().add(limb, matMul(matTranslate(0, 1.4, 0), matRotY(yaw * RAD), tilt)));
  }
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2 + rnd(), d = k === 6 ? 0 : 1.3 + 0.6 * rnd();
    const rr = 1.15 + 0.35 * rnd();
    leaves.add(new Mesh().add(ball(1, 0, 8, 5), matMul(matTranslate(Math.cos(a) * d, 3.4 + 0.9 * rnd() + (k === 6 ? 0.7 : 0), Math.sin(a) * d), matScale(rr, rr * 0.62, rr))));
  }
  // the planter it stands in
  wood.add(box(-0.85, 0, -0.85, 0.85, 0.75, 0.85));
  return { wood, leaves };
}

export interface DressInfo {
  triangles: number;
  pieces: Record<string, number>;
}

/** Adds the square's dressing for the Mass to the island's world (only with ?probe=crowd). */
export function addSquareDress(ctx: IslandContext): DressInfo {
  const parts: Record<string, Mesh> = {};
  const part = (k: string): Mesh => (parts[k] ??= new Mesh());
  const g = (a: number, s: number): number => groundY(a, s);
  const st = (a: number, s: number): number => standY(a, s);
  const C = CANOPY, Y = st((C.east + C.west) / 2, 0);
  // the canopy: roof and its deep fascia as one white slab, slender posts, the dais in three steps, the altar
  part('white').add(sbox(C.east, C.west, -C.half, C.half, Y + C.clear, Y + C.top));
  // its soffit with the rows of small lamps that were lit that morning (-001): a faint glow, so it reads white from below
  part('soffit').add(sbox(C.east - 0.15, C.west + 0.15, -C.half + 0.15, C.half - 0.15, Y + C.clear - 0.03, Y + C.clear));
  for (const a of [C.east - 0.2, C.west + 0.2]) for (const s of [-C.half + 0.2, -C.half / 3, C.half / 3, C.half - 0.2]) part('white').add(sbox(a - 0.11, a + 0.11, s - 0.11, s + 0.11, st(a, s) - 0.1, Y + C.clear));
  for (let k = 0; k < 3; k++) part('dais').add(sbox(C.east - 0.8 - 0.35 * k, C.west + 0.4, -6.4 + 0.35 * k, 6.4 - 0.35 * k, Y - 0.6, Y + 0.17 * (k + 1)));
  const D = Y + 0.51;
  part('wood').add(sbox(ALTAR_A + 0.65, ALTAR_A - 0.65, -1.85, 1.85, D, D + 0.98));
  part('white').add(sbox(ALTAR_A + 0.7, ALTAR_A - 0.7, -1.95, 1.95, D + 0.98, D + 1.02));
  // the ambo, south of the altar at the sagrato's front edge (his -001, far left), its gilt panels toward the square
  const AA = -139.2, AS = 20.5, AY = st(AA - 0.4, AS);
  part('wood').add(sbox(AA, AA - 0.8, AS - 0.65, AS + 0.65, AY - 0.3, AY + 1.28));
  part('wood').add(sbox(AA + 0.1, AA - 0.9, AS - 0.75, AS + 0.75, AY + 1.28, AY + 1.36));
  for (const s of [AS - 0.35, AS + 0.3]) for (const y of [0.22, 0.75]) part('gilt').add(sbox(AA, AA + 0.03, s - 0.21, s + 0.21, AY + y, AY + y + 0.42));
  // the flights: grass strips and smooth travertine paths down them, the procession's path up the middle
  const strips: [number, number, string][] = [[-1.5, 1.5, 'path']];
  for (const sg of [1, -1]) {
    let s = 1.5;
    for (let k = 0; k < 4; k++) {
      strips.push([sg * s, sg * (s + 2.4), 'grass']);
      s += 2.4;
      if (k < 3) strips.push([sg * s, sg * (s + 1.4), 'path']);
      s += 1.4;
    }
  }
  const FOOT_A = PLATFORM.east, TOP_A = FLIGHTS[0].a0;
  for (const [s0, s1, kind] of strips) {
    for (const r of FLIGHTS) part(kind).add(runPlate(r, Math.min(s0, s1), Math.max(s0, s1), kind === 'grass' ? 0.14 : 0.1));
    if (kind !== 'grass') continue;
    // potted shrubs down the strip's middle, every 3 m
    const sm = (s0 + s1) / 2;
    for (let a = FOOT_A - 1.6; a > TOP_A + 0.8; a -= 3) {
      // a shrub about 1 m tall in a pot sunk in the grass: three or four uneven clumps of small leaves
      const y = flightTop(a) + 0.14, j = (a * 7.3 + sm * 3.1) % 1;
      for (let k = 0; k < 4; k++) {
        const q = k * 1.9 + j * 6, d = k === 3 ? 0 : 0.18;
        put(part('shrub'), ball(1, 0, 6, 4), matMul(matTranslate(X0 - sm + Math.cos(q) * d, y + 0.35 + 0.17 * k + 0.08 * j, a + Z0 + Math.sin(q) * d), matScale(0.26 - 0.03 * (k === 3 ? 1 : 0), 0.24, 0.26)));
      }
      put(part('trunk'), box(-0.03, 0, -0.03, 0.03, 0.4, 0.03), matTranslate(X0 - sm, y, a + Z0));
    }
  }
  // olive trees by Peter and Paul at the foot of the steps, and round the obelisk
  const olives: [number, number][] = [[-123.0, 27.5], [-123.0, 38.6], [-123.0, -27.5], [-123.0, -38.6]];
  for (const deg of [45, 135, 225, 315]) olives.push([16 * Math.cos(deg * RAD), 16 * Math.sin(deg * RAD)]);
  olives.forEach(([a, s], k) => {
    const t = olive(101 + k * 7919);
    const m = at(a, s, g(a, s), k * 37);
    put(part('trunk'), t.wood, m);
    put(part('olive'), t.leaves, m);
  });
  // the red hanging from the central loggia, its white field toward the square
  // over the loggia's balcony rail (facade.ts: 18.45 m), 4.1 by 6.2 m
  const ha = FACE_A + 2.6;
  part('red').add(sbox(ha, ha + 0.08, -2.05, 2.05, FLOOR_Y + 12.25, FLOOR_Y + 18.45));
  part('white').add(sbox(ha + 0.08, ha + 0.1, -1.15, 1.15, FLOOR_Y + 13.2, FLOOR_Y + 17.5));

  // the barriers: both sides of the central aisle from the obelisk's ring to the steps, and across the foot of the steps
  const panel = barrier();
  for (const s of [-3.7, 3.7]) for (let a = -28; a > PLATFORM.east + 2.5 + 2.5; a -= 2.6) put(part('barrier'), panel, at(a - 2.5, s, g(a, s)));
  for (const sg of [1, -1]) for (let s = 3.7; s < 52; s += 2.6) put(part('barrier'), panel, at(PLATFORM.east + 1.6, sg * (s + 2.5), g(PLATFORM.east + 1.6, sg * s), sg > 0 ? 90 : -90));
  // olive branches heaped behind the barriers near the obelisk, about 1 m high
  for (const [a, s] of [[-20, 9], [-20, -9], [-14, 17], [-14, -17], [14, 17], [14, -17], [20, 9], [20, -9]] as [number, number][]) {
    const y = g(a, s);
    for (let k = 0; k < 3; k++) put(part('heap'), ball(1, 0, 8, 4), matMul(matTranslate(X0 - s + (k - 1) * 0.9, y, a + Z0 + (k % 2) * 0.5), matScale(1.25, 1.0 - 0.15 * (k % 2), 0.95)));
  }

  // the camera scaffold by the Braccio di Costantino: tube, a platform at 2.4 m, a two-rail guard
  {
    const a = -125, s = -40, y = g(a, s), m = new Mesh(), t = 0.024;
    for (const x of [0, 1.5, 3]) for (const z of [0, 3]) m.add(box(x - t, 0, z - t, x + t, 3.4, z + t));
    for (const h of [0.4, 2.4, 2.9, 3.4]) for (const z of [0, 3]) m.add(box(0, h - t, z - t, 3, h + t, z + t));
    for (const h of [0.4, 2.4, 2.9, 3.4]) for (const x of [0, 3]) m.add(box(x - t, h - t, 0, x + t, h + t, 3));
    m.add(box(0, 2.36, 0, 3, 2.42, 3));
    put(part('steel'), m, at(a, s, y));
  }

  // two giant screens before the colonnade, turned toward the crowd
  for (const sg of [1, -1]) {
    const a = -40, s = sg * (OVAL_HALF.across - 17), y = g(a, s), m = new Mesh(), face = new Mesh();
    m.add(box(-4.7, 2.9, -0.25, 4.7, 8.2, 0.05));
    for (const x of [-2.6, 2.6]) m.add(box(x - 0.25, 0, -0.6, x + 0.25, 2.9, 0.1));
    face.add(box(-4.5, 3.1, 0.05, 4.5, 8.0, 0.09));
    // toward the axis and a little east, where the crowd stands
    const turn = sg > 0 ? 90 - 31 : -90 + 31;
    put(part('frame'), m, at(a, s, y, turn));
    put(part('screen'), face, at(a, s, y, turn));
  }

  // the grey press grandstand beside the north corridor, five tiers rising away from the axis
  {
    const a0 = -88, a1 = -104, s0 = -38, y = g((a0 + a1) / 2, s0);
    for (let k = 0; k < 5; k++) part('stand').add(sbox(a0, a1, s0 - 1.6 * k, s0 - 1.6 * (k + 1), y, y + 0.8 * (k + 1)));
    part('stand').add(sbox(a0, a1, s0 - 7.9, s0 - 8.0, y + 4, y + 5.1));
  }

  const MATS: Record<string, { color: number; roughness: number; metalness?: number; emissive?: number }> = {
    white: { color: 0xf0eee8, roughness: 0.62 },
    dais: { color: 0xd9d4c8, roughness: 0.8 },
    soffit: { color: 0xeeece6, roughness: 0.7, emissive: 0x4a4843 },
    wood: { color: 0x5b3b24, roughness: 0.55 },
    gilt: { color: 0xb38b3c, roughness: 0.35, metalness: 0.7 },
    red: { color: 0x8a1a1c, roughness: 0.85 },
    grass: { color: 0x587236, roughness: 0.95 },
    path: { color: 0xdcd6c8, roughness: 0.8 },
    shrub: { color: 0x4b5d37, roughness: 0.95 },
    trunk: { color: 0x5c5347, roughness: 0.95 },
    olive: { color: 0x7d8866, roughness: 0.9 },
    heap: { color: 0x6f7b5a, roughness: 0.95 },
    barrier: { color: 0xe9e8e3, roughness: 0.55, metalness: 0.2 },
    steel: { color: 0xa2a6a8, roughness: 0.45, metalness: 0.65 },
    frame: { color: 0x1e2023, roughness: 0.6 },
    screen: { color: 0x10151c, roughness: 0.25, emissive: 0x1a2532 },
    stand: { color: 0x8c8f92, roughness: 0.8 },
  };
  const pieces: Record<string, number> = {};
  let triangles = 0;
  for (const [k, m] of Object.entries(parts)) {
    m.finish();
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(m.p), 3));
    geo.setAttribute('normal', new BufferAttribute(new Float32Array(m.n), 3));
    geo.setIndex(new BufferAttribute(new Uint32Array(m.i), 1));
    geo.computeBoundingSphere();
    const spec = MATS[k];
    const mat = new MeshStandardNodeMaterial({ color: spec.color, roughness: spec.roughness, metalness: spec.metalness ?? 0 });
    if (spec.emissive !== undefined) mat.emissive.set(spec.emissive);
    const mesh = new ThreeMesh(geo, mat);
    mesh.name = `dress.${k}`;
    mesh.castShadow = k !== 'screen' && k !== 'path' && k !== 'grass';
    mesh.receiveShadow = true;
    ctx.world.add(mesh);
    pieces[k] = m.triangles;
    triangles += m.triangles;
  }
  ctx.shadows.invalidate();
  return { triangles, pieces };
}
