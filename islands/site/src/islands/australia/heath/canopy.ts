// The heath far off: one sheet draped over the clifftop that carries every plant of the field as its own rounded
// mass (the top of its lobes, from field.ts), with bare soil and tracks between them where the ground shows through.
// It is what the orbit sees; near the camera it hands over to the plants themselves (lobes.ts, tussock.ts) through a
// band, plant by plant (each plant's patch appears where the plant stops being drawn), so there is no pop. A copy of the sheet a little lower is the heath's shadow caster: the plants
// shade the ground and one another at every distance from one shadow map that is drawn once.
//
// Rasters at 0.25 m over the clifftop: the canopy's height above the ground (half float, filtered: its slope is the
// sheet's normal per pixel), the top plant's colour and how open the canopy is there (its ambient light). The sheet's
// own vertices are the heightfield's (0.5 m), lifted by the highest canopy round each one, so its outline is cut per
// pixel by the raster and never by the triangles.
import {
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  DataUtils,
  DoubleSide,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
  NoColorSpace,
  RGBAFormat,
  RedFormat,
  NearestFilter,
  SRGBColorSpace,
  UnsignedByteType,
  ClampToEdgeWrapping,
} from 'three/webgpu';
import { attribute, cameraPosition, cameraViewMatrix, distance, float, fwidth, length, max, mix, normalize, positionWorld, smoothstep, step, texture, vec2, vec3 } from 'three/tsl';
import type { IslandContext } from '../../types';
import { TUFT_FAR, farShare, heathMaterial, noiseTexture, throughLeaves, plantHashByte, type HeathUniforms, type N } from './common';
import { LOBE, TUFT, type Plants } from './field';

export const RES = 0.25;

export interface Canopy {
  mesh: Mesh;
  shadow: Mesh;
  /** the raster's origin (world x, z of texel 0, 0), size in texels */
  x0: number;
  z0: number;
  nx: number;
  nz: number;
  /** canopy height above the ground per texel (negative where bare) */
  H: Float32Array;
  /** 1 where the sun reaches a world point (a TSL vec3 node), 0 in the canopy's own shade */
  sunLit: (p: N) => N;
  triangles: number;
  megabytes: number;
}

function runningMax2D(src: Float32Array, nx: number, nz: number, r: number): Float32Array {
  const tmp = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      let m = -Infinity;
      for (let k = Math.max(0, i - r); k <= Math.min(nx - 1, i + r); k++) m = Math.max(m, src[j * nx + k]);
      tmp[j * nx + i] = m;
    }
  }
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      let m = -Infinity;
      for (let k = Math.max(0, j - r); k <= Math.min(nz - 1, j + r); k++) m = Math.max(m, tmp[k * nx + i]);
      out[j * nx + i] = m;
    }
  }
  return out;
}

export function buildCanopy(ctx: IslandContext, plants: Plants, U: HeathUniforms, windTo: [number, number]): Canopy {
  const hf = ctx.heightfield!;
  const cellHF = hf.width / (hf.nx - 1);
  const [bx0, bz0, bx1, bz1] = plants.ground.bounds;
  // the raster lies on the heightfield's samples (every second texel is a sample), a few metres round the top
  const snap = (v: number, half: number) => Math.round((v + half) / cellHF) * cellHF - half;
  const x0 = Math.max(-hf.width / 2, snap(bx0 - 3, hf.width / 2));
  const z0 = Math.max(-hf.depth / 2, snap(bz0 - 3, hf.depth / 2));
  const x1 = Math.min(hf.width / 2, snap(bx1 + 3, hf.width / 2));
  const z1 = Math.min(hf.depth / 2, snap(bz1 + 3, hf.depth / 2));
  const nx = Math.round((x1 - x0) / RES) + 1;
  const nz = Math.round((z1 - z0) / RES) + 1;
  const n = nx * nz;
  const G = new Float32Array(n);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) G[j * nx + i] = hf.heightAt(x0 + i * RES, z0 + j * RES);
  const H = new Float32Array(n).fill(-0.25);
  const C = new Float32Array(n);
  /** the share of the shrubs' hand-over distance at which this texel's plant hands over (tussocks are small) */
  const K = new Float32Array(n).fill(1);
  /** whose patch a texel is: the plant's hand-over threshold (common.ts, plantHash) */
  const P = new Uint8Array(n);
  /** what casts: the shrubs' lobes a little lowered, a tussock only a small dark heart (it is mostly air) */
  const HS = new Float32Array(n).fill(-3);

  const splat = (cx: number, cz: number, ca: number, sa: number, ra: number, rb: number, top: (q: number) => number, col: number, kk: number, cast: number, who: number) => {
    const R = Math.max(ra, rb);
    const i0 = Math.max(0, Math.floor((cx - R - x0) / RES));
    const i1 = Math.min(nx - 1, Math.ceil((cx + R - x0) / RES));
    const j0 = Math.max(0, Math.floor((cz - R - z0) / RES));
    const j1 = Math.min(nz - 1, Math.ceil((cz + R - z0) / RES));
    for (let j = j0; j <= j1; j++) {
      const dz = z0 + j * RES - cz;
      for (let i = i0; i <= i1; i++) {
        const dx = x0 + i * RES - cx;
        const u = (dx * ca + dz * sa) / ra;
        const v = (-dx * sa + dz * ca) / rb;
        const q = u * u + v * v;
        if (q >= 1) continue;
        const k = j * nx + i;
        const h = top(q) - G[k];
        const hs = cast > 0 ? h * cast : -3;
        if (hs > HS[k] && q < (cast < 0.5 ? 0.35 : 1)) HS[k] = hs;
        if (h > H[k]) {
          H[k] = h;
          C[k] = col;
          K[k] = kk;
          P[k] = who;
        }
      }
    }
  };
  const L = plants.heath;
  for (let r = 0; r < L.count; r++) {
    const o = r * LOBE;
    const d = L.data;
    const yk = d[o + 3];
    const yaw = yk - 8 * Math.floor(yk / 8);
    const cy = d[o + 1];
    const rv = d[o + 6];
    splat(d[o], d[o + 2], Math.cos(yaw), Math.sin(yaw), d[o + 4], d[o + 5], (q) => cy + rv * Math.sqrt(1 - q), d[o + 7], 1, 0.7, plantHashByte(d[o + 4]));
  }
  const T = plants.tufts;
  for (let r = 0; r < T.count; r++) {
    const o = r * TUFT;
    const d = T.data;
    const h = d[o + 4];
    const lean = d[o + 6] * h * 0.5;
    const y = d[o + 1];
    const s = d[o + 5] * 0.78;
    splat(d[o] + windTo[0] * lean, d[o + 2] + windTo[1] * lean, 1, 0, s, s, (q) => y + h * 0.8 * Math.pow(1 - q, 0.7), d[o + 7], TUFT_FAR, 0.35, plantHashByte(h));
  }
  // Where the canopy itself shades from the sun at his minute: for each texel, the height above the ground under which
  // a point is in the shadow of the canopy and the ground up-sun of it (a march toward the sun over the raster, 3.5 m).
  // One read of it shades the sheet, the lobes, the sprigs and the tussocks: a heightfield's own shadow, exact where
  // the island's shadow map, a fifth of a metre to a texel with a bias made for the feet of walls, cannot be.
  const sd = ctx.sunDirection;
  const hl = Math.max(1e-4, Math.hypot(sd.x, sd.z));
  const ux = sd.x / hl;
  const uz = sd.z / hl;
  const rise = (sd.y / hl) * RES;
  const top = new Float32Array(n);
  let gSum = 0;
  for (let k = 0; k < n; k++) {
    top[k] = G[k] + Math.max(0, H[k]);
    gSum += G[k];
  }
  const gMid = gSum / n;
  const S = new Float32Array(n);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      let m = -1e9;
      for (let st = 1; st <= 14; st++) {
        const a2 = Math.round(i + ux * st);
        const b2 = Math.round(j + uz * st);
        if (a2 < 0 || b2 < 0 || a2 >= nx || b2 >= nz) break;
        const v = top[b2 * nx + a2] - st * rise;
        if (v > m) m = v;
      }
      S[j * nx + i] = Math.max(-2, m - G[j * nx + i]);
    }
  }
  // how open the canopy is: deep between taller neighbours it is dark
  const Hmax = runningMax2D(H, nx, nz, 3);
  const albedo = new Uint8Array(n * 4);
  const halfH = new Uint16Array(n * 4);
  for (let k = 0; k < n; k++) {
    const c = C[k];
    const b = Math.floor(c / 65536);
    const g = Math.floor((c - b * 65536) / 256);
    const r = c - b * 65536 - g * 256;
    albedo[k * 4] = r;
    albedo[k * 4 + 1] = g;
    albedo[k * 4 + 2] = b;
    const ao = 1 - 0.8 * Math.min(1, Math.max(0, (Hmax[k] - H[k]) / 0.8));
    albedo[k * 4 + 3] = Math.round(Math.max(0, H[k]) > 0 ? ao * 255 : 255);
    halfH[k * 4] = DataUtils.toHalfFloat(H[k]);
    halfH[k * 4 + 1] = DataUtils.toHalfFloat(K[k]);
    halfH[k * 4 + 2] = DataUtils.toHalfFloat(S[k]);
    halfH[k * 4 + 3] = DataUtils.toHalfFloat(G[k] - gMid);
  }
  // colours bleed one texel into bare texels, so the filtered edge has the plant's colour, not black
  for (let pass = 0; pass < 2; pass++) {
    for (let j = 1; j < nz - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        const k = j * nx + i;
        if (H[k] > 0 || albedo[k * 4] + albedo[k * 4 + 1] + albedo[k * 4 + 2] > 0) continue;
        for (const q of [k - 1, k + 1, k - nx, k + nx]) {
          if (albedo[q * 4] + albedo[q * 4 + 1] + albedo[q * 4 + 2] > 0) {
            albedo[k * 4] = albedo[q * 4];
            albedo[k * 4 + 1] = albedo[q * 4 + 1];
            albedo[k * 4 + 2] = albedo[q * 4 + 2];
            break;
          }
        }
      }
    }
  }
  const hTex = new DataTexture(halfH, nx, nz, RGBAFormat, HalfFloatType);
  hTex.name = 'australia heath canopy height';
  hTex.colorSpace = NoColorSpace;
  hTex.magFilter = hTex.minFilter = LinearFilter;
  hTex.wrapS = hTex.wrapT = ClampToEdgeWrapping;
  hTex.generateMipmaps = false;
  hTex.needsUpdate = true;
  const aTex = new DataTexture(albedo, nx, nz, RGBAFormat, UnsignedByteType);
  aTex.name = 'australia heath canopy colour';
  aTex.colorSpace = SRGBColorSpace;
  // mipmapped: from the orbit a pixel spans several plants, and the colour sampled at one texel crawled as it turned
  aTex.magFilter = LinearFilter;
  aTex.minFilter = LinearMipmapLinearFilter;
  aTex.wrapS = aTex.wrapT = ClampToEdgeWrapping;
  aTex.generateMipmaps = true;
  aTex.needsUpdate = true;
  // (bled one texel like the colour, so a patch's filtered edge keeps its plant)
  for (let j = 1; j < nz - 1; j++) {
    for (let i = 1; i < nx - 1; i++) {
      const k = j * nx + i;
      if (H[k] > 0) continue;
      let best = -1;
      for (const q of [k - 1, k + 1, k - nx, k + nx]) if (H[q] > 0 && (best < 0 || H[q] > H[best])) best = q;
      if (best >= 0) P[k] = P[best];
    }
  }
  const pTex = new DataTexture(P, nx, nz, RedFormat, UnsignedByteType);
  pTex.name = 'australia heath canopy plant';
  pTex.colorSpace = NoColorSpace;
  pTex.magFilter = pTex.minFilter = NearestFilter;
  pTex.wrapS = pTex.wrapT = ClampToEdgeWrapping;
  pTex.generateMipmaps = false;
  pTex.needsUpdate = true;
  ctx.onDispose(() => {
    hTex.dispose();
    aTex.dispose();
    pTex.dispose();
  });

  // ---- the sheet: a vertex on every heightfield sample of the raster, lifted by the highest canopy round it
  const vx = Math.floor((nx - 1) / 2) + 1;
  const vz = Math.floor((nz - 1) / 2) + 1;
  const pos = new Float32Array(vx * vz * 3);
  const low = new Float32Array(vx * vz);
  const gn = new Float32Array(vx * vz * 3);
  const lifted = new Uint8Array(vx * vz);
  const tmpN = [0, 1, 0];
  const iHF0 = Math.round((x0 + hf.width / 2) / cellHF);
  const jHF0 = Math.round((z0 + hf.depth / 2) / cellHF);
  for (let j = 0; j < vz; j++) {
    for (let i = 0; i < vx; i++) {
      const ti = i * 2;
      const tj = j * 2;
      let m = -1;
      let ms = -3;
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          const a = Math.min(nx - 1, Math.max(0, ti + di));
          const b = Math.min(nz - 1, Math.max(0, tj + dj));
          m = Math.max(m, H[b * nx + a]);
          ms = Math.max(ms, HS[b * nx + a]);
        }
      }
      const v = j * vx + i;
      const x = x0 + ti * RES;
      const z = z0 + tj * RES;
      const g = hf.heightAt(x, z);
      const up = m > 0.015;
      lifted[v] = up ? 1 : 0;
      pos[v * 3] = x;
      pos[v * 3 + 1] = up ? g + m : g - 0.3;
      pos[v * 3 + 2] = z;
      // (the engine's shadow bias counts a caster just under a receiver as shade, so the bare sheet goes well down)
      low[v] = ms > 0.02 ? g + ms : g - 3;
      hf.normalAt(Math.min(hf.nx - 1, iHF0 + i), Math.min(hf.nz - 1, jHF0 + j), tmpN, 0);
      gn[v * 3] = tmpN[0];
      gn[v * 3 + 1] = tmpN[1];
      gn[v * 3 + 2] = tmpN[2];
    }
  }
  const idx: number[] = [];
  for (let j = 0; j < vz - 1; j++) {
    for (let i = 0; i < vx - 1; i++) {
      const a = j * vx + i;
      const b = a + 1;
      const c = a + vx;
      const d = c + 1;
      if (!(lifted[a] || lifted[b] || lifted[c] || lifted[d])) continue;
      idx.push(a, c, b, b, c, d);
    }
  }
  const index = new BufferAttribute(new Uint32Array(idx), 1);
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(pos, 3));
  geo.setAttribute('gn', new BufferAttribute(gn, 3));
  geo.setIndex(index);
  geo.computeBoundingSphere();
  const shadowPos = new Float32Array(pos);
  for (let v = 0; v < vx * vz; v++) shadowPos[v * 3 + 1] = low[v];
  const geoS = new BufferGeometry();
  geoS.setAttribute('position', new BufferAttribute(shadowPos, 3));
  geoS.setIndex(index);
  geoS.computeBoundingSphere();

  // ---- the visible sheet's material
  const noise = noiseTexture();
  const m = heathMaterial({ roughness: 0.88 });
  m.name = 'australia heath canopy';
  const span = vec2(nx * RES, nz * RES);
  const uvAt = (xz: N): N => xz.sub(vec2(x0 - RES / 2, z0 - RES / 2)).div(span);
  const xz: N = positionWorld.xz;
  // the sun's reach through the canopy at a world point (1 lit, 0 in the canopy's shade)
  const sunLit = (p: N): N => {
    const t: N = texture(hTex, uvAt(p.xz));
    const above: N = p.y.sub(t.a.add(gMid));
    return smoothstep(t.b.sub(0.22), t.b.add(0.06), above);
  };

  const uv: N = uvAt(xz).toVar();
  const hk: N = texture(hTex, uv).toVar();
  const h: N = hk.r;
  const ex = vec2(1 / nx, 0);
  const ez = vec2(0, 1 / nz);
  const dHx: N = texture(hTex, uv.add(ex)).r.sub(texture(hTex, uv.sub(ex)).r).div(2 * RES);
  const dHz: N = texture(hTex, uv.add(ez)).r.sub(texture(hTex, uv.sub(ez)).r).div(2 * RES);
  const g: N = normalize(attribute('gn', 'vec3'));
  // leaf clusters (about 14 cm) and lumps (about 45 cm), each fading out as it falls under a couple of pixels, so
  // far off the sheet is the plants' own masses and their light and shade, not a speckle
  const foot: N = length(fwidth(xz));
  const fineOn: N = float(1).sub(smoothstep(0.1, 0.25, foot));
  const lumpOn: N = float(1).sub(smoothstep(0.3, 0.8, foot));
  const fine: N = texture(noise, xz.div(1.1)).toVar();
  const lump: N = texture(noise, xz.div(3.7)).toVar();
  const leafy: N = mix(float(0.5), fine.r.mul(0.6).add(fine.g.mul(0.4)), fineOn).toVar();
  const lumpR: N = mix(float(0.5), lump.r, lumpOn);
  // the outline: the canopy's own edge, made ragged by the leaves
  const cover: N = smoothstep(0.02, 0.09, h.add(leafy.sub(0.5).mul(0.12)).add(lumpR.sub(0.5).mul(0.05)));
  const d: N = distance(cameraPosition, positionWorld);
  // a plant's patch shows from the distance at which the plant itself stops being drawn (lobes.ts, tussock.ts)
  const who: N = texture(pTex, uv).r.mul(255).add(0.5).div(255);
  m.opacityNode = cover.mul(step(who, farShare(U, d, hk.g)));
  m.alphaTest = 0.5;
  // the surface's slope: the ground's and the canopy's, and the leaves' clusters as bumps
  const gx = g.x.negate().div(max(g.y, 0.2));
  const gz = g.z.negate().div(max(g.y, 0.2));
  const bump = vec3(fine.g.sub(0.5), 0, fine.b.sub(0.5)).mul(1.4).mul(fineOn).add(vec3(lump.g.sub(0.5), 0, lump.b.sub(0.5)).mul(0.5).mul(lumpOn));
  const nW: N = normalize(vec3(gx.add(dHx).negate(), 1, gz.add(dHz).negate()).add(bump)).toVar();
  m.normalNode = (cameraViewMatrix as N).transformDirection(nW);
  const a: N = texture(aTex, uv).toVar();
  const crevice = mix(float(0.5), float(1.18), smoothstep(0.26, 0.74, leafy));
  // the tops carry the season's new growth, a little yellower (the cover's lit tops), as the lobes' do
  const tops: N = smoothstep(0.55, 0.95, nW.y).mul(smoothstep(0.12, 0.5, h));
  // (lifted to the lobes' mean, so the hand-over at `far` is no step in brightness)
  m.colorNode = a.rgb.mul(crevice).mul(mix(0.94, 1.14, lumpR)).mul(mix(vec3(1), vec3(1.1, 1.1, 1.04), tops));
  m.aoNode = a.a.mul(mix(0.75, 1, leafy));
  // the sun's shade is the canopy's own, baked above, in place of the shadow map's (see the bake)
  (m as unknown as { receivedShadowNode: unknown }).receivedShadowNode = () => vec3(smoothstep(hk.b.sub(0.22), hk.b.add(0.06), h));
  (m as unknown as { emissiveNode: unknown }).emissiveNode = throughLeaves(U, m.colorNode, nW, smoothstep(hk.b.sub(0.22), hk.b.add(0.06), h));
  const mesh = new Mesh(geo, m);
  mesh.name = 'australia heath canopy';
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  mesh.frustumCulled = false;
  mesh.renderOrder = ctx.order.ground;

  const ms = new MeshBasicNodeMaterial({ side: DoubleSide });
  ms.name = 'australia heath canopy shadow';
  ms.shadowSide = DoubleSide;
  const shadow = new Mesh(geoS, ms);
  shadow.name = 'australia heath shadow';
  shadow.layers.set(1);
  shadow.castShadow = true;
  shadow.receiveShadow = false;
  shadow.frustumCulled = false;

  return { mesh, shadow, x0, z0, nx, nz, H, sunLit, triangles: idx.length / 3, megabytes: (n * 8 + n * 4) / 1e6 };
}
