// Australia's sea: the record for 17 March 2026, 2 pm, at the Twelve Apostles (Open-Meteo Marine): sea level
// -0.14 m; swell 1.78 m significant, 8.65 s, from 217 degrees. The slab's far edge faces bearing 40, so the swell
// comes in through the near edge (+z) travelling 3 degrees off straight in, toward the left.
import type { WaterSpec } from '../types';

export const water: WaterSpec = {
  level: -0.14,
  swell: { height: 1.78, period: 8.65, from: 217 },
  open: '+z',
};
