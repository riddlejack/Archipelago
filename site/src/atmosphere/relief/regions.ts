// Generated relief data by region (T8). pipeline/terrain.py writes
// generated/<region>.json and generated/<region>.hillshade-<w>.webp; this module
// makes them importable and runs checkRelief() on every lookup, so a page that
// asks for a region without real data fails the build.
//
// For the story ledger (T6): reliefLedger('hallstatt') returns the ledger
// entries, including { id: 'climb-metres', label: 'Metres climbed', unit: 'm',
// source: 'dem' }. The same entries are in generated/hallstatt.json under
// "ledger" for anything outside the site (the pipeline can read that file).
import type { ImageMetadata } from 'astro';
import { checkRelief, type LedgerEntry, type ReliefData, type ReliefImage } from './relief';

const DATA = import.meta.glob<unknown>('./generated/*.json', { eager: true, import: 'default' });
const IMAGES = import.meta.glob<ImageMetadata>('./generated/*.webp', { eager: true, import: 'default' });
const PREFIX = './generated/';

export interface ReliefAsset extends ReliefImage {
  src: string;
}

export interface ReliefDetail {
  name: string;
  /** Where the detail sits, in the main hillshade's pixels. */
  window: { x: number; y: number; w: number; h: number };
  src: string;
  width: number;
  height: number;
}

export interface Relief {
  data: ReliefData;
  images: ReliefAsset[];
  /** Sharper crops of the relief (the ground around the line), when the pipeline made them. */
  details: ReliefDetail[];
}

export function reliefRegions(): string[] {
  return Object.keys(DATA)
    .map((k) => k.slice(PREFIX.length, -'.json'.length))
    .sort();
}

export function relief(region: string): Relief {
  const files = new Set(Object.keys(IMAGES).map((k) => k.slice(PREFIX.length)));
  const data = checkRelief(region, DATA[`${PREFIX}${region}.json`], files);
  const images = data.hillshade.images
    .map((im) => ({ ...im, src: IMAGES[`${PREFIX}${im.file}`].src }))
    .sort((a, b) => a.width - b.width);
  const raw = (data.hillshade as { details?: { name: string; window: ReliefDetail['window']; file: string; width: number; height: number }[] }).details ?? [];
  const details = raw
    .filter((d) => IMAGES[`${PREFIX}${d.file}`])
    .map((d) => ({ name: d.name, window: d.window, src: IMAGES[`${PREFIX}${d.file}`].src, width: d.width, height: d.height }));
  return { data, images, details };
}

export function reliefLedger(region: string): LedgerEntry[] {
  return relief(region).data.ledger;
}
