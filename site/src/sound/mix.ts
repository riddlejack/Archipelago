// The mix every page shares: beds and one-shots on their own buses, a reverb send for the place's space, and a
// master that stays low (as Jack asked) with a soft limiter at the end so a strong crack never clips. The
// review page's samples are rendered through this same chain (tools/sound/render.mjs), so they play at the
// loudness the site does.
import { gainNode, reverb } from './synth';

/** Each bus's gain at master 1, set by measuring the renders (tools/sound/render.mjs prints LUFS and true peak):
 *  a bed sits near -40 LUFS at night and -34 in the windy day, a visitor's sound peaks near -12 dBTP, a transition
 *  near -18. The limiter below adds a fixed makeup gain of about 4 dB (the Web Audio compressor's own), which these
 *  figures include. The reverb's send is low because a generated tail passes its band at about unity. */
export const LEVELS = { master: 1, beds: 0.15, fx: 0.12, wet: 0.15 };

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
