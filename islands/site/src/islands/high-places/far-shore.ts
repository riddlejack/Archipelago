// The far shore: the land and lake beyond the slab, seen from inside it (November 6, the proxy's walk of N60: from
// the Welterbeblick skywalk, 340 m over the town, the lake ran out to the slab's straight edge under empty sky).
// From the orbit the slab is the islands' diorama and nothing stands round it; with the eye inside the slab's
// footprint and low (under about 700 m over the lake, fully by 450 m) the world beyond comes in: the lake on to
// Obertraun and the north, the Sarstein over its far side, the ridges behind the wall. It dissolves in and out
// over that band (into the dome's own colour behind it, opaque: no blending, no sorting; a screen-door's stipple
// stood in the lake at 600 m) and is not drawn at all outside it.
//
// The ground: Copernicus GLO-30 on a 50 m grid (pipeline/island_high_places_far.py: bowl-village/far.bin), the lake
// at its level. Its first 300 m out from the slab ease from the slab's own edge (the drawn ground there) to the far
// grid, so the seam has no step. The light is plain: the sun on each face by its facing, the sky's light, forest
// below the tree line, rock on the steep and the high ground, April's snow on the tops, the lake the sky's mirror;
// the engine's air (scene.fogNode) greys and blues it with distance, as the morning's haze does the real ridges.
// By default it is left out (Jack, November 6 night, E9: of `low` and `always`, "it's kind of like we chose not to render
// the other parts of the mountains. I'd kind of prefer the floating island"): the slab's edge, as before it was built.
// `?farshore=summit` only from the summit's heights (SUMMIT_BAND; the default from Nov 6 until his ruling),
// `?farshore=low` and `?farshore=always` as before; `?farshore=0` the default.
import * as THREE from 'three/webgpu';
import { abs, asin, atan, attribute, cameraPosition, clamp, dot, exp, float, floor, fract, max, mix, normalize, normalWorld, pow, positionWorld, smoothstep, step, texture, uniform, vec2, vec3 } from 'three/tsl';
import { BASE, type Cut } from './cut';
import { GRASS, GREENUP, LEAF, SPAN_MIN, type Env } from './light';

interface FarDoc { x0: number; z0: number; cell: number; cols: number; rows: number; footprint: [number, number, number, number]; horizon_az: number; horizon_scale: number; detail_size?: [number, number]; detail_m?: number }

export interface FarShore {
  object: THREE.Object3D;
  /** the eye's place decides how much of the far shore stands; `held`: not now (the start view, a descent). True
   *  while it is coming in or going (the island asks for another frame: the fade is on a clock) */
  follow(camera: THREE.Camera, held?: boolean, posed?: boolean): boolean;
  /** how much of it stands now, 0 to 1 (follow's last word) */
  readonly shown: number;
}

/** eye height over the lake: all of it under LOW[0], none over LOW[1] */
const LOW: [number, number] = [450, 700];
/** metres outside the slab's footprint over which it goes as the eye leaves the slab */
const OUT_M = 400;
/** the eye heights it stands at by default: the top station (331 m), the skywalk (342), the Rudolfsturm (~350) */
const SUMMIT_BAND: [number, number] = [260, 430];
/** seconds the far shore takes to come in or go */
const FADE_S = 1.5;
/** metres from the slab's edge over which the far grid takes over from the slab's own edge */
const EASE_M = 300;

export async function createFarShore(cut: Cut, env: Env, q: URLSearchParams): Promise<FarShore | null> {
  const mode = q.get('farshore');
  if (!(mode === 'summit' || mode === 'low' || mode === 'always') || cut.name !== 'bowl-village') return null;
  const dir = `${BASE}/${cut.name}`;
  const [docRes, binRes, covRes, hzRes] = await Promise.all([fetch(`${dir}/far.json`), fetch(`${dir}/far.bin`), fetch(`${dir}/far-cover.bin`), fetch(`${dir}/far-horizon.bin`)]);
  if (!docRes.ok || !binRes.ok || !covRes.ok || !hzRes.ok) return null;
  const doc = (await docRes.json()) as FarDoc;
  const far = new Float32Array(await binRes.arrayBuffer());
  const cover = new Uint8Array(await covRes.arrayBuffer());
  const hzIn = new Uint8Array(await hzRes.arrayBuffer());
  // the land's light and dark from the orthophoto (far.json `detail`), if baked
  const detailTex = doc.detail_size ? await new THREE.TextureLoader().loadAsync(`${dir}/far-detail.webp`).catch(() => null) : null;
  if (detailTex) {
    detailTex.flipY = false;
    detailTex.colorSpace = THREE.NoColorSpace;
    detailTex.anisotropy = 4;
    detailTex.needsUpdate = true;
  }
  const { x0, z0, cell, cols, rows } = doc;
  const AZ = doc.horizon_az;
  // the lake's horizon, bearing by bearing, on its own vertices (far.json `horizon`; the land's are left at 0)
  // one interleaved buffer of bytes a vertex (WebGPU allows 8 vertex buffers): the cover (4: the sun's arrival,
  // forest, meadow, bare), the vertex's seeds and its wetness (4), its horizon (AZ)
  const STRIDE = 8 + AZ;
  const bytes = new Uint8Array(cols * rows * STRIDE);
  // each vertex's own seeds (the leaves' jitter and the share of beech): random from vertex to vertex, so nothing
  // the light does by height follows the contours (N59: smooth noise in a height's threshold drew rings)
  for (let i = 0; i < cols * rows; i++) {
    let hsh = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b);
    hsh = Math.imul(hsh ^ (hsh >>> 13), 0xc2b2ae35);
    for (let k = 0; k < 4; k++) bytes[i * STRIDE + k] = cover[i * 4 + k];
    bytes[i * STRIDE + 4] = (hsh ^ (hsh >>> 16)) & 255;
    hsh = Math.imul(hsh ^ 0x27d4eb2f, 0x165667b1);
    bytes[i * STRIDE + 5] = (hsh ^ (hsh >>> 15)) & 255;
  }
  const [fx0, fz0, fx1, fz1] = doc.footprint;
  const pos = new Float32Array(cols * rows * 3);
  let nWet = 0;
  for (let r = 0; r < rows; r++) {
    const z = z0 + r * cell;
    for (let c = 0; c < cols; c++) {
      const x = x0 + c * cell, i = r * cols + c;
      let y = far[i];
      const water = y === 0;
      // the first EASE_M out: from the slab's own edge (its drawn ground at the nearest point on the edge) to the
      // far grid (the lake stays at its level: the slab's edge there is the lake's bed)
      const ex = Math.min(Math.max(x, fx0), fx1), ez = Math.min(Math.max(z, fz0), fz1);
      const out = Math.hypot(x - ex, z - ez);
      if (!water && out < EASE_M) {
        const edge = Math.max(cut.heightAt(Math.min(Math.max(ex, fx0 + 1), fx1 - 1), Math.min(Math.max(ez, fz0 + 1), fz1 - 1)), 0.3);
        const t = out / EASE_M, s = t * t * (3 - 2 * t);
        y = edge + (y - edge) * s;
      }
      pos[i * 3] = x;
      pos[i * 3 + 1] = water ? -0.05 : y;
      pos[i * 3 + 2] = z;
      bytes[i * STRIDE + 6] = water ? 255 : 0;
      if (water) {
        for (let k = 0; k < AZ; k++) bytes[i * STRIDE + 8 + k] = hzIn[nWet * AZ + k];
        nWet++;
      }
    }
  }
  // the shore's land vertices take their water neighbours' horizon (the highest at each bearing): the bake leaves the
  // land's at 0, so across a shoreline's 50 m triangles the mirror's horizon fell to nothing and the water there gave
  // back the sky, a pale stepped fringe along every far shore (the proxy's walk, the skywalk's view to Obertraun)
  if (q.get('farfringe') !== 'old') {
    const wet = (i: number) => bytes[i * STRIDE + 6] === 255;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        if (wet(i)) continue;
        for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]]) {
          const rr = r + dr, cc = c + dc;
          if (rr < 0 || rr >= rows || cc < 0 || cc >= cols) continue;
          const j = rr * cols + cc;
          if (!wet(j)) continue;
          for (let k = 0; k < AZ; k++) bytes[i * STRIDE + 8 + k] = Math.max(bytes[i * STRIDE + 8 + k], bytes[j * STRIDE + 8 + k]);
        }
      }
    }
  }
  // the cells outside the footprint (the grid's lines run along its edges, so a cell is wholly in or out)
  const index: number[] = [];
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const cx = x0 + (c + 0.5) * cell, cz = z0 + (r + 0.5) * cell;
      if (cx > fx0 && cx < fx1 && cz > fz0 && cz < fz1) continue;
      const a = r * cols + c, b = a + 1, d = a + cols, e = d + 1;
      index.push(a, d, b, b, d, e);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  // per vertex: the sun's arrival, forest, meadow, bare (far.json `cover`)
  const ib = new THREE.InterleavedBuffer(bytes, STRIDE);
  geo.setAttribute('cover', new THREE.InterleavedBufferAttribute(ib, 4, 0, true));
  geo.setAttribute('farSeed', new THREE.InterleavedBufferAttribute(ib, 4, 4, true));
  for (let k = 0; k < AZ / 4; k++) geo.setAttribute(`farHz${k}`, new THREE.InterleavedBufferAttribute(ib, 4, 8 + k * 4, true));
  geo.setIndex(new THREE.BufferAttribute(cols * rows > 65535 ? new Uint32Array(index) : new Uint16Array(index), 1));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();

  const fade = uniform(0);
  const m = new THREE.MeshBasicNodeMaterial();
  const n = normalize(normalWorld);
  const y = positionWorld.y;
  const xz = positionWorld.xz;
  const cov = attribute('cover', 'vec4');
  // the sun's arrival, as the slab's (light.ts sunlit): the bake's own sweep of the ridges over each vertex
  const v = cov.x.mul(255);
  const at = v.mul(SPAN_MIN / 254);
  // (over 16 minutes, not the slab's 4.5: the arrival is per 50 m vertex, so on the slab's few minutes a spur's crest
  // came into the sun as a flat lit band with hard straight edges, painted down the Sarstein's side)
  const oldLight = q.get('farlight') === 'old';
  const sunK = smoothstep(at.sub(oldLight ? 1.5 : 6), at.add(oldLight ? 3.0 : 10), env.uMinute as any).mul(float(1).sub(step(254.5, v)));
  // the cover from the orthophoto; above the tree line (about 1,150 m over the lake) the forest gives way to
  // mountain pine and rock
  const nz = env.n(xz.mul(1 / 90));
  const sd = attribute('farSeed', 'vec4');
  const treeLine = smoothstep(1080, 1260, y.add(sd.x.sub(0.5).mul(160)));
  const forestK = cov.y.mul(float(1).sub(treeLine.mul(0.75)));
  const meadowK = cov.z;
  const bareK = max(float(1).sub(forestK).sub(meadowK), cov.w);
  // the forest, as its stands look from kilometres off (no crown of its own to give a seed: light.ts leafNode's
  // per-crown jitter, read on a seed interpolated across a 50 m triangle, drew marbled bands): the slab's leaf colours
  // (LEAF) mixed by stand, beech in leaf low and in bud higher (FLUSH's band), spruce above, stands of each a few
  // hundred metres across, and an even spread of value over them
  const stands = env.n(xz.mul(1 / 420));
  const grain = env.n(xz.mul(1 / 110));
  const beech = smoothstep(700, 300, y).mul(mix(0.25, 1.0, smoothstep(0.35, 0.65, stands.r)));
  const inLeaf = float(1).sub(smoothstep(380, 720, y.add(grain.g.sub(0.5).mul(160))));
  const beechC = mix(vec3(...LEAF.bare), vec3(...LEAF.beech), inLeaf);
  const leaf = mix(vec3(...LEAF.spruce), beechC, beech).mul(exp(grain.r.sub(0.5).mul(0.36)));
  const grassC = mix(vec3(...GRASS.spring), vec3(...GRASS.straw), smoothstep(GREENUP.band[0], GREENUP.band[1], y.add(sd.y.sub(0.5).mul(GREENUP.jitter * 2))));
  const rockC = vec3(0.3, 0.31, 0.3).mul(mix(0.85, 1.12, nz.r));
  // April's old snow: on the high ground that is not forest, more on the level (ground.ts's rule, lower in the open)
  const snowK = smoothstep(950, 1250, y.add(sd.x.sub(0.5).mul(260))).mul(smoothstep(0.5, 0.82, n.y)).mul(float(1).sub(forestK.mul(0.8)));
  const snowC = vec3(0.8, 0.83, 0.87);
  // the orthophoto's detail (gullies, scree, rock bands, forest aisles), less on the snow
  const span = vec2((doc.detail_size?.[0] ?? 2) - 1, (doc.detail_size?.[1] ?? 2) - 1).mul(doc.detail_m ?? 1);
  const detail: any = detailTex ? texture(detailTex, xz.sub(vec2(x0, z0)).div(span)).r.mul(255 / 128) : float(1);
  // the crowns, as the slab's forest shows them from a kilometre or two: a crown's light top and the dark between
  // crowns, about 7 m across, gone by 6 km (the 50 m grid alone drew the far forest as smooth green clay)
  const dist = positionWorld.sub(cameraPosition).length();
  const crowns = smoothstep(0.25, 0.75, env.n(xz.mul(1 / 7)).r);
  const crownV = oldLight ? float(1) : mix(float(1), mix(float(0.7), float(1.16), crowns), forestK.mul(float(1).sub(smoothstep(2500, 6000, dist))));
  const plant = env.foliage(leaf.mul(forestK).add(grassC.mul(meadowK)).div(max(forestK.add(meadowK), 1e-3)).mul(crownV), n, { ao: float(0.85), sun: sunK, wrap: oldLight ? 0.5 : 0.25, sheen: 0.025 });
  const lit = (albedo: any, fillMul: any) => albedo.mul((env.uSunColor as any).mul(max(dot(n, env.uSun as any), 0)).mul(sunK).add(env.ambient(n).mul(fillMul)));
  const stone = lit(rockC, vec3(1.1, 1.3, 1.3));
  const snowLit = lit(snowC, float(1));
  const plantK = forestK.add(meadowK).div(max(forestK.add(meadowK).add(bareK), 1e-3));
  // (the light side of the detail on plants a third as strong: a road, a lift's cut or a forest track is a few metres
  // of pale ground under the trees' edges, but a 12.5 m texel 1.7 times as bright made it a band of saturated yellow
  // across the forest, 20 m wide, up the Sarstein and along the B166 at the water; rock keeps it whole)
  const dPlant: any = q.get('fardetail') === 'full' ? detail : detail.sub(max(detail.sub(1), 0).mul(0.7));
  const land = mix(mix(stone.mul(detail), plant.mul(dPlant), plantK), snowLit.mul(mix(float(1), detail, 0.35)), snowK);
  // the lake: a mirror (Schlick, water's 2 per cent head-on, over the deep lake's own colour) of the land below the
  // horizon baked at its vertex in the mirrored ray's bearing (far-horizon.bin) and of the dome above it, as the
  // slab's mirror gives back the town and the wall
  const view = normalize(positionWorld.sub(cameraPosition));
  const cosV = abs(view.y);
  const fres = float(0.02).add(pow(float(1).sub(cosV), 5).mul(0.98));
  const t = fract(atan(view.z, view.x).mul(1 / (2 * Math.PI)).add(1)).mul(AZ);
  let hzSum: any = float(0);
  for (let k = 0; k < AZ; k++) {
    const d = t.sub(k);
    const wrapD = d.sub(floor(d.div(AZ).add(0.5)).mul(AZ));
    const comp = (attribute(`farHz${k >> 2}`, 'vec4') as any)[['x', 'y', 'z', 'w'][k & 3]];
    hzSum = hzSum.add(comp.mul(max(float(1).sub(abs(wrapD)), 0)));
  }
  const horizonDeg = hzSum.mul(255 / doc.horizon_scale);
  const reflDeg = asin(cosV).mul(180 / Math.PI);
  const skyK = smoothstep(horizonDeg.sub(0.6), horizonDeg.add(0.6), reflDeg);
  const reflDir = vec3(view.x, cosV, view.z);
  // the mirrored land: a forested slope facing back toward the water, half in the sun, through a little more air
  const faceN = normalize(vec3(view.x.negate(), 0.5, view.z.negate()));
  const landR = env.foliage(vec3(...LEAF.spruce).mul(1.6), faceN, { ao: float(0.8), sun: float(0.5), wrap: 0.5 });
  // (darker than the land itself: the slab's mirror gives the shaded shore back near black-blue, 0 54 110 at the seam)
  // (and from low over the lake, a kilometre or two off, the slab's mirror gives back the hills' shaded faces darker
  // still: the far lake read as a paler band beyond a line; ?farlake=old the skywalk's match alone)
  const landSeen = q.get('farlake') === 'old'
    ? mix(landR.mul(0.45), env.skyAt(vec3(view.x, 0.02, view.z)).mul(0.5), 0.3)
    : mix(landR.mul(0.3), env.skyAt(vec3(view.x, 0.02, view.z)).mul(0.5), mix(float(0.12), float(0.3), smoothstep(0.05, 0.25, cosV)));
  const mirror = mix(vec3(0.006, 0.018, 0.022), mix(landSeen, env.skyAt(reflDir), skyK), fres);
  // (the shore a line across its 50 m triangles, not a 50 m blend of land into the mirror)
  const wetK = q.get('farfringe') === 'old' ? clamp(sd.z, 0, 1) : smoothstep(0.25, 0.75, sd.z);
  // fading: into the dome's colour along the view, which is what stands behind it
  m.colorNode = mix(env.skyAt(view), mix(land, mirror, wetK), fade);
  const mesh = new THREE.Mesh(geo, m);
  mesh.name = 'far shore';
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.userData.far = { cols, rows, triangles: index.length / 3 };
  const eye = new THREE.Vector3();
  // When it stands: the eye inside the slab's footprint (and OUT_M beyond it) and under LOW (with a margin either way
  // so it does not flicker at the line), never in the start view (the opening's eye stands about 57 m up inside the
  // footprint: flat pale polygons filled the gap at the lake's far end; the proxy's walk 3) and never during the
  // descent to his tripod (where-i-stood's reviewer: as the eye came down the far ridges came up over the slab's wall
  // half faded for a second; at the tripod it shows nothing). It comes and goes over FADE_S in time, not with the
  // eye's height: faded by height it stood as flat sheets of the dome's colour while the eye hung at 520-600 m.
  // `?farshore=always`: by the eye's place alone, faded by height, as before.
  const always = q.get('farshore') === 'always';
  // Only from the summit's heights (SUMMIT_BAND), where it fills what the skywalk was built to look at: from the town,
  // the lake, the tripod and the opening's eye its nearest kilometre of 50 m cells reads as a khaki tarp with
  // straight-edged teal blocks, a hard yellow strip up a spur and its mirror in the lake, and from 520-600 m as a flat
  // sheet (the proxy's walk 4); there the lake's far end stays the dome, as on main. `?farshore=low` from every height
  // under 575 m, as before.
  const band: [number, number] = q.get('farshore') === 'low' ? [-1e9, (LOW[0] + LOW[1]) / 2] : SUMMIT_BAND;
  let gate = 0, last = 0;
  return {
    object: mesh,
    get shown() {
      return fade.value;
    },
    follow(camera, held = false, posed = false) {
      const now = performance.now(), dt = last ? Math.min((now - last) / 1000, 0.1) : 0;
      last = now;
      const p = mesh.parent ? mesh.parent.worldToLocal(eye.copy(camera.getWorldPosition(eye))) : camera.position;
      const out = Math.max(Math.abs(p.x) - fx1, Math.abs(p.z) - fz1, 0);
      let f: number;
      if (always) {
        f = (1 - THREE.MathUtils.smoothstep(out, 0, OUT_M)) * (1 - THREE.MathUtils.smoothstep(p.y, LOW[0], LOW[1]));
      } else {
        const m = gate > 0.5 ? 1 : -1;   // the margin: once in, it holds a little further out and higher
        const want = !held && out < OUT_M + m * 40 && p.y > band[0] - m * 20 && p.y < band[1] + m * 30;
        // (a posed vantage, the checks' and the tripod's held frame, takes it at once: nothing moves to fade over)
        if (posed) gate = want ? 1 : 0;
        else gate = want ? Math.min(1, gate + dt / FADE_S) : Math.max(0, gate - dt / FADE_S);
        f = gate * gate * (3 - 2 * gate);
      }
      fade.value = f;
      mesh.visible = f > 0.002;
      return !always && gate > 0 && gate < 1;
    },
  };
}
