// Snow moving in the air: the spindrift blown low over the ground, and the snow falling (snowfall.ts), one object
// and one budget. The island's def hangs `object` in the world and calls `update` every frame.
//
// Spindrift: snow blown low over the ground in long snaking streamers, down the modelled wind of the record's
// hour (env.uWind, env.uWindSpeed), as in his frame of snow streaming over dark ice (abisko-20250322-003). Two thin
// sheets riding the ground a hand's breadth and a forearm above it; the streamers are a pattern carried along the
// wind in the fragment stage. Nothing is simulated. The pattern is read from a small tiling noise baked once on
// the CPU (four fields in one texture), not worked out per pixel: the sheets cover the slab, and four Perlin
// evaluations a pixel on two of them were 1.3 ms of the frame.
//
// A grown cut (GROWTH.md C.6): the inset keeps its own two sheets, laid on its rasters as on the 66 m cut; round it
// two more sheets follow the camera, each a grid of a fixed count whose cells are the inset's near the camera and
// grow by a constant share a cell outward (to 300 m), so the cost is the same wherever the camera is and however
// large the slab. Their streamers are the same pattern by place as the inset's, and the two hand over across the
// inset's own edge fade. The pattern is laid in the inset's frame on every cut, so the cover's drift is the 66 m cut's.
import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, clamp, float, Fn, length, max, positionLocal, positionWorld, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import type { Env } from './env';
import { outerHeight } from './ground';
import { createSnowfall, type Snowfall } from './snowfall';
import { farCamera, farGround, type Terrain } from './terrain';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

export interface Spindrift {
  object: THREE.Object3D;
  update(dt: number, t: number): void;
  /** the falling snow, for the checks and for the headlamp (`snow.lamp(glow)`) */
  snow: Snowfall;
  /** frees the far grid and the baked noise (the engine frees the sheets' own geometry and materials with the world) */
  dispose(): void;
}

/** Wind speed in m/s at which drift starts to lift, and at which it runs in full streamers. */
const LIFT_MS = 1.5;
const FULL_MS = 5.5;
/** the baked noise: texels a side, and lattice cells a side (it tiles) */
const NOISE_TEX = 128;
const NOISE_CELLS = 8;
/** A grown cut's sheets round the inset: cells a side (tiers 0-2, 3-4), the cells of the inset's size either side of
 *  the camera, and how far they reach, metres (the outermost quarter fades) */
const OUTER_CELLS = [256, 128] as const;
const OUTER_CORE = 24;
const OUTER_REACH = 300;

/** A grid's offsets along one axis from its centre, metres: `core` cells of `c0` either side, then cells growing
 *  by a constant ratio to `reach` at the edge (m cells either side in all); and the cell outward of each vertex. */
function stretched(m: number, c0: number, core: number, reach: number): { at: Float32Array; cell: Float32Array } {
  const out = m - core;
  const span = (r: number) => core * c0 + c0 * (Math.abs(r - 1) < 1e-9 ? out : (r ** out - 1) / (r - 1));
  let lo = 1;
  let hi = 2;
  for (let i = 0; i < 60; i++) {
    const r = (lo + hi) / 2;
    if (span(r) > reach) hi = r;
    else lo = r;
  }
  const r = (lo + hi) / 2;
  const at = new Float32Array(2 * m + 1);
  const cell = new Float32Array(2 * m + 1);
  let x = 0;
  for (let k = 0; k <= m; k++) {
    const c = k < core ? c0 : c0 * r ** (k - core);
    at[m + k] = x;
    at[m - k] = -x;
    cell[m + k] = cell[m - k] = c;
    x += c;
  }
  return { at, cell };
}

/** Four periodic gradient-noise fields (about -0.7..0.7, stored as 0.5 + n / 2), one per channel, tiling. */
function bakeNoise(): THREE.DataTexture {
  const S = NOISE_TEX;
  const C = NOISE_CELLS;
  let seed = 0x9e3779b9;
  const rnd = () => {
    seed = (seed ^ (seed << 13)) >>> 0;
    seed = (seed ^ (seed >>> 17)) >>> 0;
    seed = (seed ^ (seed << 5)) >>> 0;
    return seed / 4294967296;
  };
  const data = new Uint8Array(S * S * 4);
  const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  for (let ch = 0; ch < 4; ch++) {
    const gx = new Float32Array(C * C);
    const gy = new Float32Array(C * C);
    for (let i = 0; i < C * C; i++) {
      const a = rnd() * Math.PI * 2;
      gx[i] = Math.cos(a);
      gy[i] = Math.sin(a);
    }
    const dotG = (ix: number, iy: number, fx: number, fy: number) => {
      const k = (((iy % C) + C) % C) * C + (((ix % C) + C) % C);
      return gx[k] * fx + gy[k] * fy;
    };
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const px = ((x + 0.5) / S) * C;
        const py = ((y + 0.5) / S) * C;
        const ix = Math.floor(px);
        const iy = Math.floor(py);
        const fx = px - ix;
        const fy = py - iy;
        const u = fade(fx);
        const v = fade(fy);
        const n00 = dotG(ix, iy, fx, fy);
        const n10 = dotG(ix + 1, iy, fx - 1, fy);
        const n01 = dotG(ix, iy + 1, fx, fy - 1);
        const n11 = dotG(ix + 1, iy + 1, fx - 1, fy - 1);
        const n = (n00 + (n10 - n00) * u) + ((n01 + (n11 - n01) * u) - (n00 + (n10 - n00) * u)) * v;
        data[(y * S + x) * 4 + ch] = Math.max(0, Math.min(255, Math.round((0.5 + n * 0.5) * 255)));
      }
    }
  }
  const tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.colorSpace = THREE.NoColorSpace;
  tex.name = 'spindrift noise';
  tex.needsUpdate = true;
  return tex;
}

/**
 * `look` is the point the camera looks at (the engine's view centre): a grown cut's falling snow stands over it.
 */
export function createSpindrift(grown: Terrain, env: Env, look?: () => THREE.Vector3): Spindrift {
  const object = new THREE.Group();
  object.name = 'spindrift';
  // (a grown cut: the inset's own sheets, on its rasters at `at`, and the camera's round them)
  const terrain = grown.outer?.inset ?? grown;
  const at = grown.outer?.at ?? null;
  // (192 cells a side over 60 m, 31 cm each; a larger cut takes more, as fine, and an even count for farGround)
  const seg = Math.round(((env.tier >= 3 ? 96 : 192) * terrain.size) / 60 / 2) * 2;
  const geo = new THREE.PlaneGeometry(terrain.size, terrain.size, seg, seg);
  geo.rotateX(-Math.PI / 2); // uv (0, 1) is now z = -half: flip v to the rasters' row 0
  const half = terrain.size / 2;
  // for the far camera, where the ground's own far grid is drawn (terrain.ts farCamera): every second vertex
  // (MAX DETAIL, detail.ts: none, the full sheets from every camera)
  const far = env.tier >= 3 || env.max ? null : farGround(geo, seg + 1);
  if (env.max) env.lifted('abisko spindrift: the full sheets from every camera (was every second vertex from the orbit)');
  // metres the pattern has travelled down the wind (integrated on the CPU so a change of wind never jumps it)
  const uTravel = uniform(0);
  const noiseTex = bakeNoise();
  /** one noise field (channel 0..3) at p, in lattice cells (the baked one's own units), -0.7..0.7 */
  const noise = (p: N, ch: 'x' | 'y' | 'z' | 'w'): N => (texture(noiseTex, p.div(NOISE_CELLS)) as N)[ch].mul(2).sub(1);

  /** the streamers' light and cover at the pattern's place `p` (the inset's frame), with the shore `shore` metres off
   *  (land positive), faded by `edge` */
  const drift = (p: N, shore: N, edge: (p: N) => N, strength: number, seed: number): N => {
    const w = env.uWind as unknown as ReturnType<typeof vec2>;
    const along = p.dot(w);
    const across = p.dot(vec2(w.y.negate(), w.x));
    const a = along.sub(uTravel);
    // a slow meander, so the streamers snake instead of running ruled
    const sway = noise(vec2(a.mul(0.035).add(seed), across.mul(0.05)), 'x').mul(1.6);
    const b = across.add(sway);
    const long = noise(vec2(a.mul(0.09), b.mul(0.85).add(seed * 3.1)), 'y');
    const fine = noise(vec2(a.mul(0.24).add(long.mul(0.8)), b.mul(2.6).add(seed * 7.7)), 'z');
    const body = long.mul(0.62).add(fine.mul(0.38));
    // gusts: broad patches that travel at about two thirds of the wind
    const gust = noise(vec2(along.sub(uTravel.mul(0.66)).mul(0.03).add(seed * 1.9), across.mul(0.055)), 'w');
    const run = smoothstep(float(LIFT_MS), float(FULL_MS), env.uWindSpeed as unknown as ReturnType<typeof float>);
    // more of it over the ice, where nothing holds the snow
    const open = smoothstep(4, -3, shore).mul(0.55).add(0.45);
    // seen from steeply above, a sheet a hand's breadth over the snow is only marks on it: it thins there, and
    // reads as drift where the eye is low enough to see along it
    const steep = cameraPosition.sub(positionWorld).normalize().y;
    const low = smoothstep(0.75, 0.2, steep).mul(0.8).add(0.2);
    const alpha = smoothstep(0.12, 0.62, body).mul(smoothstep(-0.25, 0.35, gust)).mul(run.mul(0.75).add(0.25)).mul(open).mul(edge(p)).mul(low).mul(strength);
    const lit = (env.uSkyLight as unknown as ReturnType<typeof vec3>).mul(1.0).add(vec3(0.016, 0.025, 0.03));
    return (vec4 as N)(lit, alpha);
  };
  /** the slab's (or the inset's) own edge, faded over 2.2 m, at p in its frame */
  const ownEdge = (p: N): N => smoothstep(0, 2.2, float(half).sub(p.x.abs())).mul(smoothstep(0, 2.2, float(half).sub(p.y.abs())));
  // (the pattern's place: the inset's frame on a grown cut, so it lies on the inset's ground as on the 66 m cut)
  const place = (): N => (at ? positionWorld.xz.sub(vec2(at[0], at[1])) : positionWorld.xz);

  const sheet = (lift: number, strength: number, seed: number) => {
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    const ruv = vec2(uv().x, uv().y.oneMinus());
    m.positionNode = Fn(() => {
      const h = texture(terrain.heightTex, ruv).r;
      return vec3(positionLocal.x, h.add(lift), positionLocal.z);
    })();
    m.colorNode = Fn(() => drift(place(), texture(terrain.metaTex, ruv).r.sub(0.502).mul(64), ownEdge, strength, seed))();
    const mesh = new THREE.Mesh<THREE.BufferGeometry>(geo, m);
    mesh.renderOrder = 200;
    mesh.frustumCulled = false;
    if (at) mesh.position.set(at[0], 0, at[1]);
    if (far) {
      mesh.onBeforeRender = (r, _scene, camera) => {
        // THE DETAIL RUNGS (governor.ts): from rung 1 the full sheets from every camera too (was every second vertex
        // from the orbit), as the ground's tiles come finer
        const want = env.detail < 1 && farCamera(terrain, r as unknown as THREE.WebGPURenderer, camera, mesh.geometry === far, at ?? undefined) ? far : geo;
        if (mesh.geometry !== want) mesh.geometry = want;
      };
    }
    return mesh;
  };

  // ---- a grown cut's sheets round the inset, following the camera ----
  const outer = grown.outer ? (() => {
    const o = grown.outer!;
    const m = OUTER_CELLS[env.tier >= 3 ? 1 : 0] / 2;
    const { at: off, cell } = stretched(m, terrain.size / seg, OUTER_CORE, OUTER_REACH);
    const n = 2 * m + 1;
    const pos = new Float32Array(n * n * 3);
    const size = new Float32Array(n * n * 2);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const v = j * n + i;
        pos[v * 3] = off[i];
        pos[v * 3 + 2] = off[j];
        size[v * 2] = cell[i];
        size[v * 2 + 1] = cell[j];
      }
    }
    const index = new Uint32Array((n - 1) * (n - 1) * 6);
    let q = 0;
    for (let j = 0; j < n - 1; j++) {
      for (let i = 0; i < n - 1; i++) {
        const a = j * n + i;
        index.set([a, a + n, a + 1, a + 1, a + n, a + n + 1], q);
        q += 6;
      }
    }
    const grid = new THREE.BufferGeometry();
    grid.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    grid.setAttribute('cell', new THREE.BufferAttribute(size, 2));
    grid.setIndex(new THREE.BufferAttribute(index, 1));
    // the grid's centre: under the camera, on the inset's own lattice (so the cells round the camera keep their
    // places on the ground as it moves)
    const c0 = terrain.size / seg;
    const uCentre = uniform(new THREE.Vector2());
    const hs = grown.size / 2;
    const nL = o.doc.lake.n;
    const sheetOut = (lift: number, strength: number, seed: number) => {
      const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
      const xz = positionLocal.xz.add(uCentre);
      // the top's highest point in the cell round the vertex: a cell far out spans several of the rasters', and
      // the sheet must lie over every one of them, not through them
      const d = attribute('cell', 'vec2').mul(0.5);
      const top = max(max(outerHeight(grown, xz, true), max(outerHeight(grown, xz.add(vec2(d.x, 0)), true), outerHeight(grown, xz.sub(vec2(d.x, 0)), true))),
        max(outerHeight(grown, xz.add(vec2(0, d.y)), true), outerHeight(grown, xz.sub(vec2(0, d.y)), true)));
      mat.positionNode = vec3(xz.x, top.add(lift), xz.y);
      // the shore's distance from the lake's raster (a metre a cell: what it sets is broad)
      const uvL = clamp(xz.div(grown.size).add(0.5), 0, 1).mul((nL - 1) / nL).add(0.5 / nL);
      const shore = texture(o.lake, uvL).level(float(0)).x;
      mat.colorNode = Fn(() => {
        const w = positionWorld.xz;
        // none inside the inset (its own sheets are there; across its edge fade the two hand over), the slab's
        // edge as the inset's sheet has it, and the outermost quarter of the grid's reach
        const handover = (p: N): N => ownEdge(p).oneMinus()
          .mul(smoothstep(0, 2.2, float(hs).sub(w.x.abs())).mul(smoothstep(0, 2.2, float(hs).sub(w.y.abs()))))
          .mul(smoothstep(OUTER_REACH, OUTER_REACH * 0.75, length(w.sub(uCentre))));
        return drift(place(), shore, handover, strength, seed);
      })();
      const mesh = new THREE.Mesh<THREE.BufferGeometry>(grid, mat);
      mesh.renderOrder = 200;
      mesh.frustumCulled = false;
      mesh.name = 'spindrift round the inset';
      return mesh;
    };
    const centre = new THREE.Vector3();
    const follow = (camera: THREE.Camera): void => {
      centre.setFromMatrixPosition(camera.matrixWorld);
      (uCentre.value as THREE.Vector2).set(Math.round(centre.x / c0) * c0, Math.round(centre.z / c0) * c0);
    };
    return { grid, sheetOut, follow };
  })() : null;
  const sheets = new THREE.Group();
  sheets.name = 'spindrift sheets';
  sheets.add(sheet(0.07, 0.5, 1.3));
  if (env.tier < 3) sheets.add(sheet(0.3, 0.28, 4.1));
  object.add(sheets);
  if (outer) {
    const round = new THREE.Group();
    round.name = 'spindrift round the inset';
    round.add(outer.sheetOut(0.07, 0.5, 1.3));
    if (env.tier < 3) round.add(outer.sheetOut(0.3, 0.28, 4.1));
    for (const c of round.children) (c as THREE.Mesh).onBeforeRender = (_r, _s, camera) => outer.follow(camera);
    object.add(round);
  }

  const snow = createSnowfall(grown, env, look);
  object.add(snow.object);

  const update = (dt: number, t: number): void => {
    uTravel.value = (uTravel.value as number) + dt * (env.uWindSpeed.value as number);
    snow.update(dt, t);
  };
  // for the checks: move the drift and the snow on by dt seconds while the island is paused
  object.userData.advance = (dt: number) => update(dt, 0);

  return {
    object,
    snow,
    update,
    dispose() {
      for (const c of sheets.children) (c as THREE.Mesh).geometry = geo;
      far?.dispose();
      noiseTex.dispose();
      snow.dispose();
    },
  };
}
