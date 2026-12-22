// Australia's sea: the record for 17 March 2026, 2 pm, at the Twelve Apostles (Open-Meteo Marine): sea level
// -0.14 m; swell 1.78 m significant, 8.65 s, from 217 degrees. The slab's far edge faces bearing 40, so the swell
// comes in through the near edge (+z) travelling 3 degrees off straight in, toward the left.
//
// The look is read from the cover photograph (australia-20260317-003, sRGB as shown, foam left out): the open
// water offshore 47,118,156 to 68,133,170; the middle of the bay 88,145,178; the shallows between the bores
// 140,177,197; sand under the swash's last centimetres 196,163,154 against 246,209,178 dry in the sun.
// The absorption is set so that the island's sand shows through as those colours at about one, three and six
// metres; `deep` is what is left when it no longer shows. The wind is the record's: 2.96 m/s from 199 degrees,
// whose ripples have a mean square slope of 0.003 + 0.00512 * 2.96 = 0.018 (Cox and Munk), an rms of 0.135.
//
// The foam (step 3c) is read from the same photograph: behind each broken wave a sheet that has thinned to lace
// and streaks by the time the next arrives 8.65 s later; on the measured bed the surf zone is a continuous white band 100 to 200 m wide (Sentinel-2, his cover), so foam in the surf lasts 9 s, longer than one period, and the band holds between sets; pale milky water where
// it has just gone (150,185,174 as an albedo: a grey-green, where the clear shallows are blue), and sand that
// stays dark for most of a minute above the swash (def.ts `wetness` carries it some metres further up as damp).
import type { WaterSpec } from '../types';

// The core's breaking memory (water.hold, seconds): on at its measure of 2 (islands-australia-4, October 9), since his
// cover is white across the nearshore and without it the broken waves go back to smooth swell over the terrace. The
// engine leaves it off by default because its reference full-bay swell test fails with it on (cause open, islands-core-3);
// on this bed from his vantage at 60 s the white share of the nearshore water goes 0.23 to 0.43 (his cover 0.48, the
// same measure), and no parked white shows from the opening orbit. ?hold=0 compares.
const HOLD = typeof location !== 'undefined' ? Number(new URLSearchParams(location.search).get('hold') ?? 2) : 2;

// The surf's foam read through a warp (water/foam.ts WARP; round five, his review 5's start view: the foam lay in
// rectangular blocks, its edges ruled along the crests and along the swell's travel). The cause: the breaking stretches
// end at the same places wave after wave and the white water rides straight in with the swell, so each stretch's ends
// sweep ruled lines; read through a warp of 6 m (rms) in waves 12 to 50 m long, the fronts and the trails' sides curve.
// Top-down at 120 s (water.run; australia-log.md, October 9, round five), the share of the white's outline on straight
// runs of 10 m or more along x or z went 0.176 to 0.098 (the same outline turned 20 to 45 degrees: 0.11 to 0.08); the
// breaking memory off moved it to 0.168, the lace off to 0.213, the roller off to 0.181. The warp alone took the white
// by 50 m band from 0.55 / 0.32 / 0.23 / 0.02 / 0 to 0.52 / 0.25 / 0.22 / 0.02 / 0; the dissipation's foam at 4 (the
// engine's 3) puts them at 0.54 / 0.29 / 0.23 / 0.02 / 0 against his 0.66 / 0.29 / 0.25 / 0.25 / 0.09.
// ?warp=metres,size in the lab; ?warp=0 is the sea as it was (no warp, the dissipation at 3).
const WARP_Q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('warp') : null;
// The shallow water's colour (round six, W4, after his review 6 found the water's clarity still wrong),
// fitted to his photograph australia-20260317-017 (sand to open water: wet sand 205,185,166, then 180,183,172,
// 154,180,168, 124,179,172, 110,172,168, 88,155,166): there the red goes first while the green and blue keep the
// sand's, so the sand turns to turquoise before it goes blue. A beam of [0.9, 0.6, 0.5] a metre greyed the sand
// toward the deep (147,144,143 at 30 cm from above) and never passed through turquoise; this one, [1.5, 0.33, 0.29],
// keeps the green and blue's bed gone by about 4 m as round three ruled (green 0.023, blue 0.039 of it through 4 m
// seen from his lookout) and takes the red out by a metre (out-light/tools/fit.py: the photograph's sequence against
// our bed and column, rms 24.3 levels with the old beam, 20.1 with this). ?light=old (and ?shore=old) is the old.
const Q_LIGHT = typeof location !== 'undefined' ? new URLSearchParams(location.search) : null;
const LIGHT_OLD = Q_LIGHT !== null && (Q_LIGHT.get('light') === 'old' || Q_LIGHT.get('shore') === 'old');

const WARP: number[] = WARP_Q ? WARP_Q.split(',').map(Number).concat([25]).slice(0, 2) : [6, 25];

// The water's surface for less (round ten, `auwater`). The default since round two (October 23, 2026: about 5 ms a
// frame less at the start view, the foam a little softer) is `half`: the wind sea's tiles read only where a pixel keeps
// some of them (water/windsea.ts, the same picture), and the light's draw at half the scene's pixels along each side
// (water/surface.ts, HALF; the veil, the land's edges and MSAA stay at full resolution). ?auwater=full: the whole draw
// as before; ?auwater=lean the lean reads alone; ?auwater=<0.25 to 1> the draw at that share; ?auwater=halfonly the
// half draw without the lean reads; ?auwater=ab both ways in one page, for timing them by turns (surface.ts AB).
const ASKED = Q_LIGHT?.get('auwater') ?? null;
const HALF_Q = ASKED === 'full' ? null : (ASKED ?? 'half');
const HALF = HALF_Q === 'half' || HALF_Q === 'halfonly' || HALF_Q === 'ab' ? 0.5 : HALF_Q !== null && Number(HALF_Q) >= 0.25 && Number(HALF_Q) < 1 ? Number(HALF_Q) : 0;
const LEAN = HALF_Q !== null && HALF_Q !== 'halfonly' && (HALF_Q === 'lean' || HALF > 0);

export const water: WaterSpec = {
  level: -0.14,
  swell: { height: 1.78, period: 8.65, from: 217 },
  // the breaking gate: the engine's own [0.25, 0.45] since his review 5, which found the far-out caps too bright and the near-shore ones right. White share of the sea by 50 m band from the waterline, top-down at
  // 120 s (?tier=0; australia-log.md, October 9, round five): round three's [0.12, 0.28] 0.62 / 0.50 / 0.52 / 0.31 /
  // 0.01, [0.18, 0.36] 0.57 / 0.39 / 0.36 / 0.07 / 0, this 0.50 / 0.32 / 0.27 / 0.04 / 0, against Sentinel-2 and his
  // cover 0.66 / 0.29 / 0.25 / 0.25 / 0.09: the bands from 50 to 150 m now his, the outer ones under his
  breaking: [0.25, 0.45],
  ...(HOLD > 0 ? { hold: HOLD } : {}),
  open: '+z',
  look: {
    // Round three (he found the water surprisingly shallow; he ruled the sea stays true):
    // the depth is the survey's, and the colour follows it. The surf zone's water carries sand and bubbles, so the
    // bed is gone by about 4 m (blue keeps 0.34 of the bed through a 2 m column seen from his lookout, 0.08 through
    // 5 m), where the clear-water default showed it through 5 m and the drawn ripples and the shallow tongues read
    // as a lagoon you could stand in; `deep` a little greener toward his offshore water (p20 to p50 of his cover's
    // water 65,132,167 to 91,149,182; ours from his vantage 69,130,165 to 93,142,177, was 73,131,163 to 97,143,177).
    absorption: LIGHT_OLD ? [0.6, 0.3, 0.2] : [1.25, 0.08, 0.04],
    // the core's scattering term (October 9): the mid-bay patches' contrast 44.5 to 25.5 (the swell's own shading is
    // about 20); open water from his vantage 57,133,174 (his 61,134,174)
    scattering: LIGHT_OLD ? 0.3 : 0.25,
    deep: 0x2a6a8a,
    wind: { speed: 2.96, from: 199 },
    ripple: { slope: 0.135, tiles: [23, 5.3] },
    foaming: {
      life: [9, 3],
      breaking: 3,
      impact: 2.5,
      swash: 0.9,
      drying: 45,
      ...(WARP[0] > 0 ? { warp: { metres: WARP[0], size: WARP[1] }, dissipation: 4 } : {}),
    },
    lace: { tiles: [32, 11, 3.6], warp: 0.7 },
    milk: 0x96b9ae,
    // the foam's own colour against his cover's surf from his vantage (bright water pixels of the nearshore, sRGB):
    // ours at the default 0xeef1ee read p50 195,213,233 and p90 203,218,236, bluer and duller than his 204,215,223 and
    // 228,235,240 (the sky's light on white); a warm white takes the blue cast off
    foam: 0xfff6ea,
    ...(HALF > 0 ? { half: HALF } : {}),
    ...(LEAN ? { lean: true } : {}),
  },
};
