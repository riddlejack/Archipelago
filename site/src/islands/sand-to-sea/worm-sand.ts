// Sand to sea island, the worm toy: the sand that moves, drawn. For the length of the sequence a rectangle of the
// ground is handed to the simulation (worm-sim.ts): the ground's own vertices inside it are dropped out of sight in the
// vertex stage, and a mesh of the simulation's nodes takes its place. The rectangle's edges are the ground's own grid
// lines and its nodes are the ground's grid cut in four, each small square split along the same diagonal as the
// ground's square it lies in, so before anything moves the patch is the ground's own triangles, and its material is
// the ground's dune sand (sand.ts, as ground.ts lays it where the ground is all sand), lit the same: the click and the
// end of the heal change no pixel. Where the sand has moved, the patch's normal is tilted by the simulation's slope,
// its ripples go (sand that has flowed is smooth) and come back as the heal takes it home, and sand that is flowing
// runs in streaks down the fall line. Down in a hole it sees less of the sky.
// The thumper's stroke is drawn on the sand only: a tremble, and a low ring of dust knocked up a hand high (both are
// nothing outside their moments).
import * as THREE from 'three/webgpu';
import {
  Fn, abs, attribute, clamp, dot, exp, float, int, ivec2, length, max, mix, normalize, positionGeometry, positionWorld,
  saturate, select, sin, smoothstep, step, texture, transformNormalToView, uniform, varying, vec2, vec3,
} from 'three/tsl';
import { type Layout, slabCoords } from './ground';
import { SAND_BOUNCE, SAND_SKY_SHARE, SHEEN, noiseTaps, sandSurface } from './sand';
import type { SandSim } from './worm-sim';

export function patchUniforms() {
  return {
    /** the ground's grid over the rectangle: its first vertex (world x, z), the ground's spacing, and on (1) or not */
    rect: uniform(new THREE.Vector4(0, 0, 2, 0)),
    /** the ground's vertices over the rectangle, counted across and along */
    rectSize: uniform(new THREE.Vector2(1, 1)),
    /** node (0, 0) in the world, the distance between nodes, and the nodes across and along */
    origin: uniform(new THREE.Vector3(0, 0, 0.5)),
    size: uniform(new THREE.Vector2(2, 2)),
    /** seconds of the sequence */
    tau: uniform(0),
    /** the thumper: world x, z; its buzz (metres); its foot in the world and how much of its shadow lies on the sand */
    c: uniform(new THREE.Vector2()),
    tremble: uniform(0),
    thump: uniform(new THREE.Vector3()), thumpK: uniform(0),
    /** the thumper's rings on the sand, three at once: radius, strength, width */
    ring0: uniform(new THREE.Vector3(0, 0, 1)), ring1: uniform(new THREE.Vector3(0, 0, 1)), ring2: uniform(new THREE.Vector3(0, 0, 1)),
    /** the open maw under the funnel's floor: centre (world) and radius, while the sand over it is gone into it */
    mouth: uniform(new THREE.Vector4(0, 0, 0, 0)),
  };
}
export type PatchUniforms = ReturnType<typeof patchUniforms>;

/** How far the ground's own vertices inside the rectangle are dropped, metres. */
const GROUND_DROP = 70;

/** The ground lets go of the shape the sequence needs: its vertices marked in `drop` (one texel a ground vertex over
 *  the rectangle) go out of sight. None at rest. */
export function cutGround(material: THREE.Material & { positionNode?: unknown; castShadowPositionNode?: unknown }, P: PatchUniforms, drop: THREE.DataTexture, sim: SandSim) {
  // the ground's vertex as it stands: the one mesh's own (world metres), or what the engine's patches put there when
  // they draw the ground (def.ts, the cape's relief; cdlod.ts), so the cut follows either
  const base: any = material.positionNode ?? null;
  const inside = (g: any) => {
    const fi = g.x.sub(P.rect.x).div(P.rect.z), fj = g.z.sub(P.rect.y).div(P.rect.z);
    const gi = int(fi.add(0.5)), gj = int(fj.add(0.5));
    const inRect = fi.greaterThan(-0.5).and(fj.greaterThan(-0.5)).and(fi.lessThan(P.rectSize.x.sub(0.5))).and(fj.lessThan(P.rectSize.y.sub(0.5)));
    const marked = (texture(drop) as any).load(ivec2((clamp as any)(gi, int(0), int(P.rectSize.x).sub(1)), (clamp as any)(gj, int(0), int(P.rectSize.y).sub(1)))).x;
    return (select as any)(inRect, marked, float(0)).mul(P.rect.w);
  };
  material.positionNode = Fn(() => {
    const g: any = base ? vec3(base).toVar() : positionGeometry;
    return vec3(g.x, g.y.sub(inside(g).mul(GROUND_DROP)), g.z);
  })();
  // In the shadow map the dropped vertices stand on the simulated sand instead (the patch casts the fine shape; this
  // keeps the dropped triangles from standing as walls under the patch's edge, whose tops drew dashes of shadow on it)
  material.castShadowPositionNode = Fn(() => {
    const g: any = base ? vec3(base).toVar() : positionGeometry;
    const ni = int(g.x.sub(P.origin.x).div(P.origin.z).add(0.5)), nj = int(g.z.sub(P.origin.y).div(P.origin.z).add(0.5));
    const sandY = sim.state.load((ivec2 as any)((clamp as any)(ni, int(0), int(P.size.x).sub(1)), (clamp as any)(nj, int(0), int(P.size.y).sub(1)))).x;
    return vec3(g.x, mix(g.y, sandY, inside(g)), g.z);
  })();
  material.needsUpdate = true;
}

/** How much of the thumper's rings lies at `r` metres from it. */
function ringsAt(P: PatchUniforms, r: any): any {
  let k: any = float(0);
  for (const g of [P.ring0, P.ring1, P.ring2]) { const x = r.sub(g.x).div(g.z); k = k.add(g.y.mul(exp(x.mul(x).negate()))); }
  return k;
}

export interface PatchOptions {
  P: PatchUniforms;
  sim: SandSim;
  layout: Layout;
  L: number;
  W: number;
  /** the ground's baked normal sheet and the noise tile (ground.ts reads the same) */
  normal: THREE.Texture;
  noise: THREE.Texture;
  ripples: THREE.Texture;
  windTo: [number, number];
  windMs: number;
  sunDir: [number, number, number];
}

export function createSandPatch(o: PatchOptions) {
  const { P, sim } = o;
  const S = sim.state, B = sim.baseTex;
  const node = attribute('node', 'vec2');
  const ij = ivec2(node);
  const nxI = int(P.size.x), nzI = int(P.size.y);
  const at = (di: number, dj: number) => (ivec2 as any)((clamp as any)(ij.x.add(di), int(0), nxI.sub(1)), (clamp as any)(ij.y.add(dj), int(0), nzI.sub(1)));
  const st = S.load(ij);
  const c = st.x;
  const b = B.load(ij).x;
  // the slope of what moved (the surface less the untouched one), by central differences, and of the untouched one
  const dE = S.load(at(1, 0)).x.sub(B.load(at(1, 0)).x), dW = S.load(at(-1, 0)).x.sub(B.load(at(-1, 0)).x);
  const dN = S.load(at(0, 1)).x.sub(B.load(at(0, 1)).x), dS = S.load(at(0, -1)).x.sub(B.load(at(0, -1)).x);
  const span = P.origin.z.mul(2);
  const gMoved: any = varying(vec2(dE.sub(dW).div(span), dN.sub(dS).div(span)));
  const gBase: any = varying(vec2(B.load(at(1, 0)).x.sub(B.load(at(-1, 0)).x).div(span), B.load(at(0, 1)).x.sub(B.load(at(0, -1)).x).div(span)));
  const vDist: any = varying(st.w);
  const vAct: any = varying(st.y);
  const vDeep: any = varying(b.sub(c));

  // the thumper's buzz: three sets of short waves that cross and flicker round it, and its rings (nothing at rest)
  const wx = positionGeometry.x, wz = positionGeometry.z;
  const dx = wx.sub(P.c.x), dz = wz.sub(P.c.y);
  const rT = length(vec2(dx, dz));
  const buzz = sin(dx.mul(1.31).add(dz.mul(0.52))).mul(sin(P.tau.mul(31)))
    .add(sin(dx.mul(-0.61).add(dz.mul(1.22)).add(1.7)).mul(sin(P.tau.mul(37).add(2))))
    .add(sin(dx.mul(0.78).add(dz.mul(-1.09)).add(4.1)).mul(sin(P.tau.mul(43).add(4))));
  const shake = P.tremble.mul(buzz).mul(0.4).mul(exp(rT.div(-22))).add(ringsAt(P, rT).mul(0.3));

  const m = new THREE.MeshPhysicalNodeMaterial();
  m.positionNode = vec3(wx, c.add(shake), wz);

  // the light: the ground's own baked normal at rest; where the sand moved, its slope is the simulation's, and the
  // baked relief (the ripple rolls the 2 m grid cannot hold) fades with how far the sand was turned over
  const p = positionWorld;
  const { xs, zs } = slabCoords(o.layout, o.L, o.W);
  const nS = texture(o.normal, vec2(xs.div(o.L), float(1).sub(zs.div(o.W)))).xyz.mul(2).sub(1);
  const n0 = normalize(o.layout === 'b' ? vec3(nS.z.negate(), nS.y, nS.x.negate()) : vec3(nS.x, nS.y, nS.z.negate()));
  const lie = n0.xz.div(max(n0.y, 0.2)); // -(dh/dx, dh/dz) of the untouched ground, fine relief and all
  const fine = lie.add(gBase);
  const slope = gBase.add(gMoved).negate().add(fine.mul(float(1).sub(vDist)));
  const moved = vDist.add(abs(gMoved.x)).add(abs(gMoved.y));
  const macro = select(moved.greaterThan(0), normalize(vec3(slope.x, 1, slope.y)), n0);

  const sfc = sandSurface({
    ripples: o.ripples, noise: o.noise, windTo: o.windTo, sunDir: o.sunDir, windMs: o.windMs, macroNormal: macro,
    shows: float(1).sub(vDist),
  });

  // sand on the move: streaks down the fall line, sliding down it (the bearing of the fall in noise cells)
  const noise = noiseTaps(o.noise);
  const fall = normalize(vec2(slope.x, slope.y).add(vec2(1e-5, 0)));
  const along = dot(p.xz, fall), across = dot(p.xz, vec2(fall.y.negate(), fall.x));
  const run = noise.at(across.div(0.9), along.sub(P.tau.mul(2.2)).div(5), 0.37, 0.61);
  const fineRun = noise.at(across.div(0.35), along.sub(P.tau.mul(3.1)).div(1.6), 0.83, 0.19);
  const runnel = run.x.mul(0.8).add(fineRun.y.mul(0.5));
  const flowK = saturate(vAct.mul(1.4)).mul(smoothstep(0.25, 0.5, length(slope)));
  // a hole's floor sees less sky and less of the lit dunes (none of this at rest)
  const sunk = saturate(vDeep.div(16));
  const ring = saturate(ringsAt(P, length(p.xz.sub(P.c))));
  let col: any = sfc.color.mul(float(1).add(runnel.mul(flowK).mul(0.14)));
  col = mix(col, col.mul(1.05), vDist.mul(0.6)); // sand turned over lies a little paler
  col = mix(col, vec3(1.0, 0.7, 0.38), ring.mul(0.8)); // a ring is dust knocked up a hand high: pale from above
  // the thumper's shadow: a stake a hand wide is thinner than the shadow map's texels, so its shadow is drawn
  const sunFlat = Math.hypot(o.sunDir[0], o.sunDir[2]);
  const reach = (2.0 * sunFlat) / Math.max(0.15, o.sunDir[1]);
  const away = vec2(-o.sunDir[0] / sunFlat, -o.sunDir[2] / sunFlat);
  const q = p.xz.sub(P.thump.xz);
  const on = clamp(dot(q, away), 0, reach);
  const stake = float(1).sub(smoothstep(0.07, 0.3, length(q.sub(away.mul(on))))).mul(float(1).sub(on.div(reach).mul(0.45)));
  col = col.mul(float(1).sub(stake.mul(P.thumpK).mul(0.62)));

  m.colorNode = col;
  m.normalNode = transformNormalToView(normalize(sfc.normal.add(vec3(fall.x, 0, fall.y).mul(runnel).mul(flowK).mul(0.12))));
  m.roughness = sfc.roughness;
  m.metalness = 0;
  m.specularIntensity = 0.25;
  m.sheenNode = vec3(...SHEEN).mul(sfc.sheen);
  m.sheenRoughness = 0.55;
  const open = float(1).sub(sunk.mul(0.45));
  m.aoNode = float(SAND_SKY_SHARE).mul(open);
  m.emissiveNode = sfc.emissive.add(sfc.color.mul(vec3(...SAND_BOUNCE)).mul(open));
  // as the ground lays its sand (ground.ts): a soft terminator over the last few degrees of incidence, and the lift
  // rough sand gives a back turned a little from a low sun
  const incidence = dot(macro, sfc.uniforms.sun);
  const rough = float(1.32).sub(smoothstep(0.28, 0.6, incidence).mul(0.32));
  m.receivedShadowNode = Fn(([shadow]: any[]) => shadow.mul(smoothstep(0.02, 0.11, incidence)).mul(rough));
  // the open maw under the funnel's floor: its sand has gone into it, and its teeth show
  m.maskNode = length(p.xz.sub(P.mouth.xy)).greaterThan(P.mouth.w);

  // (until a run places it: one triangle with no area, far under the slab, laid out as the patch will be, so its
  // pipelines are made with the island's before the reveal and the first click builds none)
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -1e4, 0, 0, -1e4, 0, 0, -1e4, 0]), 3));
  geometry.setAttribute('node', new THREE.BufferAttribute(new Float32Array(6), 2));
  geometry.setIndex(new THREE.BufferAttribute(new Uint32Array([0, 1, 2]), 1));
  const mesh = new THREE.Mesh(geometry, m);
  mesh.name = 'worm: the sand that moves';
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;

  /** Lay the patch over the simulation's rectangle: nodes `nx` x `nz` from (x0, z0) every `cell` metres, the untouched
   *  surface at each, and the triangles (worm.ts: the ground's own, cut finer, where the ground lets go). */
  const place = (x0: number, z0: number, cell: number, nx: number, nz: number, heights: Float32Array, idx: Uint32Array) => {
    const pos = new Float32Array(nx * nz * 3);
    const nodeA = new Float32Array(nx * nz * 2);
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i;
        pos[k * 3] = x0 + i * cell; pos[k * 3 + 1] = heights[k]; pos[k * 3 + 2] = z0 + j * cell;
        nodeA[k * 2] = i; nodeA[k * 2 + 1] = j;
      }
    }
    geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geometry.setAttribute('node', new THREE.BufferAttribute(nodeA, 2));
    geometry.setIndex(new THREE.BufferAttribute(idx, 1));
    geometry.computeBoundingSphere();
    P.origin.value.set(x0, z0, cell);
    P.size.value.set(nx, nz);
  };
  return { mesh, material: m, place, sandUniforms: sfc.uniforms };
}
