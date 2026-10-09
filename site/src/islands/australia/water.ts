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

// ?hold=<n>: the core's breaking memory (water.hold), off by default until the core finds why its full-bay swell test
// fails with it on (islands-core-3, October 9; at 2 Australia's nearshore white from his vantage goes 0.22 to 0.40, his
// cover 0.57)
const HOLD = typeof location !== 'undefined' ? Number(new URLSearchParams(location.search).get('hold') ?? 0) : 0;

export const water: WaterSpec = {
  level: -0.14,
  swell: { height: 1.78, period: 8.65, from: 217 },
  // the breaking gate for the measured lookout bed (1.5 to 8.5 m), as the core's wind-sea executor measured it against
  // Sentinel-2 and his cover (foam cover by 50 m band from the waterline 0.66 / 0.29 / 0.25 / 0.25 / 0.09)
  breaking: [0.12, 0.28],
  ...(HOLD > 0 ? { hold: HOLD } : {}),
  open: '+z',
  look: {
    // Round three (he found the water surprisingly shallow; he ruled the sea stays true):
    // the depth is the survey's, and the colour follows it. The surf zone's water carries sand and bubbles, so the
    // bed is gone by about 4 m (blue keeps 0.34 of the bed through a 2 m column seen from his lookout, 0.08 through
    // 5 m), where the clear-water default showed it through 5 m and the drawn ripples and the shallow tongues read
    // as a lagoon you could stand in; `deep` a little greener toward his offshore water (p20 to p50 of his cover's
    // water 65,132,167 to 91,149,182; ours from his vantage 69,130,165 to 93,142,177, was 73,131,163 to 97,143,177).
    absorption: [0.6, 0.3, 0.2],
    // the core's scattering term (October 9): the mid-bay patches' contrast 44.5 to 25.5 (the swell's own shading is
    // about 20); open water from his vantage 57,133,174 (his 61,134,174)
    scattering: 0.3,
    deep: 0x2a6a8a,
    wind: { speed: 2.96, from: 199 },
    ripple: { slope: 0.135, tiles: [23, 5.3] },
    foaming: { life: [9, 3], breaking: 3, impact: 2.5, swash: 0.9, drying: 45 },
    lace: { tiles: [32, 11, 3.6], warp: 0.7 },
    milk: 0x96b9ae,
  },
};
