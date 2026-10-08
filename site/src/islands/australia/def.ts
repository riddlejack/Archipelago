// Australia: 900 x 600 m of the Twelve Apostles coast (Geoscience Australia's 5 m LiDAR DEM, CC BY 4.0; the
// seabed is drawn and heights.json says so), under the sun of the room's cover photograph, 17 March 2026 at
// 03:21:33 UTC (2:21 pm in Victoria): azimuth 341.6, altitude 51.3. Step 1: the slab in clay, dry.
import type { IslandDef } from '../types';
import meta from './heights.json';
import bin from './heights.bin?url';

const def: IslandDef = {
  id: 'australia',
  heights: { bin, meta },
  sun: { utc: '2026-03-17T03:21:33Z' },
};

export default def;
