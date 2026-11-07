// The water's edge of the town, along the strip the tripod looks down (map x -45..75, y 15..258): the boathouses
// rebuilt on their fitted footprints and heights (buildings.json; town.ts leaves them out), the quay's wall where
// built ground meets the lake, and the timber that stands in the water: landing stages, mooring posts, a slipway,
// the plank fence on its low wall. Materials and habits are read from the stack photograph
// (hallstatt-apr-20250428-001); which of its boathouses is which fitted footprint is a judgment (the log).
// `?edge=0` turns all of it off and gives the fitted town its boathouses back.
import * as THREE from 'three/webgpu';
import { BASE, type Cut } from './cut';
import { col, frame, Kit, type Frame, type M2, type M3 } from './boathouses-kit';
import { edgeMaterial, PART } from './boathouses-material';
import type { Env } from './light';
import { drawnGround } from './near-field';
import { Build } from './town-material';

interface Apron { kind: 'stone' | 'piles'; depth: number; hw?: number; tall?: number; rail?: number[] }
interface Look {
  says: string;
  wood: number; weather: number; roof: 'shingle' | 'sheet'; roofC: number;
  front: 'open' | 'doors' | 'shelter';
  /** the share of the footprint across the ridge this house takes, -1..1 (a footprint that is two houses) */
  slice?: [number, number];
  apron?: Apron; windows?: number; ring?: boolean; over?: number; baseTop?: number; lift?: number; doorW?: number; boat?: number;
  /** it stands back from the water on the quay: its door's sill */
  sill?: number;
}

// By OpenStreetMap way id. Heights and plans are the fit's; these are what the photograph shows of each.
const LOOKS: Record<number, Look[]> = {
  // north of the church, at the water: one footprint, two houses under their own gables on one stone footing
  270158627: [
    { says: 'the grey one', wood: 0x8a887e, weather: 0.95, roof: 'shingle', roofC: 0x6d6c64, front: 'open', slice: [-1, 0.04], boat: 0xb9c0bd, over: 0.7 },
    { says: 'the red-brown one', wood: 0x7b4d36, weather: 0.3, roof: 'shingle', roofC: 0x54534d, front: 'doors', slice: [0.04, 1], apron: { kind: 'stone', depth: 1.1 }, lift: 0.3, over: 0.6, doorW: 2.4 },
  ],
  // on the bank north of the tripod: a boarded room over a stone boat cellar
  270158629: [{ says: 'the tall one on the bank', wood: 0x6f5a45, weather: 0.6, roof: 'shingle', roofC: 0x5b5a55, front: 'open', baseTop: 2.9, sill: 1.06, windows: 2, doorW: 2.6, boat: 0x7f8f96 }],
  // the big one by the slipway
  329761904: [{ says: 'the big one by the slipway', wood: 0x6e4c35, weather: 0.32, roof: 'sheet', roofC: 0x7b8479, front: 'doors', windows: 2, apron: { kind: 'stone', depth: 0.9 }, over: 0.85, doorW: 3.0 }],
  // before the hotel's garden: an open shelter on posts, and the low shed beside it
  356457057: [{ says: 'the open shelter', wood: 0x6a5a48, weather: 0.7, roof: 'sheet', roofC: 0x7d8a8c, front: 'shelter', apron: { kind: 'piles', depth: 2.6, tall: 1.1, rail: [-1] } }],
  356457059: [{ says: 'the low shed', wood: 0x6b5745, weather: 0.6, roof: 'sheet', roofC: 0x6f7b7a, front: 'open', doorW: 1.7, boat: 0xc7c9c2 }],
  // the small dark one by the ferry, with the life-ring and the landing stage
  1047514602: [{ says: 'the small dark one with the life-ring', wood: 0x3b2d23, weather: 0.12, roof: 'shingle', roofC: 0x62655f, front: 'doors', windows: 2, ring: true, apron: { kind: 'piles', depth: 4.2, hw: 2.7, tall: 1.35, rail: [1] }, doorW: 1.8, over: 0.55 }],
};

/** Is this building (by its OpenStreetMap way id) drawn here in place of the fitted town's version? */
export function isBoathouse(osm: number): boolean {
  return osm in LOOKS;
}

type Ground = (e: number, n: number) => number;
interface Fitted { osm: number; f: Frame; L: number; W: number; face: 'end' | 'side'; ground: number; groundHigh: number; eave: number; ridge: number; roof: string; seed: number }
/** a boat's way in from the lake: the quay's wall stops for it */
interface Rect { f: Frame; a0: number; a1: number; hw: number }

const STONE_C = col(0xa7a598), COPE_C = col(0xb9b7ab), PILE_C = col(0x57483a), DARK_C = col(0x2b2520), VOID_C = col(0x1d1914); // the dark inside an open boathouse: deep, but the daylight bounced in keeps it off pure black

/** The fitted boathouses this module rebuilds: each one's footprint as a rectangle on its ridge, and its heights. */
async function fitted(g: Ground): Promise<Fitted[]> {
  const [jr, br] = await Promise.all([fetch(`${BASE}/buildings.json`), fetch(`${BASE}/buildings.bin`)]);
  if (!jr.ok || !br.ok) return [];
  const doc = await jr.json();
  const buf = await br.arrayBuffer();
  const block = (n: string) => doc.layout.blocks.find((b: { name: string }) => b.name === n);
  const P = new Float32Array(buf, block('position').offset, block('position').count * 3);
  const PT = new Uint8Array(buf, block('part').offset, block('part').count);
  const I = new Uint32Array(buf, block('index').offset, block('index').count);
  const out: Fitted[] = [];
  for (const b of doc.buildings) {
    if (!(b.osm in LOOKS)) continue;
    // the footprint: the walls' feet
    let low = Infinity;
    const wall = (v: number) => PT[v] === 0 || PT[v] === 4;
    for (let k = 0; k < b.index_count; k++) { const v = I[b.first_index + k]; if (wall(v)) low = Math.min(low, P[v * 3 + 2]); }
    const pts: M2[] = [];
    for (let k = 0; k < b.index_count; k++) { const v = I[b.first_index + k]; if (wall(v) && P[v * 3 + 2] < low + 0.05) pts.push([P[v * 3], P[v * 3 + 1]]); }
    if (pts.length < 3) continue;
    // its long axis, and the ridge along it or across it as the fit says
    const cx = pts.reduce((s, q) => s + q[0], 0) / pts.length, cy = pts.reduce((s, q) => s + q[1], 0) / pts.length;
    let sxx = 0, syy = 0, sxy = 0;
    for (const q of pts) { sxx += (q[0] - cx) ** 2; syy += (q[1] - cy) ** 2; sxy += (q[0] - cx) * (q[1] - cy); }
    let axis = 90 - THREE.MathUtils.radToDeg(0.5 * Math.atan2(2 * sxy, sxx - syy));
    if (b.ridge_bearing != null) {
      const off = Math.abs((((b.ridge_bearing - axis) % 180) + 270) % 180 - 90);
      if (off > 45) axis += 90;
    }
    const span = (fr: Frame) => {
      let a0 = Infinity, a1 = -Infinity, n0 = Infinity, n1 = -Infinity;
      for (const q of pts) {
        const al = (q[0] - cx) * fr.a[0] + (q[1] - cy) * fr.a[1], ac = (q[0] - cx) * fr.n[0] + (q[1] - cy) * fr.n[1];
        a0 = Math.min(a0, al); a1 = Math.max(a1, al); n0 = Math.min(n0, ac); n1 = Math.max(n1, ac);
      }
      return { c: fr.at((a0 + a1) / 2, (n0 + n1) / 2), L: (a1 - a0) / 2, W: (n1 - n0) / 2 };
    };
    const s = span(frame([cx, cy], axis));
    // which face is the lake's: the one with the lowest ground a few metres out from it
    const f0 = frame(s.c, axis);
    const tries: [number, 'end' | 'side', number][] = [
      [g(...f0.at(s.L + 3, 0)), 'end', 0], [g(...f0.at(-s.L - 3, 0)), 'end', 180], [g(...f0.at(0, s.W + 3)), 'side', 0], [g(...f0.at(0, -s.W - 3)), 'side', 180],
    ];
    tries.sort((x, y) => x[0] - y[0]);
    out.push({ osm: b.osm, f: frame(s.c, axis + tries[0][2]), L: s.L, W: s.W, face: tries[0][1], ground: b.ground, groundHigh: b.ground_high, eave: b.eave, ridge: b.ridge, roof: b.roof, seed: (b.seed % 1000) / 1000 });
  }
  return out;
}

/** A deck of planks on round posts: from a0 to a1 along the frame, hw to either side, its top at `top`. */
function stage(k: Kit, f: Frame, a0: number, a1: number, hw: number, top: number, o: { wood: THREE.Color; seed: number; tall?: number; rail?: number[] }) {
  k.habit = [0.8, 99, o.seed];
  k.prism([f.at(a0, -hw), f.at(a1, -hw), f.at(a1, hw), f.at(a0, hw)], top - 0.07, top, PART.PLANK, o.wood, [PART.PLANK, o.wood], true, f.n);
  for (const s of [-1, 1]) k.beam([...f.at(a0, s * (hw - 0.22)), top - 0.16], [...f.at(a1, s * (hw - 0.22)), top - 0.16], 0.17, PART.PLAIN, DARK_C);
  const bays = Math.max(1, Math.round((a1 - a0) / 2.3));
  const bay = (a1 - a0 - 0.3) / bays;
  for (let i = 0; i <= bays; i++) {
    const al = a0 + 0.15 + bay * i;
    for (const s of [-1, 1]) {
      const [e, n] = f.at(al, s * (hw - 0.1));
      const head = i === bays && o.tall;
      k.habit = [0.8, 99, (o.seed + i * 0.37 + s * 0.11 + 1) % 1];
      k.post(e, n, -1.3, head ? top + o.tall! * (s < 0 ? 1 : 0.8) : top - 0.07, head ? 0.15 : 0.11, PILE_C, { turn: i * 0.3 });
      if (i < bays) k.beam([e, n, 0.14], [...f.at(al + bay, s * (hw - 0.1)), top - 0.3], 0.08, PART.PLAIN, DARK_C);
    }
    k.beam([...f.at(al, -hw + 0.03), top - 0.31], [...f.at(al, hw - 0.03), top - 0.31], 0.14, PART.PLAIN, DARK_C);
  }
  // rails: -1 the left side, 1 the right, 0 the far end
  const railC = o.wood.clone().multiplyScalar(0.8);
  for (const s of o.rail ?? []) {
    const A: M2 = s === 0 ? f.at(a1 - 0.07, -hw + 0.07) : f.at(a0 + 0.07, s * (hw - 0.07)), Q: M2 = s === 0 ? f.at(a1 - 0.07, hw - 0.07) : f.at(a1 - 0.07, s * (hw - 0.07));
    const len = Math.hypot(Q[0] - A[0], Q[1] - A[1]), nP = Math.max(1, Math.round(len / 1.6));
    for (let i = 0; i <= nP; i++) k.post(A[0] + ((Q[0] - A[0]) * i) / nP, A[1] + ((Q[1] - A[1]) * i) / nP, top, top + 1.02, 0.05, railC, { sides: 4, part: PART.PLAIN, turn: 0.5 });
    for (const y of [0.98, 0.52]) k.beam([...A, top + y], [...Q, top + y], 0.07, PART.PLANK, railC);
  }
}

/** One boathouse on its fitted rectangle: stone under it, boards, its lake face, a roof with eaves. Returns the
 *  boat's way in where it is open to the lake, so the quay's wall can stop for it. */
function house(k: Kit, g: Ground, F: Fitted, look: Look, nth: number): Rect | null {
  const [s0, s1] = look.slice ?? [-1, 1];
  const sliced = !!look.slice;
  const f = frame(F.f.at(0, ((s0 + s1) / 2) * F.W), F.f.bearing);
  const L = F.L, W = ((s1 - s0) / 2) * F.W - (sliced ? 0.02 : 0);
  const seed = (F.seed + nth * 0.41) % 1;
  const wood = col(look.wood), roofC = col(look.roofC), trim = col(look.wood, 0.62), doorC = col(look.wood, 0.8);
  const roofPart = look.roof === 'sheet' ? PART.SHEET : PART.SHINGLE;
  const baseTop = look.baseTop ?? Math.max((F.ground + F.groundHigh) / 2 + 0.3, 1.1);
  const eave = F.eave + (look.lift ?? 0);
  const kind = F.roof === 'flat' ? 'flat' : F.roof === 'mono-pitch' ? 'mono' : 'gable';
  // (a fit that found a tree gives a spire: no boathouse roof is steeper than about 32 degrees, nor flatter than 14)
  const ridge = kind === 'gable' ? Math.min(Math.max(F.ridge, eave + 0.25 * W), eave + 0.62 * W) : kind === 'mono' ? Math.min(F.ridge, eave + 0.5 * W) : eave;
  const top = eave - 0.11;
  const C = (sa: number, sn: number): M2 => f.at(sa * L, sn * W);
  const inside: M3 = [f.c[0], f.c[1], (baseTop + top) / 2];
  const lakeEnd = F.face === 'end';
  const wet = look.sill === undefined && g(...(lakeEnd ? f.at(L + 1.3, 0) : f.at(0, W + 1.3))) < 0.25;

  // the footing: dressed stone, a hand proud of the boards
  k.habit = [0.4, 99, seed];
  const yb = Math.min(F.ground - 0.6, -0.9);
  const B = (sa: number, sn: number): M2 => f.at(sa * (L + 0.08), sn * (W + 0.08));
  k.prism([B(-1, -1), B(1, -1), B(1, 1), B(-1, 1)], yb, baseTop, PART.STONE, STONE_C, [PART.STONE, COPE_C]);

  // the roof
  const over = look.over ?? 0.65, gab = 0.5;
  const under: M3 = [f.c[0], f.c[1], baseTop];
  k.habit = [0.5, 99, seed];
  const highTop = (sn: number) => (kind === 'mono' && sn < 0 ? ridge - 0.11 : top);
  if (kind === 'gable') {
    const slope = (ridge - eave) / W;
    for (const s of [-1, 1]) {
      const lo = eave - slope * over;
      k.slab([...f.at(-L - gab, 0), ridge], [...f.at(L + gab, 0), ridge], [...f.at(L + gab, s * (W + over)), lo], [...f.at(-L - gab, s * (W + over)), lo], roofPart, roofC, trim, under);
    }
    k.beam([...f.at(-L - gab, 0), ridge + 0.02], [...f.at(L + gab, 0), ridge + 0.02], 0.15, PART.PLAIN, col(look.roofC, 0.7));
  } else if (kind === 'mono') {
    const slope = (ridge - eave) / (2 * W);
    k.slab([...f.at(-L - gab, -W - over * 0.5), ridge + slope * over * 0.5], [...f.at(L + gab, -W - over * 0.5), ridge + slope * over * 0.5], [...f.at(L + gab, W + over), eave - slope * over], [...f.at(-L - gab, W + over), eave - slope * over], roofPart, roofC, trim, under);
  } else {
    k.slab([...f.at(-L - 0.35, -W - 0.35), eave], [...f.at(L + 0.45, -W - 0.35), eave], [...f.at(L + 0.45, W + 0.35), eave - 0.06], [...f.at(-L - 0.35, W + 0.35), eave - 0.06], roofPart, roofC, trim, under);
  }

  // the walls: upright boards; an open shelter has posts, a boarded back and a rail
  const ends = (e: number): M3[] => kind === 'gable'
    ? [[...C(e, -1), baseTop], [...C(e, 1), baseTop], [...C(e, 1), top], [...f.at(e * L, 0), ridge - 0.11], [...C(e, -1), top]]
    : [[...C(e, -1), baseTop], [...C(e, 1), baseTop], [...C(e, 1), top], [...C(e, -1), highTop(-1)]];
  if (look.front === 'shelter') {
    k.habit = [look.weather, top - baseTop, seed];
    k.face(ends(-1), PART.BOARD, wood, inside, undefined, true); // its inside is seen through the open side
    const n = Math.max(2, Math.round((2 * L) / 2.4));
    for (const s of [-1, 1]) {
      for (let i = 0; i <= n; i++) k.box(f, -L + 0.1 + ((2 * L - 0.2) * i) / n, s * (W - 0.1), 0.075, 0.075, baseTop, highTop(s), PART.PLANK, trim);
      k.habit = [look.weather, 99, seed];
      k.face([[...C(-1, s), baseTop], [...C(1, s), baseTop], [...C(1, s), baseTop + 0.95], [...C(-1, s), baseTop + 0.95]], PART.BOARD, wood, inside, undefined, true);
      k.beam([...C(-1, s), baseTop + 0.98], [...C(1, s), baseTop + 0.98], 0.09, PART.PLANK, trim);
    }
    k.face([[...C(-1, -1), baseTop + 0.02], [...C(1, -1), baseTop + 0.02], [...C(1, 1), baseTop + 0.02], [...C(-1, 1), baseTop + 0.02]], PART.PLANK, col(look.wood, 0.9), [f.c[0], f.c[1], -5], f.n);
  } else {
    for (const s of [-1, 1]) {
      k.habit = [look.weather, highTop(s) - baseTop, seed];
      k.face([[...C(-1, s), baseTop], [...C(1, s), baseTop], [...C(1, s), highTop(s)], [...C(-1, s), highTop(s)]], PART.BOARD, wood, inside);
    }
    k.habit = [look.weather, (kind === 'gable' ? ridge : eave) - baseTop, seed];
    for (const e of [-1, 1]) k.face(ends(e), PART.BOARD, wood, inside);
    // corner boards
    k.habit = [look.weather * 0.6, 99, seed];
    const walls: [M2, M2, number][] = [[C(-1, -1), C(1, -1), highTop(-1)], [C(-1, 1), C(1, 1), top], [C(-1, -1), C(-1, 1), top], [C(1, -1), C(1, 1), top]];
    for (const [A, Q, y] of walls) {
      const len = Math.hypot(Q[0] - A[0], Q[1] - A[1]);
      for (const at of [0.065, len - 0.065]) k.panel(A, Q, f.c, at, baseTop, 0.13, y - baseTop, 0.03, PART.PLANK, trim, true);
    }

    // the lake face: the boat's way in, open and dark or behind doors; a loft hatch in a tall gable
    const A = lakeEnd ? C(1, -1) : C(-1, 1), Q = C(1, 1);
    const width = lakeEnd ? 2 * W : 2 * L;
    const dw = Math.min(width - 0.8, look.doorW ?? 3.0);
    const sill = look.front === 'open' && wet ? -0.4 : look.front === 'open' && look.baseTop ? look.sill ?? Math.max(0.5, F.ground + 0.25) : baseTop;
    const head = look.baseTop && look.front === 'open' ? baseTop - 0.3 : Math.min(top - 0.2, baseTop + 2.3);
    const at = width / 2;
    if (look.front === 'open') {
      k.panel(A, Q, f.c, at, sill, dw, head - sill, 0.1, PART.PLAIN, VOID_C);
      if (look.boat) {
        // a boat lying in it: its stern, pale in the dark
        const by = wet ? 0.04 : sill + 0.12;
        k.panel(A, Q, f.c, at - dw * 0.08, by, 1.25, 0.4, 0.12, PART.PLAIN, col(look.boat));
        k.panel(A, Q, f.c, at - dw * 0.08, by + 0.4, 1.33, 0.07, 0.13, PART.PLAIN, col(look.boat, 0.45));
      }
      k.surround(A, Q, f.c, at, sill, dw, head - sill, 0.13, 0.17, trim, look.baseTop ? PART.STONE : PART.PLANK);
    } else {
      for (const s of [-1, 1]) {
        k.habit = [look.weather * 0.7, 99, (seed + 0.3 + s * 0.2) % 1];
        k.panel(A, Q, f.c, at + (s * dw) / 4, baseTop + 0.04, dw / 2 - 0.03, head - baseTop - 0.04, 0.05, PART.BOARD, doorC, true);
        for (const y of [0.22, (head - baseTop) / 2, head - baseTop - 0.26]) k.panel(A, Q, f.c, at + (s * dw) / 4, baseTop + y, dw / 2 - 0.12, 0.12, 0.085, PART.PLANK, trim, true);
      }
      k.surround(A, Q, f.c, at, baseTop, dw, head - baseTop, 0.1, 0.17, trim, PART.PLANK);
    }
    const apex = lakeEnd && kind === 'gable' ? ridge - 0.11 : top;
    if (apex - head > 1.45) {
      k.habit = [look.weather * 0.7, 99, (seed + 0.6) % 1];
      k.panel(A, Q, f.c, at, head + 0.42, 0.8, 0.78, 0.045, PART.BOARD, doorC, true);
      k.surround(A, Q, f.c, at, head + 0.42, 0.8, 0.78, 0.08, 0.09, trim, PART.PLANK, true);
    }
    // small windows in the long walls (the ends, where the lake is at a long wall)
    if (look.windows && top - baseTop > 1.7) {
      const sides: [M2, M2][] = lakeEnd ? [[C(-1, -1), C(1, -1)], [C(-1, 1), C(1, 1)]] : [[C(-1, -1), C(-1, 1)], [C(1, -1), C(1, 1)], [C(-1, 1), C(1, 1)]];
      const pale = col(0xc9c5b6);
      for (const [a, q] of sides) {
        const len = Math.hypot(q[0] - a[0], q[1] - a[1]);
        const count = len > 6 ? look.windows : 1;
        for (let i = 0; i < count; i++) {
          const wa = (len * (i + 1)) / (count + 1);
          const y = Math.min(baseTop + 1.05, top - 0.95);
          k.panel(a, q, f.c, wa, y, 0.62, 0.58, 0.02, PART.GLASS, pale);
          k.surround(a, q, f.c, wa, y, 0.62, 0.58, 0.06, 0.075, pale, PART.PLAIN, true);
          k.panel(a, q, f.c, wa, y, 0.035, 0.58, 0.04, PART.PLAIN, pale);
        }
      }
    }
    // the life-ring on the wall that faces up the lake: red, with its white quarters
    if (look.ring) {
      const s = f.n[1] > 0 ? 1 : -1;
      const a = C(-1, s), o = 0.07;
      const pt = (ang: number, r: number): M3 => {
        const al = L * 1.45 + Math.cos(ang) * r;
        return [a[0] + f.a[0] * al + f.n[0] * s * o, a[1] + f.a[1] * al + f.n[1] * s * o, baseTop + 1.25 + Math.sin(ang) * r];
      };
      for (let i = 0; i < 16; i++) {
        const t0 = (i / 16) * Math.PI * 2, t1 = ((i + 1) / 16) * Math.PI * 2;
        k.face([pt(t0, 0.2), pt(t1, 0.2), pt(t1, 0.36), pt(t0, 0.36)], PART.PLAIN, i % 4 === 0 ? col(0xe9e6dc) : col(0xb32a22), inside);
      }
    }
  }

  // what it stands out on: a stone apron under planks, or a stage on piles; where it is open to the lake, the
  // footing comes out as a pier to either side of the boat's way in
  const fa = lakeEnd ? frame(f.at(L + 0.08, 0), f.bearing) : frame(f.at(0, W + 0.08), f.bearing + 90);
  const dwOpen = Math.min((lakeEnd ? 2 * W : 2 * L) - 0.8, look.doorW ?? 3.0);
  const hw = look.apron?.hw ?? (lakeEnd ? W + 0.25 : Math.min(L, dwOpen / 2 + 0.9));
  const depth = look.apron?.depth ?? 1.1;
  k.habit = [0.75, 99, seed];
  if (look.front === 'open' && wet) {
    const pi = dwOpen / 2 + 0.17, po = lakeEnd ? W + 0.1 : Math.min(L, pi + 1.3);
    for (const s of [-1, 1]) k.prism([fa.at(0, s * pi), fa.at(depth, s * pi), fa.at(depth, s * po), fa.at(0, s * po)], yb, Math.min(baseTop, 1.1) - 0.03, PART.STONE, STONE_C, [PART.STONE, COPE_C]);
    return { f: fa, a0: -1.5, a1: depth + 1.2, hw: pi - 0.1 };
  }
  if (look.apron?.kind === 'stone') {
    k.prism([fa.at(0, -hw), fa.at(depth, -hw), fa.at(depth, hw), fa.at(0, hw)], yb, baseTop - 0.03, PART.STONE, STONE_C, [PART.PLANK, col(0x7a6b58)], false, fa.n);
  } else if (look.apron) {
    stage(k, fa, 0, depth, hw, baseTop - 0.03, { wood: col(0x7a6b58), seed, tall: look.apron.tall, rail: look.apron.rail });
  }
  return null;
}

interface Shore { e: number; n: number; ne: number; nn: number; s: number; built: boolean; top: number; reach: number }

/** The lake's edge on the drawn ground, a point every metre from south to north, eased (the ground is drawn as
 *  flat triangles, so its edge is a run of short straights), each with the way out onto the lake. */
function shoreline(g: Ground, paved: Ground, n0: number, n1: number): Shore[] {
  const raw: M2[] = [];
  for (let n = n0; n <= n1; n += 0.5) {
    let e = 90;
    while (e > -60 && g(e, n) <= 0) e -= 0.5;
    if (e <= -60 || e >= 90) continue;
    let lo = e, hi = e + 0.5;
    for (let i = 0; i < 8; i++) { const m = (lo + hi) / 2; if (g(m, n) > 0) lo = m; else hi = m; }
    raw.push([lo, n]);
  }
  if (raw.length < 4) return [];
  const cum = [0];
  for (let i = 1; i < raw.length; i++) cum.push(cum[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]));
  let pts: M2[] = [];
  for (let s = 0, i = 1; s <= cum[cum.length - 1]; s += 1) {
    while (i < cum.length - 1 && cum[i] < s) i++;
    const t = (s - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1]);
    pts.push([raw[i - 1][0] + (raw[i][0] - raw[i - 1][0]) * t, raw[i - 1][1] + (raw[i][1] - raw[i - 1][1]) * t]);
  }
  const ease = <T>(a: T[], get: (v: T) => number[], set: (v: T, x: number[]) => T, passes: number) => {
    for (let p = 0; p < passes; p++) a = a.map((v, i) => (i === 0 || i === a.length - 1 ? v : set(v, get(v).map((x, c) => (get(a[i - 1])[c] + 2 * x + get(a[i + 1])[c]) / 4))));
    return a;
  };
  pts = ease(pts, (v) => v, (_v, x) => [x[0], x[1]] as M2, 3);
  let out: Shore[] = pts.map((q, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const ne = (b[1] - a[1]) / L, nn = -(b[0] - a[0]) / L;
    // out to where the bed is under the water, so no ground shows before the wall
    let d = 0;
    while (d < 2.5 && g(q[0] + ne * d, q[1] + nn * d) > -0.07) d += 0.1;
    return { e: q[0], n: q[1], ne, nn, s: d, built: false, top: 1, reach: 2 };
  });
  out = ease(out, (v) => [v.s], (v, x) => ({ ...v, s: x[0] }), 2);
  let s = 0;
  for (let i = 0; i < out.length; i++) {
    const v = out[i];
    v.e += v.ne * v.s; v.n += v.nn * v.s;
    const d = v.s;
    if (i) s += Math.hypot(v.e - out[i - 1].e, v.n - out[i - 1].n);
    v.s = s;
    const inl = (t: number): M2 => [v.e - v.ne * (t + d), v.n - v.nn * (t + d)];
    v.built = [1.5, 3, 5].some((t) => paved(...inl(t)) > 40);
    let hi = 0;
    for (const t of [4, 6, 8, 10, 12]) hi = Math.max(hi, g(...inl(t)));
    v.top = Math.min(1.0, Math.max(0.6, hi * 0.95));
  }
  return out;
}

/** THE QUAY'S EDGE (the proxy's walk of Nov 7 at 14:30, his H4 view: the quay's asphalt kept the old gravel's lobed
 *  outline, out to wherever the ground came up to its top, as far as 12 m over a boathouse's low forecourt, and met the
 *  lawn with no kerb). Now a promenade QUAY_W wide behind the coping, its inland edge parallel to the wall, narrowed
 *  (eased) only where the bank behind stands over the quay's top nearer than that; along that edge a concrete kerb's
 *  face down to the ground where it is lower, a stone face up to it where it is higher, and the streets' grime along
 *  the edge (street-mesh.ts). `?quayedge=old`: out to where the ground came up, then down into it, as before. */
const QUAY_OLD = typeof location !== 'undefined' && new URLSearchParams(location.search).get('quayedge') === 'old';
const QUAY_W = 2.4;
const KERB_C = col(0xa29f97);

// Where the photograph shows a quay and the cover raster a lawn: the ferry's berth under the church (map northings).
const NAMED_QUAY: [number, number][] = [[100, 133]];
// And where his tripod photograph shows the bank as it grew, stones and ivy under the trees: left alone.
const NAMED_BANK: [number, number][] = [[206, 222]];

function quay(k: Kit, g: Ground, S: Shore[], stops: Rect[]): [number, number][] {
  for (const v of S) if (NAMED_QUAY.some(([a, b]) => v.n >= a && v.n <= b)) v.built = true;
  const bank = (v: Shore) => NAMED_BANK.some(([a, b]) => v.n >= a && v.n <= b);
  // short breaks closed, scraps dropped
  for (let i = 0; i < S.length; i++) {
    if (S[i].built) continue;
    let j = i;
    while (j < S.length && !S[j].built) j++;
    if (i > 0 && j < S.length && j - i <= 14) for (let m = i; m < j; m++) S[m].built = true;
    i = j;
  }
  for (const v of S) if (bank(v)) v.built = false;
  const runs: [number, number][] = [];
  for (let i = 0; i < S.length; i++) {
    if (!S[i].built) continue;
    let j = i;
    while (j + 1 < S.length && S[j + 1].built) j++;
    if (j - i >= 8) runs.push([i, j]);
    i = j;
  }
  const up = new THREE.Vector3(0, 1, 0), down = new THREE.Vector3(0, -1, 0);
  const o = k.p(0, 0, 0);
  const inStop = (v: Shore) => stops.some((r) => {
    const al = (v.e - r.f.c[0]) * r.f.a[0] + (v.n - r.f.c[1]) * r.f.a[1], ac = (v.e - r.f.c[0]) * r.f.n[0] + (v.n - r.f.c[1]) * r.f.n[1];
    return al > r.a0 && al < r.a1 && Math.abs(ac) < r.hw;
  });
  for (const [i0, i1] of runs) {
    // the quay stands level along a run, as near a metre as the ground behind it allows
    for (let p = 0; p < 6; p++) for (let i = i0 + 1; i < i1; i++) S[i].top = (S[i - 1].top + 2 * S[i].top + S[i + 1].top) / 4;
    // and where a run ends on the open bank its head comes down to the ground over a few metres
    for (let i = i0; i <= i1; i++) {
      const d = Math.min(i0 > 2 ? i - i0 : 99, i1 < S.length - 3 ? i1 - i : 99) / 6;
      if (d < 1) S[i].top = Math.min(S[i].top, 0.3 + 0.7 * d * d * (3 - 2 * d));
    }
    for (let i = i0; i <= i1; i++) {
      const v = S[i];
      let t = 1.2;
      while (t < 12 && g(v.e - v.ne * t, v.n - v.nn * t) < v.top - 0.12) t += 0.5;
      v.reach = t;
    }
    for (let p = 0; p < 2; p++) for (let i = i0 + 1; i < i1; i++) S[i].reach = (S[i - 1].reach + 2 * S[i].reach + S[i + 1].reach) / 4;
    if (!QUAY_OLD) {
      // (THE QUAY'S EDGE: the promenade's width, no wider than the bank allows within three metres either side, eased)
      const want = S.slice(i0, i1 + 1).map((v) => Math.min(QUAY_W + 0.42, v.reach));
      const lo = want.map((_, m) => Math.min(...want.slice(Math.max(0, m - 3), m + 4)));
      for (let p = 0; p < 4; p++) for (let m = 1; m < lo.length - 1; m++) lo[m] = Math.min(lo[m], (lo[m - 1] + 2 * lo[m] + lo[m + 1]) / 4);
      lo.forEach((r, m) => { S[i0 + m].reach = Math.max(1.0, r); });
    }
    const P = (j: number, out: number, y: number) => k.p(S[j].e + S[j].ne * out, S[j].n + S[j].nn * out, y);
    const N = (j: number) => k.p(S[j].ne, S[j].nn, 0).sub(o).normalize();
    const dip = (j: number) => {
      const e = S[j].e - S[j].ne * (S[j].reach + 0.9), n = S[j].n - S[j].nn * (S[j].reach + 0.9);
      return k.p(e, n, Math.min(S[j].top, g(e, n)) - 0.25);
    };
    k.habit = [0.5, 99, 0.37];
    for (let i = i0; i < i1; i++) {
      const j = i + 1, t0 = S[i].top, t1 = S[j].top, u0 = S[i].s, u1 = S[j].s;
      if (inStop(S[i]) || inStop(S[j])) continue; // a boat's way in
      {
        // the face, battered a hand; its courses level (v is the height)
        k.quad([P(i, 0.1, -0.9), P(j, 0.1, -0.9), P(j, 0, t1 - 0.13), P(i, 0, t0 - 0.13)], [N(i), N(j), N(j), N(i)], [[u0, 2.5], [u1, 2.5], [u1, t1 + 3.27], [u0, t0 + 3.27]], PART.STONE, STONE_C);
        // the coping: slabs a hand and a half thick, standing out over the face
        k.quad([P(i, 0, t0 - 0.13), P(j, 0, t1 - 0.13), P(j, 0.07, t1 - 0.13), P(i, 0.07, t0 - 0.13)], [down, down, down, down], [[u0, 0.1], [u1, 0.1], [u1, 0.17], [u0, 0.17]], PART.PLAIN, col(0x4f4d46));
        k.quad([P(i, 0.07, t0 - 0.13), P(j, 0.07, t1 - 0.13), P(j, 0.07, t1), P(i, 0.07, t0)], [N(i), N(j), N(j), N(i)], [[u0 + 0.39, 0.03], [u1 + 0.39, 0.03], [u1 + 0.39, 0.16], [u0 + 0.39, 0.16]], PART.STONE, COPE_C);
        k.quad([P(i, 0.07, t0), P(j, 0.07, t1), P(j, -0.42, t1), P(i, -0.42, t0)], [up, up, up, up], [[u0 + 0.39, 0.37], [u1 + 0.39, 0.37], [u1 + 0.39, 0.65], [u0 + 0.39, 0.65]], PART.STONE, COPE_C);
        // at its foot, under a hand of clear water: the pale pebbles of the bank, kept over the drawn bed
        const toe = (m: number, out: number, y: number) => P(m, out, Math.max(y, g(S[m].e + S[m].ne * out, S[m].n + S[m].nn * out) + 0.06));
        const flat: M2[] = [[0, 0], [1, 0], [1, 1], [0, 1]];
        k.quad([P(i, 0.08, -0.02), P(j, 0.08, -0.02), toe(j, 0.8, -0.1), toe(i, 0.8, -0.1)], [up, up, up, up], flat, PART.PEBBLE, COPE_C);
        k.quad([toe(i, 0.8, -0.1), toe(j, 0.8, -0.1), toe(j, 1.6, -0.2), toe(i, 1.6, -0.2)], [up, up, up, up], flat, PART.PEBBLE, COPE_C);
        k.quad([toe(i, 1.6, -0.2), toe(j, 1.6, -0.2), P(j, 2.2, -1.4), P(i, 2.2, -1.4)], [up, up, up, up], flat, PART.PEBBLE, COPE_C);
      }
      // the quay behind it, out to where the ground comes up to it, then down into the ground
      const white = col(0xffffff);
      if (QUAY_OLD) {
        k.quad([P(i, -0.42, t0), P(j, -0.42, t1), P(j, -S[j].reach, t1), P(i, -S[i].reach, t0)], [up, up, up, up], [[0, 0], [1, 0], [1, 1], [0, 1]], PART.PAVE, white);
        k.quad([P(i, -S[i].reach, t0), P(j, -S[j].reach, t1), dip(j), dip(i)], [up, up, up, up], [[0, 0], [1, 0], [1, 1], [0, 1]], PART.PAVE, white);
        continue;
      }
      // (THE QUAY'S EDGE: its top, uv v the metres to the inland edge for the edge's grime; then that edge's face)
      const ri = S[i].reach, rj = S[j].reach;
      k.quad([P(i, -0.42, t0), P(j, -0.42, t1), P(j, -rj, t1), P(i, -ri, t0)], [up, up, up, up], [[0, ri - 0.42], [1, rj - 0.42], [1, 0], [0, 0]], PART.PAVE, white);
      const at = (m: number, d: number): M3 => [S[m].e - S[m].ne * d, S[m].n - S[m].nn * d, 0];
      const gi = g(...(at(i, ri + 0.15).slice(0, 2) as M2)), gj = g(...(at(j, rj + 0.15).slice(0, 2) as M2));
      const quaySide: M3 = [(S[i].e + S[j].e) / 2 - (S[i].ne + S[j].ne) / 2 * ((ri + rj) / 2 - 0.4), (S[i].n + S[j].n) / 2 - (S[i].nn + S[j].nn) / 2 * ((ri + rj) / 2 - 0.4), (t0 + t1) / 2 - 0.1];
      const E = (m: number, r: number, y: number): M3 => { const q = at(m, r); q[2] = y; return q; };
      // down to the ground where it is lower (a kerb's face), up to it where it is higher (a low wall of the stone)
      const footI = Math.min(gi, t0) - 0.25, footJ = Math.min(gj, t1) - 0.25;
      k.habit = [0.45, 99, 0.41];
      k.face([E(i, ri, footI), E(j, rj, footJ), E(j, rj, t1), E(i, ri, t0)], PART.PLAIN, KERB_C, quaySide);
      if (Math.max(gi - t0, gj - t1) > 0.06) {
        const capI = Math.max(gi, t0) + 0.04, capJ = Math.max(gj, t1) + 0.04;
        k.face([E(i, ri, t0 - 0.02), E(j, rj, t1 - 0.02), E(j, rj, capJ), E(i, ri, capI)], PART.STONE, STONE_C, quaySide);
        k.face([E(i, ri, capI), E(j, rj, capJ), E(j, rj + 0.35, capJ), E(i, ri + 0.35, capI)], PART.PLAIN, KERB_C, [quaySide[0], quaySide[1], Math.min(capI, capJ) - 0.4]);
      }
      k.habit = [0.5, 99, 0.37];
    }
    // where a run ends the wall turns in to the bank
    for (const [j, back] of [[i0, i0 + 2], [i1, i1 - 2]]) {
      const v = S[j], w = S[back];
      const far: M2 = QUAY_OLD ? [v.e - v.ne * (v.reach + 0.9), v.n - v.nn * (v.reach + 0.9)] : [v.e - v.ne * v.reach, v.n - v.nn * v.reach];
      k.face([[v.e + v.ne * 0.1, v.n + v.nn * 0.1, -0.9], [v.e + v.ne * 0.07, v.n + v.nn * 0.07, v.top], [far[0], far[1], v.top], [far[0], far[1], -0.9]], PART.STONE, STONE_C, [w.e - w.ne * 2, w.n - w.nn * 2, 0]);
    }
  }
  softEdges(k, g, S, runs);
  return runs;
}

// Where the bank is not a quay it is still not lawn running into the lake. Two stretches (map northings):
// the hotel's garden south of the quay, a low garden wall of a course and a half with a gravel walk behind it;
// and the bank by the tripod, which his tripod photograph shows as it grew (stones and ivy under the trees):
// a line of rough stones set against the bank, no two the same height, and no coping.
const SOFT: { n: [number, number]; kind: 'garden' | 'stones' }[] = [{ n: [-36, 60], kind: 'garden' }, { n: [200, 226], kind: 'stones' }];

function softEdges(k: Kit, g: Ground, S: Shore[], runs: [number, number][]) {
  if (!runs.length) return;
  const up = new THREE.Vector3(0, 1, 0);
  const o = k.p(0, 0, 0);
  const P = (j: number, out: number, y: number) => k.p(S[j].e + S[j].ne * out, S[j].n + S[j].nn * out, y);
  const N = (j: number) => k.p(S[j].ne, S[j].nn, 0).sub(o).normalize();
  const rnd = (i: number, c: number) => { const v = Math.sin(i * 12.9898 + c * 78.233) * 43758.5453; return v - Math.floor(v); };
  // the gaps the quay leaves: before its first run, and between one run and the next
  const gaps: [number, number, boolean, boolean][] = [[0, runs[0][0], false, true]];
  for (let r = 0; r + 1 < runs.length; r++) gaps.push([runs[r][1], runs[r + 1][0], true, true]);
  for (const [a, b, joinA, joinB] of gaps) {
    if (b - a < 3) continue;
    const mid = S[(a + b) >> 1].n;
    const kind = SOFT.find((q) => mid >= q.n[0] && mid <= q.n[1])?.kind;
    if (!kind) continue;
    const stones = kind === 'stones';
    const tint = stones ? col(0x8f9484) : STONE_C, cope = stones ? col(0x8a917c) : COPE_C;
    // its height: level for the garden's wall; for the stones each metre its own. Where it meets the quay it
    // takes the quay's own height there (the quay's head comes down to a foot), and a free end dies into the bank.
    const top: number[] = [], wide: number[] = [];
    for (let i = a; i <= b; i++) {
      let t = stones ? 0.46 + 0.3 * rnd(i, 1) : 0.51;
      const dA = (i - a) / 4, dB = (b - i) / 4;
      if (dA < 1) t = (joinA ? S[a].top : 0.12) + (t - (joinA ? S[a].top : 0.12)) * dA * dA * (3 - 2 * dA);
      if (dB < 1) t = (joinB ? S[b].top : 0.12) + (t - (joinB ? S[b].top : 0.12)) * dB * dB * (3 - 2 * dB);
      top.push(t);
      wide.push(stones ? 0.5 + 0.35 * rnd(i, 2) : 0.4);
    }
    k.habit = [0.5, 99, stones ? 0.83 : 0.61];
    const flat: M2[] = [[0, 0], [1, 0], [1, 1], [0, 1]];
    for (let i = a; i < b; i++) {
      const j = i + 1, u0 = S[i].s, u1 = S[j].s;
      // the garden's wall runs level from point to point; a stone keeps its own height for its metre
      const t0 = top[i - a], t1 = stones ? t0 : top[j - a], w0 = wide[i - a], w1 = stones ? w0 : wide[j - a];
      // the face, battered a hand, its courses hung from the top
      k.quad([P(i, 0.1, -0.9), P(j, 0.1, -0.9), P(j, 0, t1), P(i, 0, t0)], [N(i), N(j), N(j), N(i)], [[u0, 2.5 - t0], [u1, 2.5 - t1], [u1, 3.4], [u0, 3.4]], PART.STONE, tint);
      k.quad([P(i, 0, t0), P(j, 0, t1), P(j, -w1, t1), P(i, -w0, t0)], [up, up, up, up], [[u0 + 0.39, 0.37], [u1 + 0.39, 0.37], [u1 + 0.39, 0.37 + w1], [u0 + 0.39, 0.37 + w0]], PART.STONE, cope);
      // a stone's end where the next is lower or higher
      if (stones && j < b) {
        const tn = top[j - a], lo = Math.min(t0, tn), hi = Math.max(t0, tn), wn = Math.max(w0, wide[j - a]);
        const along = k.p(S[j].e - S[i].e, S[j].n - S[i].n, 0).sub(o).normalize().multiplyScalar(t0 > tn ? 1 : -1);
        k.quad([P(j, 0, lo), P(j, -wn, lo), P(j, -wn, hi), P(j, 0, hi)], [along, along, along, along], [[0, 0.34], [wn, 0.34], [wn, 0.34 + hi - lo], [0, 0.34 + hi - lo]], PART.STONE, tint);
      }
      // behind it: gravel, out to where the bank comes up to it, then down into the bank
      const back = (m: number, t: number, w: number): [THREE.Vector3, THREE.Vector3] => {
        let r = w + 0.3;
        while (r < (stones ? w + 0.9 : 3.2) && g(S[m].e - S[m].ne * r, S[m].n - S[m].nn * r) < t - 0.1) r += 0.3;
        const e = S[m].e - S[m].ne * (r + 0.8), n = S[m].n - S[m].nn * (r + 0.8);
        return [P(m, -r, t), k.p(e, n, Math.min(t, g(e, n)) - 0.25)];
      };
      const [bi, di] = back(i, t0, w0), [bj, dj] = back(j, t1, w1);
      k.quad([P(i, -w0, t0), P(j, -w1, t1), bj, bi], [up, up, up, up], flat, PART.PEBBLE, COPE_C);
      k.quad([bi, bj, dj, di], [up, up, up, up], flat, PART.PEBBLE, COPE_C);
      // at its foot, under a hand of clear water: the bank's pebbles, kept over the drawn bed
      const toe = (m: number, out: number, y: number) => P(m, out, Math.max(y, g(S[m].e + S[m].ne * out, S[m].n + S[m].nn * out) + 0.06));
      k.quad([P(i, 0.08, -0.02), P(j, 0.08, -0.02), toe(j, 0.8, -0.1), toe(i, 0.8, -0.1)], [up, up, up, up], flat, PART.PEBBLE, COPE_C);
      k.quad([toe(i, 0.8, -0.1), toe(j, 0.8, -0.1), toe(j, 1.6, -0.2), toe(i, 1.6, -0.2)], [up, up, up, up], flat, PART.PEBBLE, COPE_C);
      k.quad([toe(i, 1.6, -0.2), toe(j, 1.6, -0.2), P(j, 2.2, -1.4), P(i, 2.2, -1.4)], [up, up, up, up], flat, PART.PEBBLE, COPE_C);
    }
  }
}

/** The plank fence on its low wall, along the quay's edge between two northings. */
function fence(k: Kit, S: Shore[], runs: [number, number][], n0: number, n1: number) {
  const o = k.p(0, 0, 0);
  const up = new THREE.Vector3(0, 1, 0);
  const boards = col(0x7f7a68), cap = col(0x4a4338);
  for (const [i0, i1] of runs) {
    for (let i = i0; i < i1; i++) {
      const j = i + 1;
      if (S[i].n < n0 || S[j].n > n1) continue;
      const P = (m: number, out: number, y: number) => k.p(S[m].e + S[m].ne * out, S[m].n + S[m].nn * out, S[m].top + y);
      const N = (m: number, s: number) => k.p(S[m].ne * s, S[m].nn * s, 0).sub(o).normalize();
      const u0 = S[i].s, u1 = S[j].s;
      k.habit = [0.5, 99, 0.71];
      for (const [out, s] of [[-0.08, 1], [-0.4, -1]] as const) {
        k.quad([P(i, out, 0), P(j, out, 0), P(j, out, 0.42), P(i, out, 0.42)], [N(i, s), N(j, s), N(j, s), N(i, s)], [[u0 + 0.2, 0.35], [u1 + 0.2, 0.35], [u1 + 0.2, 0.77], [u0 + 0.2, 0.77]], PART.STONE, STONE_C);
      }
      k.quad([P(i, -0.06, 0.42), P(j, -0.06, 0.42), P(j, -0.42, 0.42), P(i, -0.42, 0.42)], [up, up, up, up], [[u0, 0.03], [u1, 0.03], [u1, 0.3], [u0, 0.3]], PART.STONE, COPE_C);
      k.habit = [0.9, 99, 0.23];
      const h = 1.42 + ((i * 0.618) % 1) * 0.09; // each length of it its own height: put up a panel at a time
      k.quad([P(i, -0.2, 0.42), P(j, -0.2, 0.42), P(j, -0.2, h), P(i, -0.2, h)], [N(i, 1), N(j, 1), N(j, 1), N(i, 1)], [[u0, 0.9], [u1, 0.9], [u1, h + 0.48], [u0, h + 0.48]], PART.BOARD, boards, true);
      k.quad([P(i, -0.14, h), P(j, -0.14, h), P(j, -0.28, h), P(i, -0.28, h)], [up, up, up, up], [[u0, 0], [u1, 0], [u1, 0.14], [u0, 0.14]], PART.PLAIN, cap);
      if ((i - i0) % 2 === 0) k.post(S[i].e - S[i].ne * 0.3, S[i].n - S[i].nn * 0.3, S[i].top + 0.42, S[i].top + 1.56, 0.07, cap, { sides: 4, part: PART.PLAIN, turn: 0.5 });
    }
  }
}

/** Three piles driven together, bound near the head: what a boat's lines go to. */
function dolphin(k: Kit, e: number, n: number, h: number, seed: number) {
  for (let i = 0; i < 3; i++) {
    const t = (i / 3) * Math.PI * 2 + seed * 6;
    k.habit = [0.85, 99, (seed + i * 0.31) % 1];
    k.post(e + Math.cos(t) * 0.24, n + Math.sin(t) * 0.24, -1.4, h - i * 0.22, 0.19, PILE_C, { turn: i * 0.4 });
  }
  k.post(e, n, h - 0.95, h - 0.8, 0.46, col(0x23201d), { sides: 6, part: PART.PLAIN });
}

export async function createWatersEdge(cut: Cut, env: Env, _q: URLSearchParams): Promise<{ object: THREE.Object3D } | null> {
  const [cx, cz] = cut.fromMap(15, 130);
  if (Math.abs(cx) > cut.W / 2 - 160 || Math.abs(cz) > cut.D / 2 - 90) return null;
  const drawn = drawnGround(cut);
  const g: Ground = (e, n) => drawn(...cut.fromMap(e, n));
  const cover = cut.cover.image.data as Uint8Array;
  const paved: Ground = (e, n) => {
    const [x, z] = cut.fromMap(e, n);
    const i = Math.min(cut.w - 1, Math.max(0, Math.round((x / cut.W + 0.5) * (cut.w - 1)))), j = Math.min(cut.h - 1, Math.max(0, Math.round((z / cut.D + 0.5) * (cut.h - 1))));
    return cover[(j * cut.w + i) * 4 + 2];
  };
  const k = new Kit(cut);
  const houses = await fitted(g).catch(() => [] as Fitted[]);
  const stops: Rect[] = [];
  const built: string[] = [];
  for (const F of houses) LOOKS[F.osm].forEach((look, i) => { const way = house(k, g, F, look, i); if (way) stops.push(way); built.push(`${F.osm} ${look.says} (${F.face}${way ? ', open to the lake' : ''})`); });
  const afterHouses = k.triangles;

  // the wall and what stands along it need the ground's edge fine enough to follow: not on the whole-lake cut
  let runs: [number, number][] = [];
  let S: Shore[] = [];
  if (cut.doc.cell_m[0] <= 2) {
    // (from northing -36, the south end of the hotel's garden; the quay proper is looked for from 15 on, as it
    // was, and what is counted along the shore is counted from there, so nothing built on it has moved)
    S = shoreline(g, paved, -36, 252);
    const base = Math.max(0, S.findIndex((v) => v.n >= 15));
    const s0 = S[base].s;
    S.forEach((v, i) => { v.s -= s0; if (i < base) v.built = false; });
    runs = quay(k, g, S, stops);
    const at = (n: number) => S.reduce((b, v) => (Math.abs(v.n - n) < Math.abs(b.n - n) ? v : b), S[0]);
    const facing = (v: Shore) => THREE.MathUtils.radToDeg(Math.atan2(v.ne, v.nn));
    const walled = (v: Shore) => runs.some(([a, b]) => S.indexOf(v) >= a && S.indexOf(v) <= b);
    fence(k, S, runs, 160, 177);

    // the ferry's berth: its lines go to piles off the bow and the stern, the gangway lies from the quay to its side,
    // and fender piles stand along the quay astern of it, by the cars
    const ferry = frame([25.9, 116.3], 153);
    dolphin(k, ...ferry.at(12.7, 0.2), 2.5, 0.13);
    dolphin(k, ...ferry.at(-11.9, 1.7), 2.3, 0.57);
    const gang = frame(ferry.at(-2.2, 2.5), 243);
    let reach = 0.3;
    while (reach < 4 && g(...gang.at(reach, 0)) < 0.05) reach += 0.1;
    stage(k, gang, -0.1, reach + 0.5, 0.65, 1.12, { wood: col(0x8a8172), seed: 0.4, rail: [-1, 1] });
    S.forEach((v, at) => {
      const i = at - base;
      if (v.n < 126.5 || v.n > 137 || i % 3 || !walled(v)) return;
      k.habit = [0.85, 99, (i * 0.37) % 1];
      k.post(v.e + v.ne * 0.5, v.n + v.nn * 0.5, -1.3, v.top + 0.35 + ((i * 0.61) % 1) * 0.35, 0.17, PILE_C, { turn: i * 0.2 });
    });

    // the slipway south of the big boathouse: setts down into the water between stone cheeks, two timber runners,
    // the red and white poles that mark it
    const sv = at(135.3);
    const sl = frame([sv.e, sv.n], facing(sv));
    const y0 = sv.top - 0.03, a0 = 0.1, a1 = 6.6, y1 = -0.65, hw = 1.6;
    const mid: M3 = [...sl.at(3, 0), -2];
    k.habit = [0.5, 99, 0.19];
    k.face([[...sl.at(a0, -hw), y0], [...sl.at(a1, -hw), y1], [...sl.at(a1, hw), y1], [...sl.at(a0, hw), y0]], PART.STONE, col(0x8d8b80), mid, sl.n);
    for (const s of [-1, 1]) k.face([[...sl.at(a0, s * hw), y0], [...sl.at(a1, s * hw), y1], [...sl.at(a1, s * hw), -1.1], [...sl.at(a0, s * hw), -1.1]], PART.STONE, STONE_C, mid);
    for (const s of [-1, 1]) k.beam([...sl.at(a0 + 0.1, s * 0.6), y0 + 0.08], [...sl.at(a1 - 0.2, s * 0.6), y1 + 0.1], 0.15, PART.PLANK, PILE_C);
    for (const al of [1.2, 4.9]) for (const s of [-1, 1]) {
      const [e, n] = sl.at(al, s * (hw + 0.18));
      const h = 1.75 + (al > 3 ? -0.15 : 0.1) + s * 0.05;
      k.post(e, n, -1.1, h, 0.065, col(0xb32a22), { sides: 6, part: PART.PLAIN, head: col(0xe9e6dc) });
      k.post(e, n, h - 0.75, h - 0.45, 0.072, col(0xe9e6dc), { sides: 6, part: PART.PLAIN, head: col(0xb32a22) });
    }

    // the landing north of the tripod: a narrow stage out from the bank, a rail down one side
    const lv = at(240);
    stage(k, frame([lv.e, lv.n], facing(lv)), -0.6, 6.2, 1.3, Math.min(0.8, lv.top - 0.15), { wood: col(0x857a69), seed: 0.77, tall: 0.95, rail: [1] });
  }

  // the pebbles a hand or two under the water go into a mesh of their own, drawn a step farther off: from the orbit
  // the depth buffer cannot tell them from the water's surface just over them, and the water must always win
  // (October 8: the shore's "static" from above)
  const [rest, under] = split(k.b, PART.PEBBLE);
  const mesh = new THREE.Mesh(rest, edgeMaterial(env));
  if (under) {
    const deep = edgeMaterial(env);
    deep.polygonOffset = true;
    deep.polygonOffsetFactor = 1;
    deep.polygonOffsetUnits = 4;
    const pebbles = new THREE.Mesh(under, deep);
    pebbles.name = "water's edge: pebbles";
    mesh.add(pebbles);
  }
  mesh.name = "water's edge";
  mesh.userData.edge = {
    triangles: k.triangles, inHouses: afterHouses, houses: built,
    quay: runs.map(([a, b]) => [Math.round(S[a].n), Math.round(S[b].n), Math.round(S[b].s - S[a].s)]),
  };
  return { object: mesh };
}

/** The builder's triangles in two geometries: those of one part, and the rest. */
function split(b: Kit['b'], part: number): [THREE.BufferGeometry, THREE.BufferGeometry | null] {
  const sel = [new Build(), new Build()];
  for (let t = 0; t < b.part.length; t += 3) {
    const o = sel[b.part[t] === part ? 1 : 0];
    for (let v = t; v < t + 3; v++) {
      o.pos.push(b.pos[v * 3], b.pos[v * 3 + 1], b.pos[v * 3 + 2]);
      o.nor.push(b.nor[v * 3], b.nor[v * 3 + 1], b.nor[v * 3 + 2]);
      o.uvs.push(b.uvs[v * 2], b.uvs[v * 2 + 1]);
      o.part.push(b.part[v]);
      o.tint.push(b.tint[v * 3], b.tint[v * 3 + 1], b.tint[v * 3 + 2]);
      o.habit.push(b.habit[v * 3], b.habit[v * 3 + 1], b.habit[v * 3 + 2]);
    }
  }
  return [sel[0].geometry(), sel[1].part.length ? sel[1].geometry() : null];
}
