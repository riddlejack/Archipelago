// What the eye is in, and the zones' ceiling (November 6, 2026, zones-fixes; for each island's <island>-zones.ts, applied
// to its layers at the end of its tick, after the rules have set them).
//
// UNDER THE WATER AND IN THE ROCK. The islands' eye goes where the hand sends it, through anything (islands/camera.ts:
// "No collision, no clamp"), so it can be under the lake or inside a cliff. Jack, November 5, on Mallorca: "it doesn't
// matter if I zoom all the way out away from the island or if I'm in the water or underwater or at the top of the
// cliff ... equally loud everywhere". Under the water the air's sounds come through its surface as through a wall:
// about 14 dB down and dark (everything over about 350 Hz gone), and no wind at all; inside the ground, 22 dB down and
// darker still (200 Hz). The change comes in over the first metre and a half under the surface (the eye going under
// is heard going under, not switched), and the island's own sounds of the water's inside (its rules: the far ferry's
// propeller at Hallstatt, the surf's rumble and the reef's crackle at Mallorca) take over.
//
// THE CEILING (Jack, November 5: "We wouldn't want it to be too loud that's annoying to someone listening on their
// computer"; the site's beds sit between -34 and -23 LUFS). The layers' power summed (each recording is levelled to one
// RMS, so the sum of the levels' squares follows the loudness; a layer low-passed under 2 kHz counts for half, as its
// loudness does), against the island's start view: up to `knee` dB over it as it is, past that a third as much more,
// and never more than `cap` dB over it. So walking to a cliff's foot or into the forest still gets louder, a few dB,
// as it should, and the loudest spot stays inside the band.
import { smooth, type ZoneLayer, type ZoneState } from './zones';

export interface Medium { under: number; buried: number; depth: number }
export const mediumNew = (): Medium => ({ under: 0, buried: 0, depth: 0 });

/** How far the eye is under the water (0..1 over its first 1.5 m) and inside the ground (0..1 over 2.5 m), from the
 *  field's still level and the engine's ground. */
export function mediumAt(s: ZoneState, o: Medium = mediumNew()): Medium {
  const lv = s.field.h.level;
  const g = s.heightAt(s.ear.x, s.ear.z);
  const wet = lv != null && g < lv && s.ear.y < lv;
  o.depth = wet ? lv! - s.ear.y : 0;
  o.under = wet ? smooth(0.15, 1.5, o.depth) : 0;
  o.buried = Number.isFinite(g) && s.at.off <= 0 ? smooth(0.3, 2.5, g - s.ear.y) : 0;
  return o;
}

export const UNDER = { db: -14, hz: 350, buriedDb: -22, buriedHz: 200 };

/** The air's layers as heard from under the water or inside the ground: `winds` (by name) go, the rest down and dark. */
export function muffle(layers: ZoneLayer[], m: Medium, winds: ReadonlySet<string>): void {
  if (m.under <= 0 && m.buried <= 0) return;
  const kU = 1 - m.under * (1 - 10 ** (UNDER.db / 20)), kB = 1 - m.buried * (1 - 10 ** (UNDER.buriedDb / 20));
  const u = Math.max(m.under, m.buried), to = m.buried > m.under ? UNDER.buriedHz : UNDER.hz;
  for (const l of layers) {
    if (winds.has(l.name)) { l.level *= 1 - u; continue; }
    l.level *= kU * kB;
    // (the low-pass glides on a log scale from the layer's own to the water's)
    l.hz = Math.exp(Math.log(Math.max(60, l.hz)) * (1 - u) + Math.log(Math.min(to, l.hz)) * u);
  }
}

export interface Ceiling { ref: number; knee: number; ratio: number; cap: number }
/** The ceiling on the layers' summed power (see above): returns the dB over the start view before and after. */
export function ceiling(layers: ZoneLayer[], c: Ceiling, skip: ReadonlySet<string> = new Set()): [number, number] {
  let p = 0;
  for (const l of layers) if (!skip.has(l.name)) p += l.level * l.level * (l.hz < 2000 ? 0.5 : 1);
  const x = 10 * Math.log10(Math.max(1e-12, p)) - c.ref;
  if (x <= c.knee) return [x, x];
  const y = Math.min(c.cap, c.knee + (x - c.knee) / c.ratio);
  const k = 10 ** ((y - x) / 20);
  for (const l of layers) if (!skip.has(l.name)) l.level *= k;
  return [x, y];
}
/** The power the ceiling reads (dB), for setting its `ref` from the start view. */
export function powerDb(layers: ZoneLayer[], skip: ReadonlySet<string> = new Set()): number {
  let p = 0;
  for (const l of layers) if (!skip.has(l.name)) p += l.level * l.level * (l.hz < 2000 ? 0.5 : 1);
  return 10 * Math.log10(Math.max(1e-12, p));
}
