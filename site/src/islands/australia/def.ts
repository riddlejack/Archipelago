// Australia: the Twelve Apostles coast from the Victorian Coastal DEM 2021 (State of Victoria, DEECA; CC BY 4.0),
// land and seabed measured in one survey (2007 land LiDAR, 2008-09 bathymetric LiDAR), baked at 0.5 m by
// pipeline/island_australia.py: the slumped cliffs and stacks sculpted back into walls, each stack's interpolated
// skirt cut back to a narrow ledge at mid-tide, the bed otherwise as measured with drawn ripples and gutters under
// 0.3 m (heights.json's `stand_ins` says what is measured and what is drawn). Under the sun of the room's cover
// photograph, 17 March 2026 at 03:21:33 UTC (2:21 pm in Victoria): azimuth 341.6, altitude 51.3.
//
// Step 2: the ground. Colours are read from the cover photograph (australia-20260317-003): the sunlit sand
// 245,209,178, sand in the cliff's shadow 80,75,82, the cliff's gold body 160,118,80 under a dark brown cap
// 75,60,52, the stacks 112,100,91, the heath 83,87,54 to 111,108,78 with brown ground 128,112,104. The tints
// below are albedos chosen so that the island comes out near those values under this sun, the drawn sky, the
// neutral tone curve and an exposure of 1.5 (measured at the lookout: sunlit sand 232,201,172, sand in the
// cliff's shadow 76,76,88).
//
// Where he stood (pipeline/australia_vantage/solve.json): GDA94 -38.664013, 143.104053, the eye 49.87 m AHD, 1.45 m
// over the survey's clifftop; on the lookout cut x 399.05, z -161.76 (arrival.ts).
//
// Two sets for Jack to choose between, by address:
//   ?set=a (default)  scanned: the rippled beach from the air, bedded strata on the walls, heath from the air
//   ?set=b            smoother: a smooth beach, pale worn rock with drawn beds only, a close leafy ground
import { DataTexture, LinearFilter, RedFormat, UnsignedByteType } from 'three/webgpu';
import { Fn, If, float, length, max, smoothstep, texture } from 'three/tsl';
import type { GroundInputs, GroundLayer, GroundSpec, IslandContext, IslandDef, TslNode } from '../types';
import metaLookout from './lookout/heights.json';
import binLookout from './lookout/heights.bin?url';
import metaNear from './near/heights.json';
import binNear from './near/heights.bin?url';
import { descent } from './arrival';
import { build as buildStacks } from './stacks';
import { build as buildRubble } from './rubble';
import { build as buildCliff } from './cliff';
import { build as buildHeath } from './heath';
import { build as buildGull } from './gull';
import { water } from './water';

/**
 * Which ground is the mainland: 255 where ground above 6 m is joined to the slab's far edge, 0 on the stacks
 * and the low ground. The heath grows on the mainland's top only; a stack's crown is bare rock.
 */
function mainlandTexture(ctx: IslandContext): DataTexture {
  const hf = ctx.heightfield!;
  const { nx, nz, y } = hf;
  const mask = new Uint8Array(nx * nz);
  const stack: number[] = [];
  for (let i = 0; i < nx; i++) if (y[i] > 6) { mask[i] = 255; stack.push(i); }
  while (stack.length) {
    const k = stack.pop()!;
    const i = k % nx;
    const j = (k - i) / nx;
    if (i > 0 && !mask[k - 1] && y[k - 1] > 6) { mask[k - 1] = 255; stack.push(k - 1); }
    if (i < nx - 1 && !mask[k + 1] && y[k + 1] > 6) { mask[k + 1] = 255; stack.push(k + 1); }
    if (j > 0 && !mask[k - nx] && y[k - nx] > 6) { mask[k - nx] = 255; stack.push(k - nx); }
    if (j < nz - 1 && !mask[k + nx] && y[k + nx] > 6) { mask[k + nx] = 255; stack.push(k + nx); }
  }
  const t = new DataTexture(mask, nx, nz, RedFormat, UnsignedByteType);
  t.name = 'australia mainland';
  t.minFilter = t.magFilter = LinearFilter;
  t.needsUpdate = true;
  ctx.onDispose(() => t.dispose());
  return t;
}

function surface(ctx: IslandContext): GroundSpec {
  const b = ctx.query.get('set') === 'b';
  const mainland = mainlandTexture(ctx);
  const onMainland = (g: GroundInputs): TslNode => texture(mainland, g.uv).r;

  const sand = {
    texture: b ? 'aerial_beach_02' : 'aerial_beach_01',
    arm: false,
    tile: b ? 20 : 30,
    coarse: 4.3,
    relief: b ? 0.7 : 0.4,
    roughness: 0.9,
  };
  const seabed: GroundLayer = {
    ...sand,
    name: 'seabed',
    tint: 0xbfa588,
    tone: 0.1,
    rind: { depth: 2.6, tint: 0xb39c7c },
  };
  const beach: GroundLayer = {
    ...sand,
    name: 'beach',
    tint: 0xd6b294,
    drift: 0xcfa686,
    tone: 0.07,
    height: [-0.5, 0.15],
    sparkle: 1,
    wet: { darken: 0.38, roughness: 0.3 },
    rind: { depth: 1.1, tint: 0xdcc3a2 },
  };
  const rock: GroundLayer = {
    name: 'limestone',
    texture: b ? 'worn_rock_natural_01' : 'cliff_side',
    tile: b ? 9 : 16,
    coarse: b ? 4.3 : 4.1,
    tint: b ? 0xc9ae8a : 0xc6aa84,
    tone: 0.1,
    contrast: b ? 0.7 : 0.42,
    relief: b ? 0.8 : 1,
    roughness: 1,
    projection: 'sides',
    bedrock: true,
    // steep ground anywhere, and every stack's crown: ground above 6 m that is not the mainland's
    mask: (g) =>
      max(
        smoothstep(0.36, 0.46, g.steep.add(g.noise(2.5).r.sub(0.5).mul(0.16))),
        smoothstep(5, 7, g.height).mul(float(1).sub(onMainland(g))),
      ),
    bedding: {
      thickness: b ? 2.6 : 3.4,
      lamination: b ? 0.42 : 0.55,
      warp: 2.2,
      relief: b ? 0.85 : 0.6,
      joints: b ? 5 : 7,
      tones: b ? [0xb4b4b4, 0xffffff] : [0xc4c4c4, 0xffffff],
      cap: { depth: 5, tint: 0x6e5a48 },
      foot: { height: 6, tint: 0x6b675a },
      stain: 0.32,
    },
    wet: { darken: 0.45, roughness: 0.35 },
  };
  // The ground under the heath's plants (heath.ts draws the plants): the clifftop's red-brown soil off the Hesse Clay
  // cap with leaf litter and patches of moss and lichen (a tenth of the cover, the EVC's benchmark), as it shows on
  // the cap's slope at the top right of his cover (157,138,116 lit) and on the tracks between the shrubs.
  const heath: GroundLayer = {
    name: 'heath',
    texture: b ? 'leafy_grass' : 'brown_mud_leaves_01',
    arm: false,
    tile: b ? 6 : 1.7,
    coarse: b ? 5 : 4.6,
    close: b ? 2 : 0.7,
    tint: b ? 0x4f5232 : 0x6c5a4a,
    drift: b ? 0x5c5440 : 0x58533e,
    hue: b ? 0.25 : 0.4,
    tone: 0.2,
    contrast: 0.8,
    roughness: 0.95,
    relief: 1,
    slope: [58, 44],
    height: [9, 13],
    edge: { wavelength: 2.5, metres: 1.5, degrees: 6 },
    mask: onMainland,
    rind: { depth: 0.9, tint: 0x45382e },
  };

  return {
    layers: [seabed, beach, rock, heath],
    // The sea's wetness memory (the manual, WATER): sand the swash has covered stays dark and glossy while the
    // memory lasts. Its edge is the memory's own, between the sea's cells, pushed about by two sizes of noise
    // where it is neither wet nor dry, so the top of the band is soft and uneven. Below -0.6 m the bed is the
    // seabed layer as step 3b measured it through the water, and is left alone.
    wetness: (g) => {
      const sea = ctx.water;
      if (!sea) return smoothstep(-0.6, -0.1, g.height).mul(float(1).sub(smoothstep(0.25, 1.0, g.height.add(g.noise(11).r.sub(0.5).mul(0.5)))));
      const xz: TslNode = g.position.xz;
      const n11: TslNode = g.noise(11).toVar();
      const n25: TslNode = g.noise(25).toVar();
      const ragged: TslNode = g.noise(2.5).r.sub(0.5).mul(0.3).add(n11.g.sub(0.5).mul(0.45)).toVar();
      const down: TslNode = g.normal.xz.div(max(length(g.normal.xz), 1e-3)).toVar();
      // damp sand: the beach stays dark for some metres above where the swash last reached (the water table
      // under a beach stands near the top of the swash). Read down the slope at three reaches that noise makes
      // uneven (the last only half dark), so the band's top is scalloped, fades, and is never a copy of the
      // swash's own line. Only ground near the sea's level is asked (the field is read by loads, in a branch).
      return Fn(() => {
        const out: TslNode = float(0).toVar();
        If(g.height.lessThan(4).and(g.height.greaterThan(-0.7)), () => {
          const here: TslNode = sea.foamAt(xz).y;
          const near: TslNode = sea.foamAt(xz.add(down.mul(n11.r.mul(4).add(2.5)))).y;
          const far: TslNode = sea.foamAt(xz.add(down.mul(n25.g.mul(7).add(6)))).y;
          const last: TslNode = sea.foamAt(xz.add(down.mul(n25.r.mul(6).add(10)))).y;
          const wet: TslNode = max(max(here, near.mul(0.92)), max(far.mul(0.8), last.mul(0.4))).toVar();
          const edge = wet.mul(float(1).sub(wet)).mul(4);
          out.assign(smoothstep(-0.6, -0.1, g.height).mul(smoothstep(0.1, 0.62, wet.add(ragged.mul(edge)))));
        });
        return out;
      })();
    },
    depthShade: 0.5,
  };
}

// Two cuts of the same coast, by address (the extent is Jack's to choose):
//   ?cut=lookout  (default) 850 x 400 m from where he stood (x 399, z -162, the clifftop behind him) past the thin
//                 stack: all five rocks of his frame, the beach under the lookout; the sea edge 3 to 8.5 m deep (median
//                 5 m), as measured. ?cut=coast is this cut too.
//   ?cut=near     520 x 380 m round the cover's four stacks (round one's extent) on the same measured ground; the
//                 sea edge 3 to 8 m deep.
const CUT: 'lookout' | 'near' =
  typeof location !== 'undefined' && new URLSearchParams(location.search).get('cut') === 'near' ? 'near' : 'lookout';
const NEAR = CUT === 'near';
// The lookout cut's opening view. The whole slab fitted to the window (1,295 m away) leaves the stacks and the
// surf at 0.65 of their size in the near cut's opening (the director's rule: the signature as large as there), so the
// orbit turns about the near cut's centre on the stacks (x -170, z 10 here) at the near cut's opening distance and
// angles (837 m, azimuth 24, elevation 25): the stacks and their surf exactly as large as on the near cut, the
// lookout's end of the slab running out of the window on the right until the hand zooms out (to 2,000 m, where the
// whole slab is in the window from every side).
const LOOKOUT_CAMERA: IslandDef['camera'] = { azimuth: 24, elevation: 25, distance: 837, target: [-170, 17, 10], maxDistance: 2000 };

const def: IslandDef = {
  id: 'australia',
  heights: NEAR ? { bin: binNear, meta: metaNear } : { bin: binLookout, meta: metaLookout },
  sun: { utc: '2026-03-17T03:21:33Z' },
  // The world (call 33): the sky his photographs see, by bearing (pipeline/island_sky.py: sea from 127 to 312, his
  // cover's far-sea blue and its cumulus drifting on the record's wind; heath through haze landward); the air of that
  // afternoon's coast: 25 km to the meteorological range (aerosol optical depth 0.03 at 14:00, very clean, but his
  // frames 002 and 004 carry a salt haze off the surf that pales the far headlands); the exposure matched on sunlit
  // sand in the cover (2200-wide rendition, 243,205,174 as shown).
  sky: { map: '/_islands/_sky/australia.png' },
  air: { visibility: 25000 },
  exposureCheck: { photo: 'australia-20260317-003', patch: [900, 1100, 400, 200] },
  // The neutral curve: his sand is bright and still peach, which ACES bleaches to beige (renderer.ts). Under the sky
  // dome the exposure check asks for 1.69 times more light on his sand at any exposure set here (asked of the core).
  light: { tone: 'neutral', exposure: 1.5, sky: { ground: 0xad947b, intensity: 1 } },
  // The measured bed's deepest is 8.5 m on the lookout cut and 8.2 m on the near one. Truth stays (the bed is the
  // survey's), but a face cut 9 m deep was a hairline at 850 m (director, 16:20): the base lies 30 m down, so the
  // sea-side faces read as a band of sea over the seabed's sand and the limestone beneath it, as a cross-section.
  slab: { baseDepth: 30 },
  camera: NEAR ? { azimuth: 24, elevation: 25, zoom: 0.88 } : LOOKOUT_CAMERA,
  surface,
  // square cells and a width that is a multiple of 16 (the checks' readback on WebGPU mishandles row padding at
  // other widths; to fix in water/solver.ts): the near cut 832 x 608 cells of 0.625 m, the lookout cut 1088 x 512 of
  // 0.78125 m (1.1 times the near cut's count)
  water: { ...water, grid: NEAR ? [832, 608] : [1088, 512] },
  // the stacks, then the round-two builders (stubs until each lands), in this order
  build: async (ctx) => {
    await buildStacks(ctx);
    await buildRubble(ctx);
    await buildCliff(ctx);
    await buildHeath(ctx);
    await buildGull(ctx);
  },
  // the door: his vantage for the cover photograph and the spray that closes over it (arrival.ts)
  descent: descent(CUT),
};

export default def;
