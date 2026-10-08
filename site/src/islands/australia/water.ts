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

export const water: WaterSpec = {
  level: -0.14,
  swell: { height: 1.78, period: 8.65, from: 217 },
  // the breaking gate for the measured lookout bed (1.5 to 8.5 m), as the core's wind-sea executor measured it against
  // Sentinel-2 and his cover (foam cover by 50 m band from the waterline 0.66 / 0.29 / 0.25 / 0.25 / 0.09)
  breaking: [0.12, 0.28],
  open: '+z',
  look: {
    absorption: [0.5, 0.16, 0.09],
    deep: 0x2f5b8a,
    wind: { speed: 2.96, from: 199 },
    ripple: { slope: 0.135, tiles: [23, 5.3] },
    foaming: { life: [9, 3], breaking: 3, impact: 2.5, swash: 0.9, drying: 45 },
    lace: { tiles: [32, 11, 3.6], warp: 0.7 },
    milk: 0x96b9ae,
  },
};
