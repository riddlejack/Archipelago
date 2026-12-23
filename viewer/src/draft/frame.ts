// THE DRAFT'S FRAME: metres round one spot on Earth, as photocopy/geo.py has them. x east, y up, z south; y is 0 at the ground of the spot.

const D = Math.PI / 180, A = 6378137, E2 = 0.00669437999014;
/** What the Earth's curve takes off a height, with the air bending sight down a little: metres at a metre squared. */
const DROP = (1 - 0.13) / (2 * 6371008.8);
export const drop = (x: number, z: number): number => (x * x + z * z) * DROP;

/** Shares of the whole Mercator map, 0..1 from the northwest corner: what the tiles are cut from. */
export const merc = (lat: number, lon: number): [number, number] => [(lon + 180) / 360, (1 - Math.asinh(Math.tan(lat * D)) / Math.PI) / 2];
export const unmerc = (u: number, v: number): [number, number] => [Math.atan(Math.sinh(Math.PI * (1 - 2 * v))) / D, u * 360 - 180];

export class Frame {
  readonly lat: number;
  readonly lon: number;
  /** A corner that all drafts hereabouts have in common, in this one's metres. Whatever is dealt by lot goes by how far it lies from there, so
   *  that where two drafts overlap the same trees, clumps and houses stand in both. */
  readonly corner: readonly [number, number];
  constructor(lat: number, lon: number) { this.lat = lat; this.lon = lon; this.corner = this.far(Math.round(lat * 10) / 10, Math.round(lon * 10) / 10 - lon); }

  /** Metres of a place: azimuthal and equidistant, near enough within the far ring. */
  plan(lat: number, lon: number): [number, number] {
    let far = lon - this.lon;
    if (far > 180) far -= 360; else if (far < -180) far += 360;
    if (Math.abs(lat - this.lat) + Math.abs(far) > 0.05) return this.far(lat, far);
    const p = lat * D, m = ((lat + this.lat) / 2) * D, w = 1 - E2 * Math.sin(m) ** 2, l = far * D;
    const N = A / Math.sqrt(1 - E2 * Math.sin(p) ** 2), M = (A * (1 - E2)) / w ** 1.5;
    return [l * N * Math.cos(p), -((lat - this.lat) * D * M + 0.5 * N * l * l * Math.sin(p) * Math.cos(p))];
  }

  /** The same far off, on a ball that is as round here as the Earth is. */
  private far(lat: number, dlon: number): [number, number] {
    const a = this.lat * D, p = lat * D, l = dlon * D, w = 1 - E2 * Math.sin((a + p) / 2) ** 2;
    const c = Math.acos(Math.min(1, Math.max(-1, Math.sin(a) * Math.sin(p) + Math.cos(a) * Math.cos(p) * Math.cos(l))));
    const k = c < 1e-9 ? 1 : c / Math.sin(c), N = A / Math.sqrt(w), M = (A * (1 - E2)) / w ** 1.5;
    return [N * k * Math.cos(p) * Math.sin(l), -M * k * (Math.cos(a) * Math.sin(p) - Math.sin(a) * Math.cos(p) * Math.cos(l))];
  }

  /** The place of a spot in metres. */
  spot(x: number, z: number): [number, number] {
    let lat = this.lat - z / 111132, lon = this.lon + x / (111320 * Math.cos(this.lat * D));
    for (let i = 0; i < 5; i++) {
      const [px, pz] = this.plan(lat, lon);
      lat += (pz - z) / 111132;
      lon += (x - px) / (111320 * Math.max(0.02, Math.cos(lat * D)));
    }
    return [lat, lon];
  }

  /** Whether each point of a square raster lies in the Mercator map: its shares there, laid on a coarse net and joined up between, which is a hundred times cheaper. */
  net(half: number, cx: number, cz: number, n: number): (i: number, j: number) => [number, number] {
    const K = 32, U = new Float64Array((K + 1) ** 2), V = new Float64Array((K + 1) ** 2);
    for (let b = 0; b <= K; b++) for (let a = 0; a <= K; a++) {
      const [lat, lon] = this.spot(cx - half + (2 * half * a) / K, cz - half + (2 * half * b) / K);
      [U[b * (K + 1) + a], V[b * (K + 1) + a]] = merc(lat, lon);
    }
    return (i, j) => {
      const x = ((i + 0.5) / n) * K, y = ((j + 0.5) / n) * K, a = Math.min(K - 1, Math.max(0, Math.floor(x))), b = Math.min(K - 1, Math.max(0, Math.floor(y))), s = x - a, t = y - b, o = b * (K + 1) + a, q = o + K + 1;
      const mix = (G: Float64Array) => (G[o] * (1 - s) + G[o + 1] * s) * (1 - t) + (G[q] * (1 - s) + G[q + 1] * s) * t;
      return [mix(U), mix(V)];
    };
  }
}
