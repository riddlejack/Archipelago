// The country beyond the near ring, as far as plants need to know it: coarser survey and coarser maps, but the same questions
// with the same answers, so that a visitor who leaves the middle of a world finds brush and heather standing there too.
import type { Source, WorldDoc } from './load';
import { BED, SAND, salted, type PlantGround } from './plant-ground';
import { SIDEWALK, type Terrain } from './terrain';

/** What sowing asks of the ground. */
export type Soil = Pick<PlantGround, 'classAt' | 'height' | 'slope' | 'mark' | 'built' | 'nearWater' | 'runs' | 'green' | 'shade' | 'feed' | 'beach' | 'salted' | 'blown' | 'wind'>;

/** The side of the picture from above that is kept to ask colours of, dots. */
const SIDE = 2048;
/** metres: how far round a spot water is looked for, and the side of the blocks of the coarse map that is asked first */
const ROUND = 23, BLOCK = 16;
/** photocopy/surface.py's */
const TAR = 3, PAVED = 4;

interface Sheet { x0: number; z0: number; wide: number; classes: Uint8Array; n: number; seen: Uint8Array | null; usual: Float32Array; wet?: Uint8Array }

export class Afield implements Soil {
  readonly wind = null;
  private readonly sheets: Sheet[];
  private readonly surf: number;
  private readonly sea: { level: number; swell: number } | null;
  private readonly coming: Promise<void>[] = [];
  /** the pictures from above are here: until then nobody knows where it is green */
  ready = false;

  constructor(private readonly terrain: Terrain, private readonly doc: WorldDoc) {
    // the ring round the near one, and the one round that; the last is only ever looked at
    this.sheets = terrain.rings.slice(1, 3).map((r) => ({ x0: r.ring.cx - r.ring.half, z0: r.ring.cz - r.ring.half, wide: r.ring.half * 2, classes: r.classTex.image.data as Uint8Array, n: r.ring.classes.n, seen: null, usual: new Float32Array(16).fill(1) }));
    const sea = (doc.water as { sea?: { level: number; swell: number } } | null)?.sea;
    this.sea = sea ?? null;
    this.surf = sea ? sea.level + 2.2 + sea.swell * 0.9 : doc.ocean ? doc.ocean.level + 3 : -1e9;
  }

  /** Fetch the pictures from above, the first time that anybody comes near. The outer one only for who goes there. */
  open(src: Source, x: number, z: number): Promise<void> {
    const [a, b] = this.sheets, far = b && Math.max(Math.abs(x - a.x0 - a.wide / 2), Math.abs(z - a.z0 - a.wide / 2)) > a.wide / 2 - 1500;
    this.coming[0] ??= this.fetch(src, 0).then(() => { this.ready = true; });
    if (far) this.coming[1] ??= this.fetch(src, 1);
    return Promise.all(this.coming).then(() => undefined);
  }

  private async fetch(src: Source, i: number): Promise<void> {
    const s = this.sheets[i];
    if (!s) return;
    const g = new OffscreenCanvas(SIDE, SIDE).getContext('2d', { willReadFrequently: true })!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(await src.bitmap(this.doc.rings[i + 1].colour), 0, 0, SIDE, SIDE);
    const px = new Uint8Array(g.getImageData(0, 0, SIDE, SIDE).data.buffer), sum = new Float64Array(16), many = new Uint32Array(16), k = s.n / SIDE;
    for (let b = 2; b < SIDE; b += 5) for (let a = 2; a < SIDE; a += 5) { const c = s.classes[Math.floor((b + 0.5) * k) * s.n + Math.floor((a + 0.5) * k)] & 15; sum[c] += light(px, (b * SIDE + a) * 4); many[c]++; }
    for (let c = 0; c < 16; c++) s.usual[c] = many[c] ? sum[c] / many[c] : 1;
    s.seen = px;
  }

  private on(x: number, z: number): Sheet | null {
    for (let i = 0; i < this.sheets.length; i++) { const s = this.sheets[i]; if (x >= s.x0 && z >= s.z0 && x < s.x0 + s.wide && z < s.z0 + s.wide) return s; }
    return null;
  }
  holds(x: number, z: number): boolean { return this.on(x, z) !== null; }
  classAt(x: number, z: number): number {
    const s = this.on(x, z), edge = s === this.sheets[0] ? this.terrain.rings[1].streets?.from(x, z) ?? 1e3 : 1e3;
    if (edge < SIDEWALK) return edge < 0 ? TAR : PAVED; // (a street narrower than the map's squares)
    return s ? s.classes[Math.floor(((z - s.z0) / s.wide) * s.n) * s.n + Math.floor(((x - s.x0) / s.wide) * s.n)] : -1;
  }
  height(x: number, z: number): number { return this.terrain.height(x, z); }
  /** Over a few metres, for the survey is no finer. */
  slope(x: number, z: number): number { return Math.hypot(this.height(x + 2, z) - this.height(x - 2, z), this.height(x, z + 2) - this.height(x, z - 2)) / 4; }
  mark(): number { return 0; }
  built(): boolean { return false; }
  /** Surely no water within 22 m: a look at a coarse map, in place of the nineteen at the fine one that nearly every spot of a town would take. */
  private dry(x: number, z: number): boolean {
    const s = this.on(x, z);
    if (!s || x < s.x0 + ROUND || z < s.z0 + ROUND || x >= s.x0 + s.wide - ROUND || z >= s.z0 + s.wide - ROUND) return false; // (part of the way round lies on another sheet)
    const N = Math.floor(s.wide / BLOCK);
    if (!s.wet) {
      const W = (s.wet = new Uint8Array(N * N)), of = (v: number) => Math.min(N - 1, Math.max(0, Math.floor(v)));
      for (let j = 0; j < s.n; j++) for (let i = 0; i < s.n; i++) if (s.classes[j * s.n + i] === BED) {
        // every block that has a spot within reach of this cell
        const k = N / s.n, far = (ROUND / s.wide) * N;
        for (let b = of(j * k - far); b <= of((j + 1) * k + far); b++) for (let a = of(i * k - far); a <= of((i + 1) * k + far); a++) W[b * N + a] = 1;
      }
    }
    return !s.wet[Math.min(N - 1, Math.floor(((z - s.z0) / s.wide) * N)) * N + Math.min(N - 1, Math.floor(((x - s.x0) / s.wide) * N))];
  }
  /** Metres from water, in steps; far from any, a million. */
  nearWater(x: number, z: number): number {
    if (this.dry(x, z)) return 1e6;
    if (this.classAt(x, z) === BED) return -2;
    for (const r of [5, 11, 22]) for (let a = 0; a < 6; a++) if (this.classAt(x + Math.cos(a * 1.0472 + r) * r, z + Math.sin(a * 1.0472 + r) * r) === BED) return r * 0.7;
    return 1e6;
  }
  runs(): number { return 0; }
  feed(): number { return 0; }
  blown(): number { return 0; }
  salted(x: number, z: number): boolean { return salted((u, v) => this.height(u, v), this.classAt(x, z), this.sea, x, z); }
  beach(x: number, z: number): boolean { return this.classAt(x, z) === SAND && this.height(x, z) < this.surf; }

  private dot(x: number, z: number): [Sheet, number] | null {
    const s = this.on(x, z);
    return s?.seen ? [s, (Math.floor(((z - s.z0) / s.wide) * SIDE) * SIDE + Math.floor(((x - s.x0) / s.wide) * SIDE)) * 4] : null;
  }
  /** The colour the ground was seen to have, sRGB, evened out between one dot and the next. */
  hue(x: number, z: number, out: Uint8Array, k: number): void {
    const s = this.on(x, z), p = s?.seen;
    if (!p) return;
    const u = ((x - s.x0) / s.wide) * SIDE - 0.5, v = ((z - s.z0) / s.wide) * SIDE - 0.5, i = Math.min(SIDE - 2, Math.max(0, Math.floor(u))), j = Math.min(SIDE - 2, Math.max(0, Math.floor(v))), a = u - i, b = v - j, q = (j * SIDE + i) * 4;
    for (let c = 0; c < 3; c++) out[k + c] = (p[q + c] * (1 - a) + p[q + 4 + c] * a) * (1 - b) + (p[q + SIDE * 4 + c] * (1 - a) + p[q + SIDE * 4 + 4 + c] * a) * b;
  }
  green(x: number, z: number): number {
    const d = this.dot(x, z);
    if (!d) return 0;
    const p = d[0].seen!, k = d[1];
    return Math.min(1, Math.max(0, ((p[k + 1] - p[k]) / Math.max(12, p[k + 1]) - 0.02) / 0.09));
  }
  shade(x: number, z: number): number {
    const d = this.dot(x, z), c = this.classAt(x, z);
    return !d || c < 0 || c > 15 ? 1 : Math.min(2.4, Math.max(0.25, 1 + 5 * (1 - light(d[0].seen!, d[1]) / d[0].usual[c])));
  }
}

const light = (p: Uint8Array, k: number): number => (p[k] * 0.3 + p[k + 1] * 0.6 + p[k + 2] * 0.1) / 255;
