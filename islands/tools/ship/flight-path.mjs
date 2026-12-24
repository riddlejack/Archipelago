// A camera's flight through keyframes in the islands page's own eye lines (camera.ts, formatEye: what C copies, e.g.
// `high-places 5434.49,1772.48,3678.13 h57.3 p-13.5 f30`), for tools/ship/flight-capture.mjs (flight28, October 28,
// 2026; Jack asked for a smooth, pre-recorded flight that does not stutter). Pure maths, no page: the capture
// asks the page for the ground's heights under the path's samples and hands them in.
//
// THE LINE. The eyes are joined by a centripetal Catmull-Rom spline (alpha 0.5: no cusps and no loops between close
// keys, and it keeps close to the polygon, so it does not swing wide of a key; Yuksel, Schaefer and Keyser, "On the
// parameterization of Catmull-Rom curves", 2009), its ends continued straight (phantom points reflected), so two keys
// are a straight line. Heading (unwrapped the short way), pitch and lens are monotone cubics (Fritsch and Carlson
// 1980: no value outside its neighbours') through the keys, over the flight's progress `s`, so the view turns as
// steadily as the eye travels.
//
// THE PACE. `s` is the path's length as it is felt: metres over the eye's height above what is under it (the ground,
// or the sea's still level), floored at `minH`. A fall from 1,700 m to 150 m in plain metres would feel like a dive
// that keeps speeding up; at a constant `s` a second the island grows at the same rate the whole way. `pace: 'metres'`
// takes plain metres.
//
// THE CLOCK. With one length for the whole flight (`secs`), `s` follows a smooth trapezoid: the speed rises over the
// first `ramp` of the time (a smoothstep, so the acceleration starts and ends at 0), holds, and falls the same way to
// rest, so the last frame is a still eye (where live control takes over). With a time per key (`at`), `s` is a monotone
// cubic through the keys' (time, s), at rest at both ends: it passes each key at its time without overshooting it.
// Nothing ever goes backwards.

/** A copied line, as camera.ts parseEye reads it (spaces or underscores, quotes ignored; the name and lens optional). */
export function parseLine(text) {
  const s = String(text).replace(/[`'"]/g, ' ').replace(/_/g, ' ').trim().replace(/\s*,\s*/g, ',').replace(/\s+/g, ' ');
  const num = '(-?\\d*\\.?\\d+)';
  const m = new RegExp(`^(?:([a-z][a-z0-9-]*) )?${num},${num},${num} h${num} p${num}(?: f${num})?$`, 'i').exec(s);
  if (!m) throw new Error(`not an eye line: ${text}`);
  const v = m.slice(2).map((x) => (x === undefined ? undefined : Number(x)));
  return { island: m[1] ? m[1].toLowerCase() : null, eye: [v[0], v[1], v[2]], heading: v[3], pitch: v[4], fov: v[5] ?? null };
}

/** The pose as a line again (camera.ts formatEye). */
export function formatLine(id, p) {
  const n = (v, d) => (Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d);
  return `${id} ${n(p.eye[0], 2)},${n(p.eye[1], 2)},${n(p.eye[2], 2)} h${n(p.heading, 1)} p${n(p.pitch, 1)} f${Number(p.fov.toFixed(1))}`;
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const lerp3 = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

/** One centripetal Catmull-Rom segment from p1 to p2 (Barry and Goldman's pyramid), at u in [0, 1]. */
function crSegment(p0, p1, p2, p3, u) {
  const kn = (a, b) => Math.max(1e-6, Math.sqrt(len(sub(b, a))));
  const t0 = 0, t1 = t0 + kn(p0, p1), t2 = t1 + kn(p1, p2), t3 = t2 + kn(p2, p3);
  const t = t1 + (t2 - t1) * u;
  const A1 = lerp3(p0, p1, (t - t0) / (t1 - t0)), A2 = lerp3(p1, p2, (t - t1) / (t2 - t1)), A3 = lerp3(p2, p3, (t - t2) / (t3 - t2));
  const B1 = lerp3(A1, A2, (t - t0) / (t2 - t0)), B2 = lerp3(A2, A3, (t - t1) / (t3 - t1));
  return lerp3(B1, B2, (t - t1) / (t2 - t1));
}

/** The eye at spline parameter u in [0, keys - 1] (segment k from key k to key k + 1). */
export function eyeAt(eyes, u) {
  const n = eyes.length;
  if (n === 1) return eyes[0].slice();
  const k = Math.min(n - 2, Math.max(0, Math.floor(u)));
  const f = Math.min(1, Math.max(0, u - k));
  const P = (i) => (i < 0 ? lerp3(eyes[0], eyes[1], -1) : i >= n ? lerp3(eyes[n - 1], eyes[n - 2], -1) : eyes[i]);
  return crSegment(P(k - 1), P(k), P(k + 1), P(k + 2), f);
}

/** Fritsch-Carlson monotone cubic through (xs, ys): a function of x. `ends`: the end slopes ('free' or 0). */
export function monotone(xs, ys, ends = 'free') {
  const n = xs.length;
  if (n === 1) return () => ys[0];
  const d = [];
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / Math.max(1e-12, xs[i + 1] - xs[i]));
  const m = new Array(n);
  m[0] = ends === 0 ? 0 : d[0];
  m[n - 1] = ends === 0 ? 0 : d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], h = a * a + b * b;
    if (h > 9) { const t = 3 / Math.sqrt(h); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
  }
  return (x) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (i < n - 2 && x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i], t = (x - xs[i]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}

/** The keys' eyes sampled densely along the spline: M + 1 points with their u. The capture asks the page for the
 *  ground under each. */
export function samplePath(keys, M = 2000) {
  const eyes = keys.map((k) => k.eye);
  const pts = [];
  for (let i = 0; i <= M; i++) {
    const u = (i / M) * (eyes.length - 1);
    pts.push({ u, eye: eyeAt(eyes, u) });
  }
  return pts;
}

/** The smooth trapezoid's progress at x in [0, 1]: speed up over `ramp` (smoothstep), hold, down over `ramp`. */
export function trapezoid(ramp) {
  const a = Math.min(0.5, Math.max(0, ramp));
  if (a === 0) return (x) => Math.min(1, Math.max(0, x));
  // speed v(x): smoothstep(x / a) up, 1, smoothstep((1 - x) / a) down; its integral over a ramp is a / 2
  const rampInt = (y) => a * (y * y * y - (y * y * y * y) / 2); // integral of 3y^2 - 2y^3 from 0 to y, times a
  const total = 1 - a; // two ramps of a / 2 and a middle of 1 - 2a
  return (x) => {
    const c = Math.min(1, Math.max(0, x));
    let s;
    if (c < a) s = rampInt(c / a);
    else if (c <= 1 - a) s = a / 2 + (c - a);
    else s = total - rampInt((1 - c) / a);
    return s / total;
  };
}

/**
 * The flight: every frame's pose. `keys`: parsed lines, each with an optional `at` (seconds); `ground`: the height
 * under each of `samples` (samplePath), or null; opts: { secs, fps, ramp, pace, minH, lead, tail }. `lead` and `tail`
 * hold the first and last pose for that many seconds. Returns { frames: [{ t, eye, heading, pitch, fov, s }],
 * stats }.
 */
export function flight(keys, samples, ground, opts = {}) {
  const fps = opts.fps ?? 60;
  const ramp = opts.ramp ?? 0.3;
  const pace = opts.pace ?? 'height';
  const minH = opts.minH ?? 20;
  // the felt length along the samples
  const cum = [0];
  const clear = [];
  for (let i = 0; i < samples.length; i++) {
    const g = ground ? ground[i] : 0;
    clear.push(samples[i].eye[1] - g);
    if (i === 0) continue;
    const dl = len(sub(samples[i].eye, samples[i - 1].eye));
    const hMid = pace === 'metres' ? 1 : Math.max(minH, (clear[i] + clear[i - 1]) / 2);
    cum.push(cum[i - 1] + dl / hMid);
  }
  const S = cum[cum.length - 1];
  const metres = samples.reduce((a, p, i) => (i ? a + len(sub(p.eye, samples[i - 1].eye)) : 0), 0);
  // the keys' s (where the spline passes each key: u = k)
  const sOfU = (u) => {
    let lo = 0, hi = samples.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (samples[mid].u <= u) lo = mid; else hi = mid; }
    const a = samples[lo], b = samples[hi];
    const f = b.u > a.u ? (u - a.u) / (b.u - a.u) : 0;
    return cum[lo] + (cum[hi] - cum[lo]) * f;
  };
  const ks = keys.map((_, k) => (S > 0 ? sOfU(k) / S : k / Math.max(1, keys.length - 1)));
  // the view through the keys over s: heading unwrapped the short way from each key to the next
  const hs = [keys[0].heading];
  for (let k = 1; k < keys.length; k++) {
    let d = keys[k].heading - keys[k - 1].heading;
    d = ((((d + 180) % 360) + 360) % 360) - 180;
    hs.push(hs[k - 1] + d);
  }
  const fovs = keys.map((k) => k.fov ?? keys[0].fov ?? 30);
  const headingOf = monotone(ks, hs);
  const pitchOf = monotone(ks, keys.map((k) => k.pitch));
  const fovOf = monotone(ks, fovs);
  // the clock: progress of s by time
  const timed = keys.every((k, i) => i === 0 || Number.isFinite(k.at));
  let T, progress;
  if (timed && keys.length > 2 && !opts.secs) {
    const ts = keys.map((k, i) => (i === 0 ? 0 : k.at));
    for (let i = 1; i < ts.length; i++) if (!(ts[i] > ts[i - 1])) throw new Error('each key must come after the one before');
    T = ts[ts.length - 1];
    const f = monotone(ts, ks, 0);
    progress = (t) => f(t);
  } else {
    T = opts.secs ?? keys[keys.length - 1].at;
    if (!(T > 0)) throw new Error('give the flight a length (--secs)');
    const tr = trapezoid(ramp);
    progress = (t) => tr(t / T);
  }
  // u from s: the samples' felt lengths inverted
  const uOfS = (s) => {
    const x = s * S;
    let lo = 0, hi = cum.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (cum[mid] <= x) lo = mid; else hi = mid; }
    const f = cum[hi] > cum[lo] ? (x - cum[lo]) / (cum[hi] - cum[lo]) : 0;
    return samples[lo].u + (samples[hi].u - samples[lo].u) * f;
  };
  const eyes = keys.map((k) => k.eye);
  const lead = Math.round((opts.lead ?? 0) * fps), tail = Math.round((opts.tail ?? 0) * fps);
  const n = Math.round(T * fps);
  const frames = [];
  const pose = (s, t) => ({ t, s, eye: eyeAt(eyes, uOfS(s)), heading: headingOf(s), pitch: pitchOf(s), fov: fovOf(s) });
  for (let i = 0; i < lead; i++) frames.push(pose(0, i / fps));
  for (let i = 0; i <= n; i++) frames.push(pose(Math.min(1, Math.max(0, progress(i / fps))), (lead + i) / fps));
  for (let i = 1; i <= tail; i++) frames.push(pose(1, (lead + n + i) / fps));
  // the record: speed felt (s a second, as a share of the mean), metres a second, the turn's fastest, the lowest clearance
  const ds = [], mps = [], turn = [];
  for (let i = 1; i < frames.length; i++) {
    ds.push((frames[i].s - frames[i - 1].s) * fps * T);
    mps.push(len(sub(frames[i].eye, frames[i - 1].eye)) * fps);
    turn.push(Math.hypot(frames[i].heading - frames[i - 1].heading, frames[i].pitch - frames[i - 1].pitch) * fps);
  }
  let low = { m: Infinity, at: null };
  for (let i = 0; i < samples.length; i++) if (clear[i] < low.m) low = { m: clear[i], at: samples[i].eye };
  const r2 = (x) => Math.round(x * 100) / 100;
  return {
    frames,
    stats: {
      seconds: r2(frames.length / fps), frames: frames.length, fps, metres: Math.round(metres), felt: r2(S), pace, ramp,
      peakFelt: r2(Math.max(...ds)), cruiseFelt: r2(ds[Math.floor(ds.length / 2)] ?? 0),
      peakMps: Math.round(Math.max(...mps)), endMps: r2(mps[mps.length - 1] ?? 0), peakTurnDegS: r2(Math.max(...turn)),
      lowestClearance: ground ? { m: r2(low.m), at: low.at && low.at.map(r2) } : null,
      keysAt: keys.map((_, k) => r2(ks[k])),
    },
  };
}
