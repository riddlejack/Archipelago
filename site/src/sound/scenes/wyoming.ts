// Wyoming's island in sound (round three, October 29, 2026): recordings, mixed by where the eye is. Jack, on round two: real rivers are not loud at the island's distance,
// and each vantage should have its own sound: far out, by the river, among the brush, on the water.
//
// THE FIELD (tools/sound/wyoming_field.py writes site/public/_sound/wyoming-bend-field.bin from the bend's own sheets):
// every 4 m of the cut, how far the river's water is, how much sage and canopy stands near, the water's surface where
// it is wet, and the ground.
// THE MIX (wyomingMix): the eye's place in the field as five layers' levels.
// - The river by its distance in three dimensions: a line source near (-3 dB a doubling), a point's -6 dB beyond
//   60 m, its highs going first.
// - The wading water (water round stones and legs) only within a few metres of it.
// - The sage and the trees by their share round the eye, fading as the eye rises over them.
// - The open wind growing with height: alone, and quiet, from the zoomed-out view.
// Under the surface the air's layers are gone and the water is muffled.
// The islands page polls the eye ten times a second (handle.pose()); the levels glide.
import type { SceneEnv } from '../index';
import type { Mix } from '../mix';
import { loopRecording, recording, soundData, warmLoops } from '../recorded';
import { gainNode } from '../synth';

/** The field's lattice (wyoming_field.py): the cut's south-west corner, 4 m, 176 a side, five channels. */
export const FIELD = { west: -2130, south: 1080, cell: 4, n: 176, ch: 5, file: 'wyoming-bend-field.bin' };
/** World metres to the cut's (east, north): bend.json cut.world_from_en, x = north - 1430, z = east + 1780. */
export const worldToEN = (x: number, z: number): [number, number] => [z - 1780, x + 1430];

export interface FieldPoint { river: number; sage: number; trees: number; level: number | null; ground: number }

/** The field at (east, north), bilinear; off the cut the river is the further away by the overshoot. */
export function fieldAt(f: Uint8Array, east: number, north: number): FieldPoint {
  const { west, south, cell, n, ch } = FIELD;
  const fj = (east - west) / cell, fi = (north - south) / cell;
  const cj = Math.max(0, Math.min(n - 1.001, fj)), ci = Math.max(0, Math.min(n - 1.001, fi));
  const over = Math.hypot((fj - cj) * cell, (fi - ci) * cell);
  const j = Math.floor(cj), i = Math.floor(ci), tj = cj - j, ti = ci - i;
  const at = (jj: number, ii: number, c: number) => f[(jj * n + ii) * ch + c];
  const bl = (c: number) => at(j, i, c) * (1 - tj) * (1 - ti) + at(j + 1, i, c) * tj * (1 - ti) + at(j, i + 1, c) * (1 - tj) * ti + at(j + 1, i + 1, c) * tj * ti;
  // the water's surface from the nearest wet corner (a dry corner holds 0)
  let lv = 0, best = 9;
  for (const [dj, di] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    const v = at(j + dj, i + di, 3), d = Math.hypot(tj - dj, ti - di);
    if (v > 0 && d < best) { best = d; lv = v; }
  }
  return {
    river: bl(0) * 2 + over,
    sage: bl(1) / 255,
    trees: bl(2) / 255,
    level: lv > 0 && over === 0 ? lv / 10 - 50 : null,
    ground: bl(4) / 5 - 50,
  };
}

export type WyomingLayer = 'river' | 'wade' | 'sage' | 'trees' | 'high';
export interface Levels { river: number; riverHz: number; wade: number; sage: number; trees: number; high: number; under: number }

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (a: number, b: number, v: number) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };

/** Each layer's level for an eye at height `y` (world metres, the island's frame) over field point `p`. */
export function wyomingMix(p: FieldPoint, y: number): Levels {
  const h = Math.max(0, y - p.ground);
  const under = p.level != null && y < p.level ? smooth(0, 0.4, p.level - y) : 0;
  // the ear's height over the water, or over the ground; at least a metre off the water's own surface
  const ear = p.level != null ? Math.max(0, y - p.level) : h;
  const D = Math.hypot(p.river, ear + 1);
  const river = Math.sqrt(5 / Math.max(5, D)) * (D > 60 ? 60 / D : 1);
  return {
    river: Math.max(river, under * 0.9),
    riverHz: under > 0 ? 14000 - 13300 * under : 14000 / (1 + D / 30),
    wade: Math.max(clamp01(1 - (D - 2) / 4), under),
    sage: p.sage ** 0.8 / (1 + (h / 10) ** 2) * (1 - under),
    trees: p.trees ** 0.7 / (1 + (h / 20) ** 2) * (1 - under),
    high: (0.25 + 0.75 * smooth(10, 160, h)) * (1 - under),
    under,
  };
}

export interface WyomingSet { files: Partial<Record<WyomingLayer, string>>; gains?: Partial<Record<WyomingLayer, number>> }
/** The recordings a set plays, by layer (file names under /_sound/; credits in CREDITS.md and the islands' colophon),
 *  and its levels where they differ from LAYER_LEVEL. Jack's pick of October 29, 2026 (round three, verbatim in
 *  docs/ideation/2026-10-29-sound-r3-title-picks-and-priorities.verbatim.md): A, a moderate creek and a soft close
 *  stream, meadowlarks in the sage, wind in poplar leaves. A layer whose file is missing stays silent.
 *  November 5: the island's trim (mix.ts PLACE, 14 dB) brings its start view (zoomed in, 8.5 m over the sage, 50 m
 *  from the river) from -43 to the other islands' -29 LUFS; the open wind from high up (`high`) is 3.5 dB up (0.2 to
 *  0.3) so that zoomed all the way out, where it is the only layer, it is level with that too. Round three's flight
 *  through the island then runs -29 (zoomed out, the sage, the cottonwoods) to -24 on the bank and -22 standing in
 *  the river: the river still the loudest close to, as picked.
 *  November 5, evening (Jack: "there actually might be crickets playing in the audio, which doesn't make sense because
 *  I don't think the crickets are really going, especially that loud during the day"): there were. The sage's
 *  recording, a Nebraska morning, carries insects' chirping and buzz (3.3 to 7.2 kHz, a steady band under the
 *  meadowlarks), and the island is an August afternoon (16:41) and the room daytime to its sunset by the fire, with no
 *  night on either. The sage is now the same 40 s with those bands taken down 20 to 25 dB (wy-sage-503209-day.m4a; the
 *  cut in CREDITS.md); the meadowlarks and the wind in the grass stay, at the level they had (the insects were 2.7 dB
 *  of the recording's RMS, and each recording is levelled by its RMS, so the layer's gain comes down by as much). */
export const WYOMING_SETS: Record<string, WyomingSet> = {
  a: {
    files: { river: 'wy-river-264180.m4a', wade: 'wy-wade-637960.m4a', sage: 'wy-sage-503209-day.m4a', trees: 'wy-trees-17508.m4a', high: 'wy-high-135193.m4a' },
    gains: { trees: 0.09, high: 0.3, sage: 0.206 },
  },
};
export const WYOMING_DEFAULT = 'a';

/** Each layer's designed level at 1 (the recordings arrive levelled to one RMS: recorded.ts loopRecording), set by
 *  measuring round three's flight (tools/sound/render.mjs): about -46 LUFS zoomed out, -43 in the sage and in the
 *  trees, -38 on the bank, -35 standing in the river. A set may override them (a bright recording reads louder). */
export const LAYER_LEVEL: Record<WyomingLayer, number> = { river: 0.4, wade: 0.35, sage: 0.28, trees: 0.15, high: 0.2 };

/** The bed from decoded recordings: place() sets the layers from wyomingMix's levels at time `at`. */
export function wyomingBed(m: Mix, bufs: Partial<Record<WyomingLayer, AudioBuffer>>, o: { level?: number; fadeIn?: number; tau?: number; gains?: Partial<Record<WyomingLayer, number>> } = {}) {
  const c = m.ctx;
  const out = gainNode(c, 0);
  const muffle = c.createBiquadFilter();
  muffle.type = 'lowpass'; muffle.Q.value = 0.5; muffle.frequency.value = 18000;
  muffle.connect(out).connect(m.beds);
  const t0 = c.currentTime;
  out.gain.setValueAtTime(0, t0);
  out.gain.linearRampToValueAtTime(o.level ?? 1, t0 + (o.fadeIn ?? 1.5));
  const riverLp = c.createBiquadFilter();
  riverLp.type = 'lowpass'; riverLp.Q.value = 0.5; riverLp.frequency.value = 6000;
  riverLp.connect(muffle);
  const layers: Partial<Record<WyomingLayer, ReturnType<typeof loopRecording>>> = {};
  (Object.keys(bufs) as WyomingLayer[]).forEach((k, idx) => {
    const b = bufs[k];
    if (b) layers[k] = loopRecording(c, b, k === 'river' ? riverLp : muffle, { offset: (idx * 7.3) % Math.max(1, b.duration) });
  });
  const tau = o.tau ?? 0.35;
  return {
    place(L: Levels, at = c.currentTime) {
      for (const k of Object.keys(layers) as WyomingLayer[]) layers[k]!.out.gain.setTargetAtTime((o.gains?.[k] ?? LAYER_LEVEL[k]) * L[k], at, tau);
      riverLp.frequency.setTargetAtTime(L.riverHz, at, tau);
      muffle.frequency.setTargetAtTime(L.under > 0 ? 18000 - 17400 * L.under : 18000, at, tau * 0.5);
    },
    set(v: number, s = 0.8) {
      const now = c.currentTime;
      out.gain.cancelScheduledValues(now);
      out.gain.setValueAtTime(out.gain.value, now);
      out.gain.setTargetAtTime(v, now, Math.max(0.01, s) / 3);
    },
    stop(s = 1) {
      const now = c.currentTime;
      out.gain.cancelScheduledValues(now);
      out.gain.setValueAtTime(out.gain.value, now);
      out.gain.setTargetAtTime(0, now, Math.max(0.01, s) / 3);
      for (const l of Object.values(layers)) l!.stop(now + s + 0.1);
      setTimeout(() => out.disconnect(), (s + 0.3) * 1000);
    },
  };
}

type Handle = { pose?: () => { eye: [number, number, number] } };

/** The islands page's Wyoming: the field and the set's recordings loaded, then the eye polled ten times a second. */
export function wyomingIsland(m: Mix, env: SceneEnv) {
  const { files: set = {}, gains } = WYOMING_SETS[env.picks.wyoming ?? WYOMING_DEFAULT] ?? {};
  let level = 1, stopped = false;
  if (!Object.keys(set).length) return { set(v: number) { level = v; }, stop() {} };
  let bed: ReturnType<typeof wyomingBed> | null = null;
  let timer = 0;
  void Promise.all([
    soundData(FIELD.file),
    ...(Object.entries(set) as [WyomingLayer, string][]).map(async ([k, f]) => [k, await recording(m.ctx, f)] as const),
  ]).then(async ([field, ...recs]) => {
    const bufs: Partial<Record<WyomingLayer, AudioBuffer>> = {};
    for (const [k, b] of recs as (readonly [WyomingLayer, AudioBuffer | null])[]) if (b) bufs[k] = b;
    if (stopped || !field || !Object.keys(bufs).length) return;
    // the five loops made one a task (about 50 ms each), not 260 ms at once (recorded.ts warmLoops)
    await warmLoops(m.ctx, Object.values(bufs));
    if (stopped) return;
    const f = field as Uint8Array;
    bed = wyomingBed(m, bufs, { level, gains });
    // debug: window.__wyomingSound.last() is the eye's place in the field and the layers' levels at the last poll
    let last: { e: number; n: number; y: number; p: FieldPoint; L: Levels } | null = null;
    (window as unknown as { __wyomingSound?: unknown }).__wyomingSound = { at: (e: number, n: number) => fieldAt(f, e, n), last: () => last };
    const tick = () => {
      const h = (window as unknown as { __island?: { handle?: Handle | null } }).__island?.handle;
      const eye = h?.pose?.().eye;
      if (!eye || !bed) return;
      const [e, n] = worldToEN(eye[0], eye[2]);
      const p = fieldAt(f, e, n);
      const L = wyomingMix(p, eye[1]);
      bed.place(L);
      last = { e, n, y: eye[1], p, L };
    };
    tick();
    timer = window.setInterval(tick, 100);
  });
  return {
    set(v: number, s = 1) { level = v; bed?.set(v, s); },
    stop(s = 1) { stopped = true; clearInterval(timer); bed?.stop(s); },
  };
}
