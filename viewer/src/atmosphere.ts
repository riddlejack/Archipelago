// A clear sky worked out from the air itself: Rayleigh, aerosol and ozone, with light scattered more than once.
// After Hillaire, "A Scalable and Production Ready Sky and Atmosphere Rendering Technique" (2020), run once on the CPU
// for the sun's true height, since in a photograph's world the sun stands still.

const Rg = 6360e3, Rt = 6460e3;
// red, green and blue as a screen has them, which no single wavelength is: blue is set so that a clean sky comes out as measured skies do
const RAY = [5.802e-6, 13.558e-6, 29.5e-6], HR = 8000;
const OZ = [0.65e-6, 1.881e-6, 0.085e-6];

type V3 = [number, number, number];

/** The haze over a place: what it takes from green light in a metre at the ground, and on the whole way up. */
export interface Air {
  near: number; depth: number; altitude: number;
  /** what it takes of red, green and blue, as shares of green: smoke and town haze take blue first, desert dust and sea salt all alike */
  tint: V3;
  /** the share of what it takes that it sends on again */
  white: V3;
}
/** Good clean country air, where nobody has kept a record. */
export const PLAIN: Pick<Air, 'depth' | 'tint' | 'white'> = { depth: 0.1, tint: [0.79, 1, 1.29], white: [0.95, 0.95, 0.95] };

function top(r: number, mu: number, R: number): number {
  const d = r * r * (mu * mu - 1) + R * R;
  return d < 0 ? -1 : -r * mu + Math.sqrt(d);
}
function hitsGround(r: number, mu: number): boolean {
  return mu < 0 && r * r * (mu * mu - 1) + Rg * Rg >= 0;
}

export class Atmosphere {
  private T: Float32Array;
  private M: Float32Array;
  private mieS: V3;
  private mieE: V3;
  /** haze lies on the land, so over high country it starts high; and how many metres up it takes to thin to a third */
  private base: number;
  readonly thin: number;

  /** `known`: its two tables, where a worker has made them */
  constructor(readonly air: Air, known?: { T: Float32Array; M: Float32Array }) {
    this.base = air.altitude * 0.75;
    // thin haze over a clear floor stands high, and a thick one with little above it lies low
    this.thin = Math.min(5000, Math.max(600, air.depth / air.near));
    const k = air.near * Math.exp((air.altitude - this.base) / this.thin);
    this.mieE = air.tint.map((t) => k * t) as V3;
    this.mieS = this.mieE.map((e, i) => e * air.white[i]) as V3;
    this.T = known?.T ?? this.transmittanceTable();
    this.M = known?.M ?? this.multipleTable();
  }

  get tables(): { T: Float32Array; M: Float32Array } { return { T: this.T, M: this.M }; }

  private dust(h: number): number {
    return Math.exp(-Math.max(0, h - this.base) / this.thin);
  }

  /** What a metre of the air at the ground here takes from light: the air itself, and the haze in it. */
  near(): { air: V3; haze: V3 } {
    const r = Math.exp(-this.air.altitude / HR);
    return { air: [RAY[0] * r, RAY[1] * r, RAY[2] * r], haze: this.mieE.map((e) => e * this.dust(this.air.altitude)) as V3 };
  }

  /** What haze takes in a metre at the ground, if air and haze together take `much` of green light on the way to a mountain at this altitude. */
  static hazeFor(much: number, altitude: number): number {
    return Math.min(1.5e-4, Math.max(2.5e-6, (much - RAY[1] * Math.exp(-altitude / HR) * 0.94) / 0.7));
  }

  private ext(h: number, out: V3): void {
    const r = Math.exp(-h / HR), m = this.dust(h), o = Math.max(0, 1 - Math.abs(h - 25000) / 15000);
    for (let i = 0; i < 3; i++) out[i] = RAY[i] * r + this.mieE[i] * m + OZ[i] * o;
  }

  private static NT = 64;
  private transmittanceTable(): Float32Array {
    const N = Atmosphere.NT, t = new Float32Array(N * N * 3), e: V3 = [0, 0, 0];
    for (let j = 0; j < N; j++) {
      const r = Rg + ((j / (N - 1)) ** 2) * (Rt - Rg) + 1;
      for (let i = 0; i < N; i++) {
        const s = (i / (N - 1)) * 2 - 1, mu = Math.sign(s) * s * s;
        const k = (j * N + i) * 3;
        if (hitsGround(r, mu)) continue;
        const L = top(r, mu, Rt), n = 40;
        const a: V3 = [0, 0, 0];
        for (let q = 0; q < n; q++) {
          const x = ((q + 0.5) / n) * L;
          this.ext(Math.sqrt(r * r + x * x + 2 * r * x * mu) - Rg, e);
          for (let c = 0; c < 3; c++) a[c] += (e[c] * L) / n;
        }
        for (let c = 0; c < 3; c++) t[k + c] = Math.exp(-a[c]);
      }
    }
    return t;
  }

  /** Light left after crossing the air from height r toward a direction of cosine mu. */
  transmittance(r: number, mu: number, out: V3): V3 {
    const N = Atmosphere.NT;
    const u = (Math.sign(mu) * Math.sqrt(Math.abs(mu)) * 0.5 + 0.5) * (N - 1), v = Math.sqrt(Math.min(1, Math.max(0, (r - Rg) / (Rt - Rg)))) * (N - 1);
    const i = Math.min(N - 2, u | 0), j = Math.min(N - 2, v | 0), fu = u - i, fv = v - j;
    for (let c = 0; c < 3; c++) {
      const a = this.T[(j * N + i) * 3 + c], b = this.T[(j * N + i + 1) * 3 + c], d = this.T[((j + 1) * N + i) * 3 + c], e = this.T[((j + 1) * N + i + 1) * 3 + c];
      out[c] = (a * (1 - fu) + b * fu) * (1 - fv) + (d * (1 - fu) + e * fu) * fv;
    }
    return out;
  }

  private static NM = 24;
  private multipleTable(): Float32Array {
    const N = Atmosphere.NM, out = new Float32Array(N * N * 3), dirs = 48, steps = 16;
    const e: V3 = [0, 0, 0], T: V3 = [0, 0, 0];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const r = Rg + 1 + (j / (N - 1)) ** 2 * (Rt - Rg - 2), mus = (i / (N - 1)) * 1.2 - 0.2;
      const L2: V3 = [0, 0, 0], F: V3 = [0, 0, 0];
      for (let d = 0; d < dirs; d++) {
        const z = 1 - (2 * (d + 0.5)) / dirs, phi = d * 2.399963, q = Math.sqrt(1 - z * z);
        const dx = q * Math.cos(phi), dy = z;
        const sx = Math.sqrt(Math.max(0, 1 - mus * mus)), g = hitsGround(r, dy);
        const L = g ? -r * dy - Math.sqrt(Math.max(0, r * r * (dy * dy - 1) + Rg * Rg)) : top(r, dy, Rt);
        const th: V3 = [1, 1, 1], dt = L / steps;
        for (let s = 0; s < steps; s++) {
          const x = (s + 0.5) * dt, py = r + dy * x, px = dx * x, rr = Math.hypot(py, px), h = Math.max(0, rr - Rg);
          this.ext(h, e);
          const m2 = (px * sx + py * mus) / rr;
          if (hitsGround(rr, m2)) T[0] = T[1] = T[2] = 0; else this.transmittance(rr, m2, T);
          const dr = Math.exp(-h / HR), dm = this.dust(h);
          for (let c = 0; c < 3; c++) {
            const sc = RAY[c] * dr + this.mieS[c] * dm, a = Math.exp(-e[c] * dt), w = (th[c] * (1 - a)) / e[c];
            L2[c] += (w * sc * T[c]) / (4 * Math.PI) / dirs;
            F[c] += (w * sc) / dirs;
            th[c] *= a;
          }
        }
        if (g) {
          const n = Math.max(0, mus);
          this.transmittance(Rg + 1, mus, T);
          for (let c = 0; c < 3; c++) L2[c] += (th[c] * T[c] * n * 0.25) / Math.PI / dirs;
        }
      }
      for (let c = 0; c < 3; c++) out[(j * N + i) * 3 + c] = L2[c] / (1 - Math.min(0.95, F[c]));
    }
    return out;
  }

  private multiple(r: number, mus: number, out: V3): V3 {
    const N = Atmosphere.NM;
    const u = Math.min(1, Math.max(0, (mus + 0.2) / 1.2)) * (N - 1), v = Math.sqrt(Math.min(1, Math.max(0, (r - Rg) / (Rt - Rg)))) * (N - 1);
    const i = Math.min(N - 2, u | 0), j = Math.min(N - 2, v | 0), fu = u - i, fv = v - j;
    for (let c = 0; c < 3; c++) {
      out[c] = (this.M[(j * N + i) * 3 + c] * (1 - fu) + this.M[(j * N + i + 1) * 3 + c] * fu) * (1 - fv)
        + (this.M[((j + 1) * N + i) * 3 + c] * (1 - fu) + this.M[((j + 1) * N + i + 1) * 3 + c] * fu) * fv;
    }
    return out;
  }

  /** Radiance from a direction, for a sun of irradiance 1 at the top of the air. `dir` and `sun` are y up. `on` hears what has gathered at each step. */
  radiance(dir: V3, sun: V3, out: V3, on?: (x: number, light: V3, left: V3) => void): V3 {
    const r = Rg + Math.max(10, this.air.altitude), mu = dir[1], steps = 32;
    const L = hitsGround(r, mu) ? -r * mu - Math.sqrt(Math.max(0, r * r * (mu * mu - 1) + Rg * Rg)) : top(r, mu, Rt);
    const c0 = dir[0] * sun[0] + dir[1] * sun[1] + dir[2] * sun[2], g = 0.72;
    const pr = (3 / (16 * Math.PI)) * (1 + c0 * c0);
    const pm = ((3 / (8 * Math.PI)) * (1 - g * g) * (1 + c0 * c0)) / ((2 + g * g) * Math.pow(1 + g * g - 2 * g * c0, 1.5));
    const e: V3 = [0, 0, 0], T: V3 = [0, 0, 0], M: V3 = [0, 0, 0], th: V3 = [1, 1, 1];
    out[0] = out[1] = out[2] = 0;
    let x0 = 0;
    for (let s = 0; s < steps; s++) {
      const x1 = L * ((s + 1) / steps) ** 2, dt = x1 - x0, x = (x0 + x1) / 2;
      x0 = x1;
      const px = dir[0] * x, py = r + dir[1] * x, pz = dir[2] * x, rr = Math.hypot(px, py, pz), h = Math.max(0, rr - Rg);
      const mus = (px * sun[0] + py * sun[1] + pz * sun[2]) / rr;
      this.ext(h, e);
      if (hitsGround(rr, mus)) T[0] = T[1] = T[2] = 0; else this.transmittance(rr, mus, T);
      this.multiple(rr, mus, M);
      const dr = Math.exp(-h / HR), dm = this.dust(h);
      for (let c = 0; c < 3; c++) {
        const sr = RAY[c] * dr, sm = this.mieS[c] * dm, a = Math.exp(-e[c] * dt);
        const S = (sr * pr + sm * pm) * T[c] + (sr + sm) * M[c];
        out[c] += (th[c] * S * (1 - a)) / e[c];
        th[c] *= a;
      }
      on?.(x1, out, th);
    }
    return out;
  }

  /**
   * The light the air itself sends from between here and something at the height of the eye: columns as in table(), rows by
   * the square root of the distance out to `far`. The fourth number is the share of green light that gets through.
   */
  between(sun: V3, W: number, N: number, far: number): Float32Array {
    const out = new Float32Array(W * N * 4), s: V3 = [Math.hypot(sun[0], sun[2]), sun[1], 0], c: V3 = [0, 0, 0];
    for (let i = 0; i < W; i++) {
      const a = ((i + 0.5) / W) ** 1.5 * Math.PI, seen: number[][] = [[0, 0, 0, 0, 1]];
      this.radiance([Math.cos(a), 0.0015, Math.sin(a)], s, c, (x, l, t) => seen.push([x, l[0], l[1], l[2], t[1]]));
      for (let j = 0, k = 1; j < N; j++) {
        const x = far * (j / (N - 1)) ** 2;
        while (k < seen.length - 1 && seen[k][0] < x) k++;
        // what gathers slows as the air closes, so read between steps by how much has closed
        const p = seen[k - 1], q = seen[k], f = Math.min(1, (x - p[0]) / (q[0] - p[0])), g = p[4] - q[4] > 1e-6 ? (1 - (q[4] / p[4]) ** f) / (1 - q[4] / p[4]) : f;
        for (let m = 0; m < 4; m++) out[(j * W + i) * 4 + m] = p[m + 1] + (q[m + 1] - p[m + 1]) * g;
      }
    }
    return out;
  }

  sunlight(sun: V3): V3 {
    const r = Rg + Math.max(10, this.air.altitude), o: V3 = [0, 0, 0];
    // the disc is half a degree tall, so it sets over a couple of minutes and not at once
    const part = Math.min(1, Math.max(0, (sun[1] + 0.0145) / 0.0093));
    this.transmittance(r, Math.max(sun[1], 0.0005), o);
    return [o[0] * part, o[1] * part, o[2] * part];
  }

  /** The dome as a table: columns run from the sun's bearing to opposite it, rows from the nadir to the zenith, finest at the horizon. */
  table(sun: V3, W = 64, H = 96): Float32Array {
    const out = new Float32Array(W * H * 4), c: V3 = [0, 0, 0], s: V3 = [Math.hypot(sun[0], sun[2]), sun[1], 0];
    for (let j = 0; j < H; j++) {
      const t = ((j + 0.5) / H) * 2 - 1, el = Math.sign(t) * t * t * (Math.PI / 2);
      for (let i = 0; i < W; i++) {
        const a = ((i + 0.5) / W) ** 1.5 * Math.PI;
        // under the horizon the table holds the horizon's own light, which is what haze fades to
        const y = Math.max(el, 0.0015);
        this.radiance([Math.cos(y) * Math.cos(a), Math.sin(y), Math.cos(y) * Math.sin(a)], s, c);
        out.set([c[0], c[1], c[2], 1], (j * W + i) * 4);
      }
    }
    return out;
  }
}

/** What sky.ts keeps in its table, for a sun in one place: the clear sky, and the light of the air between here and things. */
export type AirTables = { sky: Float32Array; near: Float32Array; air?: { T: Float32Array; M: Float32Array } };
export function airTables(o: { air: ConstructorParameters<typeof Atmosphere>[0]; sun: V3; w: number; h: number; a: number; far: number; all?: boolean }): AirTables {
  const air = new Atmosphere(o.air);
  return { sky: air.table(o.sun, o.w, o.h), near: air.between(o.sun, o.w, o.a, o.far), ...(o.all ? { air: air.tables } : {}) };
}
