// Mallorca's island by where the eye is (November 6, 2026; Jack, November 5, on this island: "I would expect the bushes
// to get louder, or the wind ripping through the bushes or the rustling of the bushes to get louder as you're closer to
// them. Same thing with the crashing of the waves being louder when you're closer to them"; the design:
// docs/photography-run/SOUND-DESIGN-2026-11-05.md 1.1). Cap de Formentor at dusk, a strong sea wind (8.4 m/s, gusting
// 11.5) across the brush and pines on top, the swell working the cliff foot 200 m below, felt more than heard from the
// hill. The same two recordings as the island's one-level bed (scenes/islands.ts MALLORCA) and two more, as layers
// (scenes/zones.ts; the field: tools/sound/island-field.mjs):
// - THE SEA ON THE ROCKS (the coast of Mallorca at night, the bed's): heard from the shore round the eye, sixteen ways
//   out (each way's first water, found by stepping the field's distance to the edge), each a stretch of a line source
//   (`20 -> 1500 m, -3 dB a doubling, air 40`: from the hill it is as dark as the bed's, from the foot the whole band). A way whose line to the water passes under the ground (the engine's
//   heightAt, sampled along it) is behind the brink: 9 dB down and a quarter of its highs (the design's occlusion), so
//   walking to the edge brings the surf up as its foot comes into view. Two layers, the seen and the hidden, each
//   placed at its share's mean bearing, so the surf is heard from where the water is.
// - THE WASH (Mallorca's waves on rock close by, CC0): at the cliff foot and on the water within 60 m of it, under
//   20 m up; from the nearest edge.
// - THE BRUSH (a coastal path's wind through the brush, the bed's): the maquis and pines round the eye (the field's
//   canopy share), louder close to them and in them, gone as the eye rises (`share^0.7 / (1 + (h/20)^2)`).
// - THE AIR (synthesized: the sea wind, gusting): everywhere, stronger with height and on the open water, 0.4 in the
//   cliff foot's lee.
// - THE WIND OF ALTITUDE (wind on rock, CC0): over 150 m above the ground. The intro flight starts in it, 911 m off
//   the cape and 1.3 km up; every layer is the farther by the log of the way off the slab, 9 dB down at the start.
// - UNDER THE WATER (November 6, zones-fixes; zones-medium.ts): the air's layers through the surface, 14 dB down and
//   dark, no wind; the surf on the rocks as a low rumble from the nearest shore; and near the rocks the reef's crackle,
//   the snapping shrimp of the Mediterranean's rocky shallows (synthesized: a constant fizz of tiny clicks over 2 kHz).
// THE CEILING (zones-fixes; zones-medium.ts; Jack, November 5: "We wouldn't want it to be too loud that's annoying to
//   someone listening on their computer"): the cliff foot measured -18 LUFS and the brink -21.6, 11 and 7 dB over the
//   start view, out of the site's band (-34 to -23); now the sum is at most a few dB over the start view, the rise
//   toward the edge kept.
// COST (zones-fixes): the sixteen ways out are looked along four a tick, each keeping the shore point it found until its
//   turn comes again (0.4 s; the levels glide over 0.3 s anyway), so a tick reads a quarter of the ground it read (its
//   longest was 5.3 ms), at a jump or in a fast flight as well.
import type { Mix } from '../mix';
import { wind } from '../beds';
import { airHz } from '../space';
import { ARRAKIS_FILES } from './arrakis';
import { bedded, clamp01, fall, looped, recordings, shorePoint, smooth, zoneAt, zoneAtNew, zoneSound, type ZoneLayer, type ZoneState } from './zones';
import { ceiling, mediumAt, mediumNew, muffle, powerDb } from './zones-medium';

export const MALLORCA_FILES = { sea: ARRAKIS_FILES.sea, wash: 'mallorca-beach-681374.m4a', brush: ARRAKIS_FILES.wind, high: 'wy-high-135193.m4a' };

/** The layers' levels (a recording levelled to RMS 0.1, on the island's trim: mix.ts PLACE island-sand-to-sea), set by
 *  measuring the island (tools/sound/emitters-check.mjs, zones-mallorca): the start view as the bed was. */
export const MZ = {
  /** the sea: its line's falloff, and its highs by the distance (air 40: from the hill's 200 m it is the bed's 2.4 kHz
   *  as from above, ARRAKIS_SEA.above; at the brink's foot the whole band); behind the ground 9 dB down, a quarter of its highs */
  sea: 4.6, seaFall: { r0: 20, air: 40 }, hidden: 10 ** (-9 / 20), hiddenHz: 0.25, seaTop: 16000,
  wash: 0.55, brush: 0.55, air: 0.12, high: 0.3,
  /** the ways out round the eye, and the farthest a way looks for water; how many are looked along a tick */
  ways: 16, reach: 900, perTick: 4,
  /** under the water: the surf's rumble from the nearest shore (its falloff) and the reef's crackle near the rocks */
  rumble: 0.5, rumbleHz: 380, rumbleR0: 20, reef: 0.05, reefNear: [30, 160] as [number, number],
  /** the ceiling: the sum at most `cap` dB over the start view (`ref`, its power as the ceiling reads it), `knee` as it is.
   *  Measured (zones-fixes-2, 06:12, the fake output): at ratio 3 and cap 5 the cliff foot read only 0.2 to 1.5 LUFS over
   *  the start view (-28.4 to -27.2), the brink 2.5 to 4.6 (-26.1 to -24): the edges no longer loud, but the foot, in the
   *  surf, barely louder than the hill (Jack: "The plants and the ocean and the wind and everything are equally loud
   *  everywhere"). Ratio 2 and cap 7 give the foot about 2 dB more (measured: -26.4, 2.3 over the start view); the knee
   *  at 1.5 keeps the brink half a dB under where ratio 2 alone put it (-23.6, too near the band's top). */
  ceiling: { ref: -2.1, knee: 1.5, ratio: 2, cap: 7 },
  /** off the slab (the intro's flight): farDb down at farMax m off, nothing within farR0 */
  farDb: 9, farR0: 40, farMax: 900,
};

type Way = { d: number; x: number; z: number; hid: number; ok: boolean };
const WINDS = new Set(['air', 'high']);
const UNSCALED = new Set(['rumble', 'reef']);

/** The reef's crackle: four seconds of snapping shrimp, tiny clicks at random (about 400 a second, each a 0.2 ms burst
 *  of noise, their sizes spread over 30 dB), high-passed at 2 kHz by the scene's own filter; looped. */
function crackle(c: BaseAudioContext): AudioBuffer {
  const sr = c.sampleRate, n = Math.round(sr * 4), b = c.createBuffer(1, n, sr), d = b.getChannelData(0);
  let seed = 7919;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let t = 0; t < n;) {
    t += Math.max(1, Math.round(-Math.log(1 - rnd()) * sr / 400));
    const a = 10 ** (-1.5 * rnd()), len = Math.round(sr * 0.0002 + rnd() * sr * 0.0003);
    for (let k = 0; k < len && t + k < n; k++) d[(t + k) % n] += a * (rnd() * 2 - 1) * Math.exp(-k / (len / 3));
  }
  return b;
}

export function mallorcaZones(m: Mix, bufs: Partial<Record<keyof typeof MALLORCA_FILES, AudioBuffer | null>> = {}) {
  const c = m.ctx;
  return zoneSound(m, 'sand-to-sea', async (f, layer) => {
    const B = await recordings(c, MALLORCA_FILES, bufs);
    const seen = layer('sea'), hidden = layer('sea behind'), wash = layer('wash'), brush = layer('brush'), air = layer('air'), high = layer('high');
    const rumble = layer('rumble'), reef = layer('reef');
    const all: ZoneLayer[] = [seen, hidden, wash, brush, air, high, rumble, reef];
    looped(c, B.sea, seen, 0);
    looped(c, B.sea, hidden, 17);
    looped(c, B.wash, wash, 5);
    looped(c, B.brush, brush, 0);
    looped(c, B.high, high, 3);
    looped(c, B.sea, rumble, 31);
    {
      const hp = c.createBiquadFilter();
      hp.type = 'highpass'; hp.frequency.value = 2000; hp.Q.value = 0.5;
      const src = c.createBufferSource();
      src.buffer = crackle(c); src.loop = true;
      src.connect(hp).connect(reef.input);
      src.start();
      reef.stops.push((at) => { try { src.stop(at); } catch {} });
    }
    bedded(wind(c, air.input, { strength: 0.5, brightness: 0.4, whistle: 0.15, gustiness: 0.7, speed: 1.1, seed: 61, level: 1, fadeIn: 0.01 }), air);
    const lv = f.h.level ?? 0;
    const tmp = zoneAtNew();
    const shoreAt = (x: number, z: number) => zoneAt(f, x, z, tmp).shore;
    const ways: Way[] = Array.from({ length: MZ.ways }, () => ({ d: 0, x: 0, z: 0, hid: 0, ok: false }));
    let turn = 0, looked = 0;
    const med = mediumNew();
    let pw: [number, number] = [0, 0], startDb = 0;
    const sp: [number, number] = [0, 0];
    let seenD = 0, hidD = 0, nWet = 0;
    /** the water's edge along a way from (x, z) (stepping by the distance to it): the first water from the land, the
     *  first land from the water; false if none within reach */
    const edgeAlong = (x: number, z: number, dx: number, dz: number, wet: boolean, w: Way): boolean => {
      let t = 0;
      for (let k = 0; k < 24 && t < MZ.reach; k++) {
        const s = shoreAt(x + dx * t, z + dz * t);
        if (wet ? s >= 0 : s <= 0) { w.x = x + dx * t; w.z = z + dz * t; return true; }
        t += Math.max(Math.abs(s), f.h.cell);
      }
      return false;
    };
    /** how far the line from the eye to the water passes under the ground: 0 clear .. 1 behind it (6 m or more) */
    const behind = (s: ZoneState, x: number, z: number): number => {
      // (the eye's own few metres of ground left out: at a sheer brink the line runs down the cliff's face)
      const e = s.ear, run = Math.hypot(x - e.x, z - e.z); let worst = 0;
      for (let k = 1; k < 10; k++) {
        const u = k / 10;
        if (run * u < 8) continue;
        const px = e.x + (x - e.x) * u, pz = e.z + (z - e.z) * u, py = e.y + (lv + 1 - e.y) * u;
        worst = Math.max(worst, s.heightAt(px, pz) - py);
      }
      return smooth(1, 8, worst);
    };
    const tick = (s: ZoneState) => {
      const { at, h, ear: e } = s;
      const away = 10 ** (-(MZ.farDb * clamp01(Math.log(Math.max(at.off, MZ.farR0) / MZ.farR0) / Math.log(MZ.farMax / MZ.farR0))) / 20);
      // THE SEA: the ways out, each a stretch of the shore's line, seen or behind the ground
      let Pv = 0, Po = 0, vx = 0, vz = 0, ox = 0, oz = 0;
      seenD = 0; hidD = 0; nWet = 0;
      const inWater = at.shore <= 0;
      // (four ways a tick, in turn, always: a way not yet looked along again keeps the shore point it found, a real
      // point of the water's edge whose distance and bearing are taken afresh from the eye each tick, so a jump or a
      // fast flight costs no more; the first ticks bring the sea in over 0.4 s, under the island's own fade-in)
      const n = MZ.perTick;
      looked = n;
      for (let k = 0; k < n; k++) {
        const i = (turn + k) % ways.length, w = ways[i], a = (i / ways.length) * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a);
        w.ok = edgeAlong(e.x, e.z, dx, dz, inWater, w);
        if (w.ok) w.hid = behind(s, w.x, w.z);
      }
      turn = (turn + n) % ways.length;
      for (let i = 0; i < ways.length; i++) {
        const w = ways[i];
        if (!w.ok) { w.d = -1; continue; }
        // (its bearing from the eye now, which a jump since it was found may have turned)
        const hd = Math.hypot(w.x - e.x, w.z - e.z) || 1, dx = (w.x - e.x) / hd, dz = (w.z - e.z) / hd;
        nWet++;
        w.d = Math.max(1, Math.hypot(w.x - e.x, lv - e.y, w.z - e.z));
        const p = fall(w.d, MZ.seaFall.r0, true) ** 2 / ways.length;
        const pv = p * (1 - w.hid), po = p * w.hid;
        Pv += pv; Po += po;
        vx += dx * pv; vz += dz * pv; ox += dx * po; oz += dz * po;
        seenD += w.d * pv; hidD += w.d * po;
      }
      const dv = Pv > 0 ? seenD / Pv : 0, dh = Po > 0 ? hidD / Po : 0;
      seen.placed = Pv > 0; seen.x = e.x + vx / (Pv || 1) * dv; seen.z = e.z + vz / (Pv || 1) * dv; seen.y = lv;
      seen.level = MZ.sea * Math.sqrt(Pv) * away;
      seen.hz = Math.min(MZ.seaTop, airHz(dv, MZ.seaFall.air));
      hidden.placed = Po > 0; hidden.x = e.x + ox / (Po || 1) * dh; hidden.z = e.z + oz / (Po || 1) * dh; hidden.y = lv;
      hidden.level = MZ.sea * MZ.hidden * Math.sqrt(Po) * away;
      hidden.hz = Math.min(MZ.seaTop, airHz(dh, MZ.seaFall.air)) * MZ.hiddenHz;
      // THE WASH: the cliff foot and the water by it, low down
      const edge = Math.abs(at.shore);
      shorePoint(f, e.x, e.z, at, sp);
      wash.placed = edge > 3; wash.x = sp[0]; wash.z = sp[1]; wash.y = lv;
      const low = 1 - smooth(8, 28, e.y - lv);
      wash.level = MZ.wash * fall(Math.hypot(edge, e.y - lv), 5, true) * clamp01(1 - (edge - 40) / 30) * low * away;
      wash.hz = 18000;
      // THE BRUSH: the maquis and pines round the eye, close to them
      brush.placed = false;
      const land = smooth(-30, 6, at.shore);
      brush.level = MZ.brush * (0.25 * land + 0.75 * at.canopy ** 0.7) / (1 + (h / 20) ** 2) * away;
      brush.hz = 18000;
      // THE AIR: the sea wind, up with height and out on the water, in the cliff foot's lee 0.4
      air.placed = false;
      const lee = (1 - smooth(10, 40, s.ground - lv)) * (1 - smooth(40, 90, edge)) * low;
      air.level = MZ.air * (0.8 + 0.5 * smooth(10, 150, h)) * (1 - 0.6 * lee) * away;
      air.hz = 18000;
      high.placed = false;
      high.level = MZ.high * smooth(150, 700, h) * away;
      high.hz = 18000;
      // UNDER THE WATER: the air's layers through the surface; the surf's rumble from the nearest shore; the reef
      mediumAt(s, med);
      muffle([seen, hidden, wash, brush, air, high], med, WINDS);
      let near = Math.max(1, edge);
      for (const w of ways) if (w.d > 0 && w.d < near) near = w.d;
      rumble.placed = edge > 3; rumble.x = sp[0]; rumble.z = sp[1]; rumble.y = lv - 2;
      rumble.level = MZ.rumble * med.under * fall(near, MZ.rumbleR0, true) * (1 - 0.8 * med.buried);
      rumble.hz = MZ.rumbleHz;
      reef.placed = false;
      reef.level = MZ.reef * med.under * (1 - smooth(MZ.reefNear[0], MZ.reefNear[1], edge)) * (1 - med.buried);
      reef.hz = 12000;
      // THE CEILING: the sum a few dB over the start view at most
      pw = ceiling(all, MZ.ceiling, UNSCALED);
      startDb = powerDb(all, UNSCALED);
    };
    return Object.assign(tick, { state: () => ({
      under: { under: Math.round(med.under * 100) / 100, buried: Math.round(med.buried * 100) / 100, depth: Math.round(med.depth * 10) / 10 },
      ceiling: { overStart: Math.round(pw[0] * 10) / 10, after: Math.round(pw[1] * 10) / 10, powerDb: Math.round(startDb * 10) / 10 },
      looked,
      sea: { ways: nWet, seen: ways.filter((w) => w.d > 0 && w.hid < 0.5).length, hidden: ways.filter((w) => w.d > 0 && w.hid >= 0.5).length, nearest: Math.round(Math.min(...ways.filter((w) => w.d > 0).map((w) => w.d), 1e4)) } }) });
  });
}

