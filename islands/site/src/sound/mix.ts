// The mix every page shares: beds and one-shots on their own buses, a reverb send for the place's space, and a
// master that stays low (as Jack asked) with a soft limiter at the end so a strong crack never clips. The
// review page's samples are rendered through this same chain (tools/sound/render.mjs), so they play at the
// loudness the site does.
import { gainNode, reverb } from './synth';

/** Each bus's gain at master 1, set by measuring the renders (tools/sound/render.mjs prints LUFS and true peak):
 *  before each place's own level (PLACE, below), a bed sat near -40 LUFS at night and -34 in the windy day, a
 *  visitor's sound peaked near -12 dBTP, a transition near -18. The limiter below adds a fixed makeup gain of about
 *  4 dB (the Web Audio compressor's own), which these figures include. The reverb's send is low because a generated
 *  tail passes its band at about unity. */
export const LEVELS = { master: 1, beds: 0.15, fx: 0.12, wet: 0.15 };

/** Each place's beds and touches at one level (November 5, 2026; Jack: "room to room, it's very inconsistent"), in
 *  dB over LEVELS. `beds` brings the place's ground of sound, at the state a visitor mostly hears (an island at its
 *  start view, a room's main passages), to about -28 LUFS short-term (EBU R128 S, the median over 20 s), where it had
 *  sat between -33 and -48, under what a laptop's speakers make audible at an ordinary volume; `fx` brings the
 *  visitor's own sounds and the transitions to a loudest momentary (M) of about -24 to -19, a few dB over the bed
 *  (it scales the reverb's send too, so a crack keeps its tail). Elevation's room, whose only sound is the visitor's
 *  hand in the lake (its lapping is on the beds' bus), has both raised alike. Measured on offline renders through this
 *  mix (tools/sound/render.mjs '^level-', the samples in tools/sound/samples.ts; before and after in the commit), and
 *  checked live on the built pages (tools/sound/default-check.mjs). Quiet passages inside a place (Abisko's night,
 *  the library, the desert's night, Jerusalem's nave) keep their distance below its main state. */
export const PLACE: Record<string, { beds: number; fx: number }> = {
  // the islands page: one mix, each island's bed trimmed on its own (trimmed, below); fx is the Enter rush and the ice
  islands: { beds: 0, fx: 5 },
  'island-sand-to-sea': { beds: 2, fx: 0 },
  'island-abisko': { beds: 5.5, fx: 0 },
  'island-high-places': { beds: 12.5, fx: 0 },
  'island-australia': { beds: 4, fx: 0 },
  'island-holy-cities': { beds: 5.5, fx: 0 },
  'island-wyoming': { beds: 14, fx: 0 },
  // the rooms (their RoomConfig ids)
  abisko: { beds: 8, fx: 5.5 },
  'high-places': { beds: 11.5, fx: 11.5 },
  'holy-cities': { beds: 5.5, fx: 10.5 },
  'sand-to-sea': { beds: 4, fx: 0 },
  australia: { beds: 4, fx: 0 },
  wyoming: { beds: 11, fx: 0 },
};
const fromDb = (db: number) => 10 ** (db / 20);

/** A room's levels: its beds' and touches' buses (and the touches' reverb send) at the place's own (PLACE). */
export function placeMix(m: Mix, place: string): void {
  const p = PLACE[place];
  if (!p) return;
  m.beds.gain.value = LEVELS.beds * fromDb(p.beds);
  m.fx.gain.value = LEVELS.fx * fromDb(p.fx);
  (m.wet as GainNode).gain.value = LEVELS.wet * fromDb(p.fx);
}

/** The mix with its beds through a trim of their own: one island's bed at the common level on a page that shows six.
 *  `trim` is the node to let go when the island goes. */
export function trimmed(m: Mix, place: string): Mix & { trim: GainNode } {
  const trim = gainNode(m.ctx, fromDb(PLACE[place]?.beds ?? 0));
  trim.connect(m.beds);
  return { ...m, beds: trim, trim };
}

export interface Space { seconds: number; tone: number; predelay: number }
/** The places' spaces: a frozen lake under a night sky (long and dark: the far shore answers), a valley, a nave, and
 *  a lake's shore by day (barely any: Jack heard round two's lake drops as a rock dropped into a cavern). */
export const SPACES: Record<string, Space> = {
  lake: { seconds: 3.6, tone: 0.25, predelay: 0.06 },
  valley: { seconds: 2.4, tone: 0.35, predelay: 0.04 },
  nave: { seconds: 5.5, tone: 0.3, predelay: 0.03 },
  open: { seconds: 1.2, tone: 0.5, predelay: 0.01 },
  shore: { seconds: 0.6, tone: 0.55, predelay: 0.004 },
};

/** `out` is the end of the chain (the limiter), for a recorder to tap. */
export interface Mix { ctx: BaseAudioContext; master: GainNode; out: AudioNode; beds: GainNode; fx: GainNode; wet: AudioNode; setSpace(name: keyof typeof SPACES): void }

export function createMix(ctx: BaseAudioContext, space: keyof typeof SPACES = 'open', master = LEVELS.master): Mix {
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -10; limiter.knee.value = 6; limiter.ratio.value = 8;
  limiter.attack.value = 0.003; limiter.release.value = 0.25;
  const m = gainNode(ctx, master);
  m.connect(limiter).connect(ctx.destination);
  const beds = gainNode(ctx, LEVELS.beds), fx = gainNode(ctx, LEVELS.fx), send = gainNode(ctx, LEVELS.wet);
  beds.connect(m); fx.connect(m);
  // no rumble into the space: a low groan through a long tail is mud (and laptops cannot play it)
  const sendHp = ctx.createBiquadFilter();
  sendHp.type = 'highpass'; sendHp.frequency.value = 180; sendHp.Q.value = 0.6;
  send.connect(sendHp);
  let rv = reverb(ctx, SPACES[space]);
  sendHp.connect(rv).connect(m);
  return {
    ctx, master: m, out: limiter, beds, fx, wet: send,
    setSpace(name) {
      const next = reverb(ctx, SPACES[name]);
      next.connect(m); sendHp.connect(next);
      const old = rv;
      rv = next;
      setTimeout(() => { try { sendHp.disconnect(old); old.disconnect(); } catch {} }, 4000);
    },
  };
}
