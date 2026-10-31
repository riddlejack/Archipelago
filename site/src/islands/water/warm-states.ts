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
  "bd827932ef7f2bd3": {
    "island": "australia",
    "variant": "",
    "url": "_islands/australia/sea-bd827932ef7f2bd3.bin",
    "seconds": 90.008,
    "bytes": 1291113,
    "portable": "c4b30048163b40b1"
  },
  "1f38ba69cd8f6e61": {
    "island": "sand-to-sea",
    "variant": "",
    "url": "_islands/sand-to-sea/sea-1f38ba69cd8f6e61.bin",
    "seconds": 189.008,
    "bytes": 426092,
    "portable": "6be0b87e159c2c17"
  }
};
