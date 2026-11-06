// The Vatican's island by where the eye is (November 6, 2026; Jack, November 5, on every island: the sounds "louder
// when you're closer to them ... different layers or directional sound"; the design:
// docs/photography-run/SOUND-DESIGN-2026-11-05.md 1.5). St Peter's Square on Palm Sunday 2025, during the procession:
// the choir carried through the square by its loudspeakers, its echo back off the façade and the colonnade a beat late,
// and a vast, hushed crowd. The island's two recordings (holy-cities.ts VATICAN: the broadcast's choir and its crowd,
// at Jack's call) as layers (scenes/zones.ts; the field: tools/sound/island-field.mjs, the crowd's share from the
// island's chairs and people):
// - THE LOUDSPEAKERS: the choir from three places, the altar before the basilica and the two great screens, each a tap
//   of one source delayed by its own distance (d / 343 s, the nearest first), `30 -> 600 m, -6 dB a doubling, air 200`;
//   so the geometry makes the echo, and the choir is heard from where its speakers are.
// - THE CROWD NEAR: its murmur, chairs, coughs and branches by the crowd's share round the eye, quietest in the clear
//   ring round the obelisk, gone by 40 m up.
// - THE CROWD'S WASH: the tens of thousands as one low sound (below 2 kHz), even over the crowded oval (the crowd's
//   share over a 40 m ring round the eye), 6 dB down where none is near, and fading slowly with height (the design: high over the square, "the whole square's
//   wash"): it is the flight's first sound, the loudspeakers silent past 600 m.
// - THE WIND OF ALTITUDE (wind on rock, CC0, as on Hallstatt's, Mallorca's and Australia's flights): over 150 m above
//   the ground, round the eye. The flight starts in it, 420 m up and 600 m off the slab (November 6: with only the wash,
//   its first second was 16 to 20 dB under its landing, at -43 to -45 LUFS, next to silent).
// Off the slab (the intro's flight) every layer of the place is the farther by the log of the way off; the wind round
// the eye is not.
import type { Mix } from '../mix';
import { loopRecording } from '../recorded';
import { gainNode } from '../synth';
import { airHz } from '../space';
import { VATICAN } from './holy-cities';
import { clamp01, fall, looped, recordings, smooth, zoneAt, zoneAtNew, zoneSound, type ZoneLayer, type ZoneState } from './zones';

export const VATICAN_FILES = { chant: VATICAN.chant, crowd: VATICAN.crowd, high: 'wy-high-135193.m4a' };

/** The layers' levels (a recording levelled to RMS 0.1, on the island's trim: mix.ts PLACE island-holy-cities), set by
 *  measuring the island (tools/sound/emitters-check.mjs, zones-vatican): the start view as the bed was. */
export const VZ = {
  chant: 1.45, near: 0.45, nearFloor: 0.08, wash: 0.22, high: 0.3,
  /** the wash's reach: the crowd's share over a ring this far round the eye (the oval's crowd, not the stone at hand) */
  washRing: 40,
  /** the loudspeakers: where (the island's frame), and each one's share */
  pa: [
    { name: 'pa altar', at: [0, 15, -13], share: 1 },
    { name: 'pa west', at: [-82.4, 5, 110], share: 0.8 },
    { name: 'pa east', at: [82.4, 5, 110], share: 0.8 },
  ],
  paFall: { r0: 30, rMax: 600, air: 200 },
  washHz: 2000,
  /** off the slab (the intro's flight): farDb down at farMax m off, nothing within farR0 */
  farDb: 5, farR0: 30, farMax: 1200,
};

export function vaticanZones(m: Mix, bufs: Partial<Record<keyof typeof VATICAN_FILES, AudioBuffer | null>> = {}) {
  const c = m.ctx;
  return zoneSound(m, 'holy-cities', async (f, layer) => {
    const ring = zoneAtNew();
    const B = await recordings(c, VATICAN_FILES, bufs);
    const near = layer('crowd near'), wash = layer('crowd wash');
    looped(c, B.crowd, near, 20);
    looped(c, B.crowd, wash, 47);
    const high = layer('high');
    looped(c, B.high, high, 3);
    // one choir, three taps
    const taps: { l: ZoneLayer; at: number[]; share: number; dl: DelayNode }[] = [];
    if (B.chant) {
      const choir = gainNode(c, 1);
      const r = loopRecording(c, B.chant, choir, { rms: 0.1, offset: 0 });
      r.out.gain.value = 1;
      for (const p of VZ.pa) {
        const l = layer(p.name), dl = c.createDelay(2);
        choir.connect(dl).connect(l.input);
        taps.push({ l, at: p.at, share: p.share, dl });
      }
      taps[0]?.l.stops.push((at) => { try { r.stop(at); } catch {} setTimeout(() => { try { choir.disconnect(); for (const t of taps) t.dl.disconnect(); } catch {} }, Math.max(0, at - c.currentTime + 0.5) * 1000); });
    }
    let first = true;
    const lags = taps.map(() => 0);
    const tick = (s: ZoneState) => {
      const { at, h, ear: e } = s;
      const away = 10 ** (-(VZ.farDb * clamp01(Math.log(Math.max(at.off, VZ.farR0) / VZ.farR0) / Math.log(VZ.farMax / VZ.farR0))) / 20);
      // THE LOUDSPEAKERS: each its distance's delay (after the nearest), level and highs
      let dMin = Infinity;
      const ds = taps.map((t) => { const d = Math.hypot(e.x - t.at[0], e.y - t.at[1], e.z - t.at[2]); dMin = Math.min(dMin, d); return d; });
      const now = c.currentTime;
      taps.forEach((t, i) => {
        const d = ds[i];
        t.l.placed = true; t.l.x = t.at[0]; t.l.y = t.at[1]; t.l.z = t.at[2];
        t.l.level = VZ.chant * t.share * fall(d, VZ.paFall.r0) * (1 - smooth(0.8 * VZ.paFall.rMax, VZ.paFall.rMax, d)) * away;
        t.l.hz = airHz(d, VZ.paFall.air);
        const lag = Math.min(1.9, (d - dMin) / 343);
        lags[i] = lag;
        if (first) t.dl.delayTime.setValueAtTime(lag, now); else t.dl.delayTime.setTargetAtTime(lag, now, 0.3);
      });
      first = false;
      // THE CROWD NEAR: its share round the eye, low down
      near.placed = false;
      near.level = VZ.near * (VZ.nearFloor + (1 - VZ.nearFloor) * at.crowd ** 0.7) / (1 + (h / 12) ** 2) * away;
      near.hz = 18000;
      // THE CROWD'S WASH: even over the oval, 6 dB down outside it, slowly fading with height
      wash.placed = false;
      let wide = at.crowd;
      for (let k = 0; k < 8; k++) wide += zoneAt(f, e.x + VZ.washRing * Math.cos(k * Math.PI / 4), e.z + VZ.washRing * Math.sin(k * Math.PI / 4), ring).crowd;
      wide /= 9;
      // (from off the slab the whole crowded square is the wash, its distance in `away`)
      wash.level = VZ.wash * (at.off > 0 ? 1 : 0.5 + 0.5 * smooth(0.005, 0.06, wide)) / (1 + (h / 600) ** 2) * away;
      wash.hz = VZ.washHz;
      // THE WIND OF ALTITUDE: round the eye, from 150 m up
      high.placed = false;
      high.level = VZ.high * smooth(150, 700, h);
      high.hz = 18000;
    };
    return Object.assign(tick, { state: () => ({ pa: Object.fromEntries(taps.map((t, i) => [t.l.name, Math.round(lags[i] * 1000)])) }) });
  });
}
