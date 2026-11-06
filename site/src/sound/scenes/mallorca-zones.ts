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
//   the cape and 1.3 km up; every layer is the farther by the log of the way off the slab, 12 dB down at the start.
import type { Mix } from '../mix';
import { wind } from '../beds';
import { airHz } from '../space';
import { ARRAKIS_FILES } from './arrakis';
import { bedded, clamp01, fall, looped, recordings, shorePoint, smooth, zoneAt, zoneAtNew, zoneSound, type ZoneState } from './zones';

export const MALLORCA_FILES = { sea: ARRAKIS_FILES.sea, wash: 'mallorca-beach-681374.m4a', brush: ARRAKIS_FILES.wind, high: 'wy-high-135193.m4a' };

/** The layers' levels (a recording levelled to RMS 0.1, on the island's trim: mix.ts PLACE island-sand-to-sea), set by
 *  measuring the island (tools/sound/emitters-check.mjs, zones-mallorca): the start view as the bed was. */
export const MZ = {
  /** the sea: its line's falloff, and its highs by the distance (air 40: from the hill's 200 m it is the bed's 2.4 kHz
   *  as from above, ARRAKIS_SEA.above; at the brink's foot the whole band); behind the ground 9 dB down, a quarter of its highs */
  sea: 4.6, seaFall: { r0: 20, air: 40 }, hidden: 10 ** (-9 / 20), hiddenHz: 0.25, seaTop: 16000,
  wash: 0.55, brush: 0.55, air: 0.12, high: 0.3,
  /** the ways out round the eye, and the farthest a way looks for water */
  ways: 16, reach: 900,
  /** off the slab (the intro's flight): farDb down at farMax m off, nothing within farR0 */
  farDb: 12, farR0: 40, farMax: 900,
};

type Way = { d: number; x: number; z: number; hid: number };

export function mallorcaZones(m: Mix, bufs: Partial<Record<keyof typeof MALLORCA_FILES, AudioBuffer | null>> = {}) {
  const c = m.ctx;
  return zoneSound(m, 'sand-to-sea', async (f, layer) => {
    const B = await recordings(c, MALLORCA_FILES, bufs);
    const seen = layer('sea'), hidden = layer('sea behind'), wash = layer('wash'), brush = layer('brush'), air = layer('air'), high = layer('high');
    looped(c, B.sea, seen, 0);
    looped(c, B.sea, hidden, 17);
    looped(c, B.wash, wash, 5);
    looped(c, B.brush, brush, 0);
    looped(c, B.high, high, 3);
    bedded(wind(c, air.input, { strength: 0.5, brightness: 0.4, whistle: 0.15, gustiness: 0.7, speed: 1.1, seed: 61, level: 1, fadeIn: 0.01 }), air);
    const lv = f.h.level ?? 0;
    const tmp = zoneAtNew();
    const shoreAt = (x: number, z: number) => zoneAt(f, x, z, tmp).shore;
    const ways: Way[] = Array.from({ length: MZ.ways }, () => ({ d: 0, x: 0, z: 0, hid: 0 }));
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
      for (let i = 0; i < ways.length; i++) {
        const w = ways[i], a = (i / ways.length) * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a);
        if (!edgeAlong(e.x, e.z, dx, dz, inWater, w)) { w.d = -1; continue; }
        nWet++;
        w.d = Math.max(1, Math.hypot(w.x - e.x, lv - e.y, w.z - e.z));
        w.hid = behind(s, w.x, w.z);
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
    };
    return Object.assign(tick, { state: () => ({ sea: { ways: nWet, seen: ways.filter((w) => w.d > 0 && w.hid < 0.5).length, hidden: ways.filter((w) => w.d > 0 && w.hid >= 0.5).length, nearest: Math.round(Math.min(...ways.filter((w) => w.d > 0).map((w) => w.d), 1e4)) } }) });
  });
}

