// The town's stairs in stone (November 7, his night review E2: "There aren't roads or streets connecting the houses",
// "You literally cannot walk between these houses. They're melted into the cliff"). Every way the levelling made a
// stair (pipeline/island_high_places_streets.py: OSM's steps, and the lanes steeper than 18 %) is cut into treads and
// risers on its own profile, its landings into slabs (pipeline/island_high_places_lane_stairs.py, bowl-village/inlay/
// stairs.json; the ground under the treads is fitted to them in the bake). Here: each tread a stone block solid down
// into the ground, trimmed where the ground as drawn (cut.drawnAt) still stands through its edge; a wall where a flight
// is cut into the bank beside it; a galvanised pipe handrail where OSM says handrail, and over a fall of more than DROP
// beside it. Built as his water stair is (water-stair.ts: one merged mesh in the town's edge material, one draw call).
// `?stairs=0` leaves them out (the ground under them stays as baked: a ramp at the stair's pitch).
//
// Old Hallstatt's Stiegen: grey stone treads, a riser of about 17 cm, a pipe rail on one side, rubble-stone walls or a
// house wall each side (the Kirchenstiege, the Müllerstiege); the same in concrete in Lahn and up the wall.
import * as THREE from 'three/webgpu';
import { col, frame, Kit, type M2, type M3 } from './boathouses-kit';
import { edgeMaterial, PART } from './boathouses-material';
import { DEV_TOOLS } from '../../lib/devtools';
import type { Cut } from './cut';
import type { Env } from './light';
import { WAYS as SUMMIT_WAYS } from './summit-plan';

/** [east, north, bearing, half length, left, right, top, riser]: a tread where riser > 0, else a landing's slab */
type El = [number, number, number, number, number, number, number, number];
interface Run { half: number; line: [number, number, number][]; els: El[] }
interface Stair { osm: number; name: string; cls: string; style: 'stone' | 'concrete' | 'earth'; handrail: string; runs: Run[] }
interface Doc { delta: number; stairs: Stair[] }

export const stairsOn = (q: URLSearchParams) => q.get('stairs') !== '0';

/** a tread clears the drawn ground by CLEAR (else it is trimmed there, to no less than TRIM_MIN from its line, scanned
 *  every TRIM_STEP); its block goes SINK under the lowest ground at its corners */
const CLEAR = 0.005, TRIM_MIN = 0.3, TRIM_STEP = 0.1, SINK = 0.35;
/** the side wall: its thickness, its coping over the bank, built where the bank stands WALL_NEED over the tread or the
 *  tread was trimmed at it */
const WALL_T = 0.32, WALL_OVER = 0.1, WALL_NEED = 0.12;
/** the handrail: its height over the treads, the pipe, posts at most this far apart; over a fall of DROP within 1.5 m */
const RAIL_H = 0.92, PIPE = 0.024, POST_EVERY = 1.3, DROP = 1.6;

export interface LaneStairs { object: THREE.Object3D; stats: Record<string, number> }

export async function createLaneStairs(cut: Cut, env: Env, q: URLSearchParams): Promise<LaneStairs | null> {
  // (on the town's own inlay with its streets levelled: ?streets=0 and the old village inlay have no fitted ground)
  const inl = cut.inlay;
  if (!stairsOn(q) || cut.name !== 'bowl-village' || !inl || q.get('streets') === '0' || q.get('inlay')) return null;
  const res = await fetch(`${inl.dir}/stairs.json`).catch(() => null);
  if (!res?.ok) return null;
  const doc = (await res.json()) as Doc;
  // (THE SUMMIT'S OWN, November 7, the proxy's walk: "stair walls by the top station are loose block chunks on gravel":
  // the place at the top builds its paths and its steps itself, timber-edged on its kept ground (summit-ground.ts
  // buildSteps), and these stone flights stood over them. Its ways are left to it while it is drawn; `?summitstairs=1`
  // builds them here too, as before.)
  const summitOwn = q.get('summitstairs') !== '1' && q.get('summit') !== 'off' && q.get('summit') !== '0' && q.get('summitground') !== '0' && q.get('summitground') !== 'off'
    ? new Set(SUMMIT_WAYS.map((w) => w[0])) : new Set<number>();
  const k = new Kit(cut);
  k.habit = [0.45, 99, 0.37];
  // (a tread's top plain stone, its riser and cheeks coursed; concrete plain; an earth step's tread the path's own
  // earth, a timber board for its riser)
  const STYLE = {
    stone: { top: col(0x9d9a92), side: col(0xa9a69d), sidePart: PART.STONE },
    concrete: { top: col(0xaeaba3), side: col(0xa3a098), sidePart: PART.PLAIN },
    earth: { top: col(0x86785f), side: col(0x74684f), sidePart: PART.PLAIN },
  } as const;
  const wallC = col(0x8f8c82), steel = col(0x8d9496), timber = col(0x6a5844);
  const ground = (e: number, n: number) => {
    const [x, z] = cut.fromMap(e, n);
    return cut.drawnAt(x, z);
  };
  /** the lowest drawn ground over a rectangle of a frame (along s0..s1, across a0..a1): its edges and middle lines,
   *  every quarter metre */
  const lowest = (f: ReturnType<typeof frame>, s0: number, s1: number, a0: number, a1: number) => {
    let lo = Infinity;
    const ns = Math.max(1, Math.ceil((s1 - s0) / 0.25)), na = Math.max(1, Math.ceil((a1 - a0) / 0.25));
    for (let i = 0; i <= ns; i++) {
      const s = s0 + ((s1 - s0) * i) / ns;
      for (const a of [a0, (a0 + a1) / 2, a1]) lo = Math.min(lo, ground(...f.at(s, a)));
    }
    for (let j = 0; j <= na; j++) {
      const a = a0 + ((a1 - a0) * j) / na;
      for (const s of [s0, (s0 + s1) / 2, s1]) lo = Math.min(lo, ground(...f.at(s, a)));
    }
    return lo;
  };
  const pieces: { id: string; name: string; start: number; count: number }[] = [];
  const stats = { stairs: 0, treads: 0, landings: 0, trimmed: 0, eaten: 0, walls: 0, wallM: 0, railM: 0, posts: 0 };
  for (const st of doc.stairs) {
    if (summitOwn.has(st.osm)) continue;
    const sty = STYLE[st.style] ?? STYLE.stone;
    const earth = st.style === 'earth';
    stats.stairs++;
    for (const [ri, run] of st.runs.entries()) {
      const v0 = k.b.pos.length / 3;
      const n = run.els.length;
      const F = run.els.map(([e, nn, b]) => frame([e, nn] as M2, b));
      // each element's two half widths, trimmed where the drawn ground stands through the tread
      const W: [number, number][] = [];
      for (let i = 0; i < n; i++) {
        const [, , , hl, aL, aR, top] = run.els[i];
        const f = F[i];
        const along = [-hl + 0.02, 0, hl - 0.02];
        const side = (sgn: number, amax: number) => {
          let last = -1;
          for (let a = 0; a <= amax + 1e-6; a += TRIM_STEP) {
            const ac = Math.min(a, amax);
            if (along.some((s) => ground(...f.at(s, sgn * ac)) > top - CLEAR)) break;
            last = ac;
            if (ac >= amax) break;
          }
          if (last < 0) stats.eaten++;
          return Math.max(TRIM_MIN, Math.min(amax, last < 0 ? TRIM_MIN : last));
        };
        const L = side(-1, aL), R = side(1, aR);
        if (L < run.half - 0.05 || R < run.half - 0.05) stats.trimmed++;
        W.push([L, R]);
      }
      // the treads and slabs: solid blocks, paved on top
      for (let i = 0; i < n; i++) {
        const [, , , hl, , , top, riser] = run.els[i];
        const f = F[i];
        const [L, R] = W[i];
        const ring: M2[] = [f.at(-hl - 0.004, -L), f.at(hl + 0.004, -L), f.at(hl + 0.004, R), f.at(-hl - 0.004, R)];
        // (its foot under the lowest ground along its edges and across its middle, every quarter metre)
        const low = Math.min(lowest(f, -hl, hl, -L, R), top - Math.max(riser, 0.05) - 0.05);
        k.prism(ring, low - SINK, top, sty.sidePart, sty.side, [PART.PLAIN, sty.top], false, f.a);
        // (an earth step's riser: a timber board across its foot, its top a little proud of the tread)
        if (earth && riser > 0) {
          const prev = run.els[i - 1]?.[6], next = run.els[i + 1]?.[6];
          const atStart = prev !== undefined ? prev < top - 0.01 : next !== undefined ? next > top : true;
          k.box(f, atStart ? -hl + 0.03 : hl - 0.03, (R - L) / 2, 0.03, (L + R) / 2, top - riser - 0.08, top + 0.015, PART.PLANK, timber);
        }
        if (riser > 0) stats.treads++;
        else stats.landings++;
      }
      // the walls where it is cut into the bank, and the open sides' falls
      const open: [boolean[], boolean[]] = [[], []];
      for (const [si, sgn] of [[0, -1], [1, 1]] as const) {
        const need: boolean[] = [], bank: number[] = [], foot: number[] = [];
        for (let i = 0; i < n; i++) {
          const [, , , hl, , , top] = run.els[i];
          const f = F[i];
          const a = W[i][si];
          const along = [-hl + 0.02, 0, hl - 0.02];
          let g = -Infinity, fall = Infinity;
          for (const s of along) {
            for (const d of [0.05, WALL_T / 2, WALL_T, WALL_T + 0.25]) g = Math.max(g, ground(...f.at(s, sgn * (a + d))));
            for (const d of [0.5, 1.0, 1.5]) fall = Math.min(fall, ground(...f.at(s, sgn * (a + d))));
          }
          const gOut = sgn > 0 ? lowest(f, -hl, hl, a, a + WALL_T) : lowest(f, -hl, hl, -a - WALL_T, -a);
          // (no walls beside an earth path's steps: the bank is its own)
          const trimmed = a < run.half - 0.15;
          need.push(!earth && (trimmed || g > top + WALL_NEED));
          bank.push(Math.max(g, top + 0.15) + WALL_OVER);
          foot.push(gOut);
          open[si].push(!need[i] && top - fall > DROP);
        }
        // (one wall along the flight, not a row of blocks: gaps of one or two elements between walls closed, a lone
        // element's wall left out where its tread was not trimmed at the bank)
        const trim = W.map((w) => w[si] < run.half - 0.15);
        for (let i = 1; i < n - 1; i++) {
          if (need[i]) continue;
          if (need[i - 1] && (need[i + 1] || (i + 2 < n && need[i + 2]))) need[i] = true;
        }
        for (let i = 0; i < n; i++) {
          if (need[i] && !trim[i] && !(i > 0 && need[i - 1]) && !(i < n - 1 && need[i + 1])) need[i] = false;
        }
        for (let i = 0; i < n; i++) if (need[i]) open[si][i] = false;
        // the coping along the bank's line: the most of three, then smoothed (water-stair.ts's banks)
        const sm = bank.map((_, i) => Math.max(...bank.slice(Math.max(0, i - 1), i + 2)));
        const cap = sm.map((_, i) => (sm[Math.max(0, i - 1)] + 2 * sm[i] + sm[Math.min(n - 1, i + 1)]) / 4);
        for (let i = 0; i < n; i++) {
          if (!need[i]) continue;
          const [, , , hl, , , top, riser] = run.els[i];
          const f = F[i];
          const inA = sgn * W[i][si], outA = sgn * (W[i][si] + WALL_T);
          const t0 = i > 0 && need[i - 1] ? (cap[i - 1] + cap[i]) / 2 : cap[i];
          const t1 = i < n - 1 && need[i + 1] ? (cap[i] + cap[i + 1]) / 2 : cap[i];
          // (its foot under the lowest ground along it and through it: one level, buried)
          const b = Math.min(top - Math.max(riser, 0.05) - 0.3, foot[i] - 0.3), bo = b;
          const P = (s: number, a: number, h: number): M3 => [...f.at(s, a), h] as M3;
          const s0 = -hl - 0.004, s1 = hl + 0.004;
          const inside = P(0, sgn * (W[i][si] + WALL_T / 2), (b + cap[i]) / 2);
          k.face([P(s0, inA, b), P(s1, inA, b), P(s1, inA, t1), P(s0, inA, t0)], PART.STONE, wallC, inside);
          k.face([P(s0, outA, bo), P(s1, outA, bo), P(s1, outA, t1), P(s0, outA, t0)], PART.STONE, wallC, inside);
          k.face([P(s0, inA, t0), P(s1, inA, t1), P(s1, outA, t1), P(s0, outA, t0)], PART.STONE, wallC, inside);
          if (i === 0 || !need[i - 1]) k.face([P(s0, inA, b), P(s0, outA, bo), P(s0, outA, t0), P(s0, inA, t0)], PART.STONE, wallC, inside);
          if (i === n - 1 || !need[i + 1]) k.face([P(s1, inA, b), P(s1, outA, bo), P(s1, outA, t1), P(s1, inA, t1)], PART.STONE, wallC, inside);
          stats.walls++;
          stats.wallM += 2 * hl;
        }
      }
      // the handrail: OSM's side (left and right of the way's own direction), its open side where it says only yes;
      // and wherever a side falls more than DROP within 1.5 m (three treads or more)
      const tag = st.handrail;
      const sides: boolean[][] = [[], []];
      let fallL = 0, fallR = 0;
      for (let i = 0; i < n; i++) { fallL += open[0][i] ? 1 : 0; fallR += open[1][i] ? 1 : 0; }
      const both = tag === 'both', yes = tag === 'yes';
      for (const si of [0, 1]) {
        const tagged = both || (tag === 'left' && si === 0) || (tag === 'right' && si === 1) || (yes && (si === 1 ? fallR >= fallL : fallL > fallR));
        for (let i = 0; i < n; i++) sides[si].push(tagged || open[si][i]);
      }
      for (const [si, sgn] of [[0, -1], [1, 1]] as const) {
        // runs of elements with a rail on this side
        let i = 0;
        while (i < n) {
          if (!sides[si][i]) { i++; continue; }
          let j = i;
          while (j + 1 < n && sides[si][j + 1]) j++;
          if (j - i + 1 >= 3) {
            const pts: M3[] = [];
            let run_ = 0, last = -Infinity;
            for (let m = i; m <= j; m++) {
              const [, , , hl, , , top] = run.els[m];
              const f = F[m];
              const at = run_ + hl;
              if (m === i || m === j || at - last >= POST_EVERY * 0.85) {
                const [e, nn] = f.at(0, sgn * (W[m][si] - 0.07));
                k.post(e, nn, top - 0.05, top + RAIL_H, PIPE, steel, { sides: 6, part: PART.PLAIN, head: steel });
                pts.push([e, nn, top + RAIL_H - 0.02]);
                last = at;
                stats.posts++;
              }
              run_ += 2 * hl;
            }
            for (let m = 1; m < pts.length; m++) {
              const a = pts[m - 1], b = pts[m];
              k.beam(a, b, PIPE * 1.8, PART.PLAIN, steel);
              k.beam([a[0], a[1], a[2] - RAIL_H * 0.48], [b[0], b[1], b[2] - RAIL_H * 0.48], PIPE * 1.4, PART.PLAIN, steel);
              stats.railM += Math.hypot(b[0] - a[0], b[1] - a[1]);
            }
          }
          i = j + 1;
        }
      }
      // (one structure for the collision check: its treads, walls and rails together, so a rail held by its posts on
      // the treads is not a piece floating on its own)
      pieces.push({ id: `stair${st.osm}-${ri}`, name: `stair ${st.name || st.cls} osm ${st.osm} run ${ri}`, start: v0, count: k.b.pos.length / 3 - v0 });
    }
  }
  if (!k.triangles) return null;
  const geo = k.b.geometry();
  geo.userData.pieces = pieces;
  const mesh = new THREE.Mesh(geo, edgeMaterial(env));
  mesh.name = 'lane stairs';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  const out = { ...stats, triangles: k.triangles };
  // (the counts, for the checks: eval:JSON.stringify(window.__laneStairs))
  if (DEV_TOOLS) (window as unknown as { __laneStairs?: object }).__laneStairs = out;
  return { object: mesh, stats: out };
}
