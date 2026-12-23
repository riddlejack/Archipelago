// The shapes of an elevated railway's cars, made in code: Chicago's, of brushed steel. x is across, y over the top of the rail, z along
// toward the end with the cab in it. Every car has one such end; trains.ts couples them in pairs, back to back.
import * as THREE from 'three/webgpu';
import { Kit, type V3 } from './props';

/** What a surface is, for the shader in trains.ts. Doors and people are told apart by their `way`. */
export const SKIN = { plain: 0, flute: 1, sheet: 2, line: 3, head: 4, tail: 5, room: 6, tube: 7, pane: 8, who: 9, under: 10, roof: 11 };
/** Metres: a car over its couplers, from its middle to its body's end, and from its middle to where each truck turns. */
export const CAR = { pitch: 14.6, half: 7.16, truck: 5.13 };
/** The 5000s, new since 2010, with black ends; and the 2600s and 3200s of the eighties, steel all round, with smaller windows. */
export type Stock = 'new' | 'old';

/** Half the width at each height: narrow at the floor for the platforms, widest at the windows. From the third last but two on it is roof. */
const SIDE: [y: number, x: number][] = [[0.98, 1.30], [1.45, 1.375], [1.9, 1.42], [2.4, 1.412], [2.92, 1.365], [3.08, 1.325]];
const ROOF: [y: number, x: number][] = [[3.08, 1.325], [3.22, 1.245], [3.34, 1.10], [3.43, 0.90], [3.50, 0.62], [3.54, 0.30], [3.55, 0]];
const wide = (y: number): number => { let i = 1; while (i < SIDE.length - 1 && SIDE[i][0] < y) i++; const [a, b] = [SIDE[i - 1], SIDE[i]]; return a[1] + ((b[1] - a[1]) * (y - a[0])) / (b[0] - a[0]); };
/** how much a side leans there, evened out over a hand's breadth or two */
const lean = (y: number): number => { const a = Math.max(0.98, y - 0.2), b = Math.min(3.08, y + 0.2); return (wide(b) - wide(a)) / (b - a); };

const STEEL = 0xd4d6d6, BLACK = 0x0c0d0e, GASKET = 0x101112, LINING = 0xc9c8c2, FLOOR = 0x4a4c50, SEAT = 0x2c4a7a, POLE = 0xb9bcbe, DUST = 0x3b3835;
/** where the doors are, and half the width of the hole */
const DOOR = 3.5, GAP = 0.64, SILL = 1.10, HEAD = 3.0;

export class Shell extends Kit {
  /** a leaf of a door: 1 slides toward the cab and 2 away from it, below nought on the side where x is; somebody: their luck, 0 to 1 */
  way = 0;
  private readonly ways: number[] = [];
  protected put(g: THREE.BufferGeometry, m: THREE.Matrix4): this {
    for (let i = 0; i < g.attributes.position.count; i++) this.ways.push(this.way);
    return super.put(g, m);
  }
  /** A flat or bent patch of four corners; `n` is about where it looks, or how each corner does. */
  face(p: V3[], n: V3 | V3[]): this {
    const each = Array.isArray(n[0]) ? (n as V3[]) : p.map(() => n as V3), a = p[0], b = p[1], c = p[2], u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const out = (u[1] * v[2] - u[2] * v[1]) * each[0][0] + (u[2] * v[0] - u[0] * v[2]) * each[0][1] + (u[0] * v[1] - u[1] * v[0]) * each[0][2] > 0;
    const g = new THREE.BufferGeometry(), ix: number[] = [];
    for (let i = 1; i < p.length - 1; i++) ix.push(0, out ? i : i + 1, out ? i + 1 : i);
    g.setAttribute('position', new THREE.Float32BufferAttribute(p.flat(), 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(each.flat(), 3)); g.setIndex(ix);
    return this.put(g, new THREE.Matrix4());
  }
  /** A stretch of the side e (1 or -1), following its bulge, let in by so much. `inward`: seen from the inside. */
  side(e: number, z0: number, z1: number, y0: number, y1: number, into = 0, inward = false): this {
    const ys = [y0, ...SIDE.map(([y]) => y).filter((y) => y > y0 + 0.02 && y < y1 - 0.02), y1], s = inward ? -1 : 1;
    const n = (y: number): V3 => { const l = lean(y), h = Math.hypot(1, l); return [(e * s) / h, (-l * s) / h, 0]; };
    for (let i = 1; i < ys.length; i++) { const a = ys[i - 1], b = ys[i], xa = e * (wide(a) - into), xb = e * (wide(b) - into); this.face([[xa, a, z0], [xa, a, z1], [xb, b, z1], [xb, b, z0]], [n(a), n(a), n(b), n(b)]); }
    return this;
  }
  /** The four narrow faces round a hole in the side, `deep` into it. */
  reveal(e: number, z0: number, z1: number, y0: number, y1: number, deep: number): this {
    for (const [z, d] of [[z0, 1], [z1, -1]]) this.face([[e * wide(y0), y0, z], [e * wide(y1), y1, z], [e * (wide(y1) - deep), y1, z], [e * (wide(y0) - deep), y0, z]], [0, 0, d]);
    for (const [y, d] of [[y0, 1], [y1, -1]]) this.face([[e * wide(y), y, z0], [e * wide(y), y, z1], [e * (wide(y) - deep), y, z1], [e * (wide(y) - deep), y, z0]], [0, d, 0]);
    return this;
  }
  /** A disc on an axle that lies across; `open`: its rim alone. */
  wheel(x: number, y: number, z: number, r: number, w: number, seg: number, open = false): this {
    return this.put(new THREE.CylinderGeometry(r, r, w, seg, 1, open), new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(x, y, z));
  }
  tank(x: number, y: number, z: number, r: number, l: number, seg: number): this {
    return this.put(new THREE.CylinderGeometry(r, r, l, seg), new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(x, y, z));
  }
  done(): THREE.BufferGeometry { return super.done().setAttribute('way', new THREE.Float32BufferAttribute(this.ways, 1)); }
}

const chance = (i: number, k: number): number => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };

/** Windows of one side: from, to, foot and head of each. */
function windows(s: Stock): [z0: number, z1: number, y0: number, y1: number][] {
  const m = DOOR - GAP, many = s === 'new' ? 3 : 4, post = s === 'new' ? 0.16 : 0.24, w = (2 * m - 0.3 - post * (many - 1)) / many;
  return [...Array.from({ length: many }, (_, i): [number, number, number, number] => { const z = -m + 0.15 + i * (w + post); return [z, z + w, 1.90, 2.80]; }),
    [DOOR + GAP + 0.18, 5.72, 1.90, 2.80], [6.12, 6.76, 1.98, 2.78], [-6.62, -DOOR - GAP - 0.18, 1.90, 2.80]];
}

/** A pane in its rubber, corners rounded off. */
function pane(k: Shell, glass: Shell | null, e: number, [z0, z1, y0, y1]: number[], into: number, near: boolean): void {
  const rim = near ? 0.035 : 0.045, r = 0.07;
  k.paint(GASKET, 0.7);
  if (near) {
    k.reveal(e, z0, z1, y0, y1, 0.03);
    for (const [a, b, c, d] of [[z0 - rim, z1 + rim, y0 - rim, y0], [z0 - rim, z1 + rim, y1, y1 + rim], [z0 - rim, z0, y0, y1], [z1, z1 + rim, y0, y1]]) k.side(e, a, b, c, d, into - 0.004);
    for (const [z, d] of [[z0, 1], [z1, -1]]) for (const [y, v] of [[y0, 1], [y1, -1]]) { const x = (h: number): number => e * (wide(h) - into - 0.018); k.face([[x(y), y, z], [x(y), y, z + d * r], [x(y + v * r * 0.3), y + v * r * 0.3, z + d * r * 0.3], [x(y + v * r), y + v * r, z]], [e, 0, 0]); }
    glass!.side(e, z0, z1, y0, y1, into + 0.024);
  } else k.side(e, z0 - rim, z1 + rim, y0 - rim, y1 + rim, into - 0.004).paint(0x07080a, 0.06, 0, SKIN.pane).side(e, z0, z1, y0, y1, into - 0.012);
}

function flank(k: Shell, glass: Shell | null, e: number, s: Stock, near: boolean): void {
  const end = CAR.half - 0.16, wins = windows(s);
  for (const [a, b] of [[-end, -DOOR - GAP], [-DOOR + GAP, DOOR - GAP], [DOOR + GAP, end]]) {
    k.paint(STEEL, 0.34, 1, SKIN.flute).side(e, a, b, 1.08, 1.80);
    k.paint(STEEL, 0.30, 1, SKIN.sheet).side(e, a, b, 0.98, 1.08).side(e, a, b, 1.80, 1.90);
    // the band the windows are in: posts between them, and what is over and under a lower one
    const own = wins.filter(([z]) => z > a && z < b);
    let z = a;
    for (const [z0, z1, y0, y1] of own.sort((p, q) => p[0] - q[0])) {
      k.side(e, z, z0, 1.90, 2.92);
      if (near) { if (y0 > 1.91) k.side(e, z0, z1, 1.90, y0); k.side(e, z0, z1, y1, 2.92); } else k.side(e, z0, z1, 1.90, 2.92);
      z = z1;
    }
    k.side(e, z, b, 1.90, 2.92).side(e, a, b, 2.92, 3.08);
    if (near) {
      k.paint(LINING, 0.6, 0, SKIN.room).side(e, a, b, SILL, 1.88, 0.10, true).side(e, a, b, 2.82, 3.05, 0.10, true);
      z = a;
      for (const [z0, z1] of own) { k.side(e, z, z0, 1.88, 2.82, 0.10, true); z = z1; }
      k.side(e, z, b, 1.88, 2.82, 0.10, true);
    }
  }
  for (const w of wins) pane(k, glass, e, w, 0, near);
  // a plate of the line's colour in the first window from the cab
  if (near) k.paint(BLACK, 0.4).side(e, 4.62, 5.52, 2.60, 2.79, 0.02); k.paint(0xffffff, 0.4, 0, SKIN.line).side(e, 4.65, 5.49, 2.625, 2.765, near ? 0.014 : -0.016);
  for (const d of [DOOR, -DOOR]) {
    k.paint(STEEL, 0.30, 1, SKIN.sheet).side(e, d - GAP, d + GAP, 0.98, SILL).side(e, d - GAP, d + GAP, HEAD, 3.08);
    if (near) k.paint(GASKET, 0.7).reveal(e, d - GAP, d + GAP, SILL, HEAD, 0.10).paint(0x8d9092, 0.45, 0.8).box(0.09, 0.03, GAP * 2, e * (wide(SILL) - 0.01), SILL - 0.012, d);
    for (const t of [1, -1]) { // its two leaves
      const z0 = t > 0 ? d : d - GAP, z1 = z0 + GAP, w: [number, number, number, number] = [z0 + 0.13, z1 - 0.13, 1.80, 2.82], into = 0.045;
      k.way = e * (t > 0 ? 1 : 2);
      if (glass) glass.way = k.way;
      k.paint(STEEL, 0.32, 1, SKIN.sheet);
      if (near) k.side(e, z0, z1, SILL, w[2], into).side(e, z0, z1, w[3], HEAD, into).side(e, z0, w[0], w[2], w[3], into).side(e, w[1], z1, w[2], w[3], into)
        .paint(LINING, 0.6, 0, SKIN.room).side(e, z0, z1, SILL, w[2], into + 0.035, true).side(e, z0, z1, w[3], HEAD, into + 0.035, true).side(e, z0, w[0], w[2], w[3], into + 0.035, true).side(e, w[1], z1, w[2], w[3], into + 0.035, true);
      else k.side(e, z0, z1, SILL, HEAD, into);
      const m = t > 0 ? z0 : z1;
      k.paint(GASKET, 0.8).side(e, Math.min(m, m + t * 0.022), Math.max(m, m + t * 0.022), SILL, HEAD, into - 0.006);
      if (!near) k.side(e, t > 0 ? z1 - 0.02 : z0, t > 0 ? z1 : z0 + 0.02, SILL, HEAD, into - 0.006);
      pane(k, glass, e, w, into, near);
      k.way = 0;
      if (glass) glass.way = 0;
    }
  }
}

/** The outline of an end, a little drawn in, from the floor on one side over the roof to the other. */
const outline = (z: number, by = 1): V3[] => { const r = [...SIDE, ...ROOF.slice(1)].map(([y, x]): V3 => [x * by, 2.2 + (y - 2.2) * (1 - (1 - by) * 0.7), z]); return [...r, ...r.slice(0, -1).reverse().map(([x, y]): V3 => [-x, y, z])]; };

function ending(k: Shell, d: number, s: Stock, near: boolean): void {
  const cab = d > 0, F = d * CAR.half, black = s === 'new', skin = (): Shell => (black ? k.paint(BLACK, 0.32) : k.paint(STEEL, 0.32, 1, SKIN.sheet)) as Shell;
  // the rim, rounded over in two steps
  const rows: [V3[], number, number][] = [[outline(d * (CAR.half - 0.16)), 1, 0], [outline(d * (CAR.half - 0.045), 0.992), 0.85, 0.5], [outline(F, 0.955), 0.2, 1]];
  skin();
  for (let i = 1; i < rows.length; i++) { const [a, fa, ga] = rows[i - 1], [b, fb, gb] = rows[i]; for (let j = 1; j < a.length; j++) {
    const n = (p: V3, f: number, g: number): V3 => { const l = Math.hypot(p[0], p[1] - 2.0) || 1, h = Math.hypot(f, g); return [(p[0] / l) * (f / h), ((p[1] - 2.0) / l) * (f / h) * (Math.abs(p[1]) < 3 ? 0.2 : 1), (d * g) / h]; };
    k.face([a[j - 1], a[j], b[j], b[j - 1]], [n(a[j - 1], fa, ga), n(a[j], fa, ga), n(b[j], fb, gb), n(b[j - 1], fb, gb)]);
  } }
  k.face(rows[2][0], [0, 0, d]);
  const at = (o: number): number => F + d * o, plate = (x0: number, x1: number, y0: number, y1: number, o: number): Shell => k.face([[x0, y0, at(o)], [x1, y0, at(o)], [x1, y1, at(o)], [x0, y1, at(o)]], [0, 0, d]);
  // (nobody drives with the light on: behind the glass of a cab it is dark)
  const pit = (x0: number, x1: number, y0: number, y1: number, o: number): void => { k.paint(GASKET, 0.7); plate(x0 - 0.035, x1 + 0.035, y0 - 0.035, y1 + 0.035, o); k.paint(0x07080a, 0.06, 0, cab ? SKIN.plain : SKIN.pane); plate(x0, x1, y0, y1, o + 0.006); };
  // the door in the middle, with its window
  k.paint(GASKET, 0.7); plate(-0.42, 0.42, SILL, 3.02, 0.006);
  if (black) k.paint(0x26292c, 0.35); else k.paint(STEEL, 0.3, 1, SKIN.sheet);
  plate(-0.385, 0.385, SILL + 0.03, 2.99, 0.012);
  pit(-0.25, 0.25, 1.92, 2.78, 0.016);
  if (cab) {
    if (!black) { k.paint(BLACK, 0.35); for (const e of [1, -1]) plate(Math.min(e * 0.43, e * 1.29), Math.max(e * 0.43, e * 1.29), 1.80, 2.98, 0.006); }
    for (const e of [1, -1]) pit(Math.min(e * 0.52, e * 1.20), Math.max(e * 0.52, e * 1.20), 1.90, 2.72, 0.010);
    // where it goes: a box lit in the colour of its line
    k.paint(BLACK, 0.3).box(1.28, 0.27, 0.05, 0, 3.20, at(0.01)).paint(0xffffff, 0.35, 0, SKIN.line); plate(-0.58, 0.58, 3.10, 3.30, 0.040);
    for (const e of [1, -1]) {
      const n = near ? 16 : 6, lamp = (x: number, y: number, r: number, hex: number, what: number): void => { if (near) k.paint(0x8b8f91, 0.3, 0.9).plate(r + 0.02, n, 0.05, e * x, y, at(0.012)); k.paint(hex, 0.12, 0, what); if (d > 0) k.plate(r, n, 0.05, e * x, y, at(0.022)); };
      k.paint(BLACK, 0.4).box(0.52, 0.27, 0.03, e * 0.92, 1.46, at(0.006));
      lamp(0.80, 1.46, 0.095, 0xd9dcdd, SKIN.head); lamp(1.05, 1.46, 0.08, 0x7a0f0c, SKIN.tail);
      if (near) k.paint(POLE, 0.3, 0.9).bar([[e * 0.47, 1.25, at(0.02)], [e * 0.47, 1.25, at(0.07)], [e * 0.47, 2.6, at(0.07)], [e * 0.47, 2.6, at(0.02)]], 0.014, 0.014, 6)
        .paint(0x141516, 0.6).bar([[e * 0.86, 2.70, at(0.03)], [e * 0.98, 2.05, at(0.035)]], 0.009, 0.007, 4);
    }
  }
  // the ribbed shelf at the floor that keeps two cars from climbing each other, the coupler, and between two cars the gates
  k.paint(black ? 0x1a1b1d : 0x54575a, 0.6, 0.4).box(2.30, 0.14, 0.13, 0, 1.03, at(0.02));
  if (near) for (let i = 0; i < 3; i++) k.box(2.24, 0.016, 0.03, 0, 0.985 + i * 0.045, at(0.10));
  k.paint(0x2a2826, 0.75, 0.3).box(0.26, 0.24, 0.40, 0, 0.72, at(-0.02)).box(0.9, 0.05, 0.30, 0, 0.90, at(-0.02));
  if (near) k.paint(0x161616, 0.8).bar([[0.5, 0.86, at(0)], [0.44, 0.62, at(0.12)], [0.2, 0.70, at(0.14)]], 0.025, 0.025, 6).bar([[-0.5, 0.86, at(0)], [-0.44, 0.60, at(0.12)], [-0.2, 0.70, at(0.14)]], 0.025, 0.025, 6);
  if (!cab && near) for (const e of [1, -1]) k.paint(0x3a3c3e, 0.5, 0.6).box(0.03, 0.9, 0.12, e * 1.12, 1.75, at(0.05));
}

/** What shows of the inside: walls, floor, ceiling with its two rows of lamps, seats along the sides, poles, and people. */
function room(k: Shell): void {
  const a = -CAR.half + 0.2, b = 5.95;
  k.paint(FLOOR, 0.7, 0, SKIN.room).face([[-1.25, SILL, a], [1.25, SILL, a], [1.25, SILL, 7], [-1.25, SILL, 7]], [0, 1, 0]);
  k.paint(0xdad9d3, 0.6, 0, SKIN.room);
  for (const e of [1, -1]) k.face([[e * 1.24, 3.04, a], [e * 1.24, 3.04, 7], [e * 1.02, 3.21, 7], [e * 1.02, 3.21, a]], [-e * 0.6, -0.8, 0]).face([[e * 1.02, 3.21, a], [e * 1.02, 3.21, 7], [0, 3.24, 7], [0, 3.24, a]], [0, -1, 0]);
  k.paint(LINING, 0.6, 0, SKIN.room);
  for (const [z, d] of [[a, 1], [b, -1], [b + 0.03, 1], [7, -1]]) k.face([[-1.31, SILL, z], [1.31, SILL, z], [1.30, 3.05, z], [1.0, 3.22, z], [-1.0, 3.22, z], [-1.30, 3.05, z]], [0, 0, d]);
  for (const [z, d] of [[a + 0.01, 1], [b - 0.01, -1]]) k.paint(0x15171a, 0.2, 0, SKIN.room).face([[-0.25, 1.9, z], [0.25, 1.9, z], [0.25, 2.8, z], [-0.25, 2.8, z]], [0, 0, d]);
  k.paint(0xffffff, 0.4, 0, SKIN.tube);
  for (const e of [1, -1]) k.face([[e * 0.52, 3.215, a + 0.2], [e * 0.68, 3.215, a + 0.2], [e * 0.68, 3.215, b - 0.2], [e * 0.52, 3.215, b - 0.2]], [0, -1, 0]);
  const m = DOOR - GAP, rows: [number, number][] = [[-m + 0.12, m - 0.12], [DOOR + GAP + 0.12, b - 0.08], [a + 0.1, -DOOR - GAP - 0.12]];
  let id = 0;
  for (const e of [1, -1]) for (const [z0, z1] of rows) {
    const l = z1 - z0, mid = (z0 + z1) / 2, n = Math.floor(l / 0.5);
    k.paint(SEAT, 0.75, 0, SKIN.room).box(0.46, 0.09, l, e * 1.03, 1.50, mid).box(0.07, 0.48, l, e * 1.245, 1.76, mid).paint(0x7c7f82, 0.5, 0.3, SKIN.room).box(0.05, 0.36, l, e * 1.12, 1.29, mid);
    for (const z of [z0 - 0.03, z1 + 0.03]) k.paint(POLE, 0.3, 0.3, SKIN.room).bar([[e * 0.80, SILL, z], [e * 0.80, 3.2, z]], 0.017, 0.017, 6);
    for (let i = 0; i < n; i++) sitter(k, e, z0 + ((i + 0.5) * l) / n, ++id);
  }
  for (let i = 0; i < 8; i++) stander(k, (i % 2 ? -1 : 1) * (0.25 + chance(i, 5) * 0.4), (i < 4 ? DOOR : -DOOR) + (chance(i, 6) - 0.5) * 1.5, ++id);
  k.paint(POLE, 0.3, 0.3, SKIN.room);
  for (const e of [1, -1]) k.bar([[e * 0.78, 2.98, a + 0.1], [e * 0.78, 2.98, b - 0.1]], 0.016, 0.016, 5);
}

const CLOTH = [0x1d2026, 0x2b3446, 0x4a4d52, 0x5b2f2c, 0x23364f, 0x6e6a60, 0x15161a, 0x3d4a3c, 0x8a8a86, 0x2a2330], FACE = [0xb98a6c, 0x6b432e, 0xd0a184, 0x4a2e20, 0x9a6a4c], HAIR = [0x15110e, 0x2c1e14, 0x0c0b0b, 0x584028, 0x77736d];
const of = (l: number[], i: number, k: number): number => l[Math.floor(chance(i, k) * l.length)];
function sitter(k: Shell, e: number, z: number, i: number): void {
  k.way = chance(i, 1);
  const top = of(CLOTH, i, 2), h = chance(i, 3) * 0.09, x = e * 1.05;
  k.paint(top, 0.9, 0, SKIN.who).ball(0.13, 0.31, 0.215, x, 1.83 + h * 0.6, z, 8).paint(of(CLOTH, i, 4), 0.9, 0, SKIN.who).box(0.44, 0.15, 0.34, e * 0.85, 1.60, z).box(0.13, 0.46, 0.30, e * 0.66, 1.34, z)
    .paint(of(FACE, i, 5), 0.7, 0, SKIN.who).ball(0.088, 0.115, 0.076, x - e * 0.05, 2.27 + h, z, 8).paint(of(HAIR, i, 6), 0.9, 0, SKIN.who).ball(0.095, 0.10, 0.088, x - e * 0.025, 2.31 + h, z, 7);
  k.way = 0;
}
function stander(k: Shell, x: number, z: number, i: number): void {
  k.way = 0.45 + chance(i, 1) * 0.55; // one stands when the seats begin to fill
  const h = chance(i, 3) * 0.16;
  k.paint(of(CLOTH, i, 2), 0.9, 0, SKIN.who).ball(0.21, 0.36, 0.15, x, 2.17 + h, z, 8).paint(of(CLOTH, i, 4), 0.9, 0, SKIN.who).box(0.30, 0.84, 0.18, x, 1.52, z)
    .paint(of(FACE, i, 5), 0.7, 0, SKIN.who).ball(0.078, 0.115, 0.088, x, 2.67 + h, z, 8).paint(of(HAIR, i, 6), 0.9, 0, SKIN.who).ball(0.088, 0.10, 0.095, x, 2.71 + h, z - 0.02, 7);
  k.way = 0;
}

function top(k: Shell, near: boolean): void {
  const L = CAR.half - 0.16, rows = near ? ROOF : ROOF.filter((_, i) => i !== 1 && i !== 3 && i !== 5), nor = (i: number): V3 => { const a = rows[Math.max(0, i - 1)], b = rows[Math.min(rows.length - 1, i + 1)], u = b[0] - a[0], v = a[1] - b[1], h = Math.hypot(u, v) || 1; return i === rows.length - 1 ? [0, 1, 0] : [u / h, v / h, 0]; };
  for (const e of [1, -1]) for (let i = 1; i < rows.length; i++) {
    const [ya, xa] = rows[i - 1], [yb, xb] = rows[i], na = nor(i - 1), nb = nor(i);
    k.paint(0x9b9da0, 0.5, 0.7, SKIN.roof).face([[e * xa, ya, -L], [e * xa, ya, L], [e * xb, yb, L], [e * xb, yb, -L]], [[e * na[0], na[1], 0], [e * na[0], na[1], 0], [e * nb[0], nb[1], 0], [e * nb[0], nb[1], 0]]);
  }
  // what cools the car, in two flat boxes with a fan or two in each
  for (const z of [3.1, -3.1]) {
    k.paint(0x8b8e90, 0.55, 0.5, SKIN.roof).taper(1.72, 3.0, 1.46, 2.7, 3.40, 3.645, 0, z);
    if (!near) continue;
    k.paint(0x1b1c1d, 0.8, 0.2).box(0.02, 0.10, 2.1, 0.80, 3.53, z, 0, 0, 0.5).box(0.02, 0.10, 2.1, -0.80, 3.53, z, 0, 0, -0.5);
    for (const s of [0.65, -0.65]) k.paint(0x161718, 0.8).turned([[0.36, 3.646], [0.36, 3.652], [0, 3.652]], 0, z + s, 16).paint(0x6d7073, 0.5, 0.6).ring(0.30, 0.008, 0, 3.655, z + s, 14).box(0.74, 0.008, 0.02, 0, 3.655, z + s).box(0.02, 0.008, 0.74, 0, 3.655, z + s);
  }
  if (near) for (const z of [0.6, -0.6, 5.9]) k.paint(0x77797b, 0.6, 0.4, SKIN.roof).box(0.34, 0.09, 0.42, 0, 3.58, z);
}

/** Boxes, tanks and pipes between the trucks. */
function below(k: Shell, near: boolean): void {
  const L = CAR.half - 0.02;
  k.paint(0x1e1d1c, 0.9, 0, SKIN.under).face([[-1.30, 0.98, -L], [1.30, 0.98, -L], [1.30, 0.98, L], [-1.30, 0.98, L]], [0, -1, 0]);
  for (const [x, w, y0, z, l, hex] of [[0.88, 0.66, 0.44, 1.75, 1.7, 0x3a3937], [0.92, 0.58, 0.52, -0.15, 1.5, 0x46443f], [0.90, 0.62, 0.42, -2.0, 1.6, 0x33322f], [-0.88, 0.66, 0.42, -1.2, 2.3, 0x3f3d39], [-0.92, 0.56, 0.54, 1.1, 1.3, 0x4c4a45], [-0.86, 0.6, 0.48, 2.5, 0.9, 0x363431]]) {
    k.paint(hex, 0.85, 0.1, SKIN.under).box(w, 0.98 - y0, l, x, (0.98 + y0) / 2, z);
    if (near) { const e = Math.sign(x), o = x + e * (w / 2 + 0.008); k.paint(DUST, 0.85, 0.1, SKIN.under); for (let i = -1; i < 2; i++) k.box(0.02, (0.98 - y0) * 0.72, l * 0.28, o, (0.96 + y0) / 2, z + i * l * 0.32); }
  }
  k.paint(0x34322f, 0.8, 0.2, SKIN.under).tank(0.15, 0.72, 0.8, 0.17, 1.5, near ? 12 : 6).tank(-0.2, 0.74, -1.4, 0.15, 1.1, near ? 12 : 6);
  if (near) for (const x of [0.42, 0.36, -0.44]) k.bar([[x, 0.93, -3.4], [x, 0.93, 3.4]], 0.022, 0.022, 5);
}

/** A truck, its middle at nought: four wheels, side frames outside them, springs, motors, and the shoes that slide on the third rail. */
function truck(near: boolean): THREE.BufferGeometry {
  const k = new Shell(near ? 10 : 5), axle = 0.99, r = 0.356;
  for (const z of [axle, -axle]) {
    for (const e of [1, -1]) {
      k.paint(0x4a443e, 0.6, 0.4, SKIN.under).wheel(e * 0.775, r, z, r, 0.115, near ? 28 : 10);
      if (near) k.wheel(e * 0.707, r, z, r + 0.025, 0.03, 28).paint(0xa3a19c, 0.22, 1).wheel(e * 0.775, r, z, r + 0.002, 0.07, 28, true).paint(0x3d3934, 0.8, 0.2, SKIN.under).wheel(e * 0.84, r, z, 0.24, 0.02, 20).wheel(e * 0.86, r, z, 0.10, 0.06, 12);
    }
    k.paint(0x2c2a27, 0.8, 0.3, SKIN.under).wheel(0, r, z, 0.075, 1.4, near ? 10 : 5);
    if (near) k.tank(0.12, r + 0.04, z * 0.52, 0.2, 0.52, 12).box(0.28, 0.34, 0.3, -0.42, r, z);
  }
  for (const e of [1, -1]) {
    k.paint(0x2f2d2a, 0.85, 0.2, SKIN.under).box(0.13, 0.16, 1.15, e * 0.98, 0.42, 0).box(0.12, 0.13, 0.62, e * 0.98, 0.53, 0.82, 0.24).box(0.12, 0.13, 0.62, e * 0.98, 0.53, -0.82, -0.24);
    for (const z of [axle, -axle]) k.box(0.17, 0.24, 0.27, e * 1.0, r, z);
    if (near) {
      for (const z of [0.16, -0.16]) k.paint(0x4d4a45, 0.7, 0.4, SKIN.under).turned([[0.09, 0.50], [0.10, 0.53], [0.08, 0.56], [0.10, 0.59], [0.08, 0.62], [0.10, 0.65], [0.08, 0.68], [0.10, 0.71], [0.09, 0.75]], e * 0.98, z, 10);
      k.paint(0x3b2f22, 0.9, 0, SKIN.under).box(0.07, 0.13, 1.5, e * 1.13, 0.30, 0).paint(0x55524d, 0.6, 0.6, SKIN.under).box(0.05, 0.18, 0.16, e * 1.19, 0.25, 0).box(0.20, 0.025, 0.24, e * 1.28, 0.16, 0);
    } else k.box(0.12, 0.13, 1.4, e * 1.13, 0.30, 0);
  }
  k.paint(0x2b2926, 0.85, 0.2, SKIN.under).box(1.95, 0.17, 0.42, 0, 0.80, 0);
  return k.done();
}

export interface CarShape { near: THREE.BufferGeometry; glass: THREE.BufferGeometry; far: THREE.BufferGeometry }
export function carShape(s: Stock): CarShape {
  const make = (near: boolean): [THREE.BufferGeometry, THREE.BufferGeometry | null] => {
    const k = new Shell(8), g = near ? new Shell(8) : null;
    if (g) g.paint(0xffffff, 0.05);
    for (const e of [1, -1]) flank(k, g, e, s, near);
    ending(k, 1, s, near); ending(k, -1, s, near);
    top(k, near); below(k, near);
    if (near) room(k);
    return [k.done(), g?.done() ?? null];
  };
  const [near, glass] = make(true);
  return { near, glass: glass!, far: make(false)[0] };
}
export const trucks = (): { near: THREE.BufferGeometry; far: THREE.BufferGeometry } => ({ near: truck(true), far: truck(false) });
