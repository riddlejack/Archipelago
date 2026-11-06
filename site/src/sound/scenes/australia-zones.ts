// Australia's island by where the eye is (November 6, 2026; Jack, November 5: "the proximity audio in Australia is also
// not built out. I would like that built out", and on every island the sounds "louder when you're closer to them ...
// different layers or directional sound"; the design: docs/photography-run/SOUND-DESIGN-2026-11-05.md 1.4). The
// Twelve Apostles from Gibson Steps on 17 March 2026 at 14:21: a big Southern Ocean swell (1.78 m every 8.65 s) breaking
// in a band 100 to 200 m wide and running up the beach, a light onshore breeze (2.96 m/s) over the clifftop's heath,
// the sea stacks standing in the surf. The island's one-level bed (scenes/islands.ts australiaIsland: his pick A's
// synthesized surf and the heath's breeze) as layers (scenes/zones.ts; the field: tools/sound/island-field.mjs, the
// heath read from the clifftop, the stacks from their meshes):
// - THE SURF (his pick A, the record's period): heard from the shore round the eye, sixteen ways out (each way's first
//   water, as Mallorca's), the break a little beyond the waterline; a line source, `20 -> 200 m, -3 dB a doubling,
//   then -6, air 60`, so it rises as you go down to the water and falls away up the cliff. A way whose line to the
//   water passes under the ground is behind the brink: 7 dB down and under a third of its highs (the design: from the heath
//   "the surf far below, dark"), so walking out to the edge brings it up. The seen and the hidden each placed at its
//   share's mean bearing: the surf is heard from where the water is.
// - THE SWASH (waves close up on the shore, CC0, the Mallorca island's wash): the run-up and its backwash within 30 m
//   of the waterline and under 10 m up, from the nearest edge.
// - THE STACKS: each stack whose foot is in the sea booms as a set reaches it, on the swell's period at its own phase
//   (a low thud and the spray's hiss after it, synthesized), from where it stands, `10 -> 150 m, -9 dB a doubling`, the
//   nearest heard (from November 6 -9, not -6: the stack 80 m from the start view boomed 6 to 9 dB over the surf there,
//   and the start view came out 2 to 3 dB over the bed Jack picked; close by, a stack booms as before).
// - THE HEATH (the bed's breeze in low scrub): by the clifftop's share round the eye, gone as the eye rises.
// - THE AIR (synthesized: the light onshore breeze): everywhere, a little stronger up on the clifftop, stronger at the
//   brink where it comes up the cliff's face, and with height.
// - THE WIND OF ALTITUDE (wind on rock, CC0, Wyoming's and Mallorca's): over 150 m above the ground. The intro flight
//   starts in it, 660 m off the slab and 460 m up; the place's layers (the surf, the swash, the stacks, the heath) are the
//   farther by the log of the way off the slab, the wind round the eye (the air and the wind of altitude) not, as it is
//   where the eye is (November 6: with it distanced too, the film's first second was 21 dB under its landing, at -47
//   LUFS: next to silent, against Jack's "it shouldn't start out completely dead silent"); and under the film the whole
//   is never louder than the landing (below).
import type { Mix } from '../mix';
import { sage, surf, wind } from '../beds';
import { airHz, ear, setEar } from '../space';
import { gainNode } from '../synth';
import { bedded, clamp01, fall, flightEye, looped, recordings, shorePoint, smooth, zoneAt, zoneAtNew, zoneSound, type ZoneState } from './zones';

export const AUSTRALIA_FILES = { swash: 'mallorca-beach-681374.m4a', high: 'wy-high-135193.m4a' };

/** The layers' levels (a recording levelled to RMS 0.1, a synthesized bed at its own; on the island's trim: mix.ts PLACE
 *  island-australia), set by measuring the island (tools/sound/emitters-check.mjs, zones-australia): the start view as
 *  the bed was. */
export const AZ = {
  /** the surf: its line's falloff (20 m to 200 m -3 dB a doubling, then -6) and its highs by the distance; the break
   *  this far beyond the waterline; behind the ground 7 dB down, under a third of its highs (a broad roar bends over a
   *  cliff's edge more than a point's would) */
  surf: 5.8, surfFall: { r0: 20, r1: 200, air: 60 }, breakOff: 25, hidden: 10 ** (-7 / 20), hiddenHz: 0.3,
  swash: 0.7, heath: 0.6, air: 0.18, high: 0.3,
  /** the stacks: a boom's level at 10 m, heard to 150 m (then gone by 250), the swell's period */
  boom: 0.9, boomFall: { r0: 10, r1: 150, rMax: 250, air: 120 }, period: 8.65,
  /** a boom's share under the film (the flight passes the beach's stack in its third second: a boom there was 4 to 7
   *  dB over the landing, November 6; the layers' power cap holds their levels, not a boom's moment) */
  filmBoom: 0.3,
  /** the ways out round the eye, and the farthest a way looks for water */
  ways: 16, reach: 900,
  /** off the slab (the intro's flight): farDb down at farMax m off, nothing within farR0 */
  farDb: 9, farR0: 40, farMax: 900,
};

type Way = { d: number; x: number; z: number; hid: number };
type Stack = { x: number; top: number; z: number; r: number; wet: boolean; phase: number; n: number };

/** A wave's boom against a stack's foot: a low thud (brown noise, closing from 400 to 90 Hz) and the spray's hiss after
 *  it, 2.6 s, in a few variants (seeded). */
function boomBuffers(c: BaseAudioContext, n: number): AudioBuffer[] {
  const sr = c.sampleRate, len = Math.round(2.6 * sr), out: AudioBuffer[] = [];
  let seed = 0x2f6b;
  const rnd = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296);
  for (let v = 0; v < n; v++) {
    const b = c.createBuffer(1, len, sr), d = b.getChannelData(0);
    let br = 0, lo = 0, hi = 0, prev = 0;
    const thud = 0.8 + 0.4 * rnd(), hiss = 0.5 + 0.4 * rnd(), late = 0.12 + 0.1 * rnd();
    for (let i = 0; i < len; i++) {
      const t = i / sr, w = rnd() * 2 - 1;
      br = (br + 0.02 * w) / 1.02;
      const fc = 90 + 310 * Math.exp(-t / 0.25), a = 1 - Math.exp((-2 * Math.PI * fc) / sr);
      lo += a * (br * 6 - lo);
      const envT = (1 - Math.exp(-t / 0.025)) * Math.exp(-t / 0.55) * thud;
      // the spray: white noise, high-passed (first difference), rising after the thud and falling over a second
      const hp = w - prev; prev = w;
      hi += 0.35 * (hp - hi);
      const envH = smooth(late, late + 0.25, t) * Math.exp(-Math.max(0, t - late) / 0.9) * hiss * 0.18;
      d[i] = lo * envT + hi * envH;
    }
    // (to a peak of 0.9)
    let pk = 0; for (let i = 0; i < len; i++) pk = Math.max(pk, Math.abs(d[i]));
    for (let i = 0; i < len; i++) d[i] *= 0.9 / (pk || 1);
    out.push(b);
  }
  return out;
}

export function australiaZones(m: Mix, bufs: Partial<Record<keyof typeof AUSTRALIA_FILES, AudioBuffer | null>> = {}) {
  const c = m.ctx;
  return zoneSound(m, 'australia', async (f, layer) => {
    const B = await recordings(c, AUSTRALIA_FILES, bufs);
    const seen = layer('surf'), hidden = layer('surf behind'), swash = layer('swash'), stack = layer('stack');
    const heath = layer('heath'), air = layer('air'), high = layer('high');
    // his pick A's surf, nearer than the bed's (its own distance 0.25: the highs are the layers' air), one into both
    const split = gainNode(c, 1);
    split.connect(seen.input); split.connect(hidden.input);
    bedded(surf(c, split, { distance: 0.25, period: AZ.period, seed: 84, level: 1, fadeIn: 0.01 }), seen);
    looped(c, B.swash, swash, 5);
    looped(c, B.high, high, 3);
    bedded(sage(c, heath.input, { strength: 0.25, gustiness: 0.6, seed: 85, level: 1, fadeIn: 0.01 }), heath);
    bedded(wind(c, air.input, { strength: 0.3, brightness: 0.3, whistle: 0, gustiness: 0.6, speed: 0.8, seed: 88, level: 1, fadeIn: 0.01 }), air);
    const booms = boomBuffers(c, 4);
    const lv = f.h.level ?? 0;
    const tmp = zoneAtNew();
    const shoreAt = (x: number, z: number) => zoneAt(f, x, z, tmp).shore;
    // the stacks whose foot is in the sea (or within 8 m of it), each with its own phase on the swell
    const stacks: Stack[] = (f.h.places?.stacks ?? []).map((p, k) => {
      const [x, top, z, r] = p;
      let wet = false;
      for (let a = 0; a < 12 && !wet; a++) { const u = (a / 12) * Math.PI * 2; if (shoreAt(x + Math.cos(u) * (r + 4), z + Math.sin(u) * (r + 4)) < 8) wet = true; }
      return { x, top, z, r, wet, phase: (k * 2.71) % AZ.period, n: -1 };
    }).filter((s) => s.wet);
    const ways: Way[] = Array.from({ length: AZ.ways }, () => ({ d: 0, x: 0, z: 0, hid: 0 }));
    const sp: [number, number] = [0, 0];
    let nWet = 0, near: Stack | null = null, nearD = 0, boomed = 0;
    const edgeAlong = (x: number, z: number, dx: number, dz: number, wet: boolean, w: Way): boolean => {
      let t = 0;
      for (let k = 0; k < 24 && t < AZ.reach; k++) {
        const s = shoreAt(x + dx * t, z + dz * t);
        if (wet ? s >= 0 : s <= 0) { w.x = x + dx * t; w.z = z + dz * t; return true; }
        t += Math.max(Math.abs(s), f.h.cell);
      }
      return false;
    };
    /** how far the line from the eye to a point near the water passes under the ground: 0 clear .. 1 behind it */
    const behind = (s: ZoneState, x: number, y: number, z: number): number => {
      const e = s.ear, run = Math.hypot(x - e.x, z - e.z); let worst = 0;
      for (let k = 1; k < 10; k++) {
        const u = k / 10;
        if (run * u < 8) continue;
        const px = e.x + (x - e.x) * u, pz = e.z + (z - e.z) * u, py = e.y + (y - e.y) * u;
        worst = Math.max(worst, s.heightAt(px, pz) - py);
      }
      return smooth(1, 8, worst);
    };
    /** the surf's line falloff: -3 dB a doubling from r0 to r1, then -6 */
    const surfFall = (d: number) => { const { r0, r1 } = AZ.surfFall; return d <= r0 ? 1 : d <= r1 ? Math.sqrt(r0 / d) : Math.sqrt(r0 / r1) * (r1 / d); };
    /** the layers' levels for an eye (`live` false: only to read them, nothing sounded) */
    const lay = (s: ZoneState, live: boolean) => {
      const { at, h, ear: e } = s;
      const away = 10 ** (-(AZ.farDb * clamp01(Math.log(Math.max(at.off, AZ.farR0) / AZ.farR0) / Math.log(AZ.farMax / AZ.farR0))) / 20);
      // THE SURF: the ways out, each a stretch of the shore's line (the break beyond it), seen or behind the ground
      let Pv = 0, Po = 0, vx = 0, vz = 0, ox = 0, oz = 0, seenD = 0, hidD = 0;
      nWet = 0;
      const inWater = at.shore <= 0;
      for (let i = 0; i < ways.length; i++) {
        const w = ways[i], a = (i / ways.length) * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a);
        if (!edgeAlong(e.x, e.z, dx, dz, inWater, w)) { w.d = -1; continue; }
        nWet++;
        const run = Math.hypot(w.x - e.x, w.z - e.z);
        // (the break: beyond the waterline from the land; from over the water, the band between)
        const brk = inWater ? Math.abs(run - AZ.breakOff) + 5 : run + AZ.breakOff;
        w.d = Math.max(1, Math.hypot(brk, lv - e.y));
        w.hid = inWater ? 0 : behind(s, w.x, lv + 1, w.z);
        const p = surfFall(w.d) ** 2 / ways.length;
        const pv = p * (1 - w.hid), po = p * w.hid;
        Pv += pv; Po += po;
        vx += dx * pv; vz += dz * pv; ox += dx * po; oz += dz * po;
        seenD += w.d * pv; hidD += w.d * po;
      }
      const dv = Pv > 0 ? seenD / Pv : 0, dh = Po > 0 ? hidD / Po : 0;
      seen.placed = Pv > 0; seen.x = e.x + (vx / (Pv || 1)) * dv; seen.z = e.z + (vz / (Pv || 1)) * dv; seen.y = lv;
      seen.level = AZ.surf * Math.sqrt(Pv) * away;
      seen.hz = airHz(dv, AZ.surfFall.air);
      hidden.placed = Po > 0; hidden.x = e.x + (ox / (Po || 1)) * dh; hidden.z = e.z + (oz / (Po || 1)) * dh; hidden.y = lv;
      hidden.level = AZ.surf * AZ.hidden * Math.sqrt(Po) * away;
      hidden.hz = airHz(dh, AZ.surfFall.air) * AZ.hiddenHz;
      // THE SWASH: the run-up and its backwash, close to the waterline and low down
      const edge = Math.abs(at.shore);
      shorePoint(f, e.x, e.z, at, sp);
      swash.placed = edge > 3; swash.x = sp[0]; swash.z = sp[1]; swash.y = lv;
      const low = 1 - smooth(4, 14, e.y - lv);
      swash.level = AZ.swash * fall(Math.hypot(edge, e.y - lv), 4, true) * clamp01(1 - (edge - 30) / 20) * low * away;
      swash.hz = 18000;
      // THE STACKS: the nearest one in the sea, its booms on the swell at its own phase
      near = null; nearD = Infinity;
      for (const st of stacks) {
        const d = Math.max(1, Math.hypot(st.x - e.x, (e.y - lv) * 0.7, st.z - e.z) - st.r);
        if (d < nearD) { nearD = d; near = st; }
      }
      const t = c.currentTime;
      if (near && nearD < AZ.boomFall.rMax) {
        const { r0, r1, rMax, air: bair } = AZ.boomFall;
        const k = (Math.atan2(near.z - e.z, near.x - e.x) + Math.PI * 2) % (Math.PI * 2);
        stack.placed = true;
        stack.x = near.x - Math.cos(k) * near.r * 0.8; stack.z = near.z - Math.sin(k) * near.r * 0.8; stack.y = lv + 2;
        const hid = behind(s, stack.x, lv + 3, stack.z);
        stack.level = AZ.boom * fall(nearD, r0) ** 1.5 * (nearD > r1 ? 1 - smooth(r1, rMax, nearD) : 1) * (1 - 0.65 * hid) * away;
        stack.hz = airHz(nearD, bair) * (1 - 0.6 * hid);
        // the next set to reach it (c's clock: the swell's period from its phase, a little early or late each time)
        const idx = Math.ceil((t + 0.25 - near.phase) / AZ.period);
        if (live && idx > near.n) {
          near.n = idx;
          const jit = (Math.sin(idx * 12.9898 + near.phase * 78.233) * 43758.5453) % 1;
          const when = near.phase + idx * AZ.period + 0.6 * jit;
          if (when > t + 0.05 && stack.level > 1e-3) {
            const src = c.createBufferSource();
            src.buffer = booms[Math.abs(idx) % booms.length];
            src.playbackRate.value = 0.92 + 0.16 * Math.abs(jit);
            src.connect(stack.input);
            src.start(when);
            src.onended = () => { try { src.disconnect(); } catch {} };
            boomed++;
          }
        }
      } else { stack.placed = false; stack.level = 0; }
      // THE HEATH: the clifftop's scrub round the eye, close to it
      heath.placed = false;
      heath.level = AZ.heath * at.canopy ** 0.7 / (1 + (h / 15) ** 2) * away;
      heath.hz = 18000;
      // THE AIR: the light onshore breeze, up on the clifftop and with height
      air.placed = false;
      // (at the brink the onshore wind comes up the cliff's face: stronger within 25 m of the edge on top)
      const edgeWind = 0.7 * (1 - smooth(0, 25, at.brink)) * smooth(20, 40, s.ground - lv);
      air.level = AZ.air * (0.7 + 0.3 * smooth(15, 45, s.ground - lv) + edgeWind + 0.5 * smooth(10, 150, h));
      air.hz = 18000;
      high.placed = false;
      high.level = AZ.high * smooth(150, 700, h);
      high.hz = 18000;
    };
    // UNDER THE FILM (the intro's flight, heard from its camera: Jack, November 5, "the noise is quieter and it gets
    // progressively louder until it gets to the volume of the current version"): never louder than the landing. The
    // flight swoops low over the surf band and past the stack on the beach before it settles behind the headland, where
    // half the surf is hidden; heard as it is, that was 10 dB over the landing in its third second. So while the page is
    // not live, the layers together are held to the start view's power (its levels read once, from the flight's last eye).
    const all = [seen, hidden, swash, stack, heath, air, high];
    const power = () => all.reduce((a, l) => a + l.level * l.level, 0);
    let ref = -1, cap = 1;
    const tick = (s: ZoneState) => {
      const filming = !('live' in document.documentElement.dataset);
      if (filming && ref < 0) {
        const p = flightEye(f, 1);
        if (p) {
          const e0 = ear(); setEar(e0, p, p[3]);
          const a0 = zoneAt(f, p[0], p[2], zoneAtNew()), g = s.heightAt(p[0], p[2]);
          const ground = a0.shore < 0 ? Math.max(g, lv) : g;
          lay({ ...s, ear: e0, at: a0, ground, h: Math.max(0, p[1] - ground) }, false);
          ref = power();
        }
      }
      lay(s, true);
      if (filming) stack.level *= AZ.filmBoom;
      cap = 1;
      if (filming && ref > 0) { const pw = power(); if (pw > ref) { cap = Math.sqrt(ref / pw); for (const l of all) l.level *= cap; } }
    };
    return Object.assign(tick, {
      state: () => ({
        surf: { ways: nWet, seen: ways.filter((w) => w.d > 0 && w.hid < 0.5).length, hidden: ways.filter((w) => w.d > 0 && w.hid >= 0.5).length, nearest: Math.round(Math.min(...ways.filter((w) => w.d > 0).map((w) => w.d), 1e4)) },
        film: { cap: Math.round(cap * 100) / 100, ref: Math.round(ref * 1000) / 1000 },
        stacks: { wet: stacks.length, near: near ? [Math.round(near.x), Math.round(near.z)] : null, d: Number.isFinite(nearD) ? Math.round(nearD) : null, booms: boomed },
      }),
    });
  });
}
