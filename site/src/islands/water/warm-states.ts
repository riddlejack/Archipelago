// The baked warm starts (warm.ts), by the fingerprint of the sea each was run on. Written by pipeline/water_warm.mjs:
// edit by running it again, not by hand. `url` is under the site's base; `seconds` the sea's clock at the bake.
export interface WarmEntry {
  island: string;
  /** what the bake's address added to the island's page (a cut or layout), '' for the default */
  variant: string;
  url: string;
  seconds: number;
  bytes: number;
}
export const WARM_STATES: Record<string, WarmEntry> = {
  "bd827932ef7f2bd3": {
    "island": "australia",
    "variant": "",
    "url": "_islands/australia/sea-bd827932ef7f2bd3.bin",
    "seconds": 90.008,
    "bytes": 1291113
  },
  "d44f56db9a12eea7": {
    "island": "sand-to-sea",
    "variant": "",
    "url": "_islands/sand-to-sea/sea-d44f56db9a12eea7.bin",
    "seconds": 189.008,
    "bytes": 422884
  },
  "5baa196689d9809e": {
    "island": "sand-to-sea",
    "variant": "extent=cb&plants=kit",
    "url": "_islands/sand-to-sea/sea-5baa196689d9809e.bin",
    "seconds": 189,
    "bytes": 423145
  }
};
