// Sand to sea island, the worm toy: the sand that moves. The ground's own mesh is a 2 m grid whose light comes from a
// baked normal sheet, so nothing drawn on it can sag or open. For the length of the sequence a disc of the ground
// (R_PATCH round the thumper) is cut out of the ground's material by a mask and a finer disc of the same sand stands
// in its place: the same heights at its edge (the ground's own triangles), the same baked normal, the same sand
// (sand.ts, sandSurface), and inside it one shape function that the vertices and the light both follow: the
// thumper's rings and the tremble, the sag, a funnel whose scalloped rim eats outward, the collar heaved up round the
// worm's body, the mound after the dive. The hole in it is the worm's own outline at the surface (an ellipse where the
// body leans). When every term is back at nothing the disc is the ground again, and it is taken away.
// The wormsign is the one thing that reaches further: a mound that travels down the wind to the thumper. Outside the
// disc it is drawn by a strip of the ground's own triangles (createSignStrip) lying a hair under the ground and
// lifted through it by the same shape function, so the ground itself is never touched out there.
import * as THREE from 'three/webgpu';
import {
  abs, atan, attribute, clamp, dot, exp, float, length, max, mix, normalize, positionGeometry, positionWorld, saturate, sin,
  smoothstep, sqrt, texture, transformNormalToView, uniform, varying, vec2, vec3,
} from 'three/tsl';
import { type Layout, slabCoords } from './ground';
import { SAND_BOUNCE, SAND_SKY_SHARE, SHEEN, noiseTaps, sandSurface } from './sand';

/** The disc of ground the toy stands in for, metres. Everything it does to the sand is nothing by this radius. */
export const R_PATCH = 60;
/** The throat's radius: just outside the maw's lip. */
const THROAT_R = 23.4;
/** The wormsign's mound: metres to its foot ahead, behind and to each side (one deviation each). */
const SIGN = { front: 6, back: 15, side: 10 };
/** How round the funnel's lip is, metres. */
const LIP = 1.2;

export function wormUniforms(windTo: [number, number]) {
  return {
    /** the thumper: world x, z */
    c: uniform(new THREE.Vector2()),
    /** where the worm's body crosses the surface, from c (it leans a little) */
    off: uniform(new THREE.Vector2()),
    wind: uniform(new THREE.Vector2(windTo[0], windTo[1])),
    /** seconds of the sequence */
    tau: uniform(0),
    /** metres round c within which the ground's own vertices are dropped out of sight (-1: none) */
    cut: uniform(-1),
    tremble: uniform(0), sag: uniform(0),
    /** the wormsign: the mound's height, how far up the wind of c it is, how far up the wind it began, and the
     *  height of the levees it leaves behind */
    sign: uniform(0), signPos: uniform(0), signLen: uniform(200), wake: uniform(0),
    /** the thumper's rings on the sand, three at once: radius, strength, width */
    ring0: uniform(new THREE.Vector3(0, 0, 1)), ring1: uniform(new THREE.Vector3(0, 0, 1)), ring2: uniform(new THREE.Vector3(0, 0, 1)),
    /** the hole is an ellipse where the body leans: the lean's bearing, scaled by sqrt(1 - cos lean) */
    squash: uniform(new THREE.Vector2()),
    /** the worm's spine (worm-body.ts): its lean (the tangent of it, towards a bearing) and the head's cant */
    lean: uniform(new THREE.Vector2()), cant: uniform(new THREE.Vector2()),
    rim: uniform(0), slope: uniform(0), level: uniform(0), hole: uniform(0), collar: uniform(0), mound: uniform(0),
    /** 0..1 sand on the move (no ripples, runnels), and the radius it reaches */
    flow: uniform(0), flowR: uniform(0),
    /** the thumper's foot in the world, and how much of its shadow lies on the sand */
    thump: uniform(new THREE.Vector3()), thumpK: uniform(0),
    /** world y of the maw's lip, and of the untouched ground at c */
    lipY: uniform(0), groundY: uniform(0),
    /** 0..1 loose sand still lying on the worm's hide */
    dusted: uniform(0),
  };
}
export type WormUniforms = ReturnType<typeof wormUniforms>;

/** The rim's scallops by bearing: bites of 0.86 to 1.08 of the rim's radius, their cusps a little rounded. */
const bite = (x: any): any => sqrt(sin(x).mul(sin(x)).add(0.03));
const scallop = (th: any): any =>
  bite(th.mul(2.5).add(0.6)).mul(0.12).add(bite(th.mul(5.5).add(2.1)).mul(0.06)).add(sin(th.mul(2).add(4)).mul(0.04)).add(0.86);
/** The rim away from its edge, as a share of its radius: the bites are the lip's, the funnel under them is round. */
const ROUND = 0.96;
/** How far the sand at c has gone down, metres (what the thumper rides). */
export function sunkAtCentre(U: WormUniforms) {
  const rim = U.rim.value * ROUND;
  const sp = U.signPos.value;
  return U.sag.value + U.slope.value * (Math.sqrt(rim * rim + LIP * LIP) - LIP) - U.sign.value * Math.exp(-(sp * sp) / (2 * SIGN.front * SIGN.front));
}

/** How much of the thumper's rings lies at `r` metres from it (0..1 and a little over where two cross). */
export function ringsAt(U: WormUniforms, r: any): any {
  let k: any = float(0);
  for (const g of [U.ring0, U.ring1, U.ring2]) { const x = r.sub(g.x).div(g.z); k = k.add(g.y.mul(exp(x.mul(x).negate()))); }
  return k;
}
/** The distance from the body's axis that the hole is measured by: a circle's, squeezed along the lean. */
const fromAxisOf = (U: WormUniforms, d: any): any => { const q = d.sub(U.off); return q.sub(U.squash.mul(dot(q, U.squash))); };

/**
 * The wormsign: a mound a few metres high travelling down the wind to the thumper, steep in front and long behind,
 * and behind it the sand it has turned over (two low levees, and a paler road that settles). `height` is metres above
 * the sand and never below nothing, so a sheet lying under the ground can show it (createSignStrip); `turned` is 0..1.
 */
export function wormsignParts(U: WormUniforms, xz: any): { height: any; turned: any } {
  const d = xz.sub(U.c);
  const upwind = d.x.mul(U.wind.x).add(d.y.mul(U.wind.y)).negate();
  const across = d.y.mul(U.wind.x).sub(d.x.mul(U.wind.y));
  const s = upwind.sub(U.signPos); // behind the mound where positive
  const dev = mix(float(SIGN.front), float(SIGN.back), smoothstep(-2, 2, s));
  const bow = U.sign.mul(exp(s.mul(s).div(dev.mul(dev).mul(-2)))).mul(exp(across.mul(across).div(-2 * SIGN.side * SIGN.side)));
  const off = abs(across).sub(12);
  const levees = exp(off.mul(off).div(-34)).mul(0.6).add(exp(across.mul(across).div(-150)).mul(0.22));
  const behind = smoothstep(4, 30, s).mul(float(1).sub(smoothstep(U.signLen.sub(30), U.signLen, upwind)));
  const wake = U.wake.mul(levees).mul(behind).mul(exp(s.div(-75)));
  const road = U.wake.mul(exp(across.mul(across).div(-190))).mul(behind).mul(exp(s.div(-110)));
  return { height: bow.add(wake), turned: saturate(bow.mul(0.45).add(road)) };
}
export const wormsign = (U: WormUniforms, xz: any): any => wormsignParts(U, xz).height;

/**
 * Metres the sand stands above where it lay, at a world (x, z) whose untouched height is `base`.
 * One function for the vertices and, by differences, for the light.
 */
export function sandShape(U: WormUniforms, xz: any, base: any): any {
  const d = xz.sub(U.c);
  const r = length(d);
  const th = atan(d.y, d.x);
  const edge = float(1).sub(smoothstep(R_PATCH * 0.7, R_PATCH * 0.95, r));
  // the sand buzzes round the thumper: three sets of short waves that cross and flicker, so no line of them stands
  // (a ring of them showed on a slip face), and each stroke sends one low ring out
  const buzz = sin(d.x.mul(1.31).add(d.y.mul(0.52))).mul(sin(U.tau.mul(31)))
    .add(sin(d.x.mul(-0.61).add(d.y.mul(1.22)).add(1.7)).mul(sin(U.tau.mul(37).add(2))))
    .add(sin(d.x.mul(0.78).add(d.y.mul(-1.09)).add(4.1)).mul(sin(U.tau.mul(43).add(4))));
  const tremble = U.tremble.mul(buzz).mul(0.4).mul(exp(r.div(-22))).add(ringsAt(U, r).mul(0.3));
  const sag = U.sag.mul(exp(r.mul(r).div(-950)));
  // the funnel: sand at its angle of repose from a rim that eats outward in scallops
  const round = U.rim.mul(ROUND).sub(r);
  const inside = mix(max(U.rim.mul(scallop(th)).sub(r), 0), max(round, 0), smoothstep(1, 8, round));
  const funnel = U.slope.mul(sqrt(inside.mul(inside).add(LIP * LIP)).sub(LIP));
  // on a slope the sand that has slumped lies level round the hole
  const lv = U.level.mul(float(1).sub(smoothstep(16, 36, r)));
  // the sand the body heaves up round itself, and the mound the hole leaves when it fills
  const fromBody = max(length(fromAxisOf(U, d)).sub(U.hole), 0);
  const collar = U.collar.mul(exp(fromBody.mul(fromBody).div(-75)));
  const mound = U.mound.mul(exp(r.mul(r).div(-430))).mul(scallop(th.add(1.3)));
  return tremble.sub(sag).sub(funnel).add(collar).add(mound).add(U.groundY.sub(base).mul(lv)).mul(edge).add(wormsign(U, xz));
}

/** The ground mesh's own surface at (x, z): its triangles, not the heightfield's bilinear patch (slab.ts's split). */
export function groundTriangles(hf: { nx: number; nz: number; width: number; depth: number; y: Float32Array }) {
  const { nx, nz, width, depth, y } = hf;
  return (x: number, z: number) => {
    const fx = Math.min(nx - 1.001, Math.max(0, (x / width + 0.5) * (nx - 1)));
    const fz = Math.min(nz - 1.001, Math.max(0, (z / depth + 0.5) * (nz - 1)));
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    const a = y[j * nx + i], b = y[j * nx + i + 1], c = y[(j + 1) * nx + i], d = y[(j + 1) * nx + i + 1];
    if (Math.abs(a - d) <= Math.abs(b - c)) return v >= u ? a + (d - c) * u + (c - a) * v : a + (b - a) * u + (d - b) * v;
    return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
  };
}

export interface PatchOptions {
  U: WormUniforms;
  layout: Layout;
  L: number;
  W: number;
  normal: THREE.Texture;
  ripples: THREE.Texture;
  noise: THREE.Texture;
  windTo: [number, number];
  windMs: number;
  sunDir: [number, number, number];
  heightAt: (x: number, z: number) => number;
}

const RINGS = 84;
const SECTORS = 192;

export function createSandPatch(o: PatchOptions) {
  const { U } = o;
  const count = (RINGS + 1) * SECTORS;
  const pos = new Float32Array(count * 3);
  const up = new Float32Array(count * 3);
  for (let k = 0; k < count; k++) up[k * 3 + 1] = 1;
  const idx: number[] = [];
  for (let j = 0; j < RINGS; j++) {
    for (let i = 0; i < SECTORS; i++) {
      const a = j * SECTORS + i, b = j * SECTORS + ((i + 1) % SECTORS), c = a + SECTORS, d = b + SECTORS;
      idx.push(a, b, c, b, d, c);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(up, 3));
  geometry.setIndex(idx);

  // the light: the ground's baked normal, tilted by the shape's own slope
  const p = positionWorld;
  const base = varying(positionGeometry.y);
  const E = 0.45;
  const h0 = sandShape(U, p.xz, base);
  const gx = sandShape(U, p.xz.add(vec2(E, 0)), base).sub(h0).div(E);
  const gz = sandShape(U, p.xz.add(vec2(0, E)), base).sub(h0).div(E);
  const { xs, zs } = slabCoords(o.layout, o.L, o.W);
  const nS = texture(o.normal, vec2(xs.div(o.L), float(1).sub(zs.div(o.W)))).xyz.mul(2).sub(1);
  const n0 = normalize(o.layout === 'a' ? vec3(nS.x, nS.y, nS.z.negate()) : vec3(nS.z.negate(), nS.y, nS.x.negate()));
  const d = p.xz.sub(U.c);
  const r = length(d);
  const th = atan(d.y, d.x);
  const lv = U.level.mul(float(1).sub(smoothstep(16, 36, r)));
  const lie = n0.div(max(n0.y, 0.2)); // (-dh/dx, 1, -dh/dz) of the untouched ground
  const macro = normalize(vec3(lie.x.mul(float(1).sub(lv)).sub(gx), 1, lie.z.mul(float(1).sub(lv)).sub(gz)));
  const sfc = sandSurface({ ripples: o.ripples, noise: o.noise, windTo: o.windTo, sunDir: o.sunDir, windMs: o.windMs, macroNormal: macro });

  // sand on the move: no ripples, and runnels down the fall line that slide toward the hole
  // (the bearing times 64 / 2 pi is one turn of the noise tile, so the runnels have no seam)
  const noise = noiseTaps(o.noise);
  const flowK = U.flow.mul(float(1).sub(smoothstep(U.flowR.mul(0.72), U.flowR, r)));
  const run = noise.at(th.mul(64 / (2 * Math.PI)).mul(2), r.add(U.tau.mul(7)).div(9), 0.37, 0.61);
  const fine = noise.at(th.mul(64 / (2 * Math.PI)).mul(6), r.add(U.tau.mul(11)).div(4), 0.83, 0.19);
  const runnel = run.x.mul(0.8).add(fine.y.mul(0.55));
  const tangent = vec3(d.y.negate(), 0, d.x).div(max(r, 0.01));
  // sand the wormsign has turned over has lost its ripples and lies a little paler, and so does a ring's
  const sign = wormsignParts(U, p.xz).turned;
  const rings = saturate(ringsAt(U, r));
  const churn = saturate(sign.add(rings.mul(0.5)));
  const n = normalize(mix(sfc.normal, macro, max(flowK.mul(0.85), churn.mul(0.8))).add(tangent.mul(runnel).mul(flowK).mul(0.3)));
  const sunk = saturate(h0.negate().div(22));
  let col: any = mix(sfc.color, sfc.uniforms.albedo.mul(1.04), flowK.mul(0.8));
  col = col.mul(float(1).add(runnel.mul(flowK).mul(0.13)));
  col = col.mul(mix(float(1), float(0.62), sunk.mul(flowK))); // deep in the funnel: less sky, less of the dunes' bounce
  col = mix(col, vec3(1.0, 0.6, 0.25), sign.mul(0.7));
  // a ring is dust knocked into the air a hand high: pale from above
  col = mix(col, vec3(1.0, 0.7, 0.38), rings.mul(0.8));
  // the thumper's shadow: a stake a hand wide is thinner than the shadow map's texels, so its shadow is drawn
  const sunFlat = Math.hypot(o.sunDir[0], o.sunDir[2]);
  const reach = (2.0 * sunFlat) / Math.max(0.15, o.sunDir[1]);
  const away = vec2(-o.sunDir[0] / sunFlat, -o.sunDir[2] / sunFlat);
  const q = p.xz.sub(U.thump.xz);
  const on = clamp(dot(q, away), 0, reach);
  const stake = float(1).sub(smoothstep(0.07, 0.3, length(q.sub(away.mul(on))))).mul(float(1).sub(on.div(reach).mul(0.45)));
  col = col.mul(float(1).sub(stake.mul(U.thumpK).mul(0.62)));

  const m = new THREE.MeshPhysicalNodeMaterial();
  // Near its edge the disc stands a hand over the ground it copies (in place only: the light does not know), so
  // that where its own facets cut a corner of the ground's, the ground's dropped triangles do not show through as
  // dark dashes round the disc.
  const rv = length(positionGeometry.xz.sub(U.c));
  const over = smoothstep(R_PATCH - 16, R_PATCH - 11, rv).mul(float(1).sub(smoothstep(R_PATCH - 5, R_PATCH - 1.5, rv))).mul(0.4);
  m.positionNode = vec3(positionGeometry.x, positionGeometry.y.add(sandShape(U, positionGeometry.xz, positionGeometry.y)).add(over), positionGeometry.z);
  m.colorNode = col;
  m.normalNode = transformNormalToView(n);
  m.roughness = sfc.roughness;
  m.metalness = 0;
  m.specularIntensity = 0.25;
  m.sheenNode = vec3(...SHEEN).mul(sfc.sheen);
  m.sheenRoughness = 0.55;
  m.aoNode = float(SAND_SKY_SHARE);
  m.emissiveNode = sfc.emissive.add(sfc.color.mul(vec3(...SAND_BOUNCE)));
  // the hole is the worm's outline at the surface, and it is never a clean circle: its edge slumps
  const fromAxis = fromAxisOf(U, d);
  const tb = atan(fromAxis.y, fromAxis.x);
  const ragged = float(1).add(sin(tb.mul(5).add(U.tau.mul(1.3))).mul(0.02)).add(sin(tb.mul(11).sub(U.tau.mul(2.1))).mul(0.012));
  m.maskNode = length(fromAxis).greaterThan(U.hole.mul(ragged));

  const mesh = new THREE.Mesh(geometry, m);
  mesh.name = 'worm: the sand round the thumper';
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;

  // The throat: from the hole's edge down to the maw's lip, so no line of sight through the hole finds daylight
  // under the dunes. Its top ring rides the same shape as the sand.
  const SL = 72;
  const sp = new Float32Array(SL * 2 * 3);
  const sv = new Float32Array(SL * 2);
  const si: number[] = [];
  for (let i = 0; i < SL; i++) {
    sv[i * 2 + 1] = 1;
    const a = i * 2, b = ((i + 1) % SL) * 2;
    si.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  sg.setAttribute('top', new THREE.BufferAttribute(sv, 1));
  sg.setIndex(si);
  const sm = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
  const topY = positionGeometry.y.add(sandShape(U, positionGeometry.xz, positionGeometry.y)).sub(0.4);
  const ring = attribute('top', 'float'); // 1 on the ring at the hole's edge, 0 on the one at the lip
  sm.positionNode = vec3(positionGeometry.x, mix(U.lipY.min(topY.sub(1)), topY, ring), positionGeometry.z);
  sm.colorNode = mix(vec3(0.012, 0.006, 0.003), vec3(0.2, 0.094, 0.021), varying(ring).mul(varying(ring)));
  const throat = new THREE.Mesh(sg, sm);
  throat.name = 'worm: the throat under the hole';
  throat.frustumCulled = false;

  const tri = o.heightAt;
  /** Lay the disc on the ground round a world point. */
  const place = (cx: number, cz: number) => {
    for (let j = 0; j <= RINGS; j++) {
      // finer where the hole's edge and the rim are
      const f = j / RINGS;
      const rr = R_PATCH * (0.62 * f + 0.38 * f * f);
      for (let i = 0; i < SECTORS; i++) {
        const a = (i / SECTORS) * Math.PI * 2, k = (j * SECTORS + i) * 3;
        const x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr;
        pos[k] = x; pos[k + 1] = tri(x, z); pos[k + 2] = z;
      }
    }
    geometry.attributes.position.needsUpdate = true;
    for (let i = 0; i < SL; i++) {
      const a = (i / SL) * Math.PI * 2;
      const x = cx + Math.cos(a) * THROAT_R, z = cz + Math.sin(a) * THROAT_R, y = tri(x, z);
      sp.set([x, y, z, x, y, z], i * 6);
    }
    sg.attributes.position.needsUpdate = true;
  };
  return { mesh, throat, place, material: m, sandUniforms: sfc.uniforms };
}

/** How far the strip lies under the ground it copies, metres. */
const UNDER = 0.05;
const MAX_CELLS = 12000;
/**
 * The wormsign outside the disc: the ground's own triangles along the mound's road (the same corners, the same split),
 * a hair under the ground, wearing the disc's material. Where the shape function is nothing the ground hides it; where
 * the mound stands it comes up through the ground and is the ground there. It casts no shadow: the mound's light is
 * its slope's.
 */
export function createSignStrip(material: THREE.Material, hf: { nx: number; nz: number; width: number; depth: number; y: Float32Array }) {
  const pos = new Float32Array(MAX_CELLS * 18);
  const up = new Float32Array(MAX_CELLS * 18);
  for (let k = 1; k < up.length; k += 3) up[k] = 1;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(up, 3));
  geometry.setDrawRange(0, 0);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'worm: the wormsign on the ground';
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  /** Lay it from the thumper `len` metres up the wind. */
  const place = (cx: number, cz: number, wind: [number, number], len: number) => {
    const { nx, nz, width, depth, y } = hf;
    const sx = width / (nx - 1), sz = depth / (nz - 1);
    const ends = [[cx + wind[0] * 30, cz + wind[1] * 30], [cx - wind[0] * (len + 50), cz - wind[1] * (len + 50)]];
    const lo = (v: number, s: number, half: number, n: number) => Math.max(0, Math.min(n - 2, Math.floor((v + half) / s)));
    const i0 = lo(Math.min(ends[0][0], ends[1][0]) - 46, sx, width / 2, nx), i1 = lo(Math.max(ends[0][0], ends[1][0]) + 46, sx, width / 2, nx);
    const j0 = lo(Math.min(ends[0][1], ends[1][1]) - 46, sz, depth / 2, nz), j1 = lo(Math.max(ends[0][1], ends[1][1]) + 46, sz, depth / 2, nz);
    let n = 0;
    const put = (k: number) => {
      const i = k % nx, j = (k - i) / nx;
      pos[n++] = i * sx - width / 2; pos[n++] = y[k] - UNDER; pos[n++] = j * sz - depth / 2;
    };
    for (let j = j0; j <= j1 && n < pos.length - 18; j++) {
      for (let i = i0; i <= i1 && n < pos.length - 18; i++) {
        const dx = (i + 0.5) * sx - width / 2 - cx, dz = (j + 0.5) * sz - depth / 2 - cz;
        const upwind = -(dx * wind[0] + dz * wind[1]), across = dz * wind[0] - dx * wind[1];
        if (upwind < -30 || upwind > len + 50 || Math.abs(across) > 44 || dx * dx + dz * dz < 50 * 50) continue;
        const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
        for (const k of Math.abs(y[a] - y[d]) <= Math.abs(y[b] - y[c]) ? [a, c, d, a, d, b] : [a, c, b, b, c, d]) put(k);
      }
    }
    geometry.attributes.position.needsUpdate = true;
    geometry.setDrawRange(0, n / 3);
  };
  return { mesh, place };
}
