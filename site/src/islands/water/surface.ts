// The water's plain surface (step 3a): one grid mesh over the solver's domain, a vertex per cell, lifted to eta
// in the vertex stage. One translucent blue-green lit by the engine's sun; white where the solver's breaking
// measure is high. No refraction, no foam field, no side walls: those are the look's steps.
//
// The waterline. A dry cell holds eta == zb, so a mesh lifted to eta alone would lie on the sand as a skin and
// meet it in a sawtooth. Instead:
//   a wet vertex stands at its eta; a dry vertex beside wet cells stands at their mean level (inside the
//   ground, where the depth test hides it), so the sheet runs level into the beach and the ground itself cuts it;
//   the pixel's level is the wet vertices' own (dry ones carry no weight), and its depth is that level less the
//   ground at the pixel, read from the island's heights at their full resolution;
//   coverage fades in between 4 mm and 4 cm of that depth, so the sheet is gone before it meets the ground.
import { BufferAttribute, BufferGeometry, Color, DataTexture, FloatType, Mesh, MeshStandardNodeMaterial, NearestFilter, RedFormat } from 'three/webgpu';
import {
  Fn,
  clamp,
  exp,
  float,
  floor,
  int,
  ivec2,
  max,
  mix,
  normalize,
  positionLocal,
  positionWorld,
  select,
  smoothstep,
  texture,
  transformNormalToView,
  varyingProperty,
  vec3,
  vertexIndex,
} from 'three/tsl';
import type { IslandContext, TslNode } from '../types';
import type { Solver } from './solver';

/** A cell is drawn as water when it holds more than this, metres. */
const WET = 1e-3;
/** Coverage fades in between these depths, metres. */
const FADE: [number, number] = [0.004, 0.04];
/** The depth at which the body's opacity has come 63% of the way, metres (opaque by about 4 m). */
const CLEAR = 1.3;

export interface WaterSurface {
  mesh: Mesh;
  dispose: () => void;
}

export function makeSurface(ctx: IslandContext, solver: Solver): WaterSurface {
  const { nx, ny, dx } = solver;
  const W = ctx.slab.width;
  const D = ctx.slab.depth;

  // ---- the grid: a vertex at every cell centre, the outermost ring moved out to the slab's edge
  const pos = new Float32Array(nx * ny * 3);
  for (let j = 0; j < ny; j++) {
    const z = j === 0 ? -D / 2 : j === ny - 1 ? D / 2 : (j + 0.5) * dx - D / 2;
    for (let i = 0; i < nx; i++) {
      const k = 3 * (j * nx + i);
      pos[k] = i === 0 ? -W / 2 : i === nx - 1 ? W / 2 : (i + 0.5) * dx - W / 2;
      pos[k + 2] = z;
    }
  }
  const idx = new Uint32Array((nx - 1) * (ny - 1) * 6);
  let o = 0;
  for (let j = 0; j < ny - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i;
      idx[o++] = a;
      idx[o++] = a + nx;
      idx[o++] = a + 1;
      idx[o++] = a + 1;
      idx[o++] = a + nx;
      idx[o++] = a + nx + 1;
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(pos, 3));
  geometry.setIndex(new BufferAttribute(idx, 1));

  // ---- the ground under the pixel: the island's heights as they are (the solver's bed is coarser)
  const hf = ctx.heightfield;
  const fw = hf ? hf.nx : nx + 1;
  const fh = hf ? hf.nz : ny + 1;
  let fine: Float32Array;
  if (hf) fine = hf.y;
  else {
    fine = new Float32Array(fw * fh);
    for (let j = 0; j < fh; j++) for (let i = 0; i < fw; i++) fine[j * fw + i] = ctx.heightAt((i / (fw - 1) - 0.5) * W, (j / (fh - 1) - 0.5) * D);
  }
  const fineTex = new DataTexture(fine, fw, fh, RedFormat, FloatType);
  fineTex.name = 'water ground';
  fineTex.minFilter = fineTex.magFilter = NearestFilter;
  fineTex.generateMipmaps = false;
  fineTex.needsUpdate = true;
  const G: TslNode = texture(fineTex);

  const vWet: TslNode = varyingProperty('float', 'waterWet');
  const vEta: TslNode = varyingProperty('float', 'waterEta');
  const vBrk: TslNode = varyingProperty('float', 'waterBrk');
  const vNormal: TslNode = varyingProperty('vec3', 'waterNormal');
  const F = (x: number): TslNode => float(x);

  const material = new MeshStandardNodeMaterial();
  material.name = 'water surface';
  material.transparent = true;
  material.depthWrite = false;
  material.roughness = 0.16;
  material.metalness = 0;

  material.positionNode = Fn(() => {
    const k: TslNode = int(vertexIndex).toVar();
    const j: TslNode = k.div(int(nx)).toVar();
    const i: TslNode = k.sub(j.mul(int(nx))).toVar();
    // the cell and its eight neighbours
    const eta: TslNode[] = [];
    const wet: TslNode[] = [];
    let brkC: TslNode = F(0);
    let zC: TslNode = F(0);
    for (let dj = -1; dj <= 1; dj++) {
      for (let di = -1; di <= 1; di++) {
        const at = ivec2(i.add(int(di)).clamp(int(0), int(nx - 1)), j.add(int(dj)).clamp(int(0), int(ny - 1)));
        const Hk: TslNode = solver.H.load(at).toVar();
        const zk: TslNode = solver.B.load(at).r.toVar();
        eta.push(Hk.x);
        wet.push(select(Hk.x.sub(zk).greaterThan(WET), F(1), F(0)).toVar());
        if (di === 0 && dj === 0) {
          brkC = Hk.z;
          zC = zk;
        }
      }
    }
    let wsum: TslNode = F(0);
    let esum: TslNode = F(0);
    for (let n = 0; n < 9; n++) {
      wsum = wsum.add(wet[n]);
      esum = esum.add(wet[n].mul(eta[n]));
    }
    const count: TslNode = wsum.toVar();
    const wetC = wet[4].greaterThan(0.5);
    // a dry vertex beside the water stands at the water's level; one far from it is tucked under the ground
    const y: TslNode = select(wetC, eta[4], select(count.greaterThan(0.5), esum.div(max(count, 1)), zC.sub(0.5))).toVar();
    const lvl = (n: number): TslNode => select(wet[n].greaterThan(0.5), eta[n], y);
    vNormal.assign(normalize(vec3(lvl(3).sub(lvl(5)), 2 * dx, lvl(1).sub(lvl(7)))));
    vWet.assign(wet[4]);
    vEta.assign(wet[4].mul(eta[4]));
    vBrk.assign(wet[4].mul(brkC));
    return vec3(positionLocal.x, y, positionLocal.z);
  })();

  /** The ground at the pixel: the heights between their four samples. */
  const ground = Fn(() => {
    const u: TslNode = clamp(positionWorld.x.div(W).add(0.5).mul(fw - 1), 0, fw - 1).toVar();
    const v: TslNode = clamp(positionWorld.z.div(D).add(0.5).mul(fh - 1), 0, fh - 1).toVar();
    const i0: TslNode = clamp(floor(u), 0, fw - 2).toVar();
    const j0: TslNode = clamp(floor(v), 0, fh - 2).toVar();
    const fx = u.sub(i0);
    const fy = v.sub(j0);
    const a: TslNode = ivec2(int(i0), int(j0)).toVar();
    const g00 = G.load(a).r;
    const g10 = G.load(a.add(ivec2(1, 0))).r;
    const g01 = G.load(a.add(ivec2(0, 1))).r;
    const g11 = G.load(a.add(ivec2(1, 1))).r;
    return mix(mix(g00, g10, fx), mix(g01, g11, fx), fy);
  });

  // the pixel's level is the wet vertices' (a dry vertex carries no weight), its depth that level over the ground
  const depth: TslNode = vEta.div(max(vWet, 1e-4)).sub(ground());
  const cover: TslNode = smoothstep(FADE[0], FADE[1], depth).mul(smoothstep(0, 0.12, vWet));
  const body: TslNode = F(1).sub(exp(max(depth, 0).div(-CLEAR)));
  // the reference's breaking measure, with the range its header gives a foam source
  const white: TslNode = smoothstep(0.06, 0.25, vBrk);
  const sea = new Color(0x1c6f7c);
  const foam = new Color(0xf4f6f4);
  material.colorNode = mix(vec3(sea.r, sea.g, sea.b), vec3(foam.r, foam.g, foam.b), white);
  material.opacityNode = cover.mul(max(F(0.05).add(body.mul(0.92)), white.mul(0.9)));
  material.normalNode = transformNormalToView(normalize(vNormal));

  const mesh = new Mesh(geometry, material);
  mesh.name = 'water surface';
  mesh.renderOrder = ctx.order.water;
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  return { mesh, dispose: () => fineTex.dispose() };
}
