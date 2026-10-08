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
import type { WaterSpec } from '../types';

export const water: WaterSpec = {
  level: -0.14,
  swell: { height: 1.78, period: 8.65, from: 217 },
  open: '+z',
  look: {
    absorption: [0.5, 0.16, 0.09],
    deep: 0x2f5b8a,
    wind: { speed: 2.96, from: 199 },
    ripple: { slope: 0.135, tiles: [23, 5.3] },
  },
};
