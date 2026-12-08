// The islands' zones (November 6, 2026; Jack, November 5, on every island: "if I'm right next to a tree, I would expect
// to hear more of the tree kind of noises. And if I'm on the water, I would expect to hear more of the water noises";
// "The sounds are not louder when you're closer to them. There aren't different layers or directional sound. It works
// on the intro flight, but I want that for the entire island experience"; the design:
// docs/photography-run/SOUND-DESIGN-2026-11-05.md 4.2, "Zones as fields").
//
// THE FIELD (tools/sound/island-field.mjs, read from the island itself, in its own world frame): every few metres of the
// slab, the signed distance to the water's edge (positive on land), the share of trees and bushes near, the distance to
// a cliff's brink and the share of people or houses near; and the intro's flight, 41 eyes over its four seconds.
// THE LAYERS. An island's bed is laid as layers, each a recording (or a synthesized bed) through its own low-pass, gain
// and panner, whose levels the island's own rules (scenes/<island>-zones.ts) set ten times a second from the eye's place
// in the field and its height over the ground: the water's edge louder at the edge, the trees in the trees, the wind of
// altitude high up. A layer heard from one side (the shore from the water, the surf from the brink) is placed at its
// nearest point and panned by its bearing off the view's heading, darker behind the listener, as the emitters are
// (space.ts). Every value glides (tau 0.3 s), so the ten steps a second never zip.
// THE EAR is the emitters' (space.ts earFromIsland): the live eye, or while the intro's film plays, the film's own
// camera (the field's flight at the film's progress), so the flight is heard from where it is. Before either, the
// flight's last eye (the start view).
// COST: one timer ten times a second off the frame: a few bilinear lookups, the engine's heightAt and a few AudioParam
// writes. The recordings are decoded and made seamless before the island is shown (warmLoops, one a task).
// window.__soundZones() is the debug: the eye's place, each layer's level, pan and low-pass, and the tick's cost.
import type { Mix } from '../mix';
import { loopRecording, recording, soundData, warmLoops } from '../recorded';
import { gainNode } from '../synth';
import { ear, earFromIsland, earOverridden, placeAt, type Ear, type Placed } from '../space';
import type { IslandSound } from './islands';

export interface FieldHeader {
  island: string; x0: number; z0: number; cell: number; nx: number; nz: number; ch: number; step: number;
  level: number | null; channels: string[]; path: number[][] | null; places?: Record<string, number[][]>;
}
export interface Field { h: FieldHeader; d: Uint8Array }

/** A field file: its header's length (uint32), the header (JSON), the cells. */
export function parseField(b: Uint8Array): Field | null {
  if (b.length < 8) return null;
  const n = b[0] | (b[1] << 8) | (b[2] << 16) | (b[3] << 24);
  const h = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + n))) as FieldHeader;
  return { h, d: b.subarray(4 + n) };
}
export const fieldFile = (id: string) => `${id}-field.bin`;
export function loadField(id: string): Promise<Field | null> {
  return soundData(fieldFile(id)).then((b) => (b ? parseField(b) : null)).catch(() => null);
}

/** What is near a point: the signed distance to the water's edge (m, positive on land), the trees' share near (0..1),
 *  the distance to a brink (m), the crowd's or the town's share (0..1), and how far the point is off the field (m). */
export interface ZoneAt { shore: number; canopy: number; brink: number; crowd: number; off: number }
export const zoneAtNew = (): ZoneAt => ({ shore: 0, canopy: 0, brink: 0, crowd: 0, off: 0 });

/** The field at world (x, z), bilinear; off the field, the edge's values with every distance the longer by the way off
 *  (and the trees and crowd fading over 60 m). */
export function zoneAt(f: Field, x: number, z: number, o: ZoneAt = zoneAtNew()): ZoneAt {
  const { x0, z0, cell, nx, nz, ch, step } = f.h, d = f.d;
  const fi = (x - x0) / cell, fj = (z - z0) / cell;
  const ci = Math.max(0, Math.min(nx - 1.001, fi)), cj = Math.max(0, Math.min(nz - 1.001, fj));
  const off = Math.hypot((fi - ci) * cell, (fj - cj) * cell);
  const i = Math.floor(ci), j = Math.floor(cj), ti = ci - i, tj = cj - j;
  const k00 = (j * nx + i) * ch, k10 = k00 + ch, k01 = k00 + nx * ch, k11 = k01 + ch;
  const bl = (c: number) => d[k00 + c] * (1 - ti) * (1 - tj) + d[k10 + c] * ti * (1 - tj) + d[k01 + c] * (1 - ti) * tj + d[k11 + c] * ti * tj;
  const s = (bl(0) - 128) * step;
  o.shore = s >= 0 ? s + off : s - off;
  const fade = off > 0 ? Math.max(0, 1 - off / 60) : 1;
  o.canopy = (bl(1) / 255) * fade;
  o.brink = bl(2) * step + off;
  o.crowd = (bl(3) / 255) * fade;
  o.off = off;
  return o;
}

/** The nearest point of the water's edge from (x, z) (down the field's slope, its distance away), on the field. */
export function shorePoint(f: Field, x: number, z: number, at: ZoneAt, out: [number, number]): [number, number] {
  const e = f.h.cell, a = zoneAt(f, x + e, z, tmp).shore, b = zoneAt(f, x - e, z, tmp).shore;
  const c = zoneAt(f, x, z + e, tmp).shore, dd = zoneAt(f, x, z - e, tmp).shore;
  let gx = a - b, gz = c - dd;
  const l = Math.hypot(gx, gz);
  if (l < 1e-6) { out[0] = x; out[1] = z; return out; }
  gx /= l; gz /= l;
  out[0] = x - gx * at.shore; out[1] = z - gz * at.shore;
  return out;
}
const tmp = zoneAtNew();

/** The intro film's camera at `p` of its length (the field's flight: x, y, z, heading), or null. */
export function flightEye(f: Field, p: number): [number, number, number, number] | null {
  const P = f.h.path;
  if (!P || P.length < 2) return null;
  const u = Math.max(0, Math.min(1, p)) * (P.length - 1), k = Math.min(P.length - 2, Math.floor(u)), t = u - k;
  const a = P[k], b = P[k + 1];
  let dh = b[3] - a[3];
  if (dh > 180) dh -= 360; else if (dh < -180) dh += 360;
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + dh * t];
}

/** A layer of an island's zones: the scene connects its sound to `input` and sets `level` (0..), `hz` (its low-pass)
 *  and, for a layer heard from a place, `placed` with (x, y, z), each tick. */
export interface ZoneLayer {
  readonly name: string;
  readonly input: AudioNode;
  level: number; hz: number;
  placed: boolean; x: number; y: number; z: number;
  /** what lets its sound go (a loop's stop), called as the island's sound goes */
  readonly stops: ((at: number) => void)[];
}
/** What the island's rules read each tick: the ear, the field there, the ground under the eye and the eye's height over
 *  it (or over the water where the water is higher), and the clock (performance.now(), ms). */
export interface ZoneState { ear: Ear; at: ZoneAt; ground: number; h: number; field: Field; heightAt: (x: number, z: number) => number; now: number }

type Debug = Record<string, () => unknown>;
const debug: Debug = {};
const publish = () => { (window as unknown as { __soundZones?: unknown }).__soundZones = () => Object.fromEntries(Object.entries(debug).map(([k, f]) => [k, f()])); };
const r2 = (v: number) => Math.round(v * 100) / 100;

const TAU = 0.3;

/** An island's zones on its own mix (`m.beds` the island's input). `build` gets the field and a maker of layers and
 *  returns the tick (or null to stay silent). */
/** `o.filmEar` false: the island's intro flight is heard through FAR from its start view (islands.ts FAR_FLIGHT), so
 *  under the film the ear stays the island's own camera, not the film's first view. */
export function zoneSound(m: Mix, id: string, build: (f: Field, layer: (name: string) => ZoneLayer) => Promise<((s: ZoneState) => void) | null>, o: { filmEar?: boolean } = {}): IslandSound & { ready: Promise<void> } {
  const c = m.ctx;
  const out = gainNode(c, 0);
  out.connect(m.beds);
  let level = 1, stopped = false, timer = 0;
  out.gain.setValueAtTime(0, c.currentTime);
  out.gain.setTargetAtTime(level, c.currentTime, 0.5);
  const layers: (ZoneLayer & { lp: BiquadFilterNode; g: GainNode; pan: StereoPannerNode; sent: { g: number; hz: number; pan: number } })[] = [];
  const make = (name: string): ZoneLayer => {
    const input = gainNode(c, 1);
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass'; lp.Q.value = 0.5; lp.frequency.value = 18000;
    const g = gainNode(c, 0);
    const pan = c.createStereoPanner();
    input.connect(lp).connect(g).connect(pan).connect(out);
    const l = { name, input, level: 0, hz: 18000, placed: false, x: 0, y: 0, z: 0, stops: [] as ((at: number) => void)[], lp, g, pan, sent: { g: 0, hz: 18000, pan: 0 } };
    layers.push(l);
    return l;
  };
  const e = ear(), at = zoneAtNew(), P: Placed = { d: 0, pan: 0, behind: 0 };
  let field: Field | null = null, tick: ((s: ZoneState) => void) | null = null;
  let ticks = 0, sum = 0, worst = 0, last: ZoneState | null = null, first = true;
  const step = () => {
    if (!field || !tick || stopped) return;
    const a = performance.now();
    // (under the intro film's still, and as it starts before its camera is ridden, the island's own camera is at the
    // start view, but the film shows the flight's first: the eye is there, so the film starts from quiet)
    const ds = document.documentElement.dataset;
    const filming = o.filmEar !== false && !('live' in ds) && (ds.intro === 'still' || ds.intro === 'play') && !earOverridden();
    if (filming || !earFromIsland(e)) {
      // before the island (or its film) gives an eye: the start view, the flight's last (the film's first under it)
      const p = flightEye(field, filming ? 0 : 1);
      if (!p) return;
      e.x = p[0]; e.y = p[1]; e.z = p[2];
      const hr = (p[3] * Math.PI) / 180;
      e.fx = -Math.sin(hr); e.fz = -Math.cos(hr); e.rx = Math.cos(hr); e.rz = -Math.sin(hr); e.ok = true;
    }
    const hAt = (window as unknown as { __island?: { handle?: { ctx?: { heightAt?: (x: number, z: number) => number } } | null } }).__island?.handle?.ctx?.heightAt;
    const heightAt = hAt ?? (() => 0);
    zoneAt(field, e.x, e.z, at);
    const g = heightAt(e.x, e.z), lv = field.h.level;
    const ground = lv != null && at.shore < 0 ? Math.max(g, lv) : g;
    const s: ZoneState = { ear: e, at, ground, h: Math.max(0, e.y - ground), field, heightAt, now: a };
    tick(s);
    const t = c.currentTime, tau = first ? 0.01 : TAU;
    for (const l of layers) {
      let gain = Math.max(0, l.level), hz = l.hz, pan = 0;
      if (l.placed) {
        placeAt(e, l.x, l.y, l.z, P);
        pan = P.pan;
        gain *= 1 - 0.21 * P.behind;
        hz *= 1 - 0.3 * P.behind;
      }
      hz = Math.max(60, Math.min(20000, hz));
      l.g.gain.setTargetAtTime(gain, t, tau);
      l.lp.frequency.setTargetAtTime(hz, t, tau);
      l.pan.pan.setTargetAtTime(pan, t, tau);
      l.sent.g = gain; l.sent.hz = hz; l.sent.pan = pan;
    }
    first = false;
    last = s;
    const ms = performance.now() - a;
    ticks++; sum += ms; worst = Math.max(worst, ms);
  };
  const ready = loadField(id).then(async (f) => {
    if (!f || stopped) return;
    const t = await build(f, make);
    if (!t || stopped) return;
    field = f; tick = t;
    step();
    timer = window.setInterval(step, 100);
  }).catch((err) => { console.warn(`sound: ${id}'s zones did not load`, err); });
  debug[id] = () => ({
    eye: last ? [r2(last.ear.x), r2(last.ear.y), r2(last.ear.z)] : null,
    at: last ? { shore: r2(last.at.shore), canopy: r2(last.at.canopy), brink: r2(last.at.brink), crowd: r2(last.at.crowd), off: r2(last.at.off), h: r2(last.h) } : null,
    layers: Object.fromEntries(layers.map((l) => [l.name, { g: Math.round(l.sent.g * 1e4) / 1e4, pan: r2(l.sent.pan), hz: Math.round(l.sent.hz) }])),
    cost: { ticks, meanMs: ticks ? Math.round((sum / ticks) * 1e4) / 1e4 : 0, worstMs: Math.round(worst * 1e3) / 1e3 },
    level,
    ...((tick as { state?: () => Record<string, unknown> } | null)?.state?.() ?? {}),
  });
  publish();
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
      for (const l of layers) for (const st of l.stops) st(t + s + 0.2);
      setTimeout(() => { try { out.disconnect(); } catch {} for (const l of layers) { try { l.input.disconnect(); l.lp.disconnect(); l.g.disconnect(); l.pan.disconnect(); } catch {} } }, (s + 0.5) * 1000);
      delete debug[id];
    },
  };
}

/** A synthesized bed (beds.ts) into a layer, let go with the island. */
export function bedded(b: { stop(s?: number): void }, l: ZoneLayer): void {
  l.stops.push(() => b.stop(0.5));
}

/** A recording looped seamlessly into a layer (levelled to RMS 0.1); let go with the island. */
export function looped(c: BaseAudioContext, buf: AudioBuffer | null, l: ZoneLayer, offset = 0): void {
  if (!buf) return;
  const r = loopRecording(c, buf, l.input, { rms: 0.1, offset: offset % Math.max(1, buf.duration) });
  // (the loop's own gain open: the layer's gain is its level)
  r.out.gain.value = 1;
  l.stops.push((at) => { try { r.stop(at); } catch {} });
}

/** Recordings by name, decoded and made seamless one a task (nothing made at the hand-over); null where missing. */
export async function recordings<K extends string>(c: BaseAudioContext, files: Record<K, string>, given: Partial<Record<K, AudioBuffer | null>> = {}): Promise<Record<K, AudioBuffer | null>> {
  const keys = Object.keys(files) as K[];
  const bufs = await Promise.all(keys.map((k) => (given[k] !== undefined ? Promise.resolve(given[k]!) : recording(c, files[k]))));
  await warmLoops(c, bufs);
  return Object.fromEntries(keys.map((k, i) => [k, bufs[i]])) as Record<K, AudioBuffer | null>;
}

export const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
export const smooth = (a: number, b: number, v: number) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
/** A point's falloff past r0 (-6 dB a doubling), or a line's (-3). */
export const fall = (d: number, r0: number, line = false) => (d <= r0 ? 1 : (r0 / d) ** (line ? 0.5 : 1));
