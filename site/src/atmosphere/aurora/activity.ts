// The aurora's activity signal, derived minute by minute from the Abisko magnetometer (ABK, the
// one-minute X component written by pipeline/records.py). Pure functions, no DOM.
//
// The mapping, in full:
// 1. Baseline. The night's quiet level is the median of X over the record's first two hours
//    (16:00 to 18:00 UTC, the early evening before the night's activity).
// 2. Deviation. |X - baseline| in nT: the electrojet overhead pulls X down (a negative bay) when the
//    aurora brightens over Abisko, and pushes it up in the evening's eastward current; either way the
//    size of the departure says how disturbed the field is.
// 3. Rate. |dX/dt| over a centred five-minute difference, in nT per minute: how fast it is changing
//    (substorm onsets are steep).
// 4. Both are smoothed with a Gaussian of four minutes (sigma), then saturated:
//    intensity = 1 - exp(-deviation / 300 nT), restlessness = 1 - exp(-rate / 12 nT per minute).
// 5. activity = 0.7 intensity + 0.3 restlessness, from 0 (quiet) towards 1.
// The drawing reads intensity for brightness and the arc's place in the sky, restlessness for the
// sharpness and drift of the rays, and activity for how many curtains there are and when the pink
// lower border and the red tops appear. Nothing is interpolated across missing minutes: a minute
// without a sample takes the last good value (the records written for this room have none missing).

export interface MagRecord {
  night: string;
  start_utc: string;
  cadence_s: number;
  x: (number | null)[];
  h?: (number | null)[];
  station: { iaga: string; name: string; lat: number; lon: number };
  summary: { most_active_hour_utc: string; most_active_hour_x_range_nt: number };
}

export interface NightSignal {
  night: string;
  /** ms of the first sample */
  start: number;
  /** minutes in the record */
  n: number;
  baseline: number;
  /** X - baseline, nT, per minute (smoothed lightly for display: 0 = raw) */
  dx: Float32Array;
  intensity: Float32Array;
  restless: Float32Array;
  activity: Float32Array;
  /** the minute (index) of the night's highest activity inside [from, to) */
  peak(from?: number, to?: number): number;
  /** magnetic declination from the record's own X and H, degrees east (the arc's orientation) */
  declination: number | null;
}

export const DEV_SCALE_NT = 300;
export const RATE_SCALE_NT_MIN = 12;
export const SMOOTH_SIGMA_MIN = 4;

function gauss(a: Float32Array, sigma: number): Float32Array {
  const r = Math.ceil(sigma * 3);
  const k: number[] = [];
  for (let j = -r; j <= r; j++) k.push(Math.exp(-((j / sigma) ** 2) / 2));
  const out = new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) {
    let w = 0;
    let t = 0;
    for (let j = -r; j <= r; j++) {
      const q = i + j;
      if (q < 0 || q >= a.length) continue;
      w += k[j + r];
      t += k[j + r] * a[q];
    }
    out[i] = t / w;
  }
  return out;
}

export function nightSignal(rec: MagRecord): NightSignal {
  const n = rec.x.length;
  const x = new Float32Array(n);
  let last = NaN;
  for (let i = 0; i < n; i++) {
    const v = rec.x[i];
    if (typeof v === 'number') last = v;
    x[i] = last;
  }
  for (let i = 0; i < n && Number.isNaN(x[i]); i++) x[i] = x.find((v) => !Number.isNaN(v)) ?? 0;
  const quiet = Array.from(x.slice(0, Math.min(n, 120))).sort((a, b) => a - b);
  const baseline = quiet[Math.floor(quiet.length / 2)];
  const dev = new Float32Array(n);
  const rate = new Float32Array(n);
  const dx = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    dx[i] = x[i] - baseline;
    dev[i] = Math.abs(dx[i]);
    rate[i] = Math.abs(x[Math.min(n - 1, i + 2)] - x[Math.max(0, i - 2)]) / 4;
  }
  const ds = gauss(dev, SMOOTH_SIGMA_MIN);
  const rs = gauss(rate, SMOOTH_SIGMA_MIN);
  const intensity = new Float32Array(n);
  const restless = new Float32Array(n);
  const activity = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    intensity[i] = 1 - Math.exp(-ds[i] / DEV_SCALE_NT);
    restless[i] = 1 - Math.exp(-rs[i] / RATE_SCALE_NT_MIN);
    activity[i] = 0.7 * intensity[i] + 0.3 * restless[i];
  }
  let declination: number | null = null;
  const h0 = rec.h?.[0];
  if (typeof h0 === 'number' && typeof rec.x[0] === 'number' && h0 > rec.x[0]) {
    // Y is not in the record; its size is sqrt(H^2 - X^2). East at Abisko (positive declination), as
    // every chart of the region shows; the sign is the one assumption here.
    const y = Math.sqrt(h0 * h0 - rec.x[0] * rec.x[0]);
    declination = (Math.atan2(y, rec.x[0]) * 180) / Math.PI;
  }
  return {
    night: rec.night,
    start: Date.parse(rec.start_utc),
    n,
    baseline,
    dx,
    intensity,
    restless,
    activity,
    declination,
    peak(from = 0, to = n) {
      let best = from;
      for (let i = from; i < Math.min(to, n); i++) if (activity[i] > activity[best]) best = i;
      return best;
    },
  };
}

/** Linear read of a per-minute series at a fractional minute index. */
export function at(a: Float32Array, m: number): number {
  const i = Math.max(0, Math.min(a.length - 1, m));
  const i0 = Math.floor(i);
  const i1 = Math.min(a.length - 1, i0 + 1);
  return a[i0] + (a[i1] - a[i0]) * (i - i0);
}

/** "21:14" in Sweden's March time (CET, UTC+1), for an instant in ms. */
export const CET_OFFSET_MIN = 60;
export function clockCET(ms: number): string {
  const d = new Date(ms + CET_OFFSET_MIN * 60000);
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}

/** The instant of a local CET clock time on a night: "21:14" on the night of the 20th (after midnight is the 21st). */
export function cetOnNight(night: string, hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  const base = Date.parse(`${night}T00:00:00Z`) - CET_OFFSET_MIN * 60000;
  const dayAdd = h < 12 ? 1 : 0;
  return base + ((dayAdd * 24 + h) * 60 + m) * 60000;
}
