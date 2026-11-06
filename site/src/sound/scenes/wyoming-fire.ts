// The Wyoming room's fire in sound (N40, November 6, 2026; Jack, that morning: "I like the updated fire. We need some
// fire crackling noises, which I don't think we have right now. Also, something for the noise the boot would make when
// it's getting branded, but I like that whole section. Also, maybe guitars strumming when you hover over them"). The
// fire is the pit of lab/_wyoming-room-night.ts (THE PIT: the stone ring among the benches, the child's boot, the
// iron in the coals, a guitar on two benches). Three sounds, all recordings (CREDITS.md, "The Wyoming room's fire"):
// - THE CRACKLE: a small campfire recorded close (kyles, f/453784, CC0), looped, on the beds' bus. It is placed on the
//   fire: whole while the fire's ring stands near the window's middle, falling away as the ring goes up or down the
//   window and gone 0.8 of a window off, so it comes up through the fire's open stretch, where the fire burns alone; under
//   the fire's photograph rows it stays, quieter (FIRE_SOUND.rows); out of the fire's part, nothing. It follows the
//   drawn fire's stoke (the room's own state: a pointer resting on the fire, a click, the iron drawn out): louder,
//   brighter and a little quicker. Now and then a louder pop (lone pops of another campfire, HECKFRICKER, f/729395,
//   CC0), more often stoked. These are the fire's own: they play on its clock, not the visitor's.
// - THE BRAND: a hot iron's sizzle as it meets the boot's leather (a hot knife into butter, Clearwavsound, f/541034,
//   CC BY 3.0), with a tiny press of the leather (Crinkem, f/501015, CC0), at the act's moment of contact (the act's
//   PRESS key, 1.85 s after the click that starts it: the iron's brand end reaches the boot and the puff begins),
//   held while the iron is pressed and fading as it lifts (the act's next key, 2.55 s). Once an act: only the click
//   that starts an act sends it (the page's cue 'wy-fire-act'). The iron drawn out of the coals at the click knocks
//   a pop out of them.
// - THE GUITARS: a pointer coming onto either guitar strums it (the page's cue 'wy-guitar', once each time it comes on
//   and not again within the page's cool-down; a tap or a click strums it too). Each guitar has its own three takes:
//   the west bench's, open chords strummed down once on one acoustic guitar (C, Em and G; eqavox, f/683953, CC0); the
//   north bench's, a G on a Yamaha FG-151 (Black_River_Phonogram, f/420954), the open strings strummed (FenrirFangs,
//   f/234738) and a C played slowly (spitefuloctopus, f/315706), all CC0. All in tune with A440 and in G's key, so two
//   guitars strummed one after the other agree; played at their own pitch (a take's usual 4% of chance would put a
//   chord out of tune). A guitar strummed again stops its last chord, as a hand on the strings does. Panned to the
//   guitar's side of the window.
// Switches: ?firesound=0 (no crackle and no pops), ?brandsound=0 (no sizzle), ?guitarsound=0 (no strums).
import type { CueDetail } from '../cue';
import type { SceneEnv } from '../index';
import type { Mix } from '../mix';
import { loopRecording, recording, warmLoops } from '../recorded';
import { gainNode } from '../synth';
import { bank, logToy, type BankSpec, type Played } from '../takes';

export const FIRE_BED = 'wy-fire-453784.m4a';
/** The fire's takes (kind, start in the file, length), cut by the fire's cutting script (CREDITS.md). */
export const FIRE_BANK: BankSpec = {
  file: 'wy-fire-bank.m4a',
  takes: [['pop', 0.05, 0.35], ['pop', 0.7, 0.35], ['pop', 1.35, 0.35], ['pop', 2.0, 0.35], ['pop', 2.65, 0.35], ['pop', 3.3, 0.35], ['sizzle', 3.95, 1.9025], ['sizzle', 6.1525, 1.41], ['press', 7.8625, 0.25], ['g1', 8.4125, 2.6787], ['g1', 11.3912, 2.665], ['g1', 14.3562, 2.6575], ['g2', 17.3137, 2.665], ['g2', 20.2787, 2.675], ['g2', 23.2537, 2.26]],
};

/** The fire's levels (the crackle's loop arrives at RMS 0.1, a take with its loudest 100 ms at -16 dBFS), set by
 *  measuring them over the room's bed at the fire (tools/sound/default-check.mjs, the room's fire checks):
 *  - crackle: its gain whole (the ring at the window's middle, unstoked); rows: the share of it under the fire's rows;
 *  - stoke: the crackle times (1 + this x the square root of the drawn fire's stoke, 0..1: a pointer resting on the
 *    fire 0.3, +3.5 dB; a click 0.8, +5.1; the iron drawn out 0.9, +5.3); hz: its low-pass from unstoked to stoked;
 *    rate: its speed stoked;
 *  - pop: a pop's gain at the crackle's whole level; popEvery: the mean seconds between pops, unstoked and stoked;
 *  - sizzle, press: the brand's takes; strum: a guitar's; their sends into the valley's space. */
export const FIRE_SOUND = {
  crackle: 0.22, rows: 0.4, stoke: 0.9, hz: [7500, 14000], rate: 0.05,
  pop: 0.4, popStoke: 0.3, popEvery: [7, 1.6], popWet: 0.06,
  sizzle: 3.5, press: 1.9, brandWet: 0.04,
  strum: 2.6, strumWet: 0.1,
};

/** The crackle's place on the page: whole within 0.1 of a window of the window's middle, a cosine down to nothing 0.8
 *  of a window off (half a window off, the ring at the window's foot or top: -4 dB; once the ring is out of the window
 *  by a third of it, nothing but the rows' share). */
export function nearFire(d: number): number {
  const x = (Math.abs(d) - 0.1) / 0.7;
  return x <= 0 ? 1 : x >= 1 ? 0 : Math.cos((Math.PI / 2) * x);
}

interface FireState { stoke: number; on: boolean; fire: { x: number; y: number } | null; pit: boolean }
const roomFire = (): FireState | null => (window as unknown as { __room?: { night?: { state?: FireState } } }).__room?.night?.state ?? null;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const panAt = (x: number) => clamp(((x / (innerWidth || 1)) * 2 - 1) * 0.75, -0.7, 0.7);

export function wyomingFire(m: Mix, env: SceneEnv) {
  const c = m.ctx;
  const q = env.query;
  const crackleOn = q.get('firesound') !== '0', brandOn = q.get('brandsound') !== '0', guitarOn = q.get('guitarsound') !== '0';
  const any = crackleOn || brandOn || guitarOn;
  const fx = any ? bank(c, FIRE_BANK) : null;
  let stopped = false, begun = false, timer = 0;
  let loop: ReturnType<typeof loopRecording> | null = null;
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass'; lp.Q.value = 0.5; lp.frequency.value = FIRE_SOUND.hz[0];
  const pan = c.createStereoPanner();
  lp.connect(pan).connect(m.beds);
  const dbg = { level: 0, near: 0, rows: 0, stoke: 0, pops: 0, brands: 0, strums: 0, ready: false, pan: 0 };
  let rows: [number, number] | null = null, rowsAt = -1e9;
  let nextPop = 0;
  const strings: (Played | null)[] = [null, null];
  // for the checks (tools/sound/default-check.mjs): the crackle and its pops held silent, to measure the room's bed
  // under them
  let held = false;

  /** The fire's rows on the page (document px), measured again every couple of seconds. */
  const rowsNow = (): [number, number] | null => {
    const t = performance.now();
    if (t - rowsAt < 2000) return rows;
    rowsAt = t;
    const rs = [...document.querySelectorAll<HTMLElement>('.room[data-room="wyoming"] #fire figure.photo')].map((f) => f.getBoundingClientRect()).filter((b) => b.height > 0);
    rows = rs.length ? [Math.min(...rs.map((b) => b.top)) + scrollY, Math.max(...rs.map((b) => b.bottom)) + scrollY] : null;
    return rows;
  };

  const place = () => {
    if (stopped) return;
    const st = roomFire();
    const vh = innerHeight || 1, mid = scrollY + vh / 2;
    const fire = st && st.on && st.fire ? st.fire : null;
    const near = fire ? nearFire((mid - fire.y) / vh) : 0;
    const r = rowsNow();
    const share = r ? clamp((Math.min(scrollY + vh, r[1]) - Math.max(scrollY, r[0])) / vh, 0, 1) : 0;
    // the drawn stoke, heard at the fire only: the fire's clock runs only while its strips are drawn, so away from it
    // the stoke stands where it was left
    const stoke = clamp(st?.stoke ?? 0, 0, 1) * near;
    const whole = Math.max(near, FIRE_SOUND.rows * share);
    const level = held || !crackleOn ? 0 : whole * (1 + FIRE_SOUND.stoke * Math.sqrt(stoke));
    const t = c.currentTime;
    if (loop) {
      loop.out.gain.setTargetAtTime(FIRE_SOUND.crackle * level, t, 0.07);
      lp.frequency.setTargetAtTime(FIRE_SOUND.hz[0] + (FIRE_SOUND.hz[1] - FIRE_SOUND.hz[0]) * stoke, t, 0.08);
      for (const s of loop.sources) s.playbackRate.setTargetAtTime(1 + FIRE_SOUND.rate * stoke, t, 0.15);
    }
    const p = fire ? panAt(fire.x - scrollX) : 0;
    pan.pan.setTargetAtTime(p, t, 0.2);
    // the odd louder pop, on the fire's own clock, more often stoked, never where the crackle is faint
    if (crackleOn && !held && fx?.ready && whole > 0.2 && c.state === 'running') {
      if (!nextPop) nextPop = t + 1 + Math.random() * 4;
      else if (t >= nextPop) {
        const g = FIRE_SOUND.pop * whole * (1 + FIRE_SOUND.popStoke * stoke);
        const r2 = fx.play('pop', m.beds, t + 0.01, { gain: g, pan: clamp(p + (Math.random() - 0.5) * 0.3, -0.8, 0.8), rate: 0.88 + 0.24 * Math.random(), wet: m.wet, wetGain: FIRE_SOUND.popWet });
        if (r2) { dbg.pops++; logToy({ name: 'fire-pop', kind: 'pop', take: r2.take, at: t + 0.01, gain: g }); }
        const mean = FIRE_SOUND.popEvery[0] + (FIRE_SOUND.popEvery[1] - FIRE_SOUND.popEvery[0]) * stoke;
        nextPop = t + Math.max(0.7, -Math.log(1 - Math.random() * 0.98) * mean);
      }
    } else nextPop = 0;
    Object.assign(dbg, { level, near, rows: share, stoke, pan: p });
    // quick while the fire is heard (the stoke rises in a tenth of a second), slow away from it
    timer = window.setTimeout(place, whole > 0 ? 60 : 300);
  };

  /** Load and start (the room's own bed first: wyoming-room.ts calls this once its loops are made). */
  const begin = () => {
    if (begun || stopped) return;
    begun = true;
    if (!crackleOn) { dbg.ready = true; place(); return; }
    void recording(c, FIRE_BED).then(async (b) => {
      if (!b || stopped) return;
      await warmLoops(c, [b]);
      if (stopped) return;
      loop = loopRecording(c, b, lp, { rms: 0.1, offset: Math.random() * b.duration });
      dbg.ready = true;
    });
    place();
  };
  if (!any) { begun = true; dbg.ready = true; }

  const ageOf = (d: CueDetail) => (d.t0 === undefined ? 0 : (performance.now() - Number(d.t0)) / 1000);
  const lag = () => { const a = c as AudioContext; return (a.baseLatency ?? 0) + (a.outputLatency ?? 0); };

  const debug = () => ({ ...dbg, on: any, crackleOn, brandOn, guitarOn, bank: !!fx?.ready, held });
  debug.hold = (v: boolean) => { held = v; };
  (window as unknown as { __wyFireSound?: typeof debug }).__wyFireSound = debug;

  return {
    begin,
    cue(name: string, d: CueDetail): boolean {
      if (!fx) return false;
      const now = c.currentTime;
      if (name === 'wy-fire-act') {
        // THE ACT the visitor's click started: the iron out of the coals at once, on the leather at `press`, off at `lift`
        const age = ageOf(d);
        const press = Number(d.press ?? 1.85), lift = Number(d.lift ?? 2.55);
        const p = panAt(Number(d.x ?? innerWidth / 2));
        if (crackleOn && age < 0.4) {
          const g = FIRE_SOUND.pop * 0.8;
          const r = fx.play('pop', m.beds, now + Math.max(0, 0.08 - age), { gain: g, pan: p + 0.1, rate: 0.95 + 0.1 * Math.random(), wet: m.wet, wetGain: FIRE_SOUND.popWet });
          if (r) logToy({ name: 'fire-lift', kind: 'pop', take: r.take, at: now + Math.max(0, 0.08 - age), gain: g });
        }
        if (!brandOn) return true;
        const T = now + press - age - lag();
        if (T < now - 0.05) return true;
        const at = Math.max(now, T);
        const env = gainNode(c, 1);
        env.connect(m.fx);
        const s = fx.play('sizzle', env, at, { gain: FIRE_SOUND.sizzle, pan: p, rate: 0.97 + 0.06 * Math.random(), wet: m.wet, wetGain: FIRE_SOUND.brandWet });
        fx.play('press', env, at, { gain: FIRE_SOUND.press, pan: p, rate: 0.94 + 0.12 * Math.random() });
        const L = T + (lift - press);
        env.gain.setValueAtTime(1, Math.max(at, L));
        env.gain.setTargetAtTime(0, Math.max(at, L), 0.2);
        window.setTimeout(() => { try { env.disconnect(); } catch {} }, (Math.max(0, L - now) + 2.5) * 1000);
        if (s) { dbg.brands++; logToy({ name: 'fire-brand', kind: 'sizzle', take: s.take, at, gain: FIRE_SOUND.sizzle, lead: at - now }); }
        return true;
      }
      if (name === 'wy-guitar') {
        if (!guitarOn || ageOf(d) > 0.5) return true;
        const g = Number(d.g) === 1 ? 1 : 0;
        strings[g]?.stop();
        const r = fx.play(g ? 'g2' : 'g1', m.fx, now + 0.005, { gain: FIRE_SOUND.strum, pan: panAt(Number(d.x ?? innerWidth / 2)), rate: 1 + (Math.random() - 0.5) * 0.004, wet: m.wet, wetGain: FIRE_SOUND.strumWet });
        strings[g] = r;
        if (r) { dbg.strums++; logToy({ name: `guitar:${g}`, kind: g ? 'g2' : 'g1', take: r.take, at: now + 0.005, gain: FIRE_SOUND.strum, lead: 0.005 }); }
        return true;
      }
      return false;
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
      const t = c.currentTime;
      if (loop) { loop.out.gain.setTargetAtTime(0, t, 0.15); loop.stop(t + 0.8); }
      for (const s of strings) s?.stop();
      window.setTimeout(() => { try { lp.disconnect(); pan.disconnect(); } catch {} }, 1200);
    },
  };
}
