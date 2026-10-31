// The Wyoming ground's terrain made off the page's thread (r10-wymount, October 16, 2026): sheets.ts Terrain's coarse
// and fine cells and its derive (slopes, the cast shadow for the sun, openness, the late snow), the same code to the
// bit, in three workers side by side (bend.ts deriveTerrain): `cells` (Terrain's coarse and fine), `range` (derive's
// range-h part) and `rest` (its slab-h and near-h part). On the page they were one step of 0.58 to 0.63 s
// (headless, 2000x1200 at 2) that held the page's thread (a scroll on the Wyoming room waited it out).
import { Terrain, castShadow, openness, slopes, type HeightSheet, type Sheets } from './sheets';
import { hollows, lateSnow } from './snow';

type Job =
  | { job: 'cells'; sheets: Pick<Sheets, 'range' | 'slab' | 'near'> }
  | { job: 'range'; range: HeightSheet; snow: Uint8Array; sun: [number, number, number] }
  | { job: 'rest'; slab: HeightSheet; near: HeightSheet; sun: [number, number, number] };

self.onmessage = (e: MessageEvent<Job>) => {
  const m = e.data;
  try {
    let out: Record<string, unknown>;
    if (m.job === 'cells') {
      const t = new Terrain(m.sheets as Sheets);
      out = { coarse: t.coarse, fine: t.fine };
    } else if (m.job === 'range') {
      // as Terrain.derive does it, in its order
      const rangeSlope = slopes(m.range);
      const hol = hollows(m.range);
      const snow = lateSnow(m.range, rangeSlope, m.snow, hol);
      out = { rangeSlope, rangeShadow: castShadow(m.range, m.sun), rangeOpen: openness(m.range, hol.c3), rangeIce: snow.ice, rangeLate: snow.late };
    } else {
      out = {
        nearSlope: slopes(m.near),
        nearShadow: castShadow(m.near, m.sun),
        nearOpen: openness(m.near),
        slabSlope: slopes(m.slab),
        slabShadow: castShadow(m.slab, m.sun),
        slabOpen: openness(m.slab),
      };
    }
    const buffers = new Set<ArrayBuffer>();
    const walk = (v: unknown): void => {
      if (ArrayBuffer.isView(v)) buffers.add(v.buffer as ArrayBuffer);
      else if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === 'object') Object.values(v).forEach(walk);
    };
    walk(out);
    (self as unknown as Worker).postMessage({ out }, [...buffers]);
  } catch (err) {
    (self as unknown as Worker).postMessage({ error: String(err) });
  }
};
