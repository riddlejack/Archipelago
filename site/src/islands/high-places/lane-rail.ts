// Gosaumühlstraße's railing over the bank (November 6, after the proxy's walk: "the lane over the stair reads as a
// fuzzy grey streak, not a road"). The lane runs along the top of the bank above his stair 9 to 13 m over the lake;
// the Commons photographs of 17 May 2019 (Gosaumühlstraße 67-69 from the lake, and the lane by number 79) have a
// galvanised railing on a low concrete kerb along its lake side wherever the bank or a wall falls away under it. Its
// line is the pipeline's (pipeline/island_high_places_fabric.py, bowl-village/inlay/rails.json: the lane's lake-side
// edge as the survey has it, where the ground falls more than 1.6 m within 1.5 m of it, open at the stair's head and
// beside the houses below the lane); its heights are the ground as drawn. Town fabric, as the stair.
// `?rail=0` leaves it out; `?banks=0` (cut.ts) too.
//
// THE LANES (November 7, his night review E2: "You literally cannot walk between these houses"): the levelling makes
// every lane level across and stands a wall where the ground beside it differs (pipeline/island_high_places_streets.py);
// the same kerb and railing along every lane's edge whose ground falls more than 1.6 m within 1.5 m of it
// (pipeline/island_high_places_lane_stairs.py, bowl-village/inlay/lane-rails.json: none beside a house, over the lake
// or by his spot; the stairs' own rails are lane-stairs.ts's). `?lanerails=0` leaves those out (Gosaumühlstraße's as
// before).
import * as THREE from 'three/webgpu';
import { col, Kit, type M3 } from './boathouses-kit';
import { edgeMaterial, PART } from './boathouses-material';
import { banksOn, BASE, type Cut } from './cut';
import type { Env } from './light';

/** the kerb: its width, its top over the lane; the railing: its height over the kerb, posts at most this far apart,
 *  the bars between them this far apart, the rails' and the bars' thickness */
const KERB_W = 0.26, KERB_UP = 0.14, RAIL_H = 1.0, POST_EVERY = 1.9, BAR_EVERY = 0.13, RAIL_T = 0.045, BAR_R = 0.009;

export const laneRailsOn = (q: URLSearchParams) => q.get('lanerails') !== '0';

export async function createLaneRail(cut: Cut, env: Env, q: URLSearchParams): Promise<{ object: THREE.Object3D } | null> {
  if (!banksOn(q) || cut.name !== 'bowl-village' || !cut.inlay) return null;
  const load = async (file: string) => {
    const res = await fetch(`${BASE}/bowl-village/inlay/${file}`).catch(() => null);
    return res?.ok ? ((await res.json()) as { runs: M3[][] }) : null;
  };
  // (Gosaumühlstraße's first, as before; every other lane's after it: `?streets=0` has no levelled lanes for them)
  // (THE STREETS BUILT, street-mesh.ts: with the streets' own mesh drawn, its railings along the paving's own edges,
  // street-rails.json, in place of the two drawn along the painted streets' edges, which stood in the street)
  const onMesh = !!cut.inlay.streets;
  const docs = onMesh
    ? [q.get('rail') === '0' ? null : await load('street-rails.json'), null]
    : await Promise.all([
      q.get('rail') === '0' ? null : load('rails.json'),
      laneRailsOn(q) && q.get('streets') !== '0' && !q.get('inlay') ? load('lane-rails.json') : null,
    ]);
  if (!docs[0] && !docs[1]) return null;
  const k = new Kit(cut);
  k.habit = [0.45, 99, 0.37];
  const concrete = col(0xaaa79f), steel = col(0x8a9294);
  const ground = (e: number, n: number) => {
    const [x, z] = cut.fromMap(e, n);
    return cut.drawnAt(x, z);
  };
  // (each run one structure for the collision check, tools/page-checks/collide.mjs: its kerb, posts, rails and bars)
  const pieces: { id: string; name: string; start: number; count: number }[] = [];
  for (const [ri, run] of docs.flatMap((d, di) => (d?.runs ?? []).map((r) => [di, r] as const)).entries()) {
    if (run[1].length < 2) continue;
    const v0 = k.b.pos.length / 3;
    railRun(run[1]);
    pieces.push({ id: `rail${ri}`, name: `${run[0] ? 'lane' : 'Gosaumühlstraße'} railing ${ri}`, start: v0, count: k.b.pos.length / 3 - v0 });
  }
  function railRun(run: M3[]) {
    // the lane's side of the line, and the lane's level just inside it (smoothed along the run)
    const P = run.map((p) => [p[0], p[1]] as [number, number]);
    const tangent = (i: number) => {
      const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    };
    let lane = 0;
    for (let i = 0; i < P.length; i++) {
      const [te, tn] = tangent(i), ne = -tn, nn = te;
      lane += ground(P[i][0] + ne, P[i][1] + nn) - ground(P[i][0] - ne, P[i][1] - nn);
    }
    const side = lane > 0 ? 1 : -1;
    const inner = (i: number, d: number): [number, number] => {
      const [te, tn] = tangent(i);
      return [P[i][0] - tn * side * d, P[i][1] + te * side * d];
    };
    const raw = onMesh ? run.map((p) => p[2]) : P.map((_, i) => ground(...inner(i, 0.45)));
    const level = raw.map((_, i) => {
      let s = 0, n = 0;
      for (let j = Math.max(0, i - 3); j <= Math.min(raw.length - 1, i + 3); j++) { s += raw[j]; n++; }
      return s / n;
    });
    // the kerb: a low concrete edge beam, one piece along the run, its top KERB_UP over the lane; on the bank's side its
    // face goes down to the bank or at most LIP under the lane (a steeper fall is the planted bank's, under the lip)
    // (its top is paved as the lane is; its faces are PLAIN, the concrete's own mottle on the face: the paving's
    // grain is read by plan position, so on an upright face it ran in vertical streaks, the proxy's walk 4)
    const LIP = 0.55;
    const kerbAt = (i: number) => {
      const o = inner(i, 0.0), w = inner(i, KERB_W);
      const t = level[i] + KERB_UP;
      return { o, w, t, low: Math.max(Math.min(ground(...o), level[i]) - 0.3, level[i] - LIP), under: level[i] - 0.3 };
    };
    for (let i = 1; i < P.length; i++) {
      const a = kerbAt(i - 1), b = kerbAt(i);
      const inside: M3 = [(a.o[0] + b.w[0]) / 2, (a.o[1] + b.w[1]) / 2, (a.t + a.under) / 2];
      k.face([[a.o[0], a.o[1], a.low], [b.o[0], b.o[1], b.low], [b.o[0], b.o[1], b.t], [a.o[0], a.o[1], a.t]], PART.PLAIN, concrete, inside);
      k.face([[a.o[0], a.o[1], a.t], [b.o[0], b.o[1], b.t], [b.w[0], b.w[1], b.t], [a.w[0], a.w[1], a.t]], PART.PAVE, concrete, inside);
      k.face([[a.w[0], a.w[1], a.under], [b.w[0], b.w[1], b.under], [b.w[0], b.w[1], b.t], [a.w[0], a.w[1], a.t]], PART.PLAIN, concrete, inside);
      k.face([[a.o[0], a.o[1], a.low], [b.o[0], b.o[1], b.low], [b.w[0], b.w[1], b.under], [a.w[0], a.w[1], a.under]], PART.PLAIN, concrete, inside);
    }
    for (const i of [0, P.length - 1]) {
      const e = kerbAt(i), j = i === 0 ? 1 : P.length - 2, f = kerbAt(j);
      const inside: M3 = [(e.o[0] + f.w[0]) / 2, (e.o[1] + f.w[1]) / 2, (e.t + e.under) / 2];
      k.face([[e.o[0], e.o[1], e.low], [e.w[0], e.w[1], e.under], [e.w[0], e.w[1], e.t], [e.o[0], e.o[1], e.t]], PART.PLAIN, concrete, inside);
    }
    // the railing: posts, a top rail and a foot rail, bars between
    let run_ = 0;
    const along: number[] = [0];
    for (let i = 1; i < P.length; i++) along.push((run_ += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])));
    const at = (s: number): [number, number, number] => {
      let i = 1;
      while (i < along.length - 1 && along[i] < s) i++;
      const t = Math.min(1, Math.max(0, (s - along[i - 1]) / Math.max(1e-6, along[i] - along[i - 1])));
      const a = inner(i - 1, KERB_W * 0.5), b = inner(i, KERB_W * 0.5);
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, level[i - 1] + (level[i] - level[i - 1]) * t + KERB_UP];
    };
    const total = along[along.length - 1];
    const posts = Math.max(2, Math.ceil(total / POST_EVERY) + 1);
    const line: [number, number, number][] = [];
    for (let j = 0; j < posts; j++) {
      const [e, n, y] = at((j / (posts - 1)) * total);
      k.post(e, n, y - 0.05, y + RAIL_H, 0.03, steel, { sides: 6, part: PART.PLAIN, head: steel });
      line.push([e, n, y]);
    }
    for (let j = 1; j < line.length; j++) {
      const a = line[j - 1], b = line[j];
      k.beam([a[0], a[1], a[2] + RAIL_H - 0.03], [b[0], b[1], b[2] + RAIL_H - 0.03], RAIL_T, PART.PLAIN, steel);
      k.beam([a[0], a[1], a[2] + 0.1], [b[0], b[1], b[2] + 0.1], RAIL_T * 0.7, PART.PLAIN, steel);
    }
    for (let s = BAR_EVERY; s < total - BAR_EVERY * 0.5; s += BAR_EVERY) {
      const [e, n, y] = at(s);
      k.post(e, n, y + 0.1, y + RAIL_H - 0.03, BAR_R, steel, { sides: 4, part: PART.PLAIN, head: steel });
    }
  }
  if (!k.triangles) return null;
  const geo = k.b.geometry();
  geo.userData.pieces = pieces;
  const mesh = new THREE.Mesh(geo, edgeMaterial(env));
  mesh.name = 'lane railing';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return { object: mesh };
}
