// Where the birch wood stands on a grown cut (shore-wood.ts draws it). Mountain birch as it grows along Tornetrask's
// shore at Abisko: stools of several crooked stems, gathered in thickets with open snow between, lower toward the
// water, and a broken fringe of bare shrubs at the waterline. Where: OSM's wood (data/wood.json: relation 9617583,
// genus Betula, and the islet's wood way 41083035) on the DEM's land (the terrain's shore distance, as the 66 m cut
// keeps the DEM's line), outside the inset, where today's stand (tree-stand.ts) stands as it is. OSM's ring follows
// OSM's own shoreline, which lies a median 7 m off the DEM's, so the strip of DEM land between the two is the wood's
// edge and not a clearing. Nothing new stands in the cover's frame (the photograph's camera, tree-trace.ts): its
// line-up is his. Seeded: the same wood every time. Pure: no three, no DOM.
import { PHOTO, ray } from './tree-trace';

export interface WoodMaskDoc { cell: number; x0: number; z0: number; nx: number; nz: number; runs: number[][] }

/** What placement reads of a grown cut (terrain.ts's Terrain and its outer). */
export interface WoodLand {
  size: number;
  /** the 60 m cut's centre on this slab (wood.json's frame + origin = the slab's) */
  origin: { x: number; z: number };
  vantage: { x: number; z: number };
  /** where land can be (the band's rects, slab frame) */
  rects: { x0: number; z0: number; x1: number; z1: number }[];
  heightAt(x: number, z: number): number;
  shoreAt(x: number, z: number): number;
  insideInset(x: number, z: number): boolean;
}

export interface WoodKind { H: number; shrub: boolean }
export interface WoodPlant { x: number; y: number; z: number; yaw: number; scale: number; kind: number }

/** a stool's foot keeps this far (m) from the inset's edge: today's stand gathers on the inside of it */
const INSET_MARGIN = 2.2;
/** shore distance (m) under which the waterline's shrubs stand, and over which the trees do */
const FRINGE: [number, number] = [-0.6, 2.6];
const TREES_FROM = 1.6;
/** the cover's frame, widened by this many degrees each side, kept clear out to this far (m) */
const COVER_PAD = 6;
const COVER_REACH = 140;

/** a hash of two integers and a seed, 0..1 */
const hash = (i: number, j: number, s: number): number => {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(s, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/** smooth value noise, 0..1, features about `scale` metres */
const noise = (x: number, z: number, scale: number, s: number): number => {
  const fx = x / scale, fz = z / scale;
  const i = Math.floor(fx), j = Math.floor(fz);
  const u = fx - i, v = fz - j;
  const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
  const a = hash(i, j, s), b = hash(i + 1, j, s), c = hash(i, j + 1, s), d = hash(i + 1, j + 1, s);
  return (a * (1 - su) + b * su) * (1 - sv) + (c * (1 - su) + d * su) * sv;
};
const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** The mask as a lookup in the slab's frame. */
export function woodMask(doc: WoodMaskDoc, origin: { x: number; z: number }): (x: number, z: number) => boolean {
  const m = new Uint8Array(doc.nx * doc.nz);
  doc.runs.forEach((r, j) => { for (let k = 0; k < r.length; k += 2) m.fill(1, j * doc.nx + r[k], j * doc.nx + r[k] + r[k + 1]); });
  return (x, z) => {
    const i = Math.round((x - origin.x - doc.x0) / doc.cell), j = Math.round((z - origin.z - doc.z0) / doc.cell);
    return i >= 0 && j >= 0 && i < doc.nx && j < doc.nz && m[j * doc.nx + i] === 1;
  };
}

/**
 * The cover's frame on the ground: from his eye (PHOTO's, in the pine's frame), the bearings its left and right edges
 * look along (the photograph's principal point is left of its middle), as a test of a slab point.
 */
function coverFrame(land: WoodLand): (x: number, z: number) => boolean {
  const ex = land.vantage.x + PHOTO.eye[0], ez = land.vantage.z + PHOTO.eye[2];
  // (the bearing of a pixel column's ray, 0 along -z, positive toward +x)
  const bearing = (px: number) => { const d = ray(px, PHOTO.size[1] * 0.75).dir; return Math.atan2(d[0], -d[2]); };
  const pad = (COVER_PAD * Math.PI) / 180;
  const left = bearing(0) - pad, right = bearing(PHOTO.size[0]) + pad;
  return (x, z) => {
    const dx = x - ex, dz = z - ez;
    if (dx * dx + dz * dz > COVER_REACH * COVER_REACH) return false;
    const b = Math.atan2(dx, -dz);
    return b > left && b < right;
  };
}

/**
 * The wood: every stool and shrub, its kind (an index into `kinds`, grown by shore-wood.ts), turn and scale.
 * `thin` 1 is all of it; less leaves out that share of the stools (a weaker device), evenly.
 */
export function placeWood(land: WoodLand, mask: (x: number, z: number) => boolean, kinds: WoodKind[], thin = 1): WoodPlant[] {
  const half = land.size / 2;
  const inCover = coverFrame(land);
  const trees = kinds.map((k, i) => ({ ...k, i })).filter((k) => !k.shrub).sort((a, b) => a.H - b.H);
  const shrubs = kinds.map((k, i) => ({ ...k, i })).filter((k) => k.shrub).sort((a, b) => a.H - b.H);
  const out: WoodPlant[] = [];
  // a grid of buckets for the spacing test
  const B = 4;
  const grid = new Map<number, WoodPlant[]>();
  const key = (i: number, j: number) => (i + 4096) * 8192 + (j + 4096);
  const near = (x: number, z: number, H: number): boolean => {
    const i = Math.floor(x / B), j = Math.floor(z / B);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      for (const p of grid.get(key(i + a, j + b)) ?? []) {
        const h = kinds[p.kind].H * p.scale;
        if (Math.hypot(p.x - x, p.z - z) < (h + H) * 0.24) return true;
      }
    }
    return false;
  };
  const add = (x: number, z: number, H: number, kind: { H: number; i: number }, r: number) => {
    const scale = Math.min(1.22, Math.max(0.8, H / kind.H));
    const p: WoodPlant = { x, y: land.heightAt(x, z), z, yaw: r * Math.PI * 2, scale, kind: kind.i };
    out.push(p);
    const k = key(Math.floor(x / B), Math.floor(z / B));
    const list = grid.get(k);
    if (list) list.push(p); else grid.set(k, [p]);
  };
  const pick = <T extends { H: number }>(list: T[], H: number, r: number): T => {
    // the kind nearest the height, or the next one up or down half the time (so neighbours of a height differ)
    let best = 0;
    for (let k = 1; k < list.length; k++) if (Math.abs(list[k].H - H) < Math.abs(list[best].H - H)) best = k;
    const step = r < 0.25 ? -1 : r > 0.75 ? 1 : 0;
    return list[Math.min(list.length - 1, Math.max(0, best + step))];
  };

  /** can a plant reach here: on the slab with its crown, out of the inset and the cover's frame, in the wood */
  const ok = (x: number, z: number, reach: number, sd: number): boolean => {
    if (Math.abs(x) > half - reach || Math.abs(z) > half - reach) return false;
    if (land.insideInset(x, z) || land.insideInset(x - INSET_MARGIN, z) || land.insideInset(x + INSET_MARGIN, z) || land.insideInset(x, z - INSET_MARGIN) || land.insideInset(x, z + INSET_MARGIN)) return false;
    if (inCover(x, z)) return false;
    // in OSM's wood, or on the DEM's land between OSM's shoreline and the DEM's
    return mask(x, z) || sd < 22;
  };

  const CELL = 1.25;
  for (const [ri, rect] of land.rects.entries()) {
    const ni = Math.ceil((rect.x1 - rect.x0) / CELL), nj = Math.ceil((rect.z1 - rect.z0) / CELL);
    for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) {
      const s = 7 + ri * 131;
      const gi = Math.round(rect.x0 / CELL) + i, gj = Math.round(rect.z0 / CELL) + j;
      const x = rect.x0 + (i + hash(gi, gj, s)) * CELL, z = rect.z0 + (j + hash(gi, gj, s + 1)) * CELL;
      const sd = land.shoreAt(x, z);
      if (sd < FRINGE[0]) continue;
      if (hash(gi, gj, s + 9) > thin) continue;
      const r = hash(gi, gj, s + 2), r2 = hash(gi, gj, s + 3);
      // thickets and glades (about 18 m), broken up at about 6 m
      const thicket = smooth(0.38, 0.62, 0.66 * noise(x, z, 18, 11) + 0.34 * noise(x, z, 6, 12));
      // the wood's edge toward the water wanders: here it reaches the shore, there it stands back
      const edge = TREES_FROM + 7 * noise(x, z, 11, 13) ** 2;
      if (sd >= edge) {
        // taller inland: low birch along the shore, the wood's full height some 30 m in
        const inland = smooth(edge, 30, sd);
        const H = (2.3 + 3.4 * inland) * (0.68 + 0.6 * r2 * r2) * (0.8 + 0.3 * thicket);
        const want = (0.02 + 0.26 * thicket) * (0.55 + 0.45 * smooth(edge, edge + 6, sd));
        if (r > want * CELL * CELL) continue;
        if (H < 1.5) {
          const k = pick(shrubs, H, r2);
          if (!ok(x, z, 0.6, sd) || near(x, z, H)) continue;
          add(x, z, H, k, hash(gi, gj, s + 4));
          continue;
        }
        const k = pick(trees, H, hash(gi, gj, s + 5));
        if (!ok(x, z, H * 0.45, sd) || near(x, z, H)) continue;
        add(x, z, H, k, hash(gi, gj, s + 4));
      } else if (sd <= Math.min(edge, FRINGE[1])) {
        // the waterline's shrubs: in runs along the shore (about 9 m), a few standing out on the ice
        const run = smooth(0.42, 0.62, noise(x, z, 9, 21));
        const want = 0.3 * run * (sd < 0 ? 0.4 : 1);
        if (r > want * CELL * CELL) continue;
        const H = 0.7 + 0.8 * r2 * (0.6 + 0.4 * smooth(-0.6, 2.6, sd));
        const k = pick(shrubs, H, hash(gi, gj, s + 5));
        if (!ok(x, z, 0.6, sd) || near(x, z, H)) continue;
        add(x, z, H, k, hash(gi, gj, s + 4));
      }
    }
  }
  return out;
}
