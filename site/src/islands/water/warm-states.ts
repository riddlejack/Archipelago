// The baked warm starts (warm.ts), by the fingerprint of the sea each was run on. Written by pipeline/water_warm.mjs:
// edit by running it again, not by hand. `url` is under the site's base; `seconds` the sea's clock at the bake.
export interface WarmEntry {
  island: string;
  /** what the bake's address added to the island's page (a cut or layout), '' for the default */
  variant: string;
  url: string;
  seconds: number;
  bytes: number;
  /** the sea's portable fingerprint (warm.ts, fingerprintOf), so a browser whose Math differs in the last bits finds
   *  the bake too: the key is Chrome's exact one */
  portable?: string;
}
export const WARM_STATES: Record<string, WarmEntry> = {
  "4bfdea46e5081ee1": {
    "island": "australia",
    "variant": "",
    "url": "_islands/australia/sea-4bfdea46e5081ee1.bin",
    "seconds": 74.008,
    "bytes": 1367552,
    "portable": "b5de4074142c58e5"
  },
  "31baf066ebe1cf40": {
    "island": "australia",
    "variant": "wallshape=1",
    "url": "_islands/australia/sea-31baf066ebe1cf40.bin",
    "seconds": 74.008,
    "bytes": 1367552,
    "portable": "00673f98201034b1"
  },
  "1f38ba69cd8f6e61": {
    "island": "sand-to-sea",
    "variant": "",
    "url": "_islands/sand-to-sea/sea-1f38ba69cd8f6e61.bin",
    "seconds": 189.008,
    "bytes": 426092,
    "portable": "6be0b87e159c2c17"
  },
  "e1dd034db83b0fdc": {
    "island": "sand-to-sea",
    "variant": "sea2=ab",
    "url": "_islands/sand-to-sea/sea-e1dd034db83b0fdc.bin",
    "seconds": 189.017,
    "bytes": 952882,
    "portable": "07fe96f83ec4cded"
  },
  "8b054b556d820837": {
    "island": "sand-to-sea",
    "variant": "sea2=b",
    "url": "_islands/sand-to-sea/sea-8b054b556d820837.bin",
    "seconds": 189.017,
    "bytes": 424965,
    "portable": "807ce7fcfd8f1165"
  }
};
