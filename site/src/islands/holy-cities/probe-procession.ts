// PROBE (behind ?probe=crowd, with probe-crowd.ts): the Palm Sunday procession and the altar's canopy on the sagrato.
//
// WHAT IT IS
//   About a hundred clergy in two files walking up the central aisle from the obelisk to the foot of the altar at the
//   top of the steps, at WALK metres a second: priests first, in white albs with red stoles, then the cardinals in
//   red chasubles and white mitres (the order of a procession is the junior first); each carries a tall plaited golden
//   palm held upright. Jack's frames: rome-first-20250413-007 (10:19, the cardinals: red chasubles, white mitres, the
//   palms plaited and gold, held upright and taller than the mitres) and -004 (priests in white albs with red stoles).
//   Before it moves the column stands round the obelisk inside the bollards and back along an aisle through the
//   standing crowd east of it (probe-crowd.ts leaves that aisle). When the head reaches the altar the column stops
//   where it is. The canopy: frame -001 (09:12): a white flat canopy over the altar at the top of the steps in front
//   of the middle door.
//
// THE CLOCK. Its own: (START + island time) mod PERIOD seconds, the head at the obelisk's west side at 0. The
//   address's ?procession=<seconds> holds it at that time (for frames).
//
// ESTIMATED: the files' spacing (1.7 m apart, 1.6 m between ranks), the order and the split (twenty ranks of priests,
//   thirty of cardinals), the walking speed (the brief's 1 m/s; a procession is often slower), every proportion of a
//   figure, the palm's height (2.7 m at its top) and plaiting, the canopy's size (21 by 9.6 m, 7.4 m clear) and its
//   posts, the altar's size. The steps follow basilica-front.ts (25 steps from the floor to the foot, the top step
//   173.3 m west of the obelisk).
import { BufferAttribute, BufferGeometry, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh as ThreeMesh, MeshStandardNodeMaterial, Vector3 } from 'three/webgpu';
import { attribute, color, mix, select } from 'three/tsl';
import type { IslandContext, TslNode } from '../types';
import { DOME_ALONG, FLOOR_Y, SLAB } from './frame';
import { Mesh, ball, box, lathe, matMul, matRotX, matScale, matTranslate, tube, type P2, type V3 } from './geom';
import { STEPS_FOOT_Y, groundY } from './levels';

/** Metres a second, ranks, metres between ranks and between the files. */
const WALK = 1.0;
const RANKS = 50;
const PRIEST_RANKS = 20;
const SPACING = 1.6;
const FILE = 0.85;
/** The clock: where it starts when it runs, and how long before it starts again. */
const START = 30;
const PERIOD = 200;
/** The obelisk's ring the column walks round, metres. */
const ROUND = 13.5;
/** The steps (basilica-front.ts): the top step and the foot, metres along the axis; 25 steps; the sagrato's level. */
const TOP_A = 149.6 + DOME_ALONG;
const FOOT_A = 172.8 + DOME_ALONG;
const N_STEPS = 25;
const SAGRATO_Y = FLOOR_Y - 0.02;
/** Where the head stops: the foot of the altar. */
const END_A = -176.2;

const WORLD_Z0 = -(SLAB.a0 + SLAB.a1) / 2;
const WORLD_X0 = (SLAB.s0 + SLAB.s1) / 2;

/** The paving or the step under a point of the axis region (site coordinates). */
function floorAt(a: number, s: number): number {
  if (a >= FOOT_A) return groundY(a, s);
  if (a <= TOP_A) return SAGRATO_Y;
  const going = (FOOT_A - TOP_A) / N_STEPS, rise = (SAGRATO_Y - STEPS_FOOT_Y) / N_STEPS;
  return SAGRATO_Y - Math.floor((a - TOP_A) / going) * rise;
}

/** One file's path in site coordinates, sampled about every half metre, with the arc length at each point. */
function path(side: number): { a: number[]; s: number[]; L: number[]; head: number } {
  const pts: [number, number][] = [];
  const o = side * FILE;
  for (let a = 64; a > ROUND; a -= 0.5) pts.push([a, o]);
  for (let k = 0; k <= 60; k++) {
    const f = (Math.PI * k) / 60;
    pts.push([ROUND * Math.cos(f), o + side * ROUND * Math.sin(f)]);
  }
  const headAt = pts.length - 1;
  for (let a = -ROUND - 0.5; a >= END_A; a -= 0.5) pts.push([a, o]);
  const A = pts.map((p) => p[0]), S = pts.map((p) => p[1]);
  const L = [0];
  for (let k = 1; k < pts.length; k++) L.push(L[k - 1] + Math.hypot(A[k] - A[k - 1], S[k] - S[k - 1]));
  return { a: A, s: S, L, head: L[headAt] };
}

const PART = { alb: 0, red: 1, skin: 2, hair: 3, mitre: 4, gold: 5, shoe: 6 } as const;
function tag(m: Mesh, part: number): Mesh {
  m.t = [];
  for (let k = 0; k < m.p.length; k += 3) m.t.push(part, 0);
  return m;
}
/** The plaited golden palm, held upright in front of the chest; its foot at y 0.78. */
function palm(): Mesh {
  const m = new Mesh();
  const line: V3[] = [];
  for (let k = 0; k <= 16; k++) line.push([-0.05 + 0.004 * Math.sin(k), 0.78 + (1.62 * k) / 16, 0.3 + 0.002 * k]);
  m.add(tube(line, (k) => (k % 2 ? 0.03 : 0.019) * (1 - k / 40), 5, [1, 0, 0]));
  // the top: thin plaited blades fanning out and curling
  for (let j = 0; j < 7; j++) {
    const turn = (j / 7) * 2 * Math.PI;
    const out: V3 = [Math.cos(turn), 0, Math.sin(turn)];
    const blade: V3[] = [];
    for (let k = 0; k <= 4; k++) {
      const u = k / 4;
      blade.push([-0.05 + out[0] * 0.16 * u * u, 2.3 + 0.42 * u + (j % 2) * 0.08, 0.33 + out[2] * 0.16 * u * u]);
    }
    m.add(tube(blade, (k) => 0.012 * (1 - k / 5), 3, [0, 0, 1]));
  }
  return tag(m, PART.gold);
}
function headWith(cy: number, mitre: boolean): Mesh {
  const m = new Mesh();
  m.add(tag(ball(0.1, 0, 8, 6).moved(matMul(matTranslate(0, cy, 0.008), matScale(0.9, 1.1, 1))), PART.skin));
  if (mitre) {
    const prof: P2[] = [[0.098, cy + 0.03], [0.104, cy + 0.1], [0.09, cy + 0.26], [0.05, cy + 0.36], [0.0001, cy + 0.4]];
    m.add(tag(lathe(prof, { segments: 8, crease: 40 }).moved(matScale(1, 1, 0.66)), PART.mitre));
  } else {
    m.add(tag(ball(0.104, 0, 8, 3).moved(matMul(matTranslate(0, cy + 0.02, -0.01), matScale(0.92, 0.75, 1.02))), PART.hair));
  }
  return m;
}
/** A cardinal: the alb below a red chasuble that falls over the arms, a white mitre, the hands at the palm. */
function cardinal(): Mesh {
  const m = new Mesh();
  m.add(tag(lathe([[0.17, 0], [0.2, 0.05], [0.2, 0.62]], { segments: 10 }), PART.alb));
  m.add(tag(box(-0.13, 0, -0.04, 0.13, 0.06, 0.16, ['y-']), PART.shoe));
  const chas: P2[] = [[0.36, 0.44], [0.37, 0.6], [0.35, 1.0], [0.27, 1.32], [0.18, 1.45], [0.06, 1.5]];
  m.add(tag(lathe(chas, { segments: 12, crease: 50 }).moved(matScale(1, 1, 0.55)), PART.red));
  m.add(tag(lathe([[0.05, 1.45], [0.048, 1.55]], { segments: 6 }), PART.skin));
  m.add(headWith(1.62, true));
  for (const [x, y] of [[-0.08, 1.02], [-0.03, 1.12]] as [number, number][]) m.add(tag(ball(0.045, 0, 6, 4).moved(matTranslate(x, y, 0.3)), PART.skin));
  m.add(palm());
  return m;
}
/** A priest: a white alb to the feet, a red stole down the front, white sleeves to the hands at the palm. */
function priest(): Mesh {
  const m = new Mesh();
  const alb: P2[] = [[0.2, 0], [0.23, 0.06], [0.21, 0.5], [0.18, 1.0], [0.2, 1.34], [0.17, 1.44], [0.06, 1.49]];
  m.add(tag(lathe(alb, { segments: 12, crease: 50 }).moved(matScale(1, 1, 0.62)), PART.alb));
  m.add(tag(box(-0.13, 0, -0.04, 0.13, 0.06, 0.18, ['y-']), PART.shoe));
  for (const sx of [-1, 1]) m.add(tag(box(sx * 0.075 - 0.035, 0.55, 0.112, sx * 0.075 + 0.035, 1.38, 0.13, ['y-']).moved(matRotX(-0.02)), PART.red));
  m.add(tag(lathe([[0.05, 1.42], [0.048, 1.55]], { segments: 6 }), PART.skin));
  m.add(headWith(1.62, false));
  for (const sx of [-1, 1]) {
    const hand: V3 = [sx < 0 ? -0.08 : -0.03, sx < 0 ? 1.02 : 1.12, 0.3];
    m.add(tag(tube([[sx * 0.2, 1.4, 0], [sx * 0.23, 1.12, 0.02], hand], (k) => [0.06, 0.055, 0.05][k], 6, [1, 0, 0]), PART.alb));
    m.add(tag(ball(0.045, 0, 6, 4).moved(matTranslate(...hand)), PART.skin));
  }
  m.add(palm());
  return m;
}
function geometryOf(m: Mesh): BufferGeometry {
  m.finish();
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(m.p), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(m.n), 3));
  const part = new Float32Array(m.vertices);
  for (let k = 0; k < part.length; k++) part[k] = m.t[k * 2];
  g.setAttribute('part', new BufferAttribute(part, 1));
  g.setIndex(new BufferAttribute(new Uint32Array(m.i), 1));
  g.computeBoundingSphere();
  return g;
}
function clergyMaterial(): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial({ roughness: 0.74, metalness: 0 });
  const part: TslNode = attribute('part', 'float');
  const tone: TslNode = attribute('tone', 'vec4');
  const skin = mix(color(0xe0bca6), color(0x7a5038), tone.x);
  const hair = mix(color(0x1e1a17), color(0xb4b0a8), tone.y);
  m.colorNode = select(
    part.lessThan(0.5),
    color(0xefece4),
    select(part.lessThan(1.5), color(0xbd1820), select(part.lessThan(2.5), skin, select(part.lessThan(3.5), hair, select(part.lessThan(4.5), color(0xf4f1e8), select(part.lessThan(5.5), color(0xd8b452), color(0x141210)))))),
  );
  return m;
}

export interface ProcessionInfo {
  figures: number;
  priests: number;
  cardinals: number;
  /** seconds on its clock now, and whether the address holds it */
  clock: () => number;
  held: boolean;
  /** the head's place now, metres along the axis (negative west of the obelisk) */
  head: () => number;
  triangles: { priest: number; cardinal: number; canopy: number };
}

/** Adds the procession and the canopy to the island's world. */
export function addProcession(ctx: IslandContext, _hour: string): ProcessionInfo {
  const q = ctx.query;
  const heldAt = q.get('procession');
  const held = heldAt !== null && heldAt !== '' && Number.isFinite(Number(heldAt));
  const files = [-1, 1].map(path);
  const material = clergyMaterial();
  const kinds = [
    { g: geometryOf(priest()), ranks: [0, PRIEST_RANKS] },
    { g: geometryOf(cardinal()), ranks: [PRIEST_RANKS, RANKS] },
  ];
  let seed = 9;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const meshes = kinds.map(({ g, ranks }) => {
    const n = (ranks[1] - ranks[0]) * 2;
    const tone = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) tone.set([Math.pow(rand(), 1.5), rand() < 0.5 ? 0.85 + 0.15 * rand() : 0.4 * rand(), 0, 0], i * 4);
    g.setAttribute('tone', new InstancedBufferAttribute(tone, 4));
    const mesh = new InstancedMesh(g, material, n);
    mesh.name = 'probe.procession';
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.renderOrder = ctx.order.ground;
    ctx.world.add(mesh);
    return { mesh, ranks };
  });

  const M = new Matrix4(), R = new Matrix4(), P = new Vector3();
  let clock = held ? Number(heldAt) : START;
  /** A file's point and heading at arc length L (clamped to its ends). */
  const at = (f: (typeof files)[number], L: number): [number, number, number] => {
    const { a, s } = f;
    const Ls = f.L;
    const x = Math.min(Ls[Ls.length - 1], Math.max(0, L));
    let lo = 0, hi = Ls.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (Ls[mid] <= x) lo = mid;
      else hi = mid;
    }
    const k = (x - Ls[lo]) / Math.max(1e-6, Ls[hi] - Ls[lo]);
    const pa = a[lo] + (a[hi] - a[lo]) * k, ps = s[lo] + (s[hi] - s[lo]) * k;
    // heading: the way the file goes, in the world (x = -south, z = along + z0)
    const heading = Math.atan2(-(s[hi] - s[lo]), a[hi] - a[lo]);
    return [pa, ps, heading];
  };
  const place = (t: number) => {
    for (const { mesh, ranks } of meshes) {
      let i = 0;
      for (let r = ranks[0]; r < ranks[1]; r++)
        for (const f of files) {
          const end = f.L[f.L.length - 1] - r * SPACING;
          const L = Math.min(f.head + WALK * t - r * SPACING, end);
          const [pa, ps, heading] = at(f, L);
          const moving = L < end && t >= 0;
          const phase = (L / 0.72) * Math.PI;
          const bob = moving ? 0.022 * Math.abs(Math.sin(phase)) : 0;
          const sway = moving ? 0.025 * Math.sin(phase) : 0;
          P.set(WORLD_X0 - ps, floorAt(pa, ps) + bob, pa + WORLD_Z0);
          M.makeRotationY(heading).multiply(R.makeRotationZ(sway)).setPosition(P);
          mesh.setMatrixAt(i++, M);
        }
      mesh.instanceMatrix.needsUpdate = true;
    }
  };
  place(clock);
  ctx.onFrame((_dt, t) => {
    clock = held ? Number(heldAt) : (START + t) % PERIOD;
    place(clock);
  });

  // the canopy over the altar, and the altar (frame -001)
  const white = new MeshStandardNodeMaterial({ color: 0xf0eee8, roughness: 0.62, metalness: 0 });
  const site = (a0: number, a1: number, s0: number, s1: number, y0: number, y1: number): Mesh => box(WORLD_X0 - Math.max(s0, s1), y0, Math.min(a0, a1) + WORLD_Z0, WORLD_X0 - Math.min(s0, s1), y1, Math.max(a0, a1) + WORLD_Z0);
  const canopy = new Mesh();
  const Y = SAGRATO_Y;
  canopy.add(site(-173.4, -183.4, -10.6, 10.6, Y + 7.4, Y + 8.25));
  for (const a of [-173.9, -182.9]) for (const s of [-10.1, 10.1]) canopy.add(site(a - 0.14, a + 0.14, s - 0.14, s + 0.14, Y, Y + 7.4));
  canopy.add(site(-178.4, -179.6, -1.75, 1.75, Y, Y + 1.02));
  canopy.add(site(-177.9, -178.2, -3.3, -3.18, Y, Y + 2.6));
  canopy.add(site(-177.9, -178.2, -3.75, -2.7, Y + 2.1, Y + 2.2));
  canopy.finish();
  const cg = new BufferGeometry();
  cg.setAttribute('position', new BufferAttribute(new Float32Array(canopy.p), 3));
  cg.setAttribute('normal', new BufferAttribute(new Float32Array(canopy.n), 3));
  cg.setIndex(new BufferAttribute(new Uint32Array(canopy.i), 1));
  cg.computeBoundingSphere();
  const cm = new ThreeMesh(cg, white);
  cm.name = 'probe.canopy';
  cm.castShadow = true;
  cm.receiveShadow = true;
  ctx.world.add(cm);

  const firstFile = files[0];
  return {
    figures: RANKS * 2,
    priests: PRIEST_RANKS * 2,
    cardinals: (RANKS - PRIEST_RANKS) * 2,
    clock: () => clock,
    held,
    head: () => at(firstFile, Math.min(firstFile.head + WALK * clock, firstFile.L[firstFile.L.length - 1]))[0],
    triangles: { priest: kinds[0].g.index!.count / 3, cardinal: kinds[1].g.index!.count / 3, canopy: canopy.triangles },
  };
}
