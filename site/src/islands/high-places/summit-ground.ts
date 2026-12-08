// The ground of the place at the top of the Salzbergbahn: the kept ground round the top station, the Rudolfsturm and
// the walk to the Welterbeblick skywalk, drawn over the island's ground as its own sheet (summit.ts). The proxy's walk
// of November 6 found "a blurry beige smear" round the station and the tower: the island's ground there is the
// survey's rule for steep ground with no crowns (bare rock), and nothing of the place was drawn. The real place is
// kept (the photographs: Commons' "Hallstatt - Rudolfsturm.JPG", "A-Hallstatt-salzw-rudolfsturm.jpg", "Hallstatt,
// Rudolfsturm 02.jpg", basemap.at's orthophoto; SOURCES.md): mown lawns on the knoll and round the lift, asphalt
// paths, the paved plaza at the skywalk's root, gravel tracks, rough grass and scrub on the knoll's flanks.
//
// Its plan is summit-plan.ts (pipeline/island_high_places_summit.py: the lawns and the hard ground traced off the
// orthophoto where no crown stands over them, OpenStreetMap's paths where crowns hide the ground), drawn here into a
// raster of 0.2 m (five layers: asphalt, gravel, paving, lawn, and the place's own bounds below). The sheet lies on
// the island's ground as drawn: a vertex on each of the ground's own (every second height sample, 4 m apart), the
// same two triangles to a quad, 5 cm over it, so it never dips into it or floats off it. Where the plan has nothing,
// where the island's trees stand (the survey's crowns, but not those cleared for the line and the tower), and on
// faces steeper than about 50 degrees (the rock under the skywalk) it is cut away and the island's ground shows.
//
// `?summitground=0`: none of it (the island's ground as it was).
import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, clamp, exp, float, floor, length, max, mix, normalWorld, positionWorld, smoothstep, texture, vec2, vec3 } from 'three/tsl';
import { filteredPulsePeriodic } from '../tsl-helpers';
import { loadTexture } from '../textures';
import { meshStep, type Cut } from './cut';
import { PART } from './funicular-material';
import { SteelKit, Y } from './funicular-kit';
import { GRASS, srgb, type Env } from './light';
import { HARD, LAWNS, PLAN_BOX, WAYS, type Ring } from './summit-plan';

/** THE SHEET'S EDGE (fineSheet): `?summitedge=old` draws it by the vertices' facing and sky, as before (in teeth) */
const SHEET_EDGE = typeof location === 'undefined' || new URLSearchParams(location.search).get('summitedge') !== 'old';
/** THE STRAY PATCHES (November 7, the proxy's walk: "a stray pale square below the station's front"): the photograph's
 *  pale patches under this many square metres are its specks, not a surface (the 12 m2 one below the station's front
 *  drew a pale square on the slope once the sheet lay on the 1 m ground; two more of 6 and 13 m2 by the lawns).
 *  `?summitedge=old` keeps them. */
const HARD_MIN_M2 = 15;

export function summitGroundOn(q: URLSearchParams): boolean {
  const v = q.get('summitground');
  return v !== '0' && v !== 'off';
}

/** The place's bounds, drawn by hand round the knoll, its lawns and plazas and the top station (map metres): the
 *  rough grass and scrub of its flanks reach to here, thinning to stony grass, and the island's ground takes over (4 m of soft edge). Short of
 *  the skywalk's tip, whose ground falls away as rock; down the line's cleared strip below the station to the plan's
 *  edge. */
const PLACE: Ring = [
  [-545, -111], [-533, -86], [-479, -86], [-449, -93], [-438, -100], [-436, -112], [-442, -120], [-451, -135],
  [-463, -145], [-465, -169], [-457, -179], [-451, -213], [-453, -234.6], [-474, -234.6], [-479, -226], [-505, -221],
  [-545, -205],
];

const { e0: E0, e1: E1, n0: N0, n1: N1, res: RES } = PLAN_BOX;
const PW = Math.round((E1 - E0) / RES), PH = Math.round((N1 - N0) / RES);

/** One layer of the plan: white where drawn, on the plan's grid (row 0 its north edge). */
function layer(draw: (g: OffscreenCanvasRenderingContext2D) => void, blurPx = 0): Uint8ClampedArray {
  const c = new OffscreenCanvas(PW, PH);
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, PW, PH);
  if (blurPx) g.filter = `blur(${blurPx}px)`;
  // map metres to the plan's pixels: x = (e - E0) / RES, y = (N1 - n) / RES
  g.setTransform(1 / RES, 0, 0, -1 / RES, -E0 / RES, N1 / RES);
  g.fillStyle = g.strokeStyle = '#fff';
  g.lineCap = g.lineJoin = 'round';
  draw(g);
  return g.getImageData(0, 0, PW, PH).data;
}
const ring = (g: OffscreenCanvasRenderingContext2D, r: Ring, close = true) => {
  g.beginPath();
  r.forEach(([e, n], i) => (i ? g.lineTo(e, n) : g.moveTo(e, n)));
  if (close) g.closePath();
};
function fills(rings: Ring[]) {
  return (g: OffscreenCanvasRenderingContext2D) => { for (const r of rings) { ring(g, r); g.fill(); } };
}
function strokes(kinds: string[]) {
  return (g: OffscreenCanvasRenderingContext2D) => {
    for (const [, k, w, r] of WAYS) {
      if (!kinds.includes(k)) continue;
      g.lineWidth = w;
      ring(g, r, false);
      g.stroke();
    }
  };
}
const ringArea = (r: Ring) => Math.abs(r.reduce((s, [e, n], i) => { const [e2, n2] = r[(i + 1) % r.length]; return s + e * n2 - e2 * n; }, 0)) / 2;
function plan() {
  const hard = SHEET_EDGE ? HARD.filter(([, r]) => ringArea(r) >= HARD_MIN_M2) : HARD;
  const asphalt = layer((g) => { fills(hard.filter(([k]) => k === 'asphalt').map(([, r]) => r))(g); strokes(['asphalt'])(g); });
  const gravel = layer((g) => { fills(hard.filter(([k]) => k === 'gravel').map(([, r]) => r))(g); strokes(['gravel', 'steps'])(g); });
  const setts = layer((g) => { fills(hard.filter(([k]) => k === 'setts').map(([, r]) => r))(g); strokes(['setts'])(g); });
  const lawn = layer(fills(LAWNS), 2);
  const place = layer(fills([PLACE]), 20);
  const a = new Uint8Array(PW * PH * 4), b = new Uint8Array(PW * PH * 4);
  for (let i = 0; i < PW * PH; i++) {
    a[i * 4] = asphalt[i * 4];
    a[i * 4 + 1] = gravel[i * 4];
    a[i * 4 + 2] = setts[i * 4];
    a[i * 4 + 3] = lawn[i * 4];
    b[i * 4] = place[i * 4];
    b[i * 4 + 3] = 255;
  }
  const tex = (d: Uint8Array) => {
    const t = new THREE.DataTexture(d, PW, PH, THREE.RGBAFormat, THREE.UnsignedByteType);
    t.colorSpace = THREE.NoColorSpace;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.needsUpdate = true;
    return t;
  };
  return { surfaces: tex(a), bounds: tex(b), at: (e: number, n: number) => {
    const x = Math.round((e - E0) / RES), y = Math.round((N1 - n) / RES);
    if (x < 0 || y < 0 || x >= PW || y >= PH) return 0;
    const o = (y * PW + x) * 4;
    return Math.max(a[o], a[o + 1], a[o + 2], a[o + 3], b[o]) / 255;
  } };
}

// the shared CC0 grass (site/public/_islands/_textures, as the island's ground): its relief of light and dark only
let GRASS_TEX: Promise<THREE.Texture> | null = null;

/** The sheet on the cut's drawn lattice (every meshStep-th sample) over the plan's box: positions 5 cm over the drawn
 *  ground, the ground's facing, open sky, and the two triangles of each quad the plan draws something near. */
function latticeSheet(cut: Cut, P: ReturnType<typeof plan>, xs: number[], zs: number[], cleared: (e: number, n: number, hgt: number) => boolean) {
  const step = meshStep(cut.name);
  const dx = cut.W / (cut.w - 1), dz = cut.D / (cut.h - 1);
  const lat = (v: number, d: number, half: number, up: boolean) => {
    const k = (v + half) / (d * step);
    return (up ? Math.ceil(k) : Math.floor(k)) * step;
  };
  const i0 = Math.max(0, lat(Math.min(...xs), dx, cut.W / 2, false)), i1 = Math.min(cut.w - 1, lat(Math.max(...xs), dx, cut.W / 2, true));
  const j0 = Math.max(0, lat(Math.min(...zs), dz, cut.D / 2, false)), j1 = Math.min(cut.h - 1, lat(Math.max(...zs), dz, cut.D / 2, true));
  const gw = (i1 - i0) / step + 1, gh = (j1 - j0) / step + 1;
  const pos = new Float32Array(gw * gh * 3), nrm = new Float32Array(gw * gh * 3), open = new Float32Array(gw * gh);
  const X = (i: number) => (i / (cut.w - 1) - 0.5) * cut.W, Z = (j: number) => (j / (cut.h - 1) - 0.5) * cut.D;
  const Yd = (i: number, j: number) => cut.drawnAt(X(i), Z(j));
  for (let b = 0, o = 0; b < gh; b++) {
    for (let a = 0; a < gw; a++, o++) {
      const i = i0 + a * step, j = j0 + b * step;
      const x = X(i), z = Z(j), y = Yd(i, j);
      pos.set([x, y + 0.05, z], o * 3);
      // the ground's facing at the vertex, as the island's (its heights either side, a lattice step apart)
      const ia = Math.max(i0, i - step), ib = Math.min(i1, i + step), ja = Math.max(j0, j - step), jb = Math.min(j1, j + step);
      const gx = (Yd(ib, j) - Yd(ia, j)) / (X(ib) - X(ia)), gz = (Yd(i, jb) - Yd(i, ja)) / (Z(jb) - Z(ja));
      const k = 1 / Math.hypot(gx, 1, gz);
      nrm.set([-gx * k, k, -gz * k], o * 3);
      // open sky over it: no crown of the survey's, or one cleared for the line or the tower (trees.ts leaves those out)
      const hgt = cut.canopy[j * cut.w + i];
      const [e, n] = cut.toMap(x, z);
      const shut = THREE.MathUtils.smoothstep(hgt, 3, 7);
      open[o] = shut > 0 && cleared(e, n, hgt) ? 1 : 1 - shut;
    }
  }
  // the island's two triangles to a quad (ground.ts quads), only where the plan draws something near
  const idx: number[] = [];
  for (let b = 0; b < gh - 1; b++) {
    for (let a = 0; a < gw - 1; a++) {
      const va = b * gw + a, vb = va + 1, vc = va + gw, ve = vc + 1;
      let any = 0;
      for (const v of [va, vb, vc, ve]) {
        const [e, n] = cut.toMap(pos[v * 3], pos[v * 3 + 2]);
        any = Math.max(any, P.at(e, n));
      }
      // (a quad's corners can all miss a path that crosses it: test its middle and edges too)
      const [cx, cz] = [(pos[va * 3] + pos[ve * 3]) / 2, (pos[va * 3 + 2] + pos[ve * 3 + 2]) / 2];
      for (const [fx, fz] of [[0, 0], [0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5], [0.25, 0.25], [-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25]]) {
        const [e, n] = cut.toMap(cx + fx * dx * step, cz + fz * dz * step);
        any = Math.max(any, P.at(e, n));
      }
      if (any <= 0) continue;
      idx.push(va, vc, vb, vb, vc, ve);
    }
  }
  return { pos, nrm, open, idx, field: null };
}

/** The sheet on the town inlay's own drawn ground (cut.ts FineTopology) over the plan's box: a vertex on each of its 1 m
 *  samples there, 5 cm over it, and the inlay's own triangles of each 2 m quad the plan draws something near. */
function fineSheet(cut: Cut, P: ReturnType<typeof plan>, xs: number[], zs: number[], cleared: (e: number, n: number, hgt: number) => boolean) {
  const inl = cut.inlay!, fine = inl.drawn.fine!;
  const [x0, z0] = inl.rect;
  const sx = (inl.w - 1) / inl.W, sz = (inl.h - 1) / inl.D;
  const even = (v: number, up: boolean) => (up ? Math.ceil(v / 2) : Math.floor(v / 2)) * 2;
  const i0 = Math.max(0, even((Math.min(...xs) - x0) * sx, false)), i1 = Math.min(inl.w - 1, even((Math.max(...xs) - x0) * sx, true));
  const j0 = Math.max(0, even((Math.min(...zs) - z0) * sz, false)), j1 = Math.min(inl.h - 1, even((Math.max(...zs) - z0) * sz, true));
  const gw = i1 - i0 + 1, gh = j1 - j0 + 1;
  const pos = new Float32Array(gw * gh * 3), nrm = new Float32Array(gw * gh * 3), open = new Float32Array(gw * gh);
  const X = (i: number) => x0 + i / sx, Z = (j: number) => z0 + j / sz;
  const Yf = (i: number, j: number) => fine.y[j * inl.w + i];
  for (let b = 0, o = 0; b < gh; b++) {
    for (let a = 0; a < gw; a++, o++) {
      const i = i0 + a, j = j0 + b;
      const x = X(i), z = Z(j);
      pos.set([x, Yf(i, j) + 0.05, z], o * 3);
      const ia = Math.max(0, i - 1), ib = Math.min(inl.w - 1, i + 1), ja = Math.max(0, j - 1), jb = Math.min(inl.h - 1, j + 1);
      const gx = (Yf(ib, j) - Yf(ia, j)) / (X(ib) - X(ia)), gz = (Yf(i, jb) - Yf(i, ja)) / (Z(jb) - Z(ja));
      const k = 1 / Math.hypot(gx, 1, gz);
      nrm.set([-gx * k, k, -gz * k], o * 3);
      const hgt = inl.canopy[j * inl.w + i];
      const [e, n] = cut.toMap(x, z);
      const shut = THREE.MathUtils.smoothstep(hgt, 3, 7);
      open[o] = shut > 0 && cleared(e, n, hgt) ? 1 : 1 - shut;
    }
  }
  // the inlay's own triangles, of the 2 m quads in the box the plan draws something near (its corners, middle and edges)
  const near = (qi: number, qj: number) => {
    const i = qi * 2, j = qj * 2;
    if (i < i0 || i + 2 > i1 || j < j0 || j + 2 > j1) return false;
    for (const [fa, fb] of [[0, 0], [2, 0], [0, 2], [2, 2], [1, 1], [1, 0], [0, 1], [2, 1], [1, 2], [0.5, 0.5], [1.5, 1.5], [0.5, 1.5], [1.5, 0.5]]) {
      const [e, n] = cut.toMap(X(i + fa), Z(j + fb));
      if (P.at(e, n) > 0) return true;
    }
    return false;
  };
  const all = fine.indices(near);
  const idx = new Uint32Array(all.length);
  for (let t = 0; t < all.length; t++) {
    const v = all[t], i = v % inl.w, j = (v - i) / inl.w;
    idx[t] = (j - j0) * gw + (i - i0);
  }
  // THE SHEET'S EDGE (November 7, the proxy's walk: "a saw-tooth of grass and beige triangles" under the Rudolfsturm's
  // terrace): where the sheet stops on steep ground or under crowns was its per-vertex facing and open sky drawn across
  // each triangle, so on the 1 m ground's 2 m triangles its edge ran in teeth. Both are a texture on the samples' grid
  // instead, read between them (R gentle enough for grass, the facing's height averaged over the sample's 3 x 3; G open
  // sky), so the edge is a smooth line through the cells. `?summitedge=old` for the teeth.
  let field: { tex: THREE.DataTexture; x0: number; z0: number; W: number; D: number } | null = null;
  if (SHEET_EDGE) {
    const ny = new Float32Array(gw * gh);
    for (let o = 0; o < gw * gh; o++) ny[o] = nrm[o * 3 + 1];
    const d = new Uint8Array(gw * gh * 4);
    for (let b = 0; b < gh; b++) {
      for (let a = 0; a < gw; a++) {
        let sum = 0, cnt = 0;
        for (let db = -1; db <= 1; db++) for (let da = -1; da <= 1; da++) {
          const aa = a + da, bb = b + db;
          if (aa < 0 || bb < 0 || aa >= gw || bb >= gh) continue;
          sum += ny[bb * gw + aa];
          cnt++;
        }
        const o = b * gw + a;
        d[o * 4] = Math.round(THREE.MathUtils.smoothstep(sum / cnt, 0.45, 0.62) * 255);
        d[o * 4 + 1] = Math.round(open[o] * 255);
        d[o * 4 + 3] = 255;
      }
    }
    const tex = new THREE.DataTexture(d, gw, gh, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.colorSpace = THREE.NoColorSpace;
    tex.magFilter = tex.minFilter = THREE.LinearFilter;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;
    // (texel centres on the samples: the texture spans half a cell past the first and last)
    field = { tex, x0: X(i0) - 0.5 / sx, z0: Z(j0) - 0.5 / sz, W: gw / sx, D: gh / sz };
  }
  return { pos, nrm, open, idx: Array.from(idx), field };
}

export async function createSummitGround(cut: Cut, env: Env, q: URLSearchParams, cleared: (e: number, n: number, hgt: number) => boolean) {
  if (!summitGroundOn(q)) return null;
  const P = plan();
  const grassTex = await (GRASS_TEX ??= loadTexture('/_islands/_textures/leafy_grass/diff.webp', { anisotropy: 8, share: true }));

  // ---- the sheet: the island's drawn lattice over the plan's box
  // (the whole town at 1 m, November 7: the box lies in the town's inlay, whose ground is drawn on its 1 m samples where
  // a 2 m quad does not fit them (cut.ts THE BANKS); a sheet on the cut's 4 m lattice cut across that ground and it
  // poked through. There the sheet takes the inlay's own vertices and triangles: latticeSheet otherwise)
  const corners = [[E0, N0], [E0, N1], [E1, N0], [E1, N1]].map(([e, n]) => cut.fromMap(e, n));
  const xs = corners.map((c) => c[0]), zs = corners.map((c) => c[1]);
  const inl = cut.inlay, fineT = inl?.drawn.fine;
  const inside = !!(inl && fineT && Math.min(...xs) > inl.rect[0] + 1 && Math.max(...xs) < inl.rect[2] - 1 && Math.min(...zs) > inl.rect[1] + 1 && Math.max(...zs) < inl.rect[3] - 1);
  const sheet = inside ? fineSheet(cut, P, xs, zs, cleared) : latticeSheet(cut, P, xs, zs, cleared);
  const { pos, nrm, open, idx } = sheet;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  geo.setAttribute('open', new THREE.BufferAttribute(open, 1));
  geo.setIndex(idx);
  geo.computeBoundingSphere();

  // ---- what it is made of
  const p = positionWorld;
  // world to the plan's uv (the map's frame turned onto the slab: cut.fromMap)
  const [ox, oz] = cut.fromMap(E0, N1);
  const [ex, ez] = cut.fromMap(E0 + 1, N1), [nx, nz] = cut.fromMap(E0, N1 + 1);
  const rel = vec2(p.x.sub(ox), p.z.sub(oz));
  const planUv = vec2(rel.x.mul(ex - ox).add(rel.y.mul(ez - oz)).div(E1 - E0), rel.x.mul(nx - ox).add(rel.y.mul(nz - oz)).mul(-1).div(N1 - N0));
  const S = texture(P.surfaces, planUv), Bd = texture(P.bounds, planUv);
  const v3 = (c: readonly number[]) => vec3(c[0], c[1], c[2]);
  const dist = length(cameraPosition.sub(p));
  const close = float(1).sub(smoothstep(20, 120, dist));
  const big = env.n(p.xz.mul(0.09).add(7.3)), mid = env.n(p.xz.mul(0.55).add(1.9)), fine = env.n(p.xz.mul(3.2));
  const F = sheet.field;
  const fieldAt = F ? texture(F.tex, vec2(p.x.sub(F.x0).div(F.W), p.z.sub(F.z0).div(F.D))) : null;
  const gentle = fieldAt ? fieldAt.r : smoothstep(0.45, 0.62, normalWorld.y);
  const openK = fieldAt ? fieldAt.g : attribute('open', 'float');
  // the lawn: new spring grass, mown; damper and greener in patches, a few dandelions in it at the end of April
  const blade = mix(v3(GRASS.lush), v3(GRASS.spring), smoothstep(0.25, 0.75, big.g));
  const lawnAlb = mix(blade, v3(GRASS.flush), smoothstep(0.78, 0.95, mid.b).mul(0.35))
    .mul(exp(big.r.sub(0.5).mul(0.3))).mul(mix(0.9, 1.06, mid.a));
  // the knoll's flanks: rough grass in its new growth, tussocks of last year's straw in it, scrub darkening it in
  // patches, stones showing where it steepens
  const roughGrass = mix(v3(GRASS.lush), v3(GRASS.spring), smoothstep(0.3, 0.7, big.g).mul(0.7))
    .mul(mix(0.72, 1.0, smoothstep(0.25, 0.65, mid.r)))
    .mul(exp(big.r.sub(0.5).mul(0.25)));
  const tussock = smoothstep(0.66, 0.82, fine.a).mul(smoothstep(0.5, 0.75, mid.b)).mul(0.45);
  const bankAlb = mix(mix(roughGrass, v3(GRASS.straw), tussock), srgb(0x8f887b).mul(0.75),
    float(1).sub(smoothstep(0.5, 0.66, normalWorld.y)).mul(smoothstep(0.55, 0.75, mid.g)));
  const grassD = mix(float(1), (() => {
    const t = texture(grassTex, p.xz.div(2.0));
    return t.r.mul(0.2126).add(t.g.mul(0.7152)).add(t.b.mul(0.0722)).div(0.2476);
  })(), close.mul(0.65));
  // asphalt, pale with age, its grit close to; gravel, warmer and coarser; the plaza's granite setts
  const asphaltAlb = mix(srgb(0x85868a), srgb(0x9b9b9a), mid.a).mul(mix(float(1), mix(0.9, 1.07, fine.r), close))
    .mul(mix(float(1), float(0.86), smoothstep(0.8, 0.86, big.a)));
  const gravelAlb = mix(srgb(0xa0988a), srgb(0xb8b09f), mid.g).mul(mix(float(1), mix(0.8, 1.1, fine.g), close));
  const sq = p.xz.div(0.15);
  const stone = env.n(floor(sq).mul(1.37)).r;
  const joints = clamp(filteredPulsePeriodic(0, 0.1, sq.x, 1).add(filteredPulsePeriodic(0, 0.1, sq.y, 1)), 0, 1);
  const settsAlb = srgb(0xa29d92).mul(mix(float(1), mix(0.85, 1.1, stone), close)).mul(float(1).sub(joints.mul(0.35)));

  const aK = smoothstep(0.42, 0.58, S.r), gK = smoothstep(0.42, 0.58, S.g), sK = smoothstep(0.42, 0.58, S.b);
  const hardK = max(aK, max(gK, sK));
  const lawnK = S.a.mul(openK);
  const soft = max(Bd.r.mul(openK).mul(gentle), lawnK);
  // an edge that wanders with the noise over the bounds' soft 2 m, never a ruled line
  const ragged = mix(0.22, 0.78, mid.r);
  // (toward its bounds the bank thins to stony grass, the scree's colour coming through, before the island's ground)
  const thin = float(1).sub(smoothstep(0.3, 0.85, Bd.r)).mul(0.75);
  const grassAlb = mix(mix(bankAlb, mix(roughGrass, srgb(0x9a9384).mul(0.8), 0.6), thin), lawnAlb, smoothstep(0.3, 0.7, lawnK)).mul(grassD);
  // (grass creeps over a path's worn edge)
  const edge = float(1).sub(smoothstep(0.5, 0.95, max(S.r, max(S.g, S.b)))).mul(smoothstep(0.4, 0.75, fine.b));
  let hardAlb = mix(gravelAlb, asphaltAlb, aK);
  hardAlb = mix(hardAlb, settsAlb, sK);
  hardAlb = mix(hardAlb, grassAlb, edge.mul(0.6));
  const lit = mix(
    env.foliage(grassAlb, normalWorld, { wrap: 0.5, sheen: 0.025 }),
    env.shade(hardAlb, normalWorld, float(1), p.xz),
    hardK,
  );
  const mat = new THREE.MeshBasicNodeMaterial();
  // (?summitground=probe: R the place's bounds, G open sky, B gentle enough for grass; the cut-away drawn too)
  const probe = q.get('summitground') === 'probe';
  mat.colorNode = probe ? vec3(Bd.r, openK, gentle) : lit;
  // (cut away where neither a hard surface nor the grass reaches)
  mat.opacityNode = max(hardK, smoothstep(ragged.sub(0.06), ragged.add(0.06), soft));
  mat.alphaTest = probe ? 0 : 0.5;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'the summit: its kept ground';
  mesh.userData.triangles = idx.length / 3;
  return mesh;
}

/** The stepped paths (OpenStreetMap's steps, summit-plan.ts) built on the ground as drawn: a tread every 17 cm of the
 *  ground's rise, each a timber-edged step of gravel (the knoll's paths have them so in the photographs), and a
 *  post-and-rail fence of weathered larch down the side the ground falls away; and the galvanised railing along the
 *  walk to the skywalk on its drop (OpenStreetMap's footway 167917978, "Rudolfsturm mit Aussichtsplattform.jpg"). */
export function buildSteps(cut: Cut, kit: SteelKit): { treads: number; posts: number } {
  const ground = (e: number, n: number) => { const [x, z] = cut.fromMap(e, n); return cut.drawnAt(x, z); };
  const P = (e: number, n: number, y: number) => { const [x, z] = cut.fromMap(e, n); return new THREE.Vector3(x, y, z); };
  const timber = new THREE.Color(0x5b4a3b), gravel = new THREE.Color(0xa69e8f), larch = new THREE.Color(0x8a7a66), galv = new THREE.Color(0xb4b9bb);
  const RISE = 0.17, WIDTH = 1.4;
  let treads = 0, posts = 0;
  const dense = (r: Ring) => {
    const out: { e: number; n: number; d: number }[] = [];
    let d = 0;
    for (let i = 0; i + 1 < r.length; i++) {
      const [ea, na] = r[i], [eb, nb] = r[i + 1], L = Math.hypot(eb - ea, nb - na), k = Math.max(1, Math.ceil(L / 0.05));
      for (let j = 0; j < k; j++) out.push({ e: ea + ((eb - ea) * j) / k, n: na + ((nb - na) * j) / k, d: d + (L * j) / k });
      d += L;
    }
    const [e, n] = r[r.length - 1];
    out.push({ e, n, d });
    return out;
  };
  const dirAt = (pts: { e: number; n: number }[], i: number): [number, number] => {
    const a = pts[Math.max(0, i - 10)], b = pts[Math.min(pts.length - 1, i + 10)];
    const L = Math.hypot(b.e - a.e, b.n - a.n) || 1;
    return [(b.e - a.e) / L, (b.n - a.n) / L];
  };
  /** a fence or railing along `pts` from index a to b, `off` metres to the right (negative: left) */
  const fence = (pts: { e: number; n: number; d: number }[], a: number, b: number, off: number, kind: 'larch' | 'galv') => {
    const spacing = kind === 'larch' ? 2.0 : 1.6, h = kind === 'larch' ? 1.0 : 1.05;
    let last: THREE.Vector3[] | null = null;
    for (let i = a; i <= b; i++) {
      if (i !== b && (pts[i].d - pts[a].d) % spacing > 0.05) continue;
      const [ue, un] = dirAt(pts, i);
      const e = pts[i].e + un * off, n = pts[i].n - ue * off;
      const g = ground(e, n);
      const post = P(e, n, g);
      const c = kind === 'larch' ? larch : galv, w = kind === 'larch' ? 0.11 : 0.045;
      kit.box(post.clone().setY(g - 0.3 + (h + 0.3) / 2), new THREE.Vector3(1, 0, 0), Y, new THREE.Vector3(0, 0, 1), w / 2, (h + 0.3) / 2, w / 2, kind === 'larch' ? PART.TIMBER : PART.STEEL, c);
      posts++;
      const at = [P(e, n, g + h - 0.04), P(e, n, g + h * 0.5)];
      if (last) {
        const side = new THREE.Vector3(un, 0, -ue);
        for (let k = 0; k < 2; k++) kit.beam(last[k], at[k], kind === 'larch' ? 0.09 : 0.045, kind === 'larch' ? 0.06 : 0.045, kind === 'larch' ? PART.TIMBER : PART.STEEL, c, side);
      }
      last = at;
    }
  };
  for (const [, kind, , r] of WAYS) {
    if (kind !== 'steps' || r.length < 2) continue;
    let pts = dense(r);
    for (const p of pts) (p as any).g = ground(p.e, p.n);
    if ((pts[pts.length - 1] as any).g < (pts[0] as any).g) {
      pts = pts.reverse();
      const D = pts[0].d;
      for (const p of pts) p.d = D - p.d;
    }
    // the stair's own line: the ground as drawn, never falling (a stair does not go down on its way up)
    let top = -Infinity;
    const y = pts.map((p) => (top = Math.max(top, (p as any).g)));
    const y0 = y[0], rise = y[y.length - 1] - y0;
    if (rise < 0.5) continue;
    let k = 1, from = 0;
    for (let i = 1; i < pts.length; i++) {
      if (y[i] < y0 + k * RISE && i < pts.length - 1) continue;
      const going = pts[i].d - pts[from].d;
      // (a long level run is a path between flights: no tread on it)
      if (going > 0.18 && going < 2.4) {
        const m = Math.floor((from + i) / 2), [ue, un] = dirAt(pts, m);
        const ax = P(pts[m].e + ue, pts[m].n + un, 0).sub(P(pts[m].e, pts[m].n, 0)).normalize();
        const az = new THREE.Vector3().crossVectors(ax, Y).normalize();
        const yt = y0 + k * RISE + 0.07, yb = y0 + (k - 1) * RISE - 0.3;
        const mid = P((pts[from].e + pts[i].e) / 2, (pts[from].n + pts[i].n) / 2, (yt + yb) / 2);
        kit.box(mid, ax, Y, az, going / 2 + 0.02, (yt - yb) / 2, WIDTH / 2, PART.TIMBER, timber);
        // the gravel behind the nosing's timber
        const back = mid.clone().addScaledVector(ax, 0.05).setY(yt + 0.004);
        kit.face([
          back.clone().addScaledVector(ax, -going / 2 + 0.1).addScaledVector(az, -WIDTH / 2 + 0.06), back.clone().addScaledVector(ax, going / 2).addScaledVector(az, -WIDTH / 2 + 0.06),
          back.clone().addScaledVector(ax, going / 2).addScaledVector(az, WIDTH / 2 - 0.06), back.clone().addScaledVector(ax, -going / 2 + 0.1).addScaledVector(az, WIDTH / 2 - 0.06),
        ], PART.PAINT, gravel, Y);
        treads++;
      }
      from = i;
      k = Math.floor((y[i] - y0) / RISE) + 1;
    }
    // the fence down the falling side, where the ground drops away from the stair (over 0.5 m within 2 m of it)
    const fall = (i: number) => {
      const [ue, un] = dirAt(pts, i);
      return ground(pts[i].e - un * 2, pts[i].n + ue * 2) - ground(pts[i].e + un * 2, pts[i].n - ue * 2); // left less right
    };
    let runStart = -1, runSide = 0;
    for (let i = 0; i < pts.length; i += 10) {
      const f = fall(i), side = Math.abs(f) > 0.5 ? Math.sign(f) : 0; // +: the left is higher, so the fence goes right
      if (side !== runSide || i + 10 >= pts.length) {
        if (runSide !== 0 && runStart >= 0 && i - runStart > 40) fence(pts, runStart, Math.min(i, pts.length - 1), runSide * (WIDTH / 2 + 0.15), 'larch');
        runStart = i; runSide = side;
      }
    }
  }
  // the walk from the steps down to the skywalk's root: its railing on the drop (the south-east)
  const walk = dense([[-468.0, -138.9], [-456.4, -133.1], [-449.4, -127.4], [-445.3, -123.2], [-442.3, -118.6], [-438.4, -111.9]]);
  fence(walk, 0, walk.length - 1, 1.25, 'galv');
  return { treads, posts };
}
