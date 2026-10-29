// The review page's candidates ("Sound: pick by ear", October 29, 2026): for each of the ten moments, two or three
// ways it could sound, each a few seconds of the moment rendered through the site's own synthesis, scenes and mix
// (site/src/sound/), at the site's loudness. tools/sound/render.mjs bundles this and calls render(id).
// Where a moment has a scene (Abisko's room, its island) the candidate drives that scene with a made-up state (a
// scroll through photographs of different winds, a drag, clicks), so it sounds as the room does.
import { brook, lakeEdge, rain, river, roomTone, sage, sand, snow, surf, wind } from '../../site/src/sound/beds';
import { createMix, type Mix, type SPACES } from '../../site/src/sound/mix';
import { abiskoBeds, type DayKind } from '../../site/src/sound/scenes/abisko';
import { abiskoIsland } from '../../site/src/sound/scenes/islands';
import { candleBuffer, dragVoice, dropBuffer, iceCrack, matchBuffer, stoneBuffer, thumpBuffer, thumperBuffer, wakeVoice, whoosh, worm, wormRise, type CandleKind, type CrackKind, type MatchKind, type ThumperKind, type WakeKind, type WormKind, type WormKind2 } from '../../site/src/sound/shots';
import { biquad, playBuffer, rng } from '../../site/src/sound/synth';

interface Sample { id: string; seconds: number; space?: keyof typeof SPACES; build(ctx: BaseAudioContext, m: Mix): void }

const ABC = 'abc';
/** A hand scrubbing back and forth for `secs`: speed rising and falling, direction turning each half. */
const scrubAt = (t: number, secs: number) => ({ speed: Math.abs(Math.sin((Math.PI * 2 * t) / secs)) ** 1.5, dir: Math.sign(Math.cos((Math.PI * 2 * t) / secs)) });

/** Abisko's day, scrolled: four photographs' recorded winds in turn (m/s; 21 to 23 March ran 0.18 to 3.58). */
const DAY_WINDS: [number, number][] = [[0, 0.3], [4.5, 2.4], [9, 3.6], [13.5, 1.0]];

const S: Sample[] = [
  // 1. Enter: the descent from an island to its room (Abisko's island under it, then the 3.5 s flight down)
  ...(['air', 'deep', 'breath'] as const).map((kind, i) => ({
    id: `enter-${ABC[i]}-${kind}`, seconds: 7.5, space: 'lake' as const,
    build: (c: BaseAudioContext, m: Mix) => {
      const isl = abiskoIsland(m, 'wind');
      // (the bed fades as the page's does: from the press, over most of the descent)
      setAt(c, 2.5, () => isl.set(0, 3.5 * 0.7));
      whoosh(c, m.fx, 2.52, { dur: 3.9, kind, peak: 0.62, gain: 1.4 });
    },
  })),

  // 2. Abisko's island: its air, and one click on the ice at 8 s
  ...(['wind', 'still'] as const).map((kind, i) => ({
    id: `abisko-island-${ABC[i]}-${kind}`, seconds: 16, space: 'lake' as const,
    build: (c: BaseAudioContext, m: Mix) => {
      abiskoIsland(m, kind);
      iceCrack(c, m.fx, m.wet, 8, { kind: 'sing', strength: 0.85, pan: 0.2, seed: 5 });
    },
  })),

  // 3. Wyoming's island: the Snake River's bend under the Tetons, 4 pm, wind 3.1 m/s in the sage
  { id: 'wyoming-island-a-river', seconds: 14, build: (c, m) => { brook(c, m.beds, { size: 0.55, level: 0.55, fadeIn: 1.5 }); wind(c, m.beds, { strength: 0.18, brightness: 0.4, whistle: 0, fadeIn: 1.5, seed: 41 }); } },
  { id: 'wyoming-island-b-sage', seconds: 14, build: (c, m) => { wind(c, m.beds, { strength: 0.4, brightness: 0.65, whistle: 0.1, gustiness: 0.75, fadeIn: 1.5, seed: 42 }); brook(c, m.beds, { size: 0.5, level: 0.4, fadeIn: 1.5 }); } },
  {
    id: 'wyoming-island-c-broad', seconds: 14,
    build: (c, m) => {
      // the river heard from the bluff: broad, deep, its plips lost in the distance
      const lp = biquad(c, 'lowpass', 1400, 0.6);
      lp.connect(m.beds);
      brook(c, lp, { size: 1, level: 0.55, fadeIn: 1.5 });
      wind(c, m.beds, { strength: 0.25, brightness: 0.5, whistle: 0, fadeIn: 1.5, seed: 43 });
    },
  },

  // 4. Abisko's room by day: the snow, following four photographs' recorded winds as the page scrolls
  ...(['fine', 'drift', 'wind'] as DayKind[]).map((kind, i) => ({
    id: `abisko-day-${ABC[i]}-${kind}`, seconds: 18, space: 'lake' as const,
    build: (c: BaseAudioContext, m: Mix) => {
      void c;
      const b = abiskoBeds(m, { day: kind, startNight: 0 });
      for (const [t, w] of DAY_WINDS) setAt(c, t, () => b.set(0, w, 0, t === 0 ? 1.2 : 1.5));
    },
  })),

  // 5. Abisko's room: the visitor cracks the ice, three clicks over the day's snow
  ...(['sing', 'boom', 'snap'] as CrackKind[]).map((kind, i) => ({
    id: `abisko-ice-${ABC[i]}-${kind}`, seconds: 12, space: 'lake' as const,
    build: (c: BaseAudioContext, m: Mix) => {
      const b = abiskoBeds(m, { day: 'drift', startNight: 0 });
      setAt(c, 0, () => b.set(0, 1.2, 0, 1));
      [[1.2, 1, -0.3], [4.6, 0.7, 0.35], [8, 0.45, 0]].forEach(([t, s, p], k) => iceCrack(c, m.fx, m.wet, t, { kind, strength: s, pan: p, seed: k + 3 }));
    },
  })),

  // 6. Abisko's room at night: dragging the aurora's scrubber over the still night (no wind, no snow on screen)
  ...(['none', 'air', 'fizz'] as const).map((kind, i) => ({
    id: `abisko-aurora-${ABC[i]}-${kind}`, seconds: 11, space: 'lake' as const,
    build: (c: BaseAudioContext, m: Mix) => {
      const b = abiskoBeds(m, { startNight: 1 });
      setAt(c, 0, () => b.set(1, 1, 0, 0.5));
      if (kind === 'none') return;
      const v = dragVoice(c, m.fx, kind, 7);
      for (let t = 1; t < 8.5; t += 0.03) { const s = scrubAt(t - 1, 3.75); v.set(s.speed * 0.85, s.dir, t); }
      v.set(0, 0, 8.6);
    },
  })),

  // 7. Elevation (High places): the dawn lake at Hallstatt, the pointer's wake and a stone on a click
  ...(['plip', 'lap', 'stone'] as const).map((kind, i) => ({
    id: `elevation-lake-${ABC[i]}-${kind === 'stone' ? 'stone-only' : kind}`, seconds: 13, space: 'valley' as const,
    build: (c: BaseAudioContext, m: Mix) => {
      lakeEdge(c, m.beds, { calm: 0.8, level: 0.7, fadeIn: 1 });
      const r = rng(70 + i);
      // two passes of the hand through the water: a ring laid every 90 ms or so at speed
      for (const [a, b] of [[1, 5], [8, 10.2]]) {
        for (let t = a; t < b; t += kind === 'lap' ? 0.32 + 0.2 * r() : 0.09 + 0.08 * r()) {
          const sp = Math.sin((Math.PI * (t - a)) / (b - a));
          if (kind === 'stone') continue;
          playBuffer(c, dropBuffer(c, kind, 0.35 + 0.5 * sp, Math.floor(r() * 1e4)), m.fx, t, { gain: kind === 'plip' ? 0.5 : 0.9, pan: (t - a) / (b - a) - 0.5 });
        }
      }
      for (const t of [6.4, 11]) {
        const st = stoneBuffer(c, 1, Math.floor(t));
        playBuffer(c, st, m.fx, t, { gain: 1, pan: 0.1 });
        playBuffer(c, st, m.wet, t, { gain: 0.3 });
      }
    },
  })),

  // 8. Arrakis (Sand to sea): a thumper planted, its thumps every 0.8 s, the worm coming, the breach at 6.8 s
  ...(['deep', 'roar', 'far'] as WormKind[]).map((kind, i) => ({
    id: `arrakis-worm-${ABC[i]}-${kind}`, seconds: 16, space: 'open' as const,
    build: (c: BaseAudioContext, m: Mix) => {
      wind(c, m.beds, { strength: 0.32, brightness: 0.6, whistle: 0.1, fadeIn: 1, seed: 81 });
      snow(c, m.beds, { density: 0.4, drift: 0.8, brightness: 0.3, level: 0.6, fadeIn: 1, seed: 82 }); // blown sand: the same grains' physics
      for (let k = 0; k < 7; k++) playBuffer(c, thumpBuffer(c, 1, k + 1), m.fx, 1 + 0.8 * k, { gain: kind === 'far' ? 0.45 : 0.6 });
      worm(c, m.fx, 1, { dur: 5.8, kind, gain: kind === 'far' ? 0.6 : 0.6, pan: 0.15 });
      // the dive: sand pouring back as it goes under (the room's hold 2.2 s, then the dive)
      whoosh(c, m.fx, 9.2, { dur: 4, kind: 'deep', peak: 0.3, gain: kind === 'far' ? 0.5 : 0.8, seed: 83 });
    },
  })),

  // 9. Holy Cities, Jerusalem: lighting candles on the nave's floor, under the nave's hush
  ...(['catch', 'match', 'clink'] as CandleKind[]).map((kind, i) => ({
    id: `holy-candle-${ABC[i]}-${kind}`, seconds: 13, space: 'nave' as const,
    build: (c: BaseAudioContext, m: Mix) => {
      roomTone(c, m.beds, { level: 0.5, fadeIn: 1 });
      [1.2, 5.2, 9.2].forEach((t, k) => {
        const b = candleBuffer(c, kind, k + 1);
        playBuffer(c, b, m.fx, t, { gain: 1.8, pan: [-0.3, 0.25, 0][k] });
        playBuffer(c, b, m.wet, t, { gain: 1.2 });
      });
    },
  })),

  // 10. Australia: from the coast (surf) through the fog bank rising (5 to 9 s) to the Blue Mountains' valley
  ...(['swallow', 'lift', 'hush'] as const).map((kind, i) => ({
    id: `australia-fog-${ABC[i]}-${kind}`, seconds: 17, space: 'valley' as const,
    build: (c: BaseAudioContext, m: Mix) => {
      const lp = biquad(c, 'lowpass', 12000, 0.5);
      const sea = c.createGain();
      lp.connect(sea).connect(m.beds);
      surf(c, lp, { distance: 0.35, level: 1, fadeIn: 1, period: 7 });
      // the fog closes over the sea: it darkens and goes
      lp.frequency.setValueAtTime(12000, 5); lp.frequency.exponentialRampToValueAtTime(kind === 'hush' ? 300 : 500, 9);
      sea.gain.setValueAtTime(1, 5); sea.gain.linearRampToValueAtTime(0, 9.5);
      if (kind !== 'hush') whoosh(c, m.fx, 4.8, { dur: 5, kind: kind === 'swallow' ? 'deep' : 'air', peak: 0.55, gain: kind === 'swallow' ? 0.9 : 1, seed: 91 });
      if (kind === 'lift') {
        const w = wind(c, m.beds, { strength: 0.5, brightness: 0.5, whistle: 0.2, level: 0, seed: 92 });
        setAt(c, 4.5, () => w.set(1, 2)); setAt(c, 8.5, () => w.set(0.25, 3));
      }
      // the valley: the shower on the trees, under fog
      const rn = rain(c, m.beds, { heavy: kind === 'lift' ? 0.6 : 0.3, leaves: 0.8, level: 0, seed: 93 });
      setAt(c, 8.2, () => rn.set(kind === 'hush' ? 0.7 : 1, 2.5));
    },
  })),

  // ---- Round two (October 29, afternoon): the four moments Jack sent back ----

  // 3. Wyoming's island, again: calmer and quieter, the river fainter, the sage's wind, real water
  { id: 'wyoming-r2-a-far', seconds: 16, build: (c, m) => { river(c, m.beds, { distance: 0.65, level: 0.4, fadeIn: 2 }); sage(c, m.beds, { strength: 0.3, gustiness: 0.6, level: 0.45, fadeIn: 2, seed: 61 }); } },
  { id: 'wyoming-r2-b-sage', seconds: 16, build: (c, m) => { sage(c, m.beds, { strength: 0.55, gustiness: 0.8, level: 0.7, fadeIn: 2, seed: 62 }); river(c, m.beds, { distance: 0.9, level: 0.3, fadeIn: 2 }); } },
  { id: 'wyoming-r2-c-quiet', seconds: 16, build: (c, m) => { river(c, m.beds, { distance: 1, level: 0.3, fadeIn: 2 }); sage(c, m.beds, { strength: 0.22, gustiness: 0.9, level: 0.45, fadeIn: 2, seed: 63 }); } },

  // 7. Elevation's lake, again: the hand dragged through the water (two passes), a click's stone after each
  ...(['wake', 'paddle', 'trail'] as WakeKind[]).map((kind, i) => ({
    id: `elevation-r2-${ABC[i]}-${kind}`, seconds: 13, space: 'valley' as const,
    build: (c: BaseAudioContext, m: Mix) => {
      lakeEdge(c, m.beds, { calm: 0.8, level: 0.7, fadeIn: 1 });
      const v = wakeVoice(c, m.fx, kind, 7 + i);
      for (const [a, b] of [[1, 5], [8, 10.2]]) {
        for (let t = a; t < b; t += 0.03) v.set(0.9 * Math.sin((Math.PI * (t - a)) / (b - a)) ** 0.8, b - a > 3 ? 1 : -1, t);
        v.set(0, 0, b);
      }
      for (const t of [6.4, 11]) {
        const st = stoneBuffer(c, 1, Math.floor(t));
        playBuffer(c, st, m.fx, t, { gain: 1, pan: 0.1 });
        playBuffer(c, st, m.wet, t, { gain: 0.3 });
      }
    },
  })),

  // 8. Arrakis, again: a sound-alike after Dune: Part Two built from scratch (no film audio). The dunes toy's own
  // timeline: the thumper planted at 1 s and beating every 0.8 s through the approach (2.6 s) and the sink (3.2 s),
  // the breach at 6.8 s, the hold, the dive at 11.4 s
  ...([['machine', 'growl'], ['heavy', 'cavern'], ['far', 'far']] as [ThumperKind, WormKind2][]).map(([th, wk], i) => ({
    id: `arrakis-r2-${ABC[i]}-${th}`, seconds: 18, space: 'open' as const,
    build: (c: BaseAudioContext, m: Mix) => {
      const bed = sand(c, m.beds, { wind: 0.55, level: 0.8, fadeIn: 1, seed: 84 + i });
      const beat = thumperBuffer(c, th, 3 + i);
      for (let k = 0; k < 8; k++) {
        const t = 1 + 0.8 * k;
        // through the sink the thumper rides down into the hole: each beat fainter
        const sinking = Math.max(0, Math.min(1, (t - 3.6) / 3.2));
        playBuffer(c, beat, m.fx, t, { gain: (th === 'far' ? 0.45 : 0.75) * (1 - 0.7 * sinking), pan: -0.1 });
      }
      setAt(c, 2.1, () => bed.stir(0.6, 1.5));
      setAt(c, 3.6, () => bed.stir(1, 2));
      setAt(c, 9.2, () => bed.stir(0.3, 2));
      setAt(c, 15, () => bed.stir(0, 3));
      wormRise(c, m.fx, m.wet, 1, { kind: wk, gain: th === 'far' ? 0.2 : 0.26, pan: 0.15, seed: 5 + i });
    },
  })),

  // 9. Jerusalem's nave, again: a match struck to light a candle, three candles
  ...(['match', 'shake', 'close'] as MatchKind[]).map((kind, i) => ({
    id: `holy-r2-${ABC[i]}-${kind}`, seconds: 14, space: 'nave' as const,
    build: (c: BaseAudioContext, m: Mix) => {
      roomTone(c, m.beds, { level: 0.3, fadeIn: 1 });
      [0.8, 5.2, 9.6].forEach((t, k) => {
        const b = matchBuffer(c, kind, k + 1);
        playBuffer(c, b, m.fx, t, { gain: 1.4, pan: [-0.3, 0.25, 0][k] });
        playBuffer(c, b, m.wet, t, { gain: kind === 'close' ? 0.4 : 0.9 });
      });
    },
  })),
];

/** Offline, "later" is a scheduled change: a suspend at that time, the change, and on. */
const pendingAt: { t: number; fn: () => void }[] = [];
function setAt(_c: BaseAudioContext, t: number, fn: () => void) { pendingAt.push({ t, fn }); }

export function list() { return S.map(({ id, seconds }) => ({ id, seconds })); }

export async function render(id: string, sr: number) {
  const s = S.find((x) => x.id === id);
  if (!s) throw new Error(`no sample ${id}`);
  const ctx = new OfflineAudioContext(2, Math.round(s.seconds * sr), sr);
  const m = createMix(ctx, s.space ?? 'open');
  pendingAt.length = 0;
  s.build(ctx, m);
  // the changes a page makes while it plays (a new photograph's wind), at their times; a suspend's time is rounded
  // to the render quantum (128 frames)
  const byT = new Map<number, (() => void)[]>();
  for (const p of pendingAt) {
    const q = Math.round((p.t * sr) / 128) * 128 / sr;
    if (q <= 0) { p.fn(); continue; }
    byT.set(q, [...(byT.get(q) ?? []), p.fn]);
  }
  for (const [t, fns] of byT) void ctx.suspend(t).then(() => { for (const f of fns) f(); void ctx.resume(); });
  // fade the render's last half second, so a bed cut at the end does not click
  m.master.gain.setValueAtTime(m.master.gain.value, s.seconds - 0.6);
  m.master.gain.linearRampToValueAtTime(0, s.seconds - 0.05);
  const buf = await ctx.startRendering();
  const L = buf.getChannelData(0), R = buf.getChannelData(1);
  const pcm = new Int16Array(L.length * 2);
  let peak = 0;
  for (let i = 0; i < L.length; i++) {
    peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
    pcm[2 * i] = Math.max(-1, Math.min(1, L[i])) * 32767;
    pcm[2 * i + 1] = Math.max(-1, Math.min(1, R[i])) * 32767;
  }
  const bytes = new Uint8Array(pcm.buffer);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { pcm: btoa(bin), peak };
}
