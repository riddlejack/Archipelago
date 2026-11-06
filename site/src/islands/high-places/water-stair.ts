// The steps Jack went down to the water for his stack photograph (N56, November 6: "There was a staircase that I
// remember going down next to somebody's house basically to get into the water"), from Gosaumühlstraße down the bank
// beside the house below the road (OSM 270158641) to a stone landing at the lake, his tripod in the water beyond it.
// Laid out on the survey's ground and carved into it by pipeline/island_high_places_stair.py (bowl-village/inlay/
// stair.json; the inlay's heights are carved under the treads there). Town fabric: it stands whether or not his figure
// is on (touches/photographer.ts stands him on `waterStair`). `?stair=0` leaves it out (the carve stays in the data).
//
// Old Hallstatt's lake steps are grey stone or concrete, solid down to the bank, with a galvanised pipe railing on the
// open side; where a flight is cut into the bank a low wall holds the bank back beside it.
import * as THREE from 'three/webgpu';
import { col, frame, Kit, type M3 } from './boathouses-kit';
import { edgeMaterial, PART } from './boathouses-material';
import { BASE, type Cut } from './cut';
import { TRIPOD } from './descent';
import type { Env } from './light';

interface Flight { from: [number, number]; bearing: number; steps: number; rise: number; tread: number; y0: number; half: number }
interface StairDoc {
  feet: [number, number];
  heading: number;
  landing: { from: [number, number]; to: [number, number]; half: number; top: number };
  flights: Flight[];
  mid: { at: [number, number]; half: number; top: number; bearing: number };
  top: { at: [number, number]; y: number };
}

/** his feet behind the lens along his line of sight, metres (the pipeline's FEET_BACK), and the landing's top */
const FEET_BACK = 0.8, TOP = 0.3;
/** the railing: height over the nosings, the pipe's radius, posts at most this far apart */
const RAIL_H = 0.95, PIPE = 0.024, POST_EVERY = 1.3;
/** how far the masonry goes down into the bank or the lake bed under its lowest ground */
const SINK = 0.5;

/** Where he stands on the landing, for his figure (slab frame), sync: from the door itself (descent.ts), so it holds
 *  before the stair's file has loaded and on a branch without it. */
export function waterStair(cut: Cut): { feet: [number, number]; top: number; heading: number } {
  const b = THREE.MathUtils.degToRad(TRIPOD.heading + 180);
  const [x, z] = cut.fromMap(TRIPOD.map[0] + FEET_BACK * Math.sin(b), TRIPOD.map[1] + FEET_BACK * Math.cos(b));
  return { feet: [x, z], top: TOP, heading: TRIPOD.heading };
}

let doc: StairDoc | null = null;
let rings: { x: number; z: number; r: number }[] = [];

/** whether a near-field plant at (x, z) (slab frame) with this crown radius stands in the stair */
export function stairClears(x: number, z: number, r: number): boolean {
  for (const c of rings) if (Math.hypot(x - c.x, z - c.z) < c.r + r * 0.6) return true;
  return false;
}

export async function createWaterStair(cut: Cut, env: Env, q: URLSearchParams): Promise<{ object: THREE.Object3D } | null> {
  if (q.get('stair') === '0' || cut.name !== 'bowl-village') return null;
  const res = await fetch(`${BASE}/bowl-village/inlay/stair.json`).catch(() => null);
  if (!res?.ok) return null;
  doc = (await res.json()) as StairDoc;
  const k = new Kit(cut);
  const stone = col(0xa9a69d), pave = col(0xa19e95), wallC = col(0x8f8c82), steel = col(0x8d9496);
  const ground = (e: number, n: number) => {
    const [x, z] = cut.fromMap(e, n);
    return cut.heightAt(x, z);
  };
  k.habit = [0.45, 99, 0.37];
  const ring = (e: number, n: number, r: number) => {
    const [x, z] = cut.fromMap(e, n);
    rings.push({ x, z, r });
  };
  rings = [];
  // the landing: from just ahead of his toes to the bank's foot, down into the lake bed
  const L = doc.landing;
  const lb = (Math.atan2(L.to[0] - L.from[0], L.to[1] - L.from[1]) * 180) / Math.PI;
  const ll = Math.hypot(L.to[0] - L.from[0], L.to[1] - L.from[1]);
  const lf = frame(L.from, lb);
  k.box(lf, ll / 2, 0, ll / 2 + 0.05, L.half, -1.2, L.top, PART.STONE, stone, [PART.PAVE, pave]);
  for (let s = 0; s <= ll; s += 0.8) ring(...lf.at(s), L.half + 0.4);
  // the half landing
  const mf = frame(doc.mid.at, doc.mid.bearing);
  const mlow = Math.min(...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, c]) => ground(...mf.at(a * doc!.mid.half, c * doc!.mid.half))));
  k.box(mf, 0, 0, doc.mid.half, doc.mid.half, Math.min(mlow, doc.mid.top) - SINK, doc.mid.top, PART.STONE, stone, [PART.PAVE, pave]);
  ring(...doc.mid.at, doc.mid.half + 0.5);
  // the flights: each step a block solid to the bank, its tread paved; a wall beside it where it is cut into the bank;
  // the railing on the open side (the lower ground)
  const rails: M3[][] = [];
  for (const f of doc.flights) {
    const ff = frame(f.from, f.bearing);
    const run = f.steps * f.tread;
    // the open side: where the bank beside the flight is lower, on the whole
    let side = 0;
    for (let s = 0.2; s < run; s += 0.5) side += ground(...ff.at(s, f.half + 0.6)) - ground(...ff.at(s, -f.half - 0.6));
    const open = side > 0 ? -1 : 1;
    for (let i = 0; i < f.steps; i++) {
      const s = (i + 0.5) * f.tread, y = f.y0 + (i + 1) * f.rise;
      const low = Math.min(ground(...ff.at(s, -f.half)), ground(...ff.at(s, f.half)), y - 0.15);
      k.box(ff, s, 0, f.tread / 2 + 0.005, f.half, low - SINK, y, PART.STONE, stone, [PART.PAVE, pave]);
      // the bank held back beside a cut step (both sides: where it stands over the tread)
      for (const c of [-1, 1]) {
        const g = ground(...ff.at(s, c * (f.half + 0.5)));
        if (g > y + 0.12) k.box(ff, s, c * (f.half + 0.15), f.tread / 2 + 0.005, 0.15, y - 0.3, g + 0.12, PART.STONE, wallC, [PART.STONE, wallC]);
      }
      ring(...ff.at(s), f.half + 0.45);
    }
    // the railing's line along the nosings, on the open side, posts at the foot, the head and between
    const across = open * (f.half - 0.06);
    const n = Math.max(2, Math.ceil(run / POST_EVERY) + 1);
    const line: M3[] = [];
    for (let j = 0; j < n; j++) {
      const s = Math.min(run - 0.1, Math.max(0.1, (j / (n - 1)) * run));
      const y = f.y0 + Math.min(f.steps, Math.floor(s / f.tread) + 1) * f.rise;
      const [e, nn] = ff.at(s, across);
      k.post(e, nn, y, y + RAIL_H, PIPE, steel, { sides: 6, part: PART.PLAIN, head: steel });
      line.push([e, nn, y + RAIL_H - 0.02]);
    }
    rails.push(line);
  }
  // the head: a short paved step-off onto the road
  const last = doc.flights[doc.flights.length - 1];
  const hf = frame(last.from, last.bearing);
  const hrun = last.steps * last.tread;
  const hlow = Math.min(ground(...hf.at(hrun + 0.4, 0)), doc.top.y - 0.2);
  k.box(hf, hrun + 0.35, 0, 0.36, last.half + 0.1, hlow - SINK, doc.top.y, PART.STONE, stone, [PART.PAVE, pave]);
  // the landing's railing at his right (IMG_1917: a post at the frame's right edge), from the bank to near his toes
  {
    const right = lb > 180 ? 1 : -1;
    const line: M3[] = [];
    for (let s = ll - 0.1; s > 0.5; s -= Math.max(0.8, (ll - 0.6) / 2)) {
      const [e, nn] = lf.at(s, right * (L.half - 0.06));
      k.post(e, nn, L.top, L.top + RAIL_H, PIPE, steel, { sides: 6, part: PART.PLAIN, head: steel });
      line.push([e, nn, L.top + RAIL_H - 0.02]);
    }
    rails.push(line);
  }
  for (const line of rails) {
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], b = line[i];
      k.beam(a, b, PIPE * 1.8, PART.PLAIN, steel);
      k.beam([a[0], a[1], a[2] - RAIL_H * 0.48], [b[0], b[1], b[2] - RAIL_H * 0.48], PIPE * 1.4, PART.PLAIN, steel);
    }
  }
  const mesh = new THREE.Mesh(k.b.geometry(), edgeMaterial(env));
  mesh.name = 'water stair';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return { object: mesh };
}
