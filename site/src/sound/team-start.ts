// The Abisko island's sled team, sent across the ice by the visitor's click (islands/abisko/dogs.ts: it gets up for
// 0.8 s, then trots out). Sled dogs bark and yip wildly before a start and go quiet once they run, so the click's
// sound is that: a team's burst of barks and yips as it gets up, fading as it goes (November 5, 2026, night; Jack:
// "the sled dogs let them do some barks or some yips"). The recording is be-steele's "StormKloud Sled Dogs" (f/128240,
// CC0, about twenty huskies and malamutes greeting a visitor before a ride, Colorado; CREDITS.md), 2.7 s from 0:16.9,
// fading out from 1.5 s. Heard from where the eye is: -6 dB a doubling of the distance past 20 m, the highs going
// with it, nothing past 400 m; at the islands page's start view (the team about 14 m off) a little over the island's
// bed, the click's own crack over both (tools/sound/default-check.mjs). Only the visitor's
// click sends the team (the island's own arrival crossing is silent), and the cue is made in that click's listener
// (islands/page/load.ts).
//
// Then, as it runs (Jack, November 5, late night: "the sound of me getting like pulled by kind of dog footprints as
// they run kind of on the ice and the sound of the sled"): from the run's start (0.8 s, dogs.ts READY) the sled's
// runners hiss over the snow (a sled dragged across snow, kyles f/450847, CC0) and the eight dogs' paws patter, about
// eighteen footfalls a second (a trotting team: 2.8 strides a second a dog), each a crunch of squeaky snow (kyles
// f/450839, CC0) played quicker and higher; both come in over 0.3 s and fade from 1.6 s, as the team draws away.
import { recording } from './recorded';
import { gainNode } from './synth';
import { bank, logToy, type Bank, type BankSpec } from './takes';

// gain 1.5 dB under the first cut's 0.57 (November 5, late): on the combined build the take-off stood 5.7 dB over the
// island's bed, past default-check's 5
export const TEAM_START = { file: 'abisko-team-start-128240.m4a', gain: 0.48, r0: 20, rMax: 400, air: 120 };
export const TEAM_RUN: BankSpec & { runner: number; paw: number; ready: number; fade: number; paws: number } = {
  file: 'abisko-team-run-bank.m4a',
  takes: [['runner', 0.05, 4.01], ['paw', 4.36, 0.13], ['paw', 4.79, 0.13], ['paw', 5.22, 0.13], ['paw', 5.65, 0.13], ['paw', 6.08, 0.13], ['paw', 6.51, 0.13]],
  runner: 0.5, paw: 0.22, ready: 0.8, fade: 1.6, paws: 18,
};

const runBanks = new WeakMap<BaseAudioContext, Bank>();
/** Fetch the team's recordings ahead of the click (the islands page, when Abisko's island is the one awake). */
export function prefetchTeamStart(ctx: BaseAudioContext, given?: AudioBuffer | null): void {
  if (given === undefined) void recording(ctx, TEAM_START.file);
  if (!runBanks.has(ctx)) runBanks.set(ctx, bank(ctx, TEAM_RUN, given === undefined ? undefined : null));
}

/** The team running off: runners and paws through `into` (the distance's filter and gain), from `t0` (the click). */
function teamRun(ctx: BaseAudioContext, into: AudioNode, t0: number, runBuf?: AudioBuffer | null) {
  const b = runBuf !== undefined ? bank(ctx, TEAM_RUN, runBuf) : runBanks.get(ctx);
  if (!b?.ready) return;
  const s = t0 + TEAM_RUN.ready, f = t0 + TEAM_RUN.fade;
  const env = gainNode(ctx, 0);
  env.connect(into);
  env.gain.setValueAtTime(0, Math.max(ctx.currentTime, s));
  env.gain.linearRampToValueAtTime(1, s + 0.3);
  env.gain.setTargetAtTime(0, f, 0.9);
  const now = ctx.currentTime;
  if (s + 4 > now) b.play('runner', env, Math.max(now, s), { gain: TEAM_RUN.runner, rate: 1 });
  // the footfalls: random within each 1/18 s, never two of the same crunch together
  for (let t = s; t < s + 4.2; t += 1 / TEAM_RUN.paws) {
    const at = t + Math.random() / TEAM_RUN.paws;
    if (at < now) continue;
    b.play('paw', env, at, { gain: TEAM_RUN.paw * (0.6 + 0.4 * Math.random()), pan: (Math.random() - 0.5) * 0.5, rate: 1.5 + 0.4 * Math.random() });
  }
  logToy({ name: 'island-team', kind: 'run', take: 0, at: s, gain: TEAM_RUN.runner });
  setTimeout(() => { try { env.disconnect(); } catch {} }, (s + 6 - now) * 1000);
}

/** The burst for a team `metres` from the eye, `pan` across the view (-1..1); `age` how long ago the click was (s). */
export function teamStart(ctx: BaseAudioContext, dest: AudioNode, metres: number, pan: number, age = 0, given?: AudioBuffer | null, runBuf?: AudioBuffer | null) {
  const d = Math.max(0, metres);
  if (d > TEAM_START.rMax) return;
  const near = Math.min(1, TEAM_START.r0 / Math.max(TEAM_START.r0, d));
  const fade = Math.min(1, (TEAM_START.rMax - d) / (0.2 * TEAM_START.rMax));
  const play = (buf: AudioBuffer | null) => {
    if (!buf) return;
    const late = age + (ctx.currentTime - t0);
    if (late > 0.6) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.Q.value = 0.5; lp.frequency.value = 18000 / (1 + d / TEAM_START.air);
    const gain = TEAM_START.gain * near * fade;
    const g = gainNode(ctx, gain);
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-0.8, Math.min(0.8, pan));
    src.connect(lp).connect(g).connect(p).connect(dest);
    src.start(ctx.currentTime, Math.max(0, late));
    teamRun(ctx, lp, ctx.currentTime - late, runBuf);
    // (the chain outlives the burst: the run goes on through it for about five seconds)
    setTimeout(() => { for (const n of [src, lp, g, p]) try { n.disconnect(); } catch {} }, 7000);
    logToy({ name: 'island-team', kind: `start ${Math.round(d)} m`, take: 0, at: ctx.currentTime, gain });
  };
  const t0 = ctx.currentTime;
  if (given !== undefined) play(given);
  else void recording(ctx, TEAM_START.file).then(play);
}
