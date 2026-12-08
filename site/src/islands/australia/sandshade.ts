// THE SAND IN THE CLIFF'S SHADOW (the cliff lane's round two of the proxy faults, November 21, 2026). PARKED: Jack
// approved the island without it the same day, so it is off; lab ?sandshade=1 turns it on, ?sandshade=debug paints the
// mask red. Measured with ?wallshape=1&wallmap=1&apron=1 (PATCH-WRAP.md, parked work): his spot's shadow (118, 122,
// 122) to (117, 111, 109), his (116, 101, 98); fine contrast 1.51 to 1.91, his 2.82.
//
// The engine lights the shaded sand by the sky alone, so the cliff's shadow on the beach came out a flat cool slate,
// (118, 122, 122) at his spot over the middle of the shadow (frame box x 2550 to 2950, y 1900 to 2100), its fine
// contrast 1.5: the sand's grain is in the sun's shading only (sand.ts), so in shade there is none. In his cover the
// same sand is a warm grey-mauve, (116, 101, 98), with grain (fine contrast 2.8) and a scatter of dark wrack along the
// wall's foot (his cover; DSC_9121 and DSC_9124 at full size the same). The light in shade is the sky's and the beach's
// thrown back off the sunlit sand and cliff, which the engine's hemisphere does not carry, so the shaded sand's own
// colour is taken toward his here, where it is in the cliff's shadow:
//   - the mask: each 2 m cell of the slab under BEACH_TOP metres is marched toward the sun over the heightfield (as the
//     green's plants are, heath/field.ts THE CLIFF'S SHADOW), once, at mount; how far under the ground the ray passes
//     (its depth, metres) is the shade's share by smoothstep(DEPTH), so the share comes in a metre or more inside the
//     shadow; at his spot that leaves a band of the engine's cool grey down the shadow's edge, where his goes straight
//     from sunlit sand to mauve (untried next step: DEPTH 0.25 to 1.2 m);
//   - the colour: the sand's albedo times WARM (linear: his mean over ours in the same box), times a grain of GRAIN
//     about 1 at 0.3 and 0.9 m (kept while a pixel is under an eighth of its wavelength: footprint.ts's rule), and dark
//     wrack where the ground stands WRACK_BELOW metres or more under the wall within 12 m (GroundInputs.below);
//   - not on the green's floor (heath.ts apronFloor: its shaded scrub was fitted to his on its own) or the clifftop.
// The mask rides in the mainland texture's blue (def.ts mainlandTexture), which holds the lookout's paths on the
// mainland only: on the beach, eroded EDGE cells from the mainland, it is free. The ground's shader is at WebGPU's 16
// samplers, so a texture of its own broke the ground's pipeline (the first try).
import { float, mix, mx_noise_float, smoothstep, vec2, vec3 } from 'three/tsl';
import type { GroundInputs, IslandContext, TslNode } from '../types';

/** On only under the lab's ?sandshade=1 (or =debug). */
export const SANDSHADE = (ctx: IslandContext): boolean => ['1', 'debug'].includes(ctx.query.get('sandshade') ?? '');

const CELL = 2;
const BEACH_TOP = 9;
const DEPTH: [number, number] = [0.8, 3.5];
const WARM = [0.97, 0.69, 0.64];
const GRAIN = 0.16;
const WRACK_BELOW = 14;
const WRACK = 0.45;

const EDGE = 3;

/** The mask (0..255) at the heightfield's own cells, for the mainland texture's blue on the beach, or null where the
 *  island has no heightfield or the sun is down. `mainland` is the mainland texture's red (255 on it). */
export function shadeCells(ctx: IslandContext, mainland: Uint8Array): { data: Uint8Array; ms: number } | null {
  const hf = ctx.heightfield;
  const sun = ctx.sunDirection;
  if (!hf || !sun || sun.y <= 0.02) return null;
  const t0 = performance.now();
  const hl = Math.hypot(sun.x, sun.z) || 1;
  const dx = (sun.x / hl) * CELL * 0.5;
  const dz = (sun.z / hl) * CELL * 0.5;
  const dy = (sun.y / hl) * CELL * 0.5;
  const cx = Math.round(hf.width / CELL) + 1;
  const cz = Math.round(hf.depth / CELL) + 1;
  const coarse = new Float32Array(cx * cz);
  for (let j = 0; j < cz; j++) {
    const z = -hf.depth / 2 + (j * hf.depth) / (cz - 1);
    for (let i = 0; i < cx; i++) {
      const x = -hf.width / 2 + (i * hf.width) / (cx - 1);
      const h = hf.baseHeightAt(x, z);
      if (h > BEACH_TOP + 2 || h < -0.5) continue;
      let px = x, pz = z, py = h + 0.2, depth = 0;
      while (py < hf.maxY) {
        px += dx;
        pz += dz;
        py += dy;
        if (px < -hf.width / 2 || px > hf.width / 2 || pz < -hf.depth / 2 || pz > hf.depth / 2) break;
        const d = hf.baseHeightAt(px, pz) - py;
        if (d > depth) depth = d;
      }
      const t = Math.max(0, Math.min(1, (depth - DEPTH[0]) / (DEPTH[1] - DEPTH[0])));
      coarse[j * cx + i] = t * t * (3 - 2 * t);
    }
  }
  const { nx, nz, y } = hf;
  // the mainland grown by EDGE cells: no shade there (the paths' blue is read with the red's filtered edge)
  const near = new Uint8Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    if (!mainland[j * nx + i]) continue;
    for (let b = -EDGE; b <= EDGE; b++) for (let a = -EDGE; a <= EDGE; a++) {
      const ii = i + a, jj = j + b;
      if (ii >= 0 && jj >= 0 && ii < nx && jj < nz) near[jj * nx + ii] = 1;
    }
  }
  const data = new Uint8Array(nx * nz);
  for (let j = 0; j < nz; j++) {
    const fj = (j * (cz - 1)) / (nz - 1);
    const j0 = Math.min(cz - 2, Math.floor(fj)), tj = fj - j0;
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      if (near[k] || y[k] > BEACH_TOP) continue;
      const fi = (i * (cx - 1)) / (nx - 1);
      const i0 = Math.min(cx - 2, Math.floor(fi)), ti = fi - i0;
      const a = coarse[j0 * cx + i0] * (1 - ti) + coarse[j0 * cx + i0 + 1] * ti;
      const b = coarse[(j0 + 1) * cx + i0] * (1 - ti) + coarse[(j0 + 1) * cx + i0 + 1] * ti;
      data[k] = Math.round(255 * (a * (1 - tj) + b * tj));
    }
  }
  return { data, ms: performance.now() - t0 };
}

/** The shaded sand's albedo from the sand's, by the mask m (0..1, the mainland texture's blue off the mainland). */
export function shadeSand(ctx: IslandContext, g: GroundInputs, albedo: TslNode, foot: TslNode, floor: TslNode, mask: TslNode): TslNode {
  const m = mask.mul(float(1).sub(smoothstep(0, 0.3, floor))).mul(float(1).sub(smoothstep(BEACH_TOP - 2, BEACH_TOP, g.height)));
  if (ctx.query.get('sandshade') === 'debug') return mix(albedo, vec3(1, 0, 0), m);
  const keep = (wl: number): TslNode => float(1).sub(smoothstep(wl / 8, wl / 4, foot));
  const p = g.position.xz;
  const grain = mx_noise_float(p.mul(1 / 0.3)).mul(keep(0.3)).mul(0.6).add(mx_noise_float(p.mul(1 / 0.9).add(vec2(17.3, 4.1))).mul(keep(0.9)).mul(0.4));
  const wrackAt = smoothstep(WRACK_BELOW, WRACK_BELOW + 8, g.below).mul(smoothstep(0.35, 0.55, mx_noise_float(p.mul(1 / 1.3).add(vec2(3.7, 9.2))))).mul(smoothstep(0.1, 0.45, mx_noise_float(p.mul(1 / 0.35))).mul(keep(0.35)));
  const shaded = albedo.mul(vec3(WARM[0], WARM[1], WARM[2])).mul(grain.mul(GRAIN).add(1)).mul(float(1).sub(wrackAt.mul(WRACK)));
  return mix(albedo, shaded, m);
}
