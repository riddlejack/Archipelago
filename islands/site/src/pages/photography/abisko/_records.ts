// The four nights' magnetometer records, imported whole: for the server components (the sky bands'
// captions, the polar dial's trace). The night layer in the browser fetches the same files instead.
import mag20 from '../../../atmosphere/records/generated/abisko/magnetometer-2025-03-20.json';
import mag21 from '../../../atmosphere/records/generated/abisko/magnetometer-2025-03-21.json';
import mag22 from '../../../atmosphere/records/generated/abisko/magnetometer-2025-03-22.json';
import mag23 from '../../../atmosphere/records/generated/abisko/magnetometer-2025-03-23.json';
import type { MagRecord } from '../../../atmosphere/aurora/activity';
import { useRecords } from './_nights';

export const MAG: Record<string, MagRecord> = {
  '2025-03-20': mag20 as MagRecord,
  '2025-03-21': mag21 as MagRecord,
  '2025-03-22': mag22 as MagRecord,
  '2025-03-23': mag23 as MagRecord,
};
useRecords(MAG);
