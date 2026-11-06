// Mallorca's gulls heard (November 6, 2026, zones-fixes; Jack, November 5, on the cape: "Okay, I see a bird. Maybe if we
// could add a couple more birds ... Just want the island to feel more alive"; the design:
// docs/photography-run/SOUND-DESIGN-2026-11-05.md 1.1, "5 yellow-legged gulls on the windward coast; one rings the
// lighthouse ... Calls (the laughing kyow), at random every 8 to 30 s a bird; wing whoosh on a close pass"). The drawn
// gulls (islands/touches/gulls.ts, window.__gulls) were silent.
//
// EACH BIRD CALLS from where it flies: one call every 6 s or so among them all (a colony on the updraft, not a beach),
// now and then twice; mostly the flight call (the kyow),
// sometimes the drawn-out mew, once in a while the long call, the laugh. A call is a voice of its own that follows its
// bird while it sounds (its distance, its bearing off the view and its highs set ten times a second from the bird's
// place on the island's clock), so a gull passing over calls from where it is going. `10 -> 450 m, -6 dB a doubling,
// air 80`, +4 dB: from the hill's start view, where the birds pass 50 to 120 m off, a call is heard now and then a
// little under the sea and the wind; under one, it is loud, as a gull is. A bird that comes within 45 m of the eye
// calls as it nears, if it has not just called: on the lighthouse's terrace the gull that rings the tower calls as it
// passes you.
// ITS WINGS: the nearest bird within 18 m, its beats while it flaps (its own rate, about 3 a second) and a soft rush
// once as it glides by.
// The recordings: herring gulls (CC0), the yellow-legged gull's nearest kin (no yellow-legged gull under an open
// licence was found), played 6% low, toward the yellow-legged's deeper voice (Olsen & Larsson 2004: its calls "deeper,
// more nasal"); the wings are Australia's room's (a raven's beats, CC0). Sources in site/public/_sound/CREDITS.md.
// Only while the island is live (the intro film's birds are the film's). ?gullcalls=0 leaves them out.
import type { Mix } from '../mix';
import { recording } from '../recorded';
import { gainNode } from '../synth';
import { airHz, db, ear, earFromIsland, falloff, placeAt, type Ear, type Falloff, type Placed } from '../space';
import type { TakeTable } from '../takes';
import type { IslandSound } from './islands';
import { GULL_BANK } from './australia';

export const GULL_CALLS = {
  file: 'mallorca-gull-bank.m4a',
  takes: [['call', 0.05, 0.495], ['call', 0.8783, 0.4888], ['call', 1.7004, 0.4738], ['call', 2.5075, 0.5713], ['call', 3.4121, 0.49], ['call', 4.2354, 0.715], ['call', 5.2837, 0.6425], ['call', 6.2596, 0.46], ['mew', 7.0529, 1.39], ['mew', 8.7762, 1.25], ['mew', 10.3596, 1.07], ['long', 11.7629, 4.7812], ['long', 16.8775, 5.91]] as TakeTable,
};
export const GULLS = {
  call: { r0: 10, rMax: 450, air: 80 } as Falloff, callDb: 4,
  wing: { r0: 1.5, rMax: 18, air: 30 } as Falloff, wingDb: 0,
  /** the island's calls: one every `every` s on average among all its birds (each bird's own between 0.55 and 1.45 of
   *  its share, so five birds call each every 17 to 44 s, eight every 26 to 70), the share of mews and long calls, a
   *  second call soon after */
  every: 6, spread: [0.55, 1.45] as [number, number], mew: 0.22, long: 0.07, twice: 0.25,
  /** a bird nearing the eye inside `near` m calls, if it has not for `rest` s */
  near: 45, rest: 6,
  rate: 0.94, voices: 4,
  /** the first calls come this soon after the island is live (s), so a visitor who stays a little hears one */
  first: [2, 9] as [number, number],
};

type Gulls = { paths: unknown[]; state(i: number, t: number): { p: [number, number, number]; flap: number } };
type Handle = { clock?: () => number; ctx?: { slab?: { width: number; depth: number } } };
const handle = () => (window as unknown as { __island?: { handle?: Handle | null } }).__island?.handle ?? null;
const birds = () => (window as unknown as { __gulls?: Gulls }).__gulls ?? null;

/** Each take of a bank as a buffer of its own (a voice that follows its bird plays one buffer from its start). */
function takesOf(c: BaseAudioContext, b: AudioBuffer, table: TakeTable): { kind: string; buf: AudioBuffer }[] {
  return table.map(([kind, at, dur]) => {
    const n = Math.max(1, Math.round(dur * b.sampleRate)), o = Math.round(at * b.sampleRate);
    const t = c.createBuffer(b.numberOfChannels, n, b.sampleRate);
    for (let ch = 0; ch < b.numberOfChannels; ch++) t.getChannelData(ch).set(b.getChannelData(ch).subarray(o, o + n));
    return { kind, buf: t };
  });
}

interface Voice { bird: number; src: AudioBufferSourceNode; g: GainNode; lp: BiquadFilterNode; pan: StereoPannerNode; end: number; kind: string }

/** Another island's gulls on the same flight (November 6, sound-islands, site-uzig: Australia's silver gulls): their
 *  own calls (a take table; a kind the table lacks is played from any of its takes) and pitch. */
export interface GullVoice { calls: { file: string; takes: TakeTable }; rate: number }
const MALLORCA_VOICE: GullVoice = { calls: GULL_CALLS, rate: GULLS.rate };

export function mallorcaGulls(m: Mix, given: { calls?: AudioBuffer | null; wings?: AudioBuffer | null } = {}, voice: GullVoice = MALLORCA_VOICE): IslandSound & { ready: Promise<void> } {
  const c = m.ctx;
  // (the shell as emitters.ts's: an output under the island's level, a tick ten times a second off the frame; its
  // voices follow their birds, which the space's one-shots do not)
  const out = gainNode(c, 0);
  out.connect(m.beds);
  let level = 1, stopped = false, timer = 0;
  out.gain.setValueAtTime(0, c.currentTime);
  out.gain.setTargetAtTime(level, c.currentTime, 0.5);
  const e = ear(), P: Placed = { d: 0, pan: 0, behind: 0 };
  const voices: Voice[] = [];
  let next: number[] = [], prevD: number[] = [], lastCall: number[] = [];
  let liveSince = 0, heard = 0, lastWing = 0, glided = -1, lastKind = -1, ticks = 0, sum = 0, worst = 0;
  const log: { bird: number; kind: string; d: number; why: string; at: number }[] = [];
  let calls: { kind: string; buf: AudioBuffer }[] = [], wings: { kind: string; buf: AudioBuffer }[] = [];
  const rnd = (a: number, b: number) => a + Math.random() * (b - a);
  /** a bird's next call, s: its share of the island's calls */
  let birdsN = 5;
  const gap = () => birdsN * GULLS.every * rnd(GULLS.spread[0], GULLS.spread[1]);
  const pick = (kind: string) => {
    let pool = calls.map((t, i) => [t, i] as const).filter(([t, i]) => t.kind === kind && i !== lastKind);
    if (!pool.length) pool = calls.map((t, i) => [t, i] as const).filter(([, i]) => i !== lastKind);
    const [t, i] = pool[Math.floor(Math.random() * pool.length)] ?? [calls[0], 0];
    lastKind = i;
    return t.buf;
  };
  const where = (p: [number, number, number]) => placeAt(e, p[0], p[1], p[2], P);
  const set = (v: Voice, p: [number, number, number], t: number, tau: number) => {
    where(p);
    const g = falloff(P.d, GULLS.call) * db(GULLS.callDb) * (1 - 0.21 * P.behind);
    v.g.gain.setTargetAtTime(g, t, tau);
    v.lp.frequency.setTargetAtTime(airHz(P.d, GULLS.call.air) * (1 - 0.3 * P.behind), t, tau);
    v.pan.pan.setTargetAtTime(P.pan, t, tau);
  };
  const call = (i: number, p: [number, number, number], now: number, why: string) => {
    if (voices.length >= GULLS.voices || !calls.length) return false;
    where(p);
    if (falloff(P.d, GULLS.call) * db(GULLS.callDb) < 0.01) return false;
    const u = Math.random(), kind = u < GULLS.long ? 'long' : u < GULLS.long + GULLS.mew ? 'mew' : 'call';
    const buf = pick(kind);
    const src = c.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = voice.rate * (0.97 + 0.06 * Math.random());
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass'; lp.Q.value = 0.5;
    const g = gainNode(c, 0), pan = c.createStereoPanner();
    src.connect(lp).connect(g).connect(pan).connect(out);
    const t = c.currentTime + 0.02;
    const v: Voice = { bird: i, src, g, lp, pan, end: t + buf.duration / src.playbackRate.value, kind };
    lp.frequency.value = airHz(P.d, GULLS.call.air);
    pan.pan.value = P.pan;
    set(v, p, c.currentTime, 0.01);
    src.start(t);
    src.onended = () => { const k = voices.indexOf(v); if (k >= 0) voices.splice(k, 1); for (const n of [src, lp, g, pan]) try { n.disconnect(); } catch {} };
    voices.push(v);
    lastCall[i] = now;
    heard++;
    log.push({ bird: i, kind, d: Math.round(P.d), why, at: liveSince ? Math.round((now - liveSince) / 100) / 10 : 0 });
    if (log.length > 12) log.shift();
    return true;
  };
  const wing = (p: [number, number, number], when: number, k: number, rate: number) => {
    if (!wings.length) return;
    where(p);
    const g = falloff(P.d, GULLS.wing) * db(GULLS.wingDb) * k;
    if (g < 0.01) return;
    const src = c.createBufferSource();
    src.buffer = wings[Math.floor(Math.random() * wings.length)].buf;
    src.playbackRate.value = rate;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass'; lp.Q.value = 0.5; lp.frequency.value = airHz(P.d, GULLS.wing.air);
    const gn = gainNode(c, g), pn = c.createStereoPanner();
    pn.pan.value = P.pan;
    src.connect(lp).connect(gn).connect(pn).connect(out);
    src.start(Math.max(c.currentTime, when));
    src.onended = () => { for (const n of [src, lp, gn, pn]) try { n.disconnect(); } catch {} };
  };
  const tick = () => {
    if (stopped) return;
    const a = performance.now();
    const live = 'live' in document.documentElement.dataset;
    const G = (window as unknown as { __gulls?: Gulls }).__gulls ?? null, h = handle(), T = h?.clock?.() ?? null;
    if (!live || !G || T == null || !earFromIsland(e)) { liveSince = 0; return; }
    const now = a, t = c.currentTime;
    if (!liveSince) {
      liveSince = now;
      birdsN = Math.max(1, G.paths.length);
      // the first calls soon after landing, then each bird on its own time
      next = G.paths.map((_, i) => now + 1000 * (i === 0 ? rnd(GULLS.first[0], GULLS.first[1]) : rnd(GULLS.first[1], gap())));
      prevD = G.paths.map(() => Infinity); lastCall = G.paths.map(() => -Infinity);
    }
    // (only birds over this island's slab: __gulls is the last island's to make them)
    const sl = h?.ctx?.slab, hx = sl ? sl.width / 2 + 60 : Infinity, hz = sl ? sl.depth / 2 + 60 : Infinity;
    let nearest = -1, nd = Infinity;
    for (let i = 0; i < G.paths.length && i < next.length; i++) {
      const st = G.state(i, T);
      if (Math.abs(st.p[0]) > hx || Math.abs(st.p[2]) > hz) continue;
      const d = where(st.p).d;
      if (d < nd) { nd = d; nearest = i; }
      const nearing = d < GULLS.near && d < prevD[i] - 0.3 && now - lastCall[i] > GULLS.rest * 1000;
      if (nearing || now >= next[i]) {
        if (call(i, st.p, now, nearing ? 'nearing' : 'its time') && Math.random() < GULLS.twice) next[i] = now + rnd(700, 1400);
        else next[i] = now + 1000 * gap();
      }
      prevD[i] = d;
    }
    // each voice follows its bird
    for (const v of voices) if (v.end >= t) set(v, G.state(v.bird, T).p, t, 0.05);
    // the wings: the nearest bird's beats while it flaps; a rush once as it glides by
    if (nearest >= 0 && nd < GULLS.wing.rMax) {
      const st = G.state(nearest, T);
      if (st.flap > 0.3 && now - lastWing > 1000 / 3.1) { lastWing = now; wing(st.p, t + 0.02, st.flap, 0.92 + 0.1 * Math.random()); }
      else if (st.flap <= 0.3 && glided !== nearest && nd < 10) { glided = nearest; wing(st.p, t + 0.02, 0.5, 0.62); }
    } else glided = -1;
    const ms = performance.now() - a;
    ticks++; sum += ms; worst = Math.max(worst, ms);
  };
  const ready = Promise.all([
    given.calls !== undefined ? Promise.resolve(given.calls) : recording(c, voice.calls.file),
    given.wings !== undefined ? Promise.resolve(given.wings) : recording(c, GULL_BANK.file),
  ]).then(([cb, wb]) => {
    if (stopped) return;
    calls = cb ? takesOf(c, cb, voice.calls.takes) : [];
    wings = wb ? takesOf(c, wb, GULL_BANK.takes.filter(([k]) => k === 'wing')) : [];
    timer = window.setInterval(tick, 100);
  }).catch((err) => { console.warn('sound: Mallorca\'s gulls did not load', err); });
  (window as unknown as { __soundGulls?: () => unknown }).__soundGulls = () => ({
    heard, voices: voices.length, calls: log.slice(-8), level, live: !!liveSince,
    cost: { ticks, meanMs: ticks ? Math.round((sum / ticks) * 1e4) / 1e4 : 0, worstMs: Math.round(worst * 1e3) / 1e3 },
  });
  return {
    ready,
    set(v, s = 1) {
      level = v;
      const t = c.currentTime;
      out.gain.cancelScheduledValues(t);
      out.gain.setValueAtTime(out.gain.value, t);
      out.gain.setTargetAtTime(v, t, Math.max(0.01, s) / 3);
    },
    stop(s = 1) {
      if (stopped) return;
      stopped = true;
      clearInterval(timer);
      const t = c.currentTime;
      out.gain.cancelScheduledValues(t);
      out.gain.setValueAtTime(out.gain.value, t);
      out.gain.setTargetAtTime(0, t, Math.max(0.01, s) / 3);
      setTimeout(() => { for (const v of voices) try { v.src.stop(); } catch {} try { out.disconnect(); } catch {} }, (s + 0.5) * 1000);
    },
  };
}
