// Sand to sea: the retaining wall under the bend at the right of his photograph (round six, November 30, 2026; the
// default; none under `?rock2=0`). Jack, flying the island that day: "I think it was solid stone ... on that right side, the base of
// the road didn't have this more jagged stone or textured stone coming off of it. It was fairly smooth". His photograph
// (mallorca-20250406-013, and -014 and -016 by the blue hour) has a mortared wall there, low and even, from where the
// guard rail ends round the bend, under a thin pale cap, the rubble starting at its foot. Until now the piles' broken
// stone (rock2.ts) lay over it. Its line, height and foot are pipeline/island_sand_to_sea_rock2.py's (rock2.json `wall`:
// the survey's own steep face, his frame's foot line); the ground that sloped over it is taken back behind it there, in
// cape-heights-rock2.bin. Its masonry is a tile made for it (pipeline/island_sand_to_sea_wall_tile.py), none of his
// picture. One draw, about 1,200 triangles.
import * as THREE from 'three/webgpu';
import { attribute, float, mix, normalWorldGeometry, normalize, positionWorld, smoothstep, texture, transformNormalToView, vec2, vec3 } from 'three/tsl';
import type { IslandContext, TslNode } from '../types';
import { CAPE_BOUNCE, CAPE_SKY, capeDaylight } from './cape-ground';
import { RAILS2_ON, railLight } from './rails2';
import { rock2WallStone } from './rock2';

const q = typeof location === 'undefined' ? new URLSearchParams() : new URLSearchParams(location.search);
const triple = (k: string, d: [number, number, number]) => ((v) => (v && v.split(',').length === 3 ? v.split(',').map(Number) : d))(q.get(k)) as [number, number, number];
/** its stone (linear), and its cap's; how much of the tile's relief (`?rock2walltone=`, `?rock2wallcap=`, `?rock2wallrel=`) */
const TONE = triple('rock2walltone', [0.36, 0.343, 0.312]);
const CAP = triple('rock2wallcap', [0.44, 0.422, 0.388]);
const REL = Number(q.get('rock2wallrel') ?? 0.5);
const TILE_M = 5, SLOPE = 1.2;
/** the cap: its height over the verge, its depth, how far it stands past the face; the face's foot buried this deep */
const CAP_H = 0.12, CAP_D = 0.4, CAP_OUT = 0.04, CAP_UNDER = 0.07, BURY = 1.5;

/** world x z, the way out x z, the verge's height, past it the top, down to the foot, the share along the road */
type Station = [number, number, number, number, number, number, number, number];

export function createRock2Wall(ctx: IslandContext, doc: { batter: number; stations: Station[] }, tile: THREE.Texture, tone: THREE.Texture): THREE.Mesh {
  const S = doc.stations, n = S.length;
  const pos: number[] = [], uvs: number[] = [], part: number[] = [], run: number[] = [], down: number[] = [], nor: number[] = [];
  type V = { p: THREE.Vector3; u: number; v: number; d: number };
  const tri = (a: V, b: V, c: V, k: number, r: [number, number, number], N: [THREE.Vector3, THREE.Vector3, THREE.Vector3]) => {
    [a, b, c].forEach((x, i) => { pos.push(x.p.x, x.p.y, x.p.z); uvs.push(x.u, x.v); part.push(k); run.push(r[i]); down.push(x.d); nor.push(N[i].x, N[i].y, N[i].z); });
  };
  /** the section at a station: the paving's inner edge under the asphalt, the cap's inner foot and top, its outer top and
   *  foot, the face's top and foot */
  let along = 0;
  const sec = S.map((s, i) => {
    const [x, z, nx, nz, y, top, h, u] = s;
    if (i) along += Math.hypot(x + nx * top - S[i - 1][0] - S[i - 1][2] * S[i - 1][5], z + nz * top - S[i - 1][1] - S[i - 1][3] * S[i - 1][5]);
    const at = (o: number, up: number): THREE.Vector3 => new THREE.Vector3(x + nx * o, y + up, z + nz * o);
    const inner = Math.max(0.06, top - CAP_D);
    const pts = [at(-0.3, -0.06), at(inner, -0.02), at(inner, CAP_H), at(top + CAP_OUT, CAP_H), at(top + CAP_OUT, -CAP_UNDER), at(top, -CAP_UNDER),
      at(top + doc.batter * (h + BURY), -h - BURY)];
    return { pts, along, u, h, out: new THREE.Vector3(nx, 0, nz) };
  });
  const KIND = [0, 1, 1, 1, 1, 2]; // paving, the cap's four faces, the masonry
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 1; i < n; i++) {
    const A = sec[i - 1], B = sec[i];
    for (let f = 0; f < 6; f++) {
      const v = (s: (typeof sec)[number], j: number): V => ({
        p: s.pts[j], u: s.along, d: f === 5 ? (j === 6 ? s.h + BURY : CAP_UNDER) / Math.max(0.5, s.h) : 0,
        v: f === 5 ? (j === 6 ? s.pts[5].y - s.pts[6].y : 0) : s.pts[j].distanceTo(s.pts[f]),
      });
      const [a, b, c, d] = [v(A, f), v(B, f), v(B, f + 1), v(A, f + 1)];
      // the face's own normal, smooth along the bend: out and a little up (its batter), up on the flats
      const N = (s: (typeof sec)[number]): THREE.Vector3 => (f === 5 ? s.out.clone().addScaledVector(up, doc.batter).normalize()
        : f === 0 || f === 2 ? up : f === 4 ? up.clone().negate() : s.out.clone().multiplyScalar(f === 1 ? -1 : 1));
      const [NA, NB] = [N(A), N(B)];
      const face = new THREE.Vector3().crossVectors(b.p.clone().sub(a.p), c.p.clone().sub(a.p));
      const rr: [number, number, number, number] = [A.u, B.u, B.u, A.u];
      if (face.dot(NA) >= 0) { tri(a, b, c, KIND[f], [rr[0], rr[1], rr[2]], [NA, NB, NB]); tri(a, c, d, KIND[f], [rr[0], rr[2], rr[3]], [NA, NB, NA]); }
      else { tri(a, c, b, KIND[f], [rr[0], rr[2], rr[1]], [NA, NB, NB]); tri(a, d, c, KIND[f], [rr[0], rr[3], rr[2]], [NA, NA, NB]); }
    }
  }
  // its two ends, closed: the masonry from the cap down to the foot
  for (const [s, o] of [[sec[0], sec[1]], [sec[n - 1], sec[n - 2]]] as const) {
    const N = s.pts[5].clone().sub(o.pts[5]).setY(0).normalize();
    const P = [s.pts[0], s.pts[2], s.pts[3], s.pts[6], s.pts[0].clone().setY(s.pts[6].y)];
    const V_ = (p: THREE.Vector3): V => ({ p, u: p.distanceTo(new THREE.Vector3(s.pts[3].x, p.y, s.pts[3].z)), v: s.pts[3].y - p.y, d: 0.4 });
    for (let k = 1; k < P.length - 1; k++) {
      const [a, b, c] = [V_(P[0]), V_(P[k]), V_(P[k + 1])];
      const face = new THREE.Vector3().crossVectors(b.p.clone().sub(a.p), c.p.clone().sub(a.p));
      if (face.dot(N) >= 0) tri(a, b, c, 2, [s.u, s.u, s.u], [N, N, N]); else tri(a, c, b, 2, [s.u, s.u, s.u], [N, N, N]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  // what it is (0 paving, 1 cap, 2 masonry), the share along the road, the share down to the foot
  g.setAttribute('wall2', new THREE.Float32BufferAttribute(part.flatMap((k, i) => [k, run[i], down[i]]), 3));
  g.computeBoundingSphere();

  tile.wrapS = tile.wrapT = THREE.RepeatWrapping;
  tile.flipY = false; // (its rows run down the face, as v does)
  tile.needsUpdate = true;
  tile.anisotropy = 8;
  tile.colorSpace = THREE.NoColorSpace;
  const at: TslNode = attribute('wall2', 'vec3');
  const c: TslNode = attribute('uv', 'vec2');
  const N: TslNode = normalize(normalWorldGeometry);
  const masonry: TslNode = smoothstep(1.4, 1.6, at.x), paving: TslNode = float(1).sub(smoothstep(0.4, 0.6, at.x));
  const t: TslNode = texture(tile, vec2(c.x, c.y).div(TILE_M));
  // the face's own axes: along it on the level, and down it
  const T: TslNode = normalize(vec3(N.z, 0, N.x.negate()).add(vec3(1e-4, 0, 0)));
  const slope: TslNode = t.xy.mul(255).sub(127).div(127).mul(SLOPE * REL).mul(masonry);
  const flat: TslNode = mix(float(1), float(0), masonry);
  // (which way the tile's u runs against T differs round the bend's two sides by nothing: both follow the stations)
  const B: TslNode = normalize(vec3(0, -1, 0).add(N.mul(N.y)));
  const nn: TslNode = normalize(N.sub(T.mul(slope.x).mul(float(1).sub(flat))).sub(B.mul(slope.y).mul(float(1).sub(flat))));
  // weather: broad blotches, rain's streaks down it from the cap, the damp of its foot
  const blotch: TslNode = texture(tone, vec2(c.x, c.y).div(13)).x.mul(2).sub(1);
  const streak: TslNode = texture(tone, vec2(c.x.div(3.1), c.y.div(26)).add(0.31)).x.mul(2).sub(1);
  const weather: TslNode = float(1).add(blotch.mul(0.16)).add(streak.mul(0.14).mul(smoothstep(1.1, 0.0, at.z))).mul(mix(float(1), float(0.82), smoothstep(0.75, 1.0, at.z)));
  const stone: TslNode = vec3(...TONE).mul(t.z.mul(255 / 128)).mul(weather);
  const cap: TslNode = vec3(...CAP).mul(texture(tone, vec2(c.x.div(2.4), c.y.div(2.4))).x.mul(2).sub(1).mul(0.35).add(1));
  // (the paving between the verge and the cap: the road's own grey, dusty)
  const pave: TslNode = vec3(0.27, 0.262, 0.236).mul(texture(tone, positionWorld.xz.div(1.7)).x.mul(2).sub(1).mul(0.4).add(1));
  const albedo: TslNode = mix(mix(cap, pave, paving), stone, masonry).mul(mix(vec3(1), rock2WallStone(nn), masonry.max(smoothstep(0.4, 0.6, at.x))));
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.FrontSide, roughness: 0.93, metalness: 0 });
  m.colorNode = albedo;
  m.normalNode = transformNormalToView(nn);
  m.aoNode = float(CAPE_SKY);
  // (by night the trail car's light lies on the paving and the cap's inner side as it passes, as on the asphalt beside
  // them; the face below is out of it, as his is)
  let glow: TslNode = vec3(0);
  if (RAILS2_ON) {
    const e = 0.0016;
    const lit: TslNode = smoothstep(railLight.head.sub(e), railLight.head.add(e), at.y).mul(float(1).sub(smoothstep(railLight.top.sub(e), railLight.top.add(e), at.y)));
    const onTop: TslNode = float(1).sub(masonry).mul(paving.mul(0.75).add(smoothstep(0.2, 0.9, N.y).mul(0.4)).add(0.1));
    glow = vec3(1.0, 0.6, 0.24).mul(lit).mul(railLight.glow).mul(onTop).mul(Number(q.get('rock2wallglow') ?? 0.5));
  }
  m.emissiveNode = albedo.mul(vec3(...CAPE_BOUNCE)).mul(capeDaylight).add(glow);
  (m as unknown as { receivedShadowPositionNode: unknown }).receivedShadowPositionNode = positionWorld.add(normalWorldGeometry.mul(0.12));
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'rock2 retaining wall';
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.renderOrder = ctx.order.ground;
  ctx.onDispose(() => { g.dispose(); m.dispose(); tile.dispose(); });
  ctx.world.add(mesh);
  (globalThis as unknown as { __rock2Wall?: unknown }).__rock2Wall = { triangles: pos.length / 9, mesh };
  return mesh;
}
