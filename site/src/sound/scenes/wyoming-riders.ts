// His family's horses heard in the Wyoming room's ride (W1, November 6, 2026). Jack, of the island's riders on
// November 5: "If there is horse audio, it is very, very quiet. I can't hear the horses moving or the hooves moving."
// (docs/ideation/2026-11-05-launch-day-recording-and-site-review.verbatim.md:145). The room's file of six (the wrangler,
// his mother, his brother, his sister, Jack, his father: lab/_wyoming-room-riders.ts) rides the trail strip on the
// page's left, under the rail's words; until now it made no sound. The island's own recordings and its own way of
// laying them (scenes/wyoming-emitters.ts), on the room's page instead of in a field:
// - HOOVES on the trail's dust: every footfall of every horse in the window, laid on the audio clock ahead of the frame
//   that draws it, at the walk clip's own four beats (the near hind at 0.85 of its cycle, the near fore 0.10, the off
//   hind 0.35, the off fore 0.60), each from the island's bank of twelve takes of two horses walking a dirt road, a
//   take at random, its pitch and level varied a little. The riders file writes each horse's ground point on the page,
//   its walk's phase and rate with the frame's clock (islands/touches/sources.ts 'room-riders'); this lays the beats a
//   fifth of a second ahead, LAG after the landing (the frame that draws a hoof down is shown a frame or so after its
//   own clock, and a hoof ten metres off is heard 30 ms after it is seen). PLACED ON THE FILE where it is in the window,
//   as the fire's crackle is on the fire (wyoming-fire.ts): a horse whole within 0.15 of a window of the window's
//   middle, a cosine down to nothing 0.62 of a window off (at the window's edge -7 dB; a horse just out of the window
//   faint, one an eighth of a window out silent), panned by its place across the window. A horse in under a
//   photograph at the path's ends (where the dust is not drawn either) is heard muffled, as if through it.
// - A SNORT now and then: one of the horses in the window, the first 4 to 10 s after the file comes into it, then
//   every 12 to 30 s while it stays (the island's bank of five snorts).
// - THE GREETING (the visitor's: the riders file cues 'wy-fam-hello' as the rider nearest the pointer looks up and
//   his horse shakes its head): the bridle's rings jingling as the head shakes (wy-tack-bank.m4a: a bridle's Foley,
//   CHallSmith, f/870711, CC0; CREDITS.md) and a soft snort a beat into it, at the horse.
// All on the beds' bus (the file's own clock; the greeting at the horse's own level), under the ride's bed: a footfall
// stands out of the wind as a transient does, so the hooves are noticed at a level under it (the levels below,
// measured: tools/sound/default-check.mjs, the room's ride). Its recordings come after the room's bed is made, and
// the code that lays them with them (none of it on the way to the room's first sound).
// Switches: ?famhooves=0 (none of it), ?famhooves=quiet (5 dB down: the level as first built), ?famhooves=loud (5 dB up).
// (the proxy's walk of 9ff66332, H1) The default is 5 dB over the level first built: there they sat 6.3 LU under the
// ride's bed and added 0.9 LU to the passage, under the wind, against his "I can't hear the horses".
import type { CueDetail } from '../cue';
import type { SceneEnv } from '../index';
import type { Mix } from '../mix';
import { recording } from '../recorded';
import { gainNode } from '../synth';
import { bank, type Bank, type BankSpec } from '../takes';

/** The levels (a footfall or a snort at its peak of 0.9, a jingle with its loudest 100 ms at -16 dBFS, on the room's
 *  beds' bus), set by measuring them against the ride's bed:
 *  - hoof: a footfall's gain, whole (a horse at the window's middle), varied by -2 to +1.5 dB a footfall;
 *  - hidden: the share of it under a photograph, and that muffle's low-pass (Hz);
 *  - snort: the file's own snorts; hello, jingle: the greeting's snort and rings; wet: the sends into the valley's space. */
export const RIDERS_SOUND = {
  hoof: 0.21, hidden: 0.45, hiddenHz: 1800, hoofWet: 0.05,
  snort: 0.3, hello: 0.32, jingle: 0.28, snortWet: 0.08,
  /** the mean seconds between the file's snorts while it is in the window (and the first, after it comes in) */
  snortEvery: [12, 30] as const, snortFirst: [4, 10] as const,
};
/** The greeting's rings (kind, start in the file, length), cut by cut_tack.py (CREDITS.md). */
export const TACK_BANK: BankSpec = { file: 'wy-tack-bank.m4a', takes: [['jingle', 0.05, 0.61], ['jingle', 0.96, 0.53], ['jingle', 1.79, 0.45]] };
/** the walk clip's four footfalls, as phases of its cycle (riders.ts SOUND) */
const BEATS = [0.1, 0.35, 0.6, 0.85];
/** seconds laid ahead each tick (the tick is TICK s; a late timer still finds them laid) */
const LOOKAHEAD = 0.2, TICK = 0.06;
/** seconds after a hoof's landing it is heard (the frame that draws it is shown a frame or so later) */
const LAG = 0.02;
/** a horse's body over its ground point on the page (CSS px: about 0.9 m up under the room's 45 degree lens) */
const BODY = 65;

/** A horse's place in the window: whole within 0.15 of a window of its middle, a cosine down to nothing 0.62 of a
 *  window off (d in windows, from the middle). */
export function nearWindow(d: number): number {
  const x = (Math.abs(d) - 0.15) / 0.47;
  return x <= 0 ? 1 : x >= 1 ? 0 : Math.cos((Math.PI / 2) * x);
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const db = (v: number) => 10 ** (v / 20);
const panAt = (x: number) => clamp(((x / (innerWidth || 1)) * 2 - 1) * 0.6, -0.6, 0.6);

/** What was laid, for the checks: the last 400 footfalls (rider, beat, audio time, the landing's page time in ms,
 *  gain, place in the window). */
interface Laid { i: number; b: number; at: number; land: number; g: number; x: number; y: number; open: boolean }
type Sources = typeof import('../../islands/touches/sources');
type SpaceM = typeof import('../space');

export function wyomingRiders(m: Mix, env: SceneEnv) {
  const c = m.ctx;
  const q = env.query;
  const mode = q.get('famhooves');
  const on = mode !== '0' && q.get('family') !== '0';
  const trim = mode === 'quiet' ? 1 : mode === 'loud' ? db(10) : db(5);
  let H: AudioBuffer[] = [], S: AudioBuffer[] = [];
  let tack: Bank | null = null;
  let src0: Sources | null = null, sp: SpaceM | null = null;
  let stopped = false, begun = false, timer = 0, held = false;
  const out = gainNode(c, trim);
  out.connect(m.beds);
  const muffle = c.createBiquadFilter();
  muffle.type = 'lowpass'; muffle.frequency.value = RIDERS_SOUND.hiddenHz; muffle.Q.value = 0.5;
  muffle.connect(out);
  const until = new Float64Array(6);
  const lastAt = new Float64Array(24).fill(-1);
  let snortAt = 0;
  const laid: Laid[] = [];
  const hellos: { i: number; at: number; jingle: number }[] = [];
  const dbg = { ready: false, footfalls: 0, snorts: 0, hellos: 0, inView: 0, fresh: false, best: 0 };

  const play = (buf: AudioBuffer, at: number, gain: number, pan: number, rate: number, hidden: boolean, wet: number): void => {
    const s = c.createBufferSource();
    s.buffer = buf;
    s.playbackRate.value = rate;
    const g = gainNode(c, gain);
    const p = c.createStereoPanner();
    p.pan.value = pan;
    s.connect(g).connect(p).connect(hidden ? muffle : out);
    let w: GainNode | null = null;
    if (wet > 0 && !hidden) { w = gainNode(c, wet * trim); g.connect(w).connect(m.wet); }
    s.start(at);
    s.onended = () => { for (const n of [s, g, p, w]) try { n?.disconnect(); } catch {} };
  };

  const tick = (): void => {
    if (stopped || !src0 || !sp) return;
    timer = window.setTimeout(tick, TICK * 1000);
    const src = src0.readSource('room-riders');
    const pnow = performance.now();
    const t = c.currentTime, horizon = t + LOOKAHEAD;
    const fresh = !!src && pnow - src.at < 400 && c.state === 'running';
    dbg.fresh = fresh;
    if (!src || !fresh || held || !H.length) { until.fill(horizon); dbg.inView = 0; return; }
    const vh = innerHeight || 1, sx = scrollX, sy = scrollY;
    const aw = sp.audioTimeOf(c, src.at, pnow) + LAG;
    let best = 0, bestI = -1, inView = 0;
    for (let i = 0; i < src.n; i++) {
      const ph = src.v[i * 3], w = src.v[i * 3 + 1], open = src.v[i * 3 + 2] > 0.5;
      if (!src.on[i]) { until[i] = horizon; continue; }
      const x = src.p[i * 3] - sx, y = src.p[i * 3 + 1] - BODY - sy;
      const near = nearWindow((y - vh / 2) / vh);
      if (near > 0.3 && open && near > best) { best = near; bestI = i; }
      if (near > 0) inView++;
      if (!(w > 0.05) || near <= 0.005) { until[i] = horizon; continue; }
      const from = Math.max(until[i], t);
      const pan = panAt(x);
      for (let b = 0; b < 4; b++) {
        const f = BEATS[b];
        // the k-th time the phase passes f after `from`: aw + (f - ph + k) / w
        let n = Math.floor((from - aw) * w + ph - f) + 1;
        for (let at = aw + (f - ph + n) / w; at <= horizon; n++, at = aw + (f - ph + n) / w) {
          // (a beat laid last tick and found again a hair later, the phase rewritten by the frames between; a hoof's
          // next landing is a stride on)
          if (at <= from || at - lastAt[i * 4 + b] < 0.1) continue;
          lastAt[i * 4 + b] = at;
          const g = RIDERS_SOUND.hoof * near * (open ? 1 : RIDERS_SOUND.hidden) * db(rand(-2, 1.5));
          play(H[(Math.random() * H.length) | 0], Math.max(t, at), g, pan, rand(0.95, 1.05), !open, RIDERS_SOUND.hoofWet);
          dbg.footfalls++;
          // (the landing on the page's clock: the source's frame and the phase still to go)
          laid.push({ i, b, at, land: src.at + ((f - ph + n) / w) * 1000, g, x: Math.round(x), y: Math.round(y), open });
          if (laid.length > 400) laid.shift();
        }
      }
      until[i] = horizon;
    }
    dbg.inView = inView; dbg.best = best;
    // the file's own snorts: one of the horses in the window, now and then
    if (S.length && bestI >= 0) {
      if (!snortAt) snortAt = pnow + rand(RIDERS_SOUND.snortFirst[0], RIDERS_SOUND.snortFirst[1]) * 1000;
      else if (pnow >= snortAt) {
        snortAt = pnow + rand(RIDERS_SOUND.snortEvery[0], RIDERS_SOUND.snortEvery[1]) * 1000;
        const x = src.p[bestI * 3] - sx;
        play(S[(Math.random() * S.length) | 0], t + 0.02, RIDERS_SOUND.snort * best * db(rand(-3, 1)), panAt(x), rand(0.94, 1.06), false, RIDERS_SOUND.snortWet);
        dbg.snorts++;
      }
    } else if (!inView) snortAt = 0;
  };

  /** Load and start (the room's own bed first: wyoming-room.ts calls this once its loops are made). */
  const begin = (): void => {
    if (begun || stopped) return;
    begun = true;
    if (!on) { dbg.ready = true; return; }
    tack = bank(c, TACK_BANK);
    void (async () => {
      const [sources, space, { WY_FILES, WY_BANKS }] = await Promise.all([import('../../islands/touches/sources'), import('../space'), import('./wyoming-emitters')]);
      const [hb, sb] = await Promise.all([recording(c, WY_FILES.hooves), recording(c, WY_FILES.snorts)]);
      if (stopped) return;
      await space.warm(c, [], [[hb, ...WY_BANKS.hooves], [sb, ...WY_BANKS.snorts]]);
      if (stopped) return;
      H = hb ? space.bankOf(c, hb, ...WY_BANKS.hooves) : [];
      S = sb ? space.bankOf(c, sb, ...WY_BANKS.snorts) : [];
      src0 = sources; sp = space;
      dbg.ready = true;
      tick();
    })().catch(() => { dbg.ready = true; });
  };

  const debug = () => ({ ...dbg, on, mode: mode ?? 'default', held, laid: laid.length });
  /** checks: the footfalls laid (copies) */
  debug.laid = () => laid.map((e) => ({ ...e }));
  /** checks: the greetings heard (the rider, the snort's audio time, the rings' take or -1) */
  debug.hellos = () => hellos.map((e) => ({ ...e }));
  /** checks: the riders' source as written (phases, rates, places), a copy */
  debug.src = () => { const s = src0?.readSource('room-riders'); return s ? { at: s.at, t: s.t, on: [...s.on], p: [...s.p], v: [...s.v] } : null; };
  /** checks: the hooves and snorts held silent (the ride's bed alone with the file in view) */
  debug.hold = (v: boolean) => { held = v; };
  (window as unknown as { __wyRidersSound?: typeof debug }).__wyRidersSound = debug;

  return {
    begin,
    cue(name: string, d: CueDetail): boolean {
      if (name !== 'wy-fam-hello') return false;
      if (!on || !S.length || !sp) return true;
      const t0 = Number(d.t0 ?? performance.now()), toss = Number(d.toss ?? 0.12);
      if ((performance.now() - t0) / 1000 > 0.6) return true;
      // the horse's head shake: its rings as it starts, a soft snort a beat in
      const at = Math.max(c.currentTime + 0.005, sp.audioTimeOf(c, t0 + toss * 1000) + LAG);
      const vh = innerHeight || 1;
      const near = Math.max(0.5, nearWindow((Number(d.y ?? vh / 2) - vh / 2) / vh));
      const pan = panAt(Number(d.x ?? innerWidth / 2));
      const r = tack?.play('jingle', out, at, { gain: RIDERS_SOUND.jingle * near * db(rand(-1.5, 0.5)), pan, rate: rand(0.97, 1.03), wet: m.wet, wetGain: RIDERS_SOUND.snortWet * trim });
      play(S[(Math.random() * S.length) | 0], at + 0.12, RIDERS_SOUND.hello * near * db(rand(-1.5, 0.5)), pan, rand(0.97, 1.05), false, RIDERS_SOUND.snortWet);
      dbg.hellos++;
      hellos.push({ i: Number(d.i ?? -1), at, jingle: r ? r.take : -1 });
      if (hellos.length > 20) hellos.shift();
      return true;
    },
    stop(): void {
      stopped = true;
      clearTimeout(timer);
      const t = c.currentTime;
      out.gain.setTargetAtTime(0, t, 0.1);
      window.setTimeout(() => { try { out.disconnect(); muffle.disconnect(); } catch {} }, 1200);
    },
  };
}
